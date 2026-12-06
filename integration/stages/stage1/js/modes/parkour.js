/**
 * parkour.js —— 跑酷模式：横向卷轴、平台跳跃、分屏竞速
 */
window.SK = window.SK || {};
SK.Modes = SK.Modes || {};

SK.Modes.Parkour = class {
  /**
   * @param {object} opt {players:1|2, level:number}
   */
  constructor(opt) {
    this.opt = opt || { players: 1, level: 1 };
    this.opt.players = this.opt.players === 2 ? 2 : 1;
  }

  /** 进入场景，初始化关卡与玩家 */
  enter() {
    this.level = SK.getLevel(this.opt.level || 1);
    this.playerCount = this.opt.players;
    this.time = 0;
    this.state = 'playing';
    this.finishedIndex = -1;
    this.particles = new SK.Entities.ParticleSystem();
    this.bounds = { w: this.level.width, h: this.level.height };

    // ---- 关卡对象 ----
    this.groundRects = this.level.ground.map((g) => ({
      x: g.x, y: g.y, w: g.w, h: g.h, type: 'solid', kind: 'ground'
    }));

    this.platforms = this.level.platforms.map((p) => {
      const o = Object.assign({}, p);
      o.baseX = p.x;
      o.baseY = p.y;
      o.dx = 0;
      o.dy = 0;
      o.active = true;
      o.crumbleState = 'idle';
      o.crumbleTimer = 0;
      o.shake = 0;
      if (o.type === 'oneway') o.oneway = true;
      return o;
    });

    this.hazards = this.level.hazards.map((h) => Object.assign({}, h));
    this.coins = this.level.coins.map((c) => ({
      x: c.x, y: c.y, taken: [false, false], phase: Math.random() * Math.PI * 2
    }));
    // 道具：若关卡未定义则按金币位置随机生成若干
    const basePowerups = this.level.powerups || this._defaultPowerups();
    this.powerups = basePowerups.map((p) => new SK.Entities.Powerup({ type: p.type, x: p.x, y: p.y }));
    this.checkpoints = this.level.checkpoints.map((c) => ({ x: c.x, y: c.y, active: [false, false] }));

    this.goalRect = {
      x: this.level.goal.x - 10,
      y: this.level.goal.y - 130,
      w: 64,
      h: 130
    };

    // ---- 玩家 ----
    this.players = [];
    this.cameras = [];
    this.views = SK.Core.R.viewports(this.playerCount);

    for (let i = 0; i < this.playerCount; i++) {
      const p = new SK.Entities.Player({
        id: i + 1,
        color: SK.COLORS[i === 0 ? 'p1' : 'p2'],
        name: '玩家 ' + (i + 1)
      });
      const sx = this.level.spawn.x + i * 34;
      p.reset(sx, this.level.spawn.y);
      p.respawnX = sx;
      p.respawnY = this.level.spawn.y;
      p.respawnT = 0;
      p.coinCount = 0;
      p.deathCount = 0;
      p.bestTime = null;
      this.players.push(p);

      const cam = new SK.Core.Camera(this.views[i].w, this.views[i].h);
      cam.snapTo(p, this.bounds);
      this.cameras.push(cam);
    }
  }

  /** 重新开始当前关卡 */
  restart() {
    SK.App.startParkour(this.opt);
  }

  /** 每帧更新 */
  update(dt) {
    if (SK.Core.Input.pausePressed()) {
      SK.UI.Overlay.pause({ onRestart: () => this.restart() });
      return;
    }
    if (this.state === 'win') return;

    this.time += dt;
    this.particles.update(dt);
    this.updatePlatforms(dt);

    // 当前有效碰撞体
    const solids = this.groundRects.concat(this.platforms.filter((p) => p.active !== false));

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];

      if (p.dead) {
        p.respawnT -= dt;
        if (p.respawnT <= 0) {
          p.reset(p.respawnX, p.respawnY);
          p.invuln = 0.6;
        }
        continue;
      }

      // 跟随移动平台
      if (p.ground && p.ground.type === 'moving') {
        p.x += p.ground.dx;
        p.y += p.ground.dy;
      }

      // jumpVy 提升到 -620（跳高约 183px），保证 100~170px 高的平台都能跳上去
      p.update(dt, solids, { speed: 200, jumpVy: -620, jumpOnAction: true, oneway: true, dash: true });

      // 弹簧
      if (p.ground && p.ground.type === 'spring' && p.vy === 0) {
        p.vy = -820;
        SK.Core.Audio.play('jump');
        this.particles.burst(p.x + p.w / 2, p.y + p.h, '#4bd6a1', 10, { up: 40 });
      }

      // 触发塌陷
      if (p.ground && p.ground.type === 'crumble' && p.ground.crumbleState === 'idle') {
        p.ground.crumbleState = 'shake';
        p.ground.crumbleTimer = 0.55;
      }

      // 尖刺
      for (let hIdx = 0; hIdx < this.hazards.length; hIdx++) {
        if (SK.Util.overlap(p, this.hazards[hIdx])) {
          this.killPlayer(i);
          break;
        }
      }
      if (p.dead) continue;

      // 掉落深渊
      if (p.y + p.h > this.level.height + 140) {
        this.killPlayer(i);
        continue;
      }

      // 金币
      const pcx = p.x + p.w / 2;
      const pcy = p.y + p.h / 2;
      for (let c = 0; c < this.coins.length; c++) {
        const coin = this.coins[c];
        if (coin.taken[i]) continue;
        if (SK.Util.dist(pcx, pcy, coin.x, coin.y) < 28) {
          coin.taken[i] = true;
          p.coinCount++;
          SK.Core.Audio.play('coin');
          this.particles.burst(coin.x, coin.y, '#ffd166', 10, { speed: 140 });
        }
      }

      // 道具拾取
      for (let pu = 0; pu < this.powerups.length; pu++) {
        const pw = this.powerups[pu];
        if (pw.collected) continue;
        if (SK.Util.overlap(p, { x: pw.x, y: pw.y, w: pw.w, h: pw.h })) {
          pw.collected = true;
          const dur = { speed: 8, doubleJump: 10, shield: 8, magnet: 12 }[pw.type] || 8;
          p.applyBuff(pw.type, dur);
          SK.Core.Audio.play('buy');
          const names = { speed: '加速', doubleJump: '二段跳', shield: '护盾', magnet: '磁铁' };
          SK.UI.toast('获得 ' + (names[pw.type] || pw.type));
          this.particles.burst(pw.x + pw.w / 2, pw.y + pw.h / 2, '#5ad1ff', 12, { speed: 160 });
        }
      }
      // 磁铁效果：自动吸附附近金币
      if (p.buffs && p.buffs.magnet > 0) {
        for (const coin of this.coins) {
          if (coin.taken[i]) continue;
          const d = SK.Util.dist(pcx, pcy, coin.x, coin.y);
          if (d < 120) {
            const ang = Math.atan2(pcy - coin.y, pcx - coin.x);
            coin.x += Math.cos(ang) * 6;
            coin.y += Math.sin(ang) * 6;
          }
        }
      }

      // 检查点
      for (let c = 0; c < this.checkpoints.length; c++) {
        const cp = this.checkpoints[c];
        if (!cp.active[i] && pcx > cp.x) {
          cp.active[i] = true;
          p.respawnX = cp.x;
          p.respawnY = cp.y;
          SK.UI.toast('检查点已激活');
          SK.Core.Audio.play('respawn');
        }
      }

      // 终点
      if (SK.Util.overlap(p, this.goalRect)) {
        this.finishPlayer(i);
        break;
      }
    }

    // 相机跟随
    for (let i = 0; i < this.cameras.length; i++) {
      this.cameras[i].follow(this.players[i], this.bounds, dt);
      this.cameras[i].update(dt);
    }

    // 道具动画
    for (const pw of this.powerups) pw.update(dt);
  }

  /** 生成默认道具（从金币中抽取若干位置） */
  _defaultPowerups() {
    const types = ['speed', 'doubleJump', 'shield', 'magnet'];
    const out = [];
    const coins = this.level.coins || [];
    for (let i = 0; i < coins.length; i += 5) {
      out.push({ type: types[i % types.length], x: coins[i].x, y: coins[i].y - 20 });
    }
    return out;
  }

  /** 更新移动平台与塌陷平台状态 */
  updatePlatforms(dt) {
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      p.dx = 0;
      p.dy = 0;

      if (p.type === 'moving') {
        const t = this.time * p.speed + (p.phase || 0);
        const nx = p.baseX + (p.axis === 'x' ? Math.sin(t) * p.range : 0);
        const ny = p.baseY + (p.axis === 'y' ? Math.sin(t) * p.range : 0);
        p.dx = nx - p.x;
        p.dy = ny - p.y;
        p.x = nx;
        p.y = ny;
      }

      if (p.type === 'crumble') {
        if (p.crumbleState === 'shake') {
          p.crumbleTimer -= dt;
          p.shake = Math.sin(this.time * 70) * 2;
          if (p.crumbleTimer <= 0) {
            p.crumbleState = 'gone';
            p.crumbleTimer = 2.0;
            p.active = false;
            this.particles.burst(p.x + p.w / 2, p.y, '#8a5a3c', 14, { speed: 180 });
            SK.Core.Audio.play('break');
          }
        } else if (p.crumbleState === 'gone') {
          p.crumbleTimer -= dt;
          if (p.crumbleTimer <= 0) {
            p.crumbleState = 'idle';
            p.active = true;
            p.shake = 0;
          }
        }
      }
    }
  }

  /** 玩家死亡并倒计时复活 */
  killPlayer(i) {
    const p = this.players[i];
    if (p.dead) return;
    p.dead = true;
    p.hp = 0;
    p.deathCount++;
    p.respawnT = 0.75;
    p.vx = 0;
    p.vy = 0;
    p.state = 'dead';
    SK.Core.Audio.play('die');
    this.particles.burst(p.x + p.w / 2, p.y + p.h / 2, '#ff6b6b', 14, { speed: 180 });
  }

  /** 玩家抵达终点 */
  finishPlayer(i) {
    if (this.state !== 'playing') return;
    const p = this.players[i];
    p.bestTime = this.time;
    this.finishedIndex = i;
    this.state = 'win';
    SK.Core.Audio.play('win');
    this.particles.burst(p.x, p.y + 20, '#ffd166', 26, { speed: 260, up: 60 });

    if (this.playerCount === 1) {
      SK.App.saveParkour(this.level.id, Math.round(this.time * 100) / 100);
    }
    this.showResult(i);
  }

  /** 弹出结算面板 */
  showResult(winnerIndex) {
    const isSolo = this.playerCount === 1;
    const p = this.players[winnerIndex];

    if (isSolo) {
      const nextLevel = this.level.id < SK.PARKOUR_LEVEL_COUNT ? this.level.id + 1 : null;
      const actions = [];
      if (nextLevel) {
        actions.push({
          label: '下一关 →',
          action: () => SK.App.startParkour({ players: 1, level: nextLevel })
        });
      }
      actions.push({ label: '再跑一次', action: () => this.restart() });
      actions.push({ label: '返回主菜单', action: () => SK.App.toMenu() });

      SK.UI.Overlay.result({
        title: '通关！',
        desc: this.level.name + ' · 第 ' + this.level.id + ' 关',
        stats: [
          { k: '用时（秒）', v: SK.Util.fmtTime(this.time) },
          { k: '金币', v: String(p.coinCount + '/' + this.coins.length) },
          { k: '死亡次数', v: String(p.deathCount) }
        ],
        win: true,
        actions: actions
      });
      return;
    }

    // 双人竞速
    const other = this.players[1 - winnerIndex];
    SK.UI.Overlay.result({
      title: (winnerIndex === 0 ? '玩家 1' : '玩家 2') + ' 获胜！',
      desc: this.level.name + ' · 分屏竞速',
      stats: [
        { k: 'P1 用时', v: SK.Util.fmtTime(this.players[0].bestTime || this.time) },
        { k: 'P2 用时', v: this.players[1].bestTime ? SK.Util.fmtTime(this.players[1].bestTime) : '未完成' },
        { k: '金币差', v: String(p.coinCount - other.coinCount) }
      ],
      win: true,
      actions: [
        { label: '再来一局', action: () => this.restart() },
        { label: '返回主菜单', action: () => SK.App.toMenu() }
      ]
    });
  }

  /** 渲染整个画面（含分屏） */
  render(ctx) {
    ctx.clearRect(0, 0, SK.CONF.W, SK.CONF.H);

    for (let i = 0; i < this.views.length; i++) {
      const vp = this.views[i];
      const cam = this.cameras[i];

      // 天空
      SK.Core.R.gradient(ctx, vp.x, vp.y, vp.w, vp.h, '#1b2c40', '#080d14');

      SK.Core.R.begin(ctx, vp, cam);
      this.drawParallax(ctx, cam);
      this.drawWorld(ctx, i);
      SK.Core.R.end(ctx);

      this.drawHud(ctx, vp, i);
    }

    // 分屏分隔线
    if (this.views.length > 1) {
      ctx.fillStyle = 'rgba(130,190,255,0.35)';
      ctx.fillRect(SK.CONF.W / 2 - 1, 0, 2, SK.CONF.H);
    }
  }

  /** 远景视差山丘 */
  drawParallax(ctx, cam) {
    const px = cam.x * 0.32;
    const baseY = this.level.height - 60;
    ctx.fillStyle = '#14202c';
    for (let i = -1; i < 7; i++) {
      const bx = px + i * 430;
      ctx.beginPath();
      ctx.moveTo(bx, baseY);
      ctx.lineTo(bx + 215, baseY - 240 - (i % 2) * 60);
      ctx.lineTo(bx + 430, baseY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#101924';
    for (let i = -1; i < 10; i++) {
      const bx = px * 1.6 + i * 300;
      ctx.beginPath();
      ctx.moveTo(bx, baseY);
      ctx.lineTo(bx + 150, baseY - 130);
      ctx.lineTo(bx + 300, baseY);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** 绘制关卡内容 */
  drawWorld(ctx, viewerIndex) {
    // ---- 地面 ----
    for (let i = 0; i < this.groundRects.length; i++) {
      const g = this.groundRects[i];
      ctx.fillStyle = '#2c3a4b';
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.fillStyle = '#46586d';
      ctx.fillRect(g.x, g.y, g.w, 8);
      ctx.fillStyle = 'rgba(120,190,255,0.08)';
      for (let t = 0; t < g.w; t += 64) ctx.fillRect(g.x + t, g.y + 8, 2, g.h);
    }

    // ---- 平台 ----
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      if (p.active === false) continue;
      const ox = p.shake || 0;

      if (p.type === 'oneway') {
        ctx.fillStyle = 'rgba(120,180,230,0.55)';
        ctx.fillRect(p.x + ox, p.y, p.w, 5);
        ctx.fillStyle = 'rgba(120,180,230,0.18)';
        ctx.fillRect(p.x + ox, p.y + 5, p.w, 3);
        continue;
      }

      let color = '#4a5d75';
      let top = '#6b83a0';
      if (p.type === 'moving') { color = '#7a5238'; top = '#b07a4a'; }
      if (p.type === 'crumble') { color = '#6b4633'; top = '#9a6a4a'; }
      if (p.type === 'spring') { color = '#2f6b52'; top = '#4bd6a1'; }

      ctx.fillStyle = color;
      ctx.fillRect(p.x + ox, p.y, p.w, p.h);
      ctx.fillStyle = top;
      ctx.fillRect(p.x + ox, p.y, p.w, 4);

      // 类型标记
      if (p.type === 'moving') {
        ctx.fillStyle = 'rgba(255,200,120,0.6)';
        const mid = p.x + p.w / 2 + ox;
        ctx.fillRect(mid - 12, p.y + p.h / 2 - 2, 24, 4);
        ctx.fillRect(mid - 16, p.y + p.h / 2 - 6, 4, 12);
        ctx.fillRect(mid + 12, p.y + p.h / 2 - 6, 4, 12);
      } else if (p.type === 'spring') {
        ctx.strokeStyle = '#8ef5c8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          ctx.moveTo(p.x + 10 + k * 10, p.y - 6);
          ctx.lineTo(p.x + 16 + k * 10, p.y - 1);
        }
        ctx.stroke();
      } else if (p.type === 'crumble') {
        ctx.strokeStyle = 'rgba(255,180,120,0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x + ox + p.w * 0.3, p.y);
        ctx.lineTo(p.x + ox + p.w * 0.42, p.y + p.h * 0.6);
        ctx.lineTo(p.x + ox + p.w * 0.34, p.y + p.h);
        ctx.stroke();
      }
    }

    // ---- 尖刺 ----
    for (let i = 0; i < this.hazards.length; i++) {
      const hz = this.hazards[i];
      ctx.fillStyle = '#9aa7b6';
      for (let x = hz.x; x < hz.x + hz.w; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, hz.y + hz.h);
        ctx.lineTo(x + 8, hz.y);
        ctx.lineTo(x + 16, hz.y + hz.h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,90,90,0.25)';
      ctx.fillRect(hz.x, hz.y + hz.h - 2, hz.w, 3);
    }

    // ---- 金币 ----
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (c.taken[viewerIndex]) continue;
      const bob = Math.sin(this.time * 3 + c.phase) * 4;
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.arc(c.x - 2, c.y + bob - 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---- 道具 ----
    for (const pw of this.powerups) {
      if (pw.collected) continue;
      pw.draw(ctx);
    }

    // ---- 检查点 ----
    for (let i = 0; i < this.checkpoints.length; i++) {
      const cp = this.checkpoints[i];
      const on = cp.active[viewerIndex];
      ctx.strokeStyle = on ? '#4bd6a1' : 'rgba(150,170,190,0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cp.x, cp.y + 60);
      ctx.lineTo(cp.x, cp.y - 10);
      ctx.stroke();
      ctx.fillStyle = on ? 'rgba(75,214,161,0.85)' : 'rgba(150,170,190,0.5)';
      ctx.beginPath();
      ctx.moveTo(cp.x, cp.y - 10);
      ctx.lineTo(cp.x + 24, cp.y - 2);
      ctx.lineTo(cp.x, cp.y + 8);
      ctx.closePath();
      ctx.fill();
    }

    // ---- 终点旗 ----
    const gx = this.level.goal.x;
    const gy = this.level.goal.y;
    ctx.strokeStyle = '#e6eef8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy - 120);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    const wave = Math.sin(this.time * 4) * 5;
    ctx.moveTo(gx, gy - 120);
    ctx.lineTo(gx + 52 + wave, gy - 100);
    ctx.lineTo(gx, gy - 78);
    ctx.closePath();
    ctx.fill();
    SK.Core.R.text(ctx, '终点', gx + 2, gy - 132, { size: 12, color: '#ffd166' });

    // ---- 玩家 ----
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.dead) {
        continue;
      }
      p.draw(ctx, {
        showName: this.playerCount > 1,
        nameColor: p.color,
        bodyColor: i === viewerIndex ? '#f2f6fb' : 'rgba(220,232,245,0.55)'
      });
    }

    this.particles.render(ctx);
  }

  /** 每个视口的 HUD */
  drawHud(ctx, vp, i) {
    const p = this.players[i];
    const other = this.players[1 - i];

    SK.UI.HUD.card(ctx, {
      x: vp.x + 14,
      y: vp.y + 14,
      w: 236,
      name: p.name + ' · ' + this.level.name,
      color: p.color,
      hp: p.hp,
      maxHp: p.maxHp,
      badge: '第 ' + this.level.id + ' 关',
      rows: [
        { text: '金币 ' + p.coinCount + '/' + this.coins.length },
        { text: '死亡 ' + p.deathCount }
      ]
    });

    // 计时
    SK.Core.R.text(ctx, SK.Util.fmtTime(this.time) + 's', vp.x + vp.w / 2, vp.y + 34, {
      size: 26, align: 'center', color: '#e9eef5', weight: 800
    });

    // 对手进度
    if (this.playerCount > 1 && other) {
      const pct = Math.min(1, (other.x + other.w / 2) / this.level.goal.x);
      SK.Core.R.text(ctx, 'P' + (2 - i) + ' 进度 ' + Math.round(pct * 100) + '%',
        vp.x + vp.w - 16, vp.y + 30, {
          size: 13, align: 'right', color: other.color, weight: 700
        });
    }

    // 进度条
    SK.UI.HUD.progress(ctx, {
      x: vp.x + 16,
      y: vp.y + vp.h - 28,
      w: vp.w - 32,
      pct: Math.min(1, (p.x + p.w / 2) / this.level.goal.x),
      color: p.color,
      label: '通往终点'
    });

    if (!p.dead && p.respawnT <= 0) {
      SK.UI.HUD.hint(ctx, vp, 'W/↑ 或 空格 跳跃 · 目标：抵达右侧终点旗', vp.y + vp.h - 40);
    }
  }
};
