/**
 * shooter.js —— 枪战模式：平台对射、武器拾取、PVP / 合作 / 单人
 */
window.SK = window.SK || {};
SK.Modes = SK.Modes || {};

SK.Modes.Shooter = class {
  /**
   * @param {object} opt {players:1|2, mapId:string, style:'pvp'|'coop'|'solo'}
   */
  constructor(opt) {
    this.opt = opt || { players: 1, mapId: 'warehouse', style: 'solo' };
  }

  /** 初始化地图、玩家与 AI */
  enter() {
    // 优先使用数字 level（程序化地图），否则用 mapId 字符串
    const mapId = this.opt.level != null ? this.opt.level : (this.opt.mapId || 'warehouse');
    this.map = SK.getShooterMap(mapId);
    this.style = this.opt.style;
    this.playerCount = this.opt.players === 2 ? 2 : 1;
    this.state = 'playing';
    this.time = 0;
    this.killTarget = 5;
    this.wave = 0;
    this.waveTimer = 0;
    this.maxWave = 5;
    this.particles = new SK.Entities.ParticleSystem();
    this.bullets = [];
    this.grenades = [];
    this.bounds = { w: this.map.width, h: this.map.height };

    // 碰撞体
    this.solids = this.map.ground.concat(this.map.platforms, this.map.boxes || []);

    // 武器补给箱
    this.crates = this.map.crates.map((c) => ({
      x: c.x, y: c.y, weapon: c.weapon, respawnT: 0, phase: Math.random() * Math.PI * 2
    }));

    // 玩家
    this.players = [];
    this.bots = [];
    this.views = SK.Core.R.viewports(this.playerCount);
    this.cameras = [];

    const humanCount = this.playerCount;
    for (let i = 0; i < humanCount; i++) {
      const p = new SK.Entities.Player({
        id: i + 1,
        team: this.style === 'pvp' ? ('p' + (i + 1)) : 'red',
        color: this.style === 'pvp' ? SK.COLORS[i === 0 ? 'p1' : 'p2'] : SK.COLORS[i === 0 ? 'p1' : 'p2'],
        name: '玩家 ' + (i + 1)
      });
      p.weaponKey = 'pistol';
      p.fireCd = 0;
      p.kills = 0;
      p.deaths = 0;
      p.spawnIndex = this.style === 'pvp' ? i : 0;
      this.spawnHuman(p, i);
      this.players.push(p);

      const cam = new SK.Core.Camera(this.views[i].w, this.views[i].h);
      cam.snapTo(p, this.bounds);
      this.cameras.push(cam);
    }

    // 敌人阵营初始化
    this.enemyTeam = this.style === 'pvp' ? null : 'blue';
    if (this.style === 'solo') this.spawnBots(2);
    if (this.style === 'coop') this.startWave(0);
    this.scoreText = '';
  }

  /** 把玩家放到出生点（合作模式下两人错开） */
  spawnHuman(p, i) {
    const sp = this.map.spawns[p.spawnIndex] || this.map.spawns[0];
    const offset = (this.style !== 'pvp' && i > 0) ? 46 : 0;
    p.reset(sp.x + offset, sp.y);
    p.invuln = 1.0;
    p.face = p.spawnIndex === 0 ? 1 : -1;
  }

  /** 批量生成 AI 敌人 */
  spawnBots(count) {
    for (let i = 0; i < count; i++) {
      this.spawnBot();
    }
  }

  /** 生成一个 AI 敌人 */
  spawnBot() {
    const sp = this.map.spawns[1] || this.map.spawns[0];
    const x = SK.Util.clamp(sp.x + SK.Util.rand(-160, 60), 60, this.map.width - 80);
    const botPlayer = new SK.Entities.Player({
      id: 0,
      team: 'blue',
      color: SK.COLORS.ai,
      name: 'AI',
      isBot: true,
      x: x,
      y: sp.y
    });
    botPlayer.weaponKey = SK.Util.pick(['smg', 'smg', 'shotgun', 'sniper']);
    botPlayer.fireCd = 0;
    botPlayer.kills = 0;
    botPlayer.deaths = 0;
    const ctrl = new SK.Entities.ShooterBot(botPlayer, {
      weapon: botPlayer.weaponKey,
      skill: 1.0 + this.wave * 0.06
    });
    this.bots.push({ p: botPlayer, ai: ctrl, respawnT: 0, waveAlive: true });
    this.players.push(botPlayer);
  }

  /** 开始一波 AI（合作模式） */
  startWave(index) {
    this.wave = index + 1;
    const count = 1 + this.wave;   // 第 1 波 2 个，第 5 波 6 个
    // 清空上一波残留
    this.bots = this.bots.filter((b) => b.p.team !== 'blue');
    this.players = this.players.filter((p) => p.team !== 'blue');
    this.spawnBots(count);
    this.waveTimer = 0;
  }

  /** 重开本局 */
  restart() {
    SK.App.startShooter(this.opt);
  }

  /** 每帧更新 */
  update(dt) {
    if (SK.Core.Input.pausePressed()) {
      SK.UI.Overlay.pause({ onRestart: () => this.restart() });
      return;
    }
    if (this.state === 'over') return;

    this.time += dt;
    this.particles.update(dt);
    this.updateCrates(dt);

    // ---- 人类玩家 ----
    for (let i = 0; i < this.playerCount; i++) {
      const p = this.players[i];
      if (p.dead) {
        p.respawnT -= dt;
        if (p.respawnT <= 0) this.respawnHuman(p, i);
        continue;
      }
      p.aiming = p.input.action || p.shootFlash > 0;
      p.update(dt, this.solids, { speed: 200, jumpOnAction: false, dash: true });
      this.updateAim(p);
      p.fireCd -= dt;
      if (p.input.action && p.fireCd <= 0) this.fireHuman(p);
    }

    // ---- AI ----
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (b.p.dead) {
        b.respawnT -= dt;
        if (this.style === 'solo' && b.respawnT <= 0) {
          const sp = this.map.spawns[1] || this.map.spawns[0];
          b.p.reset(SK.Util.rand(60, this.map.width - 80), sp.y);
          b.p.invuln = 1;
        }
        continue;
      }
      b.ai.think(dt, {
        players: this.players,
        solids: this.solids,
        map: this.map,
        shoot: (bot, foe) => this.fireBot(bot, foe)
      });
      b.p.update(dt, this.solids, { speed: 172, jumpOnAction: false, dash: false });
      b.p.fireCd = 0;
    }

    // ---- 掉出地图底部：直接判死，交给复活流程 ----
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.dead || p.y <= this.map.height + 120) continue;
      p.hp = 0;
      p.dead = true;
      p.state = 'dead';
      p.deaths++;
      if (p.isBot) {
        for (let k = 0; k < this.bots.length; k++) {
          if (this.bots[k].p === p) this.bots[k].respawnT = 2.0;
        }
      } else {
        p.respawnT = SK.CONF.SHOOTER_RESPAWN;
      }
      SK.Core.Audio.play('die');
    }

    // ---- 子弹 ----
    this.updateBullets(dt);
    this.updateGrenades(dt);

    // ---- 复活与胜负 ----
    this.updateDeaths();
    this.updateMatch(dt);

    // ---- 相机 ----
    for (let i = 0; i < this.cameras.length; i++) {
      const p = this.players[i];
      this.cameras[i].follow(p.dead ? { x: p.x, y: p.y, w: p.w, h: p.h, face: p.face } : p, this.bounds, dt);
      this.cameras[i].update(dt);
    }
  }

  /** 根据上下键计算瞄准角度 */
  updateAim(p) {
    let v = 0;
    if (p.input.up) v = 1;
    else if (p.input.down) v = -1;
    p.aim = p.face > 0 ? -v * 0.6 : Math.PI + v * 0.6;
    p.aiming = p.input.action || p.shootFlash > 0;
  }

  /** 人类开火 */
  fireHuman(p) {
    const w = SK.WEAPONS[p.weaponKey];
    p.fireCd = w.cooldown;
    p.shootFlash = 0.12;
    this.fireWeapon(p, p.weaponKey, p.aim, p.team);
    if (p.weaponKey === 'shotgun') SK.Core.Audio.play('shotgun');
    else if (p.weaponKey === 'sniper') SK.Core.Audio.play('sniper');
    else SK.Core.Audio.play('shoot');
    this.cameras[Math.min(this.cameras.length - 1, p.id - 1)].shake(w.recoil, 0.16);
  }

  /**
   * AI 开火
   * @param {object} ctrl AI 控制器或其持有的 Player（两种调用方式都兼容）
   * @param {object} foe 目标玩家
   */
  fireBot(ctrl, foe) {
    const bot = ctrl.p || ctrl;                 // 控制器传入时取其角色
    const key = bot.weaponKey || ctrl.weapon || 'smg';
    const w = SK.WEAPONS[key] || SK.WEAPONS.smg;
    const dx = (foe.x + foe.w / 2) - (bot.x + bot.w / 2);
    const dy = (foe.y + foe.h * 0.4) - (bot.y + bot.h * 0.4);
    // 瞄准误差：AI 不再弹无虚发，给玩家跳上高台拿枪的机会
    const skill = (ctrl && ctrl.skill) || 1;
    const aim = Math.atan2(dy, dx) + SK.Util.rand(-1, 1) * (0.075 / skill);
    bot.aim = aim;
    bot.face = dx >= 0 ? 1 : -1;
    bot.shootFlash = 0.12;
    this.fireWeapon(bot, key, aim, bot.team);
    SK.Core.Audio.play('shoot');
  }

  /** 生成子弹（或手雷） */
  fireWeapon(owner, weaponKey, aim, team) {
    const w = SK.WEAPONS[weaponKey];
    const baseX = owner.x + owner.w / 2 + Math.cos(aim) * 20;
    const baseY = owner.y + owner.h * 0.42 + Math.sin(aim) * 20;

    // 手雷：投掷物
    if (w.throwable) {
      this.grenades = this.grenades || [];
      this.grenades.push(new SK.Entities.Grenade({
        x: baseX, y: baseY,
        vx: Math.cos(aim) * 520,
        vy: Math.sin(aim) * 520 - 120,
        owner: owner
      }));
      return;
    }

    const spreadRad = SK.Util.rad(w.spread);

    for (let i = 0; i < w.pellets; i++) {
      const a = aim + SK.Util.rand(-spreadRad, spreadRad);
      const speed = w.speed * SK.Util.rand(0.94, 1.06);
      this.bullets.push(new SK.Entities.Bullet({
        x: baseX,
        y: baseY,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        damage: w.damage,
        owner: owner,
        team: team,
        color: w.color,
        life: w.life,
        radius: weaponKey === 'sniper' ? 3.6 : 3,
        explosive: !!w.explosive,
        explosionRadius: w.explosionRadius || 0
      }));
    }
    this.particles.burst(baseX, baseY, w.color, 4, { speed: 90, life: 0.2 });
  }

  /** 子弹推进与命中检测 */
  updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.update(dt);

      // 撞地形
      let hitSolid = false;
      for (let s = 0; s < this.solids.length; s++) {
        const solid = this.solids[s];
        if (SK.Core.Physics.segRect(b.prevX, b.prevY, b.x, b.y, solid)) {
          hitSolid = true;
          break;
        }
      }
      if (hitSolid) {
        this.particles.burst(b.x, b.y, b.color, 5, { speed: 100, life: 0.25 });
        if (b.explosive) this.explode(b.x, b.y, b.explosionRadius, b.damage, b.owner, b.team);
        this.bullets.splice(i, 1);
        continue;
      }

      // 撞玩家
      let hitPlayer = null;
      for (let j = 0; j < this.players.length; j++) {
        const target = this.players[j];
        if (!target || target.dead) continue;
        if (b.owner === target) continue;
        if (target.team === b.team) continue;
        if (SK.Core.Physics.segRect(b.prevX, b.prevY, b.x, b.y, target)) {
          hitPlayer = target;
          break;
        }
      }

      if (hitPlayer) {
        const dir = SK.Util.sign(b.vx) || 1;
        if (b.explosive) {
          this.explode(b.x, b.y, b.explosionRadius, b.damage, b.owner, b.team);
        } else {
          hitPlayer.takeDamage(b.damage, dir, { invuln: 0.15, knock: 90 });
          this.particles.burst(b.x, b.y, '#ff9c6b', 8, { speed: 130 });
          if (hitPlayer.dead && b.owner) {
            b.owner.kills++;
            hitPlayer.deaths++;
            if (hitPlayer.isBot) hitPlayer.respawnT = 2.0;
            else hitPlayer.respawnT = SK.CONF.SHOOTER_RESPAWN;
            SK.UI.toast((b.owner.isBot ? 'AI' : b.owner.name) + ' 击倒 ' + (hitPlayer.isBot ? 'AI' : hitPlayer.name));
          }
        }
        this.bullets.splice(i, 1);
        continue;
      }

      if (b.dead || b.x < -100 || b.x > this.map.width + 100 || b.y < -200 || b.y > this.map.height + 200) {
        if (b.explosive && b.dead) this.explode(b.x, b.y, b.explosionRadius, b.damage, b.owner, b.team);
        this.bullets.splice(i, 1);
      }
    }
  }

  /** 爆炸：范围内对敌方造成伤害 */
  explode(x, y, radius, damage, owner, team) {
    this.particles.burst(x, y, '#ffae42', 24, { speed: 260, life: 0.5 });
    SK.Core.Audio.play('break');
    for (const cam of this.cameras) cam.shake(10, 0.25);
    for (const target of this.players) {
      if (!target || target.dead) continue;
      if (target === owner) continue;
      if (target.team === team) continue;
      const d = SK.Util.dist(x, y, target.x + target.w / 2, target.y + target.h / 2);
      if (d < radius) {
        const falloff = 1 - d / radius;
        const dmg = Math.max(8, Math.round(damage * falloff));
        target.takeDamage(dmg, target.x > x ? 1 : -1, { invuln: 0.2, knock: 140 * falloff });
        if (target.dead && owner) {
          owner.kills++;
          target.deaths++;
          target.respawnT = target.isBot ? 2.0 : SK.CONF.SHOOTER_RESPAWN;
        }
      }
    }
  }

  /** 手雷推进与爆炸 */
  updateGrenades(dt) {
    if (!this.grenades) return;
    const groundY = this.map.groundY != null ? this.map.groundY : (this.map.height - 40);
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.update(dt, null, groundY);
      if (g.exploded) {
        this.explode(g.x, g.y, g.explosionR, 60, g.owner, g.owner ? g.owner.team : 'p1');
        this.grenades.splice(i, 1);
      }
    }
  }

  /** 绘制手雷 */
  drawGrenades(ctx) {
    if (!this.grenades) return;
    for (const g of this.grenades) g.draw(ctx);
  }

  /** 人类复活 */
  respawnHuman(p, i) {
    this.spawnHuman(p, i);
    p.weaponKey = 'pistol';
    p.fireCd = 0;
  }

  /** 统计死亡人数（用于合作失败判定） */
  updateDeaths() {
    if (this.state !== 'playing') return;
    if (this.style === 'coop') {
      let deadCount = 0;
      for (let i = 0; i < this.playerCount; i++) if (this.players[i].dead) deadCount++;
      if (deadCount >= this.playerCount) this.finish(false, '全队倒地');
    }
  }

  /** 检查胜负条件 */
  updateMatch(dt) {
    if (this.state !== 'playing') return;

    if (this.style === 'pvp') {
      for (let i = 0; i < this.playerCount; i++) {
        if (this.players[i].kills >= this.killTarget) {
          this.finish(true, '率先达到 ' + this.killTarget + ' 杀', i);
          return;
        }
      }
    } else if (this.style === 'solo') {
      const p = this.players[0];
      if (p.kills >= this.killTarget) {
        this.finish(true, '完成 ' + this.killTarget + ' 次击倒');
        return;
      }
      if (p.deaths >= this.killTarget) {
        this.finish(false, '被击倒 ' + this.killTarget + ' 次');
        return;
      }
    } else if (this.style === 'coop') {
      // 波次推进
      const alive = this.players.filter((p) => p.team === 'blue' && !p.dead);
      if (alive.length === 0) {
        if (this.wave >= this.maxWave) {
          this.finish(true, '守住了全部 ' + this.maxWave + ' 波进攻');
          return;
        }
        this.waveTimer += dt;
        if (this.waveTimer > 1.6) this.startWave(this.wave);
      }
    }
  }

  /** 结束对局 */
  finish(win, reason, winnerIndex) {
    if (this.state === 'over') return;
    this.state = 'over';
    SK.Core.Audio.play(win ? 'win' : 'lose');

    const stats = [];
    for (let i = 0; i < this.playerCount; i++) {
      const p = this.players[i];
      stats.push({ k: 'P' + (i + 1) + ' 击杀', v: String(p.kills) });
      stats.push({ k: 'P' + (i + 1) + ' 阵亡', v: String(p.deaths) });
    }
    if (this.style === 'coop') {
      stats.push({ k: '波次', v: this.wave + '/' + this.maxWave });
    }

    let title;
    if (this.style === 'pvp') {
      title = '玩家 ' + ((winnerIndex == null ? 0 : winnerIndex) + 1) + ' 获胜！';
    } else {
      title = win ? '挑战成功！' : '挑战失败';
    }

    SK.UI.Overlay.result({
      title: title,
      desc: reason,
      stats: stats,
      win: win,
      actions: [
        { label: '再来一局', action: () => this.restart() },
        { label: '返回主菜单', action: () => SK.App.toMenu() }
      ]
    });
  }

  /** 更新武器补给箱与拾取 */
  updateCrates(dt) {
    for (let i = 0; i < this.crates.length; i++) {
      const c = this.crates[i];
      if (c.respawnT > 0) {
        c.respawnT -= dt;
        continue;
      }
      for (let j = 0; j < this.players.length; j++) {
        const p = this.players[j];
        if (p.dead) continue;
        if (SK.Util.dist(p.x + p.w / 2, p.y + p.h / 2, c.x, c.y) < 34) {
          const old = p.weaponKey;
          p.weaponKey = c.weapon;
          c.respawnT = 8;
          SK.Core.Audio.play('buy');
          if (!p.isBot) {
            SK.UI.toast('拾取 ' + SK.WEAPONS[c.weapon].name + (old === c.weapon ? '（已装备）' : ''));
          }
          break;
        }
      }
    }
  }

  /** 渲染 */
  render(ctx) {
    ctx.clearRect(0, 0, SK.CONF.W, SK.CONF.H);

    for (let i = 0; i < this.views.length; i++) {
      const vp = this.views[i];
      const cam = this.cameras[i];

      SK.Core.R.gradient(ctx, vp.x, vp.y, vp.w, vp.h, this.map.theme.sky1, this.map.theme.sky2);

      SK.Core.R.begin(ctx, vp, cam);
      this.drawParallax(ctx, cam);

      // 地面
      for (let g = 0; g < this.map.ground.length; g++) {
        const gr = this.map.ground[g];
        ctx.fillStyle = this.map.theme.solid;
        ctx.fillRect(gr.x, gr.y, gr.w, gr.h);
        ctx.fillStyle = this.map.theme.top;
        ctx.fillRect(gr.x, gr.y, gr.w, 8);
      }

      // 平台与掩体
      const others = this.map.platforms.concat(this.map.boxes || []);
      for (let s = 0; s < others.length; s++) {
        const o = others[s];
        ctx.fillStyle = this.map.theme.solid;
        ctx.fillRect(o.x, o.y, o.w, o.h);
        ctx.fillStyle = this.map.theme.top;
        ctx.fillRect(o.x, o.y, o.w, 4);
      }

      // 补给箱
      for (let c = 0; c < this.crates.length; c++) {
        const crate = this.crates[c];
        if (crate.respawnT > 0) continue;
        const bob = Math.sin(this.time * 2.5 + crate.phase) * 3;
        SK.Core.R.diamond(ctx, crate.x, crate.y + bob, 9, SK.WEAPONS[crate.weapon].color);
        SK.Core.R.text(ctx, SK.WEAPONS[crate.weapon].name, crate.x, crate.y + 24, {
          size: 10, align: 'center', color: 'rgba(220,235,250,0.8)'
        });
      }

      // 玩家
      for (let j = 0; j < this.players.length; j++) {
        const p = this.players[j];
        if (p.dead) continue;
        p.draw(ctx, {
          showName: true,
          nameColor: p.color,
          bodyColor: j === i ? '#f2f6fb' : 'rgba(225,235,245,0.8)'
        });
        // 血条
        SK.Core.R.bar(ctx, p.x - 6, p.y - 14, p.w + 12, 4, p.hp / p.maxHp,
          p.team === 'blue' ? SK.COLORS.ai : p.color, { r: 2 });
      }

      // 子弹
      for (let b = 0; b < this.bullets.length; b++) this.bullets[b].render(ctx);
      // 手雷
      this.drawGrenades(ctx);

      this.particles.render(ctx);
      SK.Core.R.end(ctx);

      this.drawHud(ctx, vp, i);
    }

    if (this.views.length > 1) {
      ctx.fillStyle = 'rgba(130,190,255,0.35)';
      ctx.fillRect(SK.CONF.W / 2 - 1, 0, 2, SK.CONF.H);
    }
  }

  /** 远景装饰 */
  drawParallax(ctx, cam) {
    const baseY = this.map.ground[0] ? this.map.ground[0].y : 620;
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (let i = -1; i < 8; i++) {
      const bx = cam.x * 0.25 + i * 380;
      ctx.fillRect(bx, baseY - 260, 180, 260);
      ctx.fillRect(bx + 40, baseY - 330, 100, 70);
    }
  }

  /** HUD */
  drawHud(ctx, vp, i) {
    const p = this.players[i];
    const weapon = SK.WEAPONS[p.weaponKey];

    SK.UI.HUD.card(ctx, {
      x: vp.x + 14,
      y: vp.y + 14,
      w: 250,
      name: p.name,
      color: p.color,
      hp: p.hp,
      maxHp: p.maxHp,
      badge: weapon.name,
      rows: [
        { text: '击杀 ' + p.kills },
        { text: '阵亡 ' + p.deaths }
      ]
    });

    if (this.style === 'pvp') {
      const other = this.players[1 - i];
      SK.UI.HUD.banner(ctx, {
        vp: vp,
        text: 'P1 ' + (i === 0 ? p.kills : other.kills) + ' : ' + (i === 0 ? other.kills : p.kills) + ' P2',
        sub: '先到 ' + this.killTarget + ' 杀获胜',
        color: '#e9eef5'
      });
    } else if (this.style === 'coop') {
      SK.UI.HUD.banner(ctx, {
        vp: vp,
        text: '第 ' + this.wave + ' / ' + this.maxWave + ' 波',
        sub: '剩余敌人 ' + this.players.filter((q) => q.team === 'blue' && !q.dead).length,
        color: SK.COLORS.gold
      });
    } else {
      SK.UI.HUD.banner(ctx, {
        vp: vp,
        text: p.kills + ' / ' + this.killTarget + ' 击杀',
        sub: '被击倒 ' + p.deaths + ' / ' + this.killTarget,
        color: SK.COLORS.gold
      });
    }

    if (p.dead) {
      SK.Core.R.text(ctx, '复活中… ' + Math.max(0, p.respawnT).toFixed(1) + 's',
        vp.x + vp.w / 2, vp.y + vp.h / 2, {
          size: 24, align: 'center', color: SK.COLORS.danger, weight: 800
        });
    } else {
      SK.UI.HUD.hint(ctx, vp, 'A/D 移动 · S 下蹲 · W 跳跃并抬枪 · 空格/回车 射击 · Shift 冲刺', vp.y + vp.h - 18);
    }
  }
};
