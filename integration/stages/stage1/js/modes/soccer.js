/**
 * soccer.js —— 火柴人足球模式
 * 横版球场，两队对抗，用脚踢球射门，先进目标分数获胜。
 */
window.SK = window.SK || {};
SK.Modes = SK.Modes || {};

SK.Modes.Soccer = class {
  /**
   * @param {object} o {players:1|2, style:'solo'|'pvp', level:number}
   */
  constructor(o = {}) {
    this.players = o.players || 1;
    this.style = o.style || 'solo';
    this.level = Math.max(1, o.level || 1);
    const S = SK.SOCCER;
    // 程序化场地参数：随关卡变化，保证 500 关各不相同
    const rng = SK.Util.seeded(this.level * 7919 + 3);
    const diff = Math.min(1, (this.level - 1) / 499);
    const fieldW = Math.round(1400 + rng.range(0, 1000) * (0.3 + diff * 0.7));
    const fieldH = Math.round(640 + rng.range(0, 260) * (0.4 + diff * 0.6));
    const goalH = Math.round(220 - diff * 100 + rng.range(-20, 20));   // 高关卡球门更窄
    this.world = { w: fieldW, h: fieldH };
    this.goalH = goalH;
    this.cam = new SK.Core.Camera(SK.CONF.W, SK.CONF.H);
    this.cam.x = (this.world.w - SK.CONF.W) / 2;
    this.cam.y = 0;

    // 双方分数
    this.score = { red: 0, blue: 0 };
    this.winScore = S.winScore + Math.floor(diff * 4);   // 3..7 分
    this.timeLeft = Math.round(90 + rng.range(0, 90));   // 90..180 秒
    this.state = 'playing';   // playing / goal / over
    this.goalT = 0;

    // 创建玩家
    this.teams = this._buildTeams();
    this.ball = new SK.Entities.Ball({ x: this.world.w / 2, y: this.world.h / 2 });

    this.particles = [];
    this.shakeMag = 0;
  }

  /** 构建两队玩家 */
  _buildTeams() {
    const arr = [];
    arr.push(this._makePlayer(1, 'red', SK.COLORS.p1, 300, this.world.h / 2, false));
    if (this.players === 2) {
      arr.push(this._makePlayer(2, 'blue', SK.COLORS.p2, this.world.w - 300, this.world.h / 2, false));
    } else {
      arr.push(this._makePlayer(2, 'blue', SK.COLORS.ai, this.world.w - 300, this.world.h / 2, true));
    }
    // 各加一个 AI 队友
    arr.push(this._makePlayer(3, 'red', '#ff9b6b', 500, this.world.h / 2 - 80, true));
    arr.push(this._makePlayer(4, 'blue', '#6bb5ff', this.world.w - 500, this.world.h / 2 + 80, true));
    return arr;
  }

  /** 创建一名球员 */
  _makePlayer(id, team, color, x, y, isBot) {
    const p = new SK.Entities.Player({ id, team, color, name: (isBot ? 'AI ' : 'P') + id, x, y, isBot });
    p.maxHp = 999; p.hp = 999;   // 足球模式不死亡
    p.team = team;
    p.homeX = x; p.homeY = y;
    return p;
  }

  /** 每帧更新 */
  update(dt) {
    if (this.state === 'over') return;

    if (this.state === 'goal') {
      this.goalT -= dt;
      if (this.goalT <= 0) this._resetPositions();
      return;
    }

    this.timeLeft = Math.max(0, this.timeLeft - dt);

    // 玩家更新（俯视球场：全程自由移动，无重力不跳跃）
    const speed = SK.CONF.MOVE_SPEED * 1.1;
    for (const p of this.teams) {
      if (p.isBot) this._botAI(p, dt);
      else p.readInput();
      this._moveFree(p, dt, speed);
      // 踢球
      this._tryKick(p);
    }

    // 足球物理（传入球门开口位置，球只在球门高度才能穿出左右边界）
    this.ball.update(dt, {
      w: this.world.w,
      h: this.world.h,
      goalY: (this.world.h - this.goalH) / 2,
      goalH: this.goalH
    });

    // 进球判定
    this._checkGoal();

    // 时间到
    if (this.timeLeft <= 0 && this.state === 'playing') {
      this._endMatch();
    }

    // 粒子
    this._updateParticles(dt);
    if (this.shakeMag > 0) this.shakeMag = Math.max(0, this.shakeMag - dt * 30);
  }

  /**
   * 俯视自由移动：四方向位移，斜向归一化保持速度一致，限制在球场边界内
   * @param {object} p 球员
   * @param {number} dt
   * @param {number} speed 移动速度（px/s）
   */
  _moveFree(p, dt, speed) {
    p.updateTimers(dt);
    p.animT += dt;
    const st = p.input;
    let dx = (st.right ? 1 : 0) - (st.left ? 1 : 0);
    let dy = (st.down ? 1 : 0) - (st.up ? 1 : 0);
    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      dx /= len; dy /= len;
      if (dx !== 0) p.face = dx > 0 ? 1 : -1;
      p.vx = dx * speed;
      p.vy = dy * speed;
      p.state = 'run';
      // 脚步声
      p.stepTimer -= dt;
      if (p.stepTimer <= 0) {
        p.stepTimer = 0.26;
        SK.Core.Audio.play('step');
      }
    } else {
      p.vx = 0;
      p.vy = 0;
      p.state = 'idle';
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // 限制在球场内
    p.x = SK.Util.clamp(p.x, 10, this.world.w - p.w - 10);
    p.y = SK.Util.clamp(p.y, 10, this.world.h - p.h - 10);
    p.onGround = true;
    p.crouch = false;
  }

  /**
   * 球员尝试踢球：用「球心到球员身体矩形」的最近距离判定，贴地球/贴边球也能踢到
   * @param {object} p 球员
   */
  _tryKick(p) {
    const S = SK.SOCCER;
    // 球心到球员 AABB 最近点的距离（而不是只用脚底一点）
    const nx = SK.Util.clamp(this.ball.x, p.x, p.x + p.w);
    const ny = SK.Util.clamp(this.ball.y, p.y, p.y + p.h);
    const dist = Math.hypot(this.ball.x - nx, this.ball.y - ny);
    if (dist < S.kickRange + this.ball.r) {
      const st = p.input;
      // 主动作键踢球
      if (st.actionPressed || (p.isBot && p._kickCd <= 0)) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        const ang = Math.atan2(this.ball.y - cy, this.ball.x - cx);
        const force = S.kickForce * (0.7 + Math.random() * 0.6);
        this.ball.vx += Math.cos(ang) * force;
        this.ball.vy += Math.sin(ang) * force * 0.5 - 120;
        this._spawnParticles(this.ball.x, this.ball.y, '#fff', 6);
        SK.Core.Audio.play('melee');
        if (p.isBot) p._kickCd = 0.5;
      }
    }
    if (p.isBot) p._kickCd = Math.max(0, (p._kickCd || 0) - 1 / 60);
  }

  /** 简单 AI：追球并朝对方球门踢 */
  _botAI(p, dt) {
    const dir = p.team === 'red' ? 1 : -1;
    const goalX = dir > 0 ? this.world.w - 30 : 30;
    // 目标：球的位置，但若球在身后则先回防
    let tx = this.ball.x;
    let ty = this.ball.y;
    if ((p.team === 'red' && this.ball.x < p.x - 60) || (p.team === 'blue' && this.ball.x > p.x + 60)) {
      tx = this.ball.x;
    }
    const dx = tx - p.x;
    const dy = ty - p.y;
    p.setInput({
      left: dx < -20,
      right: dx > 20,
      up: dy < -20,
      down: dy > 20,
      action: Math.abs(dx) < 60 && Math.abs(dy) < 80
    });
    p.face = dx > 0 ? 1 : -1;
  }

  /** 检查进球 */
  _checkGoal() {
    const S = SK.SOCCER;
    const goalY = (this.world.h - this.goalH) / 2;
    // 左球门（蓝队进攻方向？不，红队攻右门）
    // 红队进球：球进入右侧球门
    if (this.ball.x > this.world.w - 30 && this.ball.y > goalY && this.ball.y < goalY + this.goalH) {
      this.score.red++;
      this._onGoal('red');
    }
    if (this.ball.x < 30 && this.ball.y > goalY && this.ball.y < goalY + this.goalH) {
      this.score.blue++;
      this._onGoal('blue');
    }
  }

  /** 进球处理 */
  _onGoal(team) {
    this.state = 'goal';
    this.goalT = 1.6;
    this.shakeMag = 12;
    SK.Core.Audio.play('win');
    SK.UI.toast((team === 'red' ? '红队' : '蓝队') + '进球！');
    if (this.score[team] >= this.winScore) {
      this._endMatch(team);
    }
  }

  /** 重置球员与球到中圈 */
  _resetPositions() {
    this.state = 'playing';
    this.ball.reset(this.world.w / 2, this.world.h / 2);
    this.teams.forEach(p => {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0; p.vy = 0;
    });
  }

  /** 结束比赛 */
  _endMatch(winner) {
    this.state = 'over';
    let winTeam = winner;
    if (!winTeam) winTeam = this.score.red > this.score.blue ? 'red' : (this.score.blue > this.score.red ? 'blue' : null);
    const title = winTeam ? (winTeam === 'red' ? '红队获胜！' : '蓝队获胜！') : '平局！';
    SK.Core.Audio.play(winTeam ? 'win' : 'lose');
    if (winTeam === 'red') SK.Achievements.unlock('soccer_hattrick');
    SK.UI.Overlay.result({
      title: title,
      desc: '比分 ' + this.score.red + ' : ' + this.score.blue,
      stats: [
        { k: '红队进球', v: this.score.red },
        { k: '蓝队进球', v: this.score.blue }
      ],
      actions: [
        { label: '再来一局', action: () => SK.App.startSoccer({ players: this.players, style: this.style }) },
        { label: '返回主菜单', action: () => SK.App.toMenu() }
      ]
    });
  }

  /** 生成粒子 */
  _spawnParticles(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x, y,
        vx: SK.Util.rand(-120, 120),
        vy: SK.Util.rand(-180, -40),
        life: SK.Util.rand(0.3, 0.6),
        color
      });
    }
  }

  /** 更新粒子 */
  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy += 400 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  /** 绘制 */
  render(ctx) {
    this.cam.update(1 / 60);
    const views = SK.Core.R.viewports(this.players);
    for (let i = 0; i < views.length; i++) {
      const vp = views[i];
      // 每个视口聚焦自己的主玩家（红队为 P1，蓝队为 P2 / 单人模式只有 P1 视口）
      const focus = this.teams.find(p => p.id === (i === 0 ? 1 : 2)) || this.teams[0];
      const cam = { w: vp.w, h: vp.h, x: 0, y: 0, ox: this.cam.ox, oy: this.cam.oy };
      cam.x = focus.x + focus.w / 2 - vp.w / 2;
      cam.y = focus.y + focus.h / 2 - vp.h / 2;
      cam.x = SK.Util.clamp(cam.x, 0, Math.max(0, this.world.w - vp.w));
      cam.y = SK.Util.clamp(cam.y, 0, Math.max(0, this.world.h - vp.h));

      SK.Core.R.begin(ctx, vp, cam);
      this._renderWorld(ctx);
      SK.Core.R.end(ctx);
    }

    // HUD
    this._drawHUD(ctx);
  }

  /** 绘制球场与所有实体（在某个视口世界坐标系内） */
  _renderWorld(ctx) {
    // 球场背景
    ctx.fillStyle = '#2d7a3a';
    ctx.fillRect(0, 0, this.world.w, this.world.h);
    // 条纹
    ctx.fillStyle = '#2f8240';
    for (let i = 0; i < 10; i++) {
      ctx.fillRect(i * this.world.w / 10, 0, this.world.w / 20, this.world.h);
    }
    // 中线
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(this.world.w / 2, 0);
    ctx.lineTo(this.world.w / 2, this.world.h);
    ctx.stroke();
    // 中圈
    ctx.beginPath();
    ctx.arc(this.world.w / 2, this.world.h / 2, 80, 0, Math.PI * 2);
    ctx.stroke();
    // 球门
    this._drawGoal(ctx, 0, 'left');
    this._drawGoal(ctx, this.world.w, 'right');

    // 球
    this.ball.draw(ctx);
    // 球员
    this.teams.forEach(p => p.draw(ctx, { showName: true }));
    // 粒子
    this.particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, p.life * 2);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    });
    ctx.globalAlpha = 1;
  }

  /** 绘制球门 */
  _drawGoal(ctx, x, side) {
    const S = SK.SOCCER;
    const y = (this.world.h - this.goalH) / 2;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 5;
    ctx.strokeRect(x - (side === 'left' ? 0 : 0), y, side === 'left' ? 30 : -30, this.goalH);
    // 网
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(x, y + i * this.goalH / 6);
      ctx.lineTo(x + (side === 'left' ? 30 : -30), y + i * this.goalH / 6);
      ctx.stroke();
    }
  }

  /** 绘制比分与计时 HUD */
  _drawHUD(ctx) {
    SK.Core.R.panel(ctx, SK.CONF.W / 2 - 110, 16, 220, 56, { r: 10 });
    SK.Core.R.text(ctx, this.score.red + ' : ' + this.score.blue, SK.CONF.W / 2, 48, {
      size: 28, align: 'center', color: '#fff', weight: 800
    });
    ctx.fillStyle = SK.COLORS.p1;
    ctx.fillRect(SK.CONF.W / 2 - 90, 32, 10, 20);
    ctx.fillStyle = SK.COLORS.p2;
    ctx.fillRect(SK.CONF.W / 2 + 80, 32, 10, 20);
    // 计时
    const m = Math.floor(this.timeLeft / 60);
    const s = Math.floor(this.timeLeft % 60);
    SK.Core.R.text(ctx, m + ':' + (s < 10 ? '0' : '') + s, SK.CONF.W / 2, 68, {
      size: 14, align: 'center', color: '#9fb6cf'
    });
  }

  /** 销毁 */
  destroy() {}
};
