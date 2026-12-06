/**
 * racing.js —— 赛车竞速模式
 * 俯视角赛道，车辆简化物理，支持漂移与道具箱，多圈竞速。
 */
window.SK = window.SK || {};
SK.Modes = SK.Modes || {};

SK.Modes.Racing = class {
  /**
   * @param {object} o {players, style, level}
   */
  constructor(o = {}) {
    this.players = o.players || 1;
    this.style = o.style || 'solo';
    this.level = Math.max(1, o.level || 1);
    const R = SK.RACING;
    this.world = { w: R.worldW, h: R.worldH };
    this.track = SK.getRacingTrack(this.level);
    this.trackW = SK.RACING_TRACK_WIDTH;
    this.laps = R.laps + (this.level >= 250 ? 1 : 0);   // 高关卡多跑一圈
    this.state = 'playing';
    this.startT = 3;   // 倒计时
    this.finishOrder = [];

    // 车辆
    this.cars = [];
    const start = this.track[0];
    const ang = Math.atan2(this.track[1].y - start.y, this.track[1].x - start.x);
    this.cars.push(new SK.Entities.Car({ x: start.x - 30, y: start.y, angle: ang, color: SK.COLORS.p1, isBot: false }));
    if (this.players === 2) {
      this.cars.push(new SK.Entities.Car({ x: start.x + 30, y: start.y + 30, angle: ang, color: SK.COLORS.p2, isBot: false }));
    } else {
      this.cars.push(new SK.Entities.Car({ x: start.x + 30, y: start.y + 30, angle: ang, color: SK.COLORS.ai, isBot: true }));
    }
    this.cars.push(new SK.Entities.Car({ x: start.x, y: start.y + 60, angle: ang, color: '#9b7bd4', isBot: true }));

    this.cam = new SK.Core.Camera(SK.CONF.W, SK.CONF.H);
    this.items = this._spawnItems();
    this.time = 0;
  }

  /** 生成道具箱 */
  _spawnItems() {
    const arr = [];
    for (let i = 0; i < this.track.length; i++) {
      const p = this.track[i];
      if (i % 2 === 0) {
        arr.push({ x: p.x + SK.Util.rand(-30, 30), y: p.y + SK.Util.rand(-30, 30), type: SK.Util.pick(['speed', 'shield', 'bomb']), taken: false, respawn: 0 });
      }
    }
    return arr;
  }

  /** 每帧更新 */
  update(dt) {
    if (this.state === 'over') return;
    if (this.startT > 0) { this.startT -= dt; return; }
    this.time += dt;

    for (const car of this.cars) {
      let input;
      if (car.isBot) input = this._botInput(car);
      else input = SK.Core.Input.snapshot(car === this.cars[0] ? 1 : 2);
      const ctrl = {
        accel: input.up || false,
        brake: input.down || false,
        left: input.left || false,
        right: input.right || false
      };
      car.update(dt, ctrl);
      // 世界边界 + 赛道约束（撞到赛道边缘会被推回并减速）
      car.x = SK.Util.clamp(car.x, 20, this.world.w - 20);
      car.y = SK.Util.clamp(car.y, 20, this.world.h - 20);
      this._keepOnTrack(car);
      // 检查点/圈数
      this._checkCheckpoint(car);
      // 道具
      this._checkItems(car);
    }

    // 摄像机跟随头车（P1）
    const leader = this.cars[0];
    this.cam.x = SK.Util.damp(this.cam.x, leader.x - SK.CONF.W / 2, 4, dt);
    this.cam.y = SK.Util.damp(this.cam.y, leader.y - SK.CONF.H / 2, 4, dt);
  }

  /**
   * 求点 (x,y) 到赛道中心线（闭合折线）的最近投影点
   * @param {number} x
   * @param {number} y
   * @returns {object} {x, y, d} 最近点坐标与距离
   */
  _trackProjection(x, y) {
    let best = { x: x, y: y, d: Infinity };
    const n = this.track.length;
    for (let i = 0; i < n; i++) {
      const a = this.track[i];
      const b = this.track[(i + 1) % n];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const len2 = abx * abx + aby * aby || 1;
      let t = ((x - a.x) * abx + (y - a.y) * aby) / len2;
      t = SK.Util.clamp(t, 0, 1);
      const px = a.x + abx * t;
      const py = a.y + aby * t;
      const d = Math.hypot(x - px, y - py);
      if (d < best.d) best = { x: px, y: py, d: d };
    }
    return best;
  }

  /**
   * 把车辆限制在赛道内：超出半宽时推回边缘并降速，防止开出场外
   * @param {object} car 车辆
   */
  _keepOnTrack(car) {
    const limit = Math.max(12, this.trackW / 2 - 10);
    const pr = this._trackProjection(car.x, car.y);
    if (pr.d <= limit) return;

    // 沿「中心线 → 车辆」方向压回赛道边缘
    const dx = car.x - pr.x;
    const dy = car.y - pr.y;
    const len = Math.hypot(dx, dy) || 1;
    car.x = pr.x + (dx / len) * limit;
    car.y = pr.y + (dy / len) * limit;

    // 撞边惩罚：速度与侧滑速度大幅衰减，避免继续贴边冲刺
    car.speed *= 0.6;
    car.vx *= 0.5;
    car.vy *= 0.5;
  }

  /** AI 输入：沿赛道点行驶 */
  _botInput(car) {
    const next = this.track[(car.checkpoint + 1) % this.track.length];
    const dx = next.x - car.x;
    const dy = next.y - car.y;
    const targetAng = Math.atan2(dy, dx);
    let diff = targetAng - car.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return {
      accel: true,
      brake: false,
      left: diff < -0.1,
      right: diff > 0.1
    };
  }

  /** 检查点与圈数 */
  _checkCheckpoint(car) {
    const next = this.track[(car.checkpoint + 1) % this.track.length];
    if (Math.hypot(car.x - next.x, car.y - next.y) < 70) {
      car.checkpoint = (car.checkpoint + 1) % this.track.length;
      if (car.checkpoint === 0) {
        car.lap++;
        SK.UI.toast('P' + (this.cars.indexOf(car) + 1) + ' 第 ' + car.lap + ' 圈');
        if (car.lap > this.laps && !car.finished) {
          car.finished = true;
          this.finishOrder.push(car);
          if (!car.isBot) SK.Achievements.unlock('racing_champion');
          if (this.finishOrder.length >= this.cars.length) this._endRace();
        }
      }
    }
  }

  /** 道具箱拾取 */
  _checkItems(car) {
    for (const it of this.items) {
      if (it.taken) {
        it.respawn -= 1 / 60;
        if (it.respawn <= 0) it.taken = false;
        continue;
      }
      if (Math.hypot(car.x - it.x, car.y - it.y) < 26) {
        it.taken = true;
        it.respawn = 5;
        this._applyItem(car, it.type);
      }
    }
  }

  /** 应用道具效果 */
  _applyItem(car, type) {
    SK.Core.Audio.play('buy');
    if (type === 'speed') {
      car.speed = SK.RACING.maxSpeed * 1.4;
      SK.UI.toast('加速！');
    } else if (type === 'shield') {
      car.shieldT = 3;
      SK.UI.toast('护盾！');
    } else if (type === 'bomb') {
      // 炸飞前方车辆
      for (const c of this.cars) {
        if (c !== car) {
          c.speed = -c.speed * 0.5;
          c.angularVel = SK.Util.rand(-6, 6);
        }
      }
      SK.UI.toast('炸弹！');
    }
  }

  /** 结束比赛 */
  _endRace() {
    this.state = 'over';
    SK.Core.Audio.play('win');
    const winner = this.finishOrder[0];
    const names = this.finishOrder.map((c, i) => (i + 1) + '. P' + (this.cars.indexOf(c) + 1));
    SK.UI.Overlay.result({
      title: '比赛结束！',
      desc: '冠军：P' + (this.cars.indexOf(winner) + 1),
      stats: this.finishOrder.map((c, i) => ({ k: '第 ' + (i + 1) + ' 名', v: 'P' + (this.cars.indexOf(c) + 1) })),
      actions: [
        { label: '再来一局', action: () => SK.App.startRacing({ players: this.players, style: this.style }) },
        { label: '返回主菜单', action: () => SK.App.toMenu() }
      ]
    });
  }

  /** 绘制 */
  render(ctx) {
    this.cam.update(1 / 60);
    SK.Core.R.begin(ctx, { x: 0, y: 0, w: SK.CONF.W, h: SK.CONF.H }, this.cam);

    // 地面
    ctx.fillStyle = '#2a3a2a';
    ctx.fillRect(0, 0, this.world.w, this.world.h);

    // 赛道
    ctx.strokeStyle = '#4a4a4a';
    ctx.lineWidth = this.trackW;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.track[0].x, this.track[0].y);
    for (let i = 1; i < this.track.length; i++) ctx.lineTo(this.track[i].x, this.track[i].y);
    ctx.closePath();
    ctx.stroke();
    // 赛道中线
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3;
    ctx.setLineDash([15, 15]);
    ctx.beginPath();
    ctx.moveTo(this.track[0].x, this.track[0].y);
    for (let i = 1; i < this.track.length; i++) ctx.lineTo(this.track[i].x, this.track[i].y);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    // 道具箱
    for (const it of this.items) {
      if (it.taken) continue;
      const colors = { speed: '#5ad1ff', shield: '#9be3a0', bomb: '#ff8a8a' };
      ctx.fillStyle = colors[it.type];
      SK.Util.roundRect(ctx, it.x - 12, it.y - 12, 24, 24, 4);
      ctx.fill();
      ctx.fillStyle = '#0b0f14';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText({ speed: 'S', shield: 'D', bomb: 'B' }[it.type], it.x, it.y);
    }

    // 车辆
    for (const car of this.cars) car.draw(ctx);

    SK.Core.R.end(ctx);

    // 倒计时
    if (this.startT > 0) {
      SK.Core.R.text(ctx, Math.ceil(this.startT), SK.CONF.W / 2, SK.CONF.H / 2, {
        size: 120, align: 'center', color: '#ffd166', weight: 800
      });
    }
    // HUD：圈数与名次
    SK.Core.R.panel(ctx, 16, 16, 200, 70, { r: 8 });
    this.cars.forEach((c, i) => {
      SK.Core.R.text(ctx, 'P' + (i + 1) + ': 第 ' + Math.min(c.lap, this.laps) + '/' + this.laps + ' 圈' + (c.finished ? ' ✓' : ''), 28, 40 + i * 18, {
        size: 14, color: c.color
      });
    });
    SK.Core.R.text(ctx, '时间 ' + this.time.toFixed(1) + 's', 28, 76, { size: 13, color: '#9fb6cf' });
  }

  destroy() {}
};
