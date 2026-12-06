/**
 * bedwars.js —— 完整的类起床战争模式：
 * 岛屿 / 床 / 资源生成器 / 挖矿 / 建造 / 商店 / 种田 / 复活 / AI 队伍
 */
window.SK = window.SK || {};
SK.Modes = SK.Modes || {};

SK.Modes.Bedwars = class {
   /**
   * @param {object} opt {players:1|2, style:'pvp'|'coop'|'solo'}
   */
  constructor(opt) {
    this.opt = opt || { players: 1, style: 'solo' };
  }

  /** 初始化整局游戏 */
  enter() {
    this.map = SK.buildBedwarsMap(this.opt.level || 1);
    this.grid = this.map.grid;
    this.teams = this.map.teams;
    this.cols = this.map.cols;
    this.rows = this.map.rows;
    this.T = this.map.tile;
    this.colors = SK.BW_ITEM_COLOR;

    this.state = 'playing';
    this.time = 0;
    this.playerCount = this.opt.players === 2 ? 2 : 1;
    this.style = this.opt.style || 'solo';
    this.particles = new SK.Entities.ParticleSystem();
    this.bullets = [];
    this.drops = [];
    this.tnts = [];
    this.players = [];
    this.bots = [];
    this.cameras = [];
    this.views = SK.Core.R.viewports(this.playerCount);

    // 队伍设施索引
    this.fac = {};
    this.map.facilities.forEach((f) => { this.fac[f.id] = f; });

    // 重置队伍状态
    this.teams.forEach((t) => {
      t.bed.alive = true;
      t.eliminated = false;
      t.members = [];
      t.gens.forEach((g) => { g.timer = 0; });
      t.soil.forEach((s) => { s.stage = 0; s.timer = 0; });
    });
    // 恢复被挖掘过的格子
    this.teams.forEach((t) => {
      t.bed.tiles.forEach((b) => { this.grid[b.ty][b.tx] = SK.TILE.BED; });
      this.grid[t.shop.ty][t.shop.tx] = SK.TILE.SHOP;
      t.soil.forEach((s) => { this.grid[s.ty][s.tx] = SK.TILE.SOIL; });
    });

    // ---- 人类玩家 ----
    for (let i = 0; i < this.playerCount; i++) {
      const teamId = (this.style === 'pvp') ? (i === 0 ? 'red' : 'blue') : 'red';
      const team = this.getTeam(teamId);
      const p = new SK.Entities.Player({
        id: i + 1,
        team: teamId,
        color: SK.COLORS[i === 0 ? 'p1' : 'p2'],
        name: '玩家 ' + (i + 1)
      });
      p.teamId = teamId;
      p.inv = this.newInventory();
      p.selected = 'sword';
      p.storeOpen = false;
      p.storeIndex = 0;
      p.attackCd = 0;
      p.mineT = 0;
      p.mineKey = '';
      p.mineProgress = 0;
      p.kills = 0;
      p.respawnT = 0;
      p.eliminated = false;
      p._deathHandled = false;
      // 职业：应用被动属性与终极技能状态
      const clsKey = (this.opt.cls && SK.CLASSES[this.opt.cls]) ? this.opt.cls : 'warrior';
      p.cls = SK.CLASSES[clsKey];
      p.ultCd = 0;
      p.ultT = 0;
      p._ultHeld = false;
      const x = team.spawn.x + i * 34;
      p.reset(x, team.spawn.y);
      team.members.push(p);
      this.players.push(p);

      const cam = new SK.Core.Camera(this.views[i].w, this.views[i].h);
      cam.snapTo(p, { w: this.map.width, h: this.map.height });
      this.cameras.push(cam);
    }

    // ---- AI 队伍 ----
    if (this.style !== 'pvp') this.spawnBots(2);

    // AI 世界接口
    this.api = {
      teamSpawnX: (id) => this.fac[id].spawnX,
      enemyTeam: (id) => this.teams.find((t) => t.id !== id),
      bedX: (id) => this.fac[id].bedX,
      bedY: (id) => this.fac[id].bedY,
      shopX: (id) => this.fac[id].shopX,
      nearestEnemyPlayer: (p) => this.nearestEnemyPlayer(p),
      gapAhead: (p, dir) => this.gapAhead(p, dir),
      buy: (p, id) => this.buy(p, id),
      canAfford: (p, id) => this.canAffordItem(p, id),
      needsItem: (p, id) => this.needsItem(p, id),
      nearestDrop: (p) => this.nearestDrop(p),
      useBread: (p) => this.useBread(p)
    };
  }

  /**
   * 找到玩家附近最近的掉落资源（用于 AI 采集）
   * @param {object} p 玩家
   * @returns {object|null} 掉落物
   */
  nearestDrop(p) {
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    let best = null;
    let bestD = 420;              // 只考虑基地附近，避免 AI 乱跑
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      const dist = Math.abs(d.x - cx) + Math.abs(d.y - cy) * 0.6;
      if (dist < bestD) { bestD = dist; best = d; }
    }
    return best;
  }

  /** 初始化背包 */
  newInventory() {
    return {
      iron: 0, gold: 0, diamond: 0, emerald: 0,
      blocks: { wool: 0, stone: 0 },
      wheat: 0, bread: 0, tnt: 0, pearl: 0,
      pickaxe: 'none', sword: 'fist', bow: false, arrows: 0, armor: 'none'
    };
  }

  /** 取队伍对象 */
  getTeam(id) {
    return this.teams.find((t) => t.id === id);
  }

  /** 生成 AI 敌人 */
  spawnBots(count) {
    const team = this.getTeam('blue');
    for (let i = 0; i < count; i++) {
      const p = new SK.Entities.Player({
        id: 0, team: 'blue', color: SK.COLORS.ai, name: 'AI 蓝队', isBot: true
      });
      p.teamId = 'blue';
      p.inv = this.newInventory();
      p.selected = 'sword';
      p.storeOpen = false;
      p.storeIndex = 0;
      p.attackCd = 0;
      p.mineT = 0;
      p.mineKey = '';
      p.mineProgress = 0;
      p.kills = 0;
      p.respawnT = 0;
      p.eliminated = false;
      p._deathHandled = false;
      p.reset(team.spawn.x + SK.Util.rand(-50, 50), team.spawn.y);
      const ai = new SK.Entities.BwBot(p, { team: 'blue' });
      this.bots.push({ p: p, ai: ai });
      team.members.push(p);
      this.players.push(p);
    }
  }

  /** 重开一局 */
  restart() {
    SK.App.startBedwars(this.opt);
  }

  /* ================= 更新 ================= */

  /** 每帧更新 */
  update(dt) {
    if (SK.Core.Input.pausePressed()) {
      SK.UI.Overlay.pause({ onRestart: () => this.restart() });
      return;
    }
    if (this.state === 'over') return;

    this.time += dt;
    this.particles.update(dt);
    this.updateGenerators(dt);
    this.updateFarms(dt);
    this.updateDrops(dt);
    this.updateTnts(dt);

    // AI 决策（先于移动）
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.p.dead) b.ai.think(dt, this.api);
    }

    // 玩家更新
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];

      if (p.dead) {
        this.updateRespawn(p, dt);
        continue;
      }

      if (p.storeOpen) {
        this.handleStore(p);
        continue;
      }

      const spd = 185 * ((p.cls && p.cls.speedMul) || 1);
      p.update(dt, this.solidsNear(p), { speed: spd, jumpOnAction: false, dash: false });
      p.aiming = false;

      this.handleSwitch(p);
      this.handleInteract(p);
      this.actionTick(p, dt);
      this.updateUlt(p, dt);

      // 掉出世界
      if (p.y > this.map.height + 80) {
        this.handleDeath(p);
        p.y = this.map.height + 80;
      }
    }

    this.updateBullets(dt);
    this.updateTeams();
    this.updateMatch();

    // 相机
    for (let i = 0; i < this.cameras.length; i++) {
      const p = this.players[i];
      this.cameras[i].follow(p, { w: this.map.width, h: this.map.height }, dt);
      this.cameras[i].update(dt);
    }
  }

  /** 收集玩家周围的方块碰撞体（3×5 格范围） */
  solidsNear(p) {
    const T = this.T;
    const arr = [];
    const tx0 = Math.max(0, Math.floor(p.x / T) - 1);
    const tx1 = Math.min(this.cols - 1, Math.floor((p.x + p.w) / T) + 1);
    const ty0 = Math.max(0, Math.floor(p.y / T) - 1);
    const ty1 = Math.min(this.rows - 1, Math.floor((p.y + p.h) / T) + 1);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = this.grid[ty][tx];
        if (t === 0) continue;
        const def = SK.BW_BLOCK[t];
        if (def && def.solid) arr.push({ x: tx * T, y: ty * T, w: T, h: T });
      }
    }
    return arr;
  }

  /** 资源生成器计时 */
  updateGenerators(dt) {
    for (let i = 0; i < this.map.gens.length; i++) {
      const g = this.map.gens[i];
      g.timer += dt;
      if (g.timer >= g.interval) {
        g.timer -= g.interval;
        this.spawnDrop(g.type, g.x, g.y - 18);
      }
    }
  }

  /** 农田生长 */
  updateFarms(dt) {
    for (let i = 0; i < this.teams.length; i++) {
      const t = this.teams[i];
      for (let j = 0; j < t.soil.length; j++) {
        const s = t.soil[j];
        if (s.stage > 0 && s.stage < 3) {
          s.timer += dt;
          if (s.timer >= 2.6) {
            s.timer = 0;
            s.stage++;
          }
        }
      }
    }
  }

  /** 生成掉落资源 */
  spawnDrop(type, x, y) {
    if (this.drops.length >= 90) this.drops.shift();   // 防止掉落物无限堆积
    this.drops.push({
      type: type,
      x: x,
      y: SK.Util.clamp(y, 0, this.map.groundY - 12),
      bob: Math.random() * Math.PI * 2
    });
  }

  /** 掉落物自动拾取 */
  updateDrops(dt) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.bob += dt * 2.2;
      for (let j = 0; j < this.players.length; j++) {
        const p = this.players[j];
        if (p.dead) continue;
        if (SK.Util.dist(p.x + p.w / 2, p.y + p.h / 2, d.x, d.y) < 46) {
          this.addResource(p, d.type, 1);
          this.drops.splice(i, 1);
          SK.Core.Audio.play('coin');
          if (!p.isBot) this.particles.burst(d.x, d.y, this.colors[d.type] || '#ffd166', 6, { speed: 90 });
          break;
        }
      }
    }
  }

  /** 资源入库 */
  addResource(p, type, amount) {
    if (type === 'stone') p.inv.blocks.stone += amount;
    else if (type === 'wheat') p.inv.wheat += amount;
    else if (p.inv[type] != null) p.inv[type] += amount;
  }

  /** TNT 计时与爆炸 */
  updateTnts(dt) {
    for (let i = this.tnts.length - 1; i >= 0; i--) {
      const t = this.tnts[i];
      t.timer -= dt;
      if (t.timer <= 0) {
        this.explode(t.x, t.y);
        this.tnts.splice(i, 1);
      }
    }
  }

  /** TNT 爆炸：破坏 3×3 方块并伤害附近玩家 */
  explode(x, y) {
    const T = this.T;
    const cx = Math.floor(x / T);
    const cy = Math.floor(y / T);
    for (let ty = cy - 1; ty <= cy + 1; ty++) {
      for (let tx = cx - 1; tx <= cx + 1; tx++) {
        if (tx < 0 || tx >= this.cols || ty < 0 || ty >= this.rows) continue;
        const t = this.grid[ty][tx];
        const def = SK.BW_BLOCK[t];
        if (!def || !def.destructible || def.bed) continue;
        this.grid[ty][tx] = 0;
      }
    }
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.dead) continue;
      const d = SK.Util.dist(p.x + p.w / 2, p.y + p.h / 2, x, y);
      if (d < 130) {
        const reduce = { none: 0, iron: 0.2, diamond: 0.35 }[p.inv.armor] || 0;
        p.takeDamage(60, SK.Util.sign(p.x - x) || 1, { reduce: reduce, knock: 260, invuln: 0.4 });
        if (p.dead) this.handleDeath(p);
      }
    }
    this.particles.burst(x, y, '#ff9b42', 30, { speed: 340 });
    this.particles.burst(x, y, '#ffe08a', 20, { speed: 220 });
    this.cameras.forEach((c) => c.shake(9, 0.4));
    SK.Core.Audio.play('break');
    SK.Core.Audio.play('shotgun');
  }

  /** 子弹（箭 / 珍珠）推进与命中 */
  updateBullets(dt) {
    const T = this.T;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.update(dt);

      const tx = Math.floor(b.x / T);
      const ty = Math.floor(b.y / T);
      let blocked = false;
      if (tx < 0 || tx >= this.cols || ty < 0 || ty >= this.rows) {
        blocked = true;
      } else {
        const t = this.grid[ty][tx];
        const def = SK.BW_BLOCK[t];
        if (def && def.solid) blocked = true;
      }

      if (blocked) {
        if (b.kind === 'pearl' && b.owner && !b.owner.dead) {
          this.teleport(b.owner, b.x, b.y);
        } else {
          this.particles.burst(b.x, b.y, b.color, 5, { speed: 100, life: 0.25 });
        }
        this.bullets.splice(i, 1);
        continue;
      }

      for (let j = 0; j < this.players.length; j++) {
        const p = this.players[j];
        if (p.dead || p === b.owner || p.team === b.team) continue;
        if (SK.Core.Physics.segRect(b.prevX, b.prevY, b.x, b.y, p)) {
          const reduce = { none: 0, iron: 0.2, diamond: 0.35 }[p.inv.armor] || 0;
          p.takeDamage(b.damage, SK.Util.sign(b.vx) || 1, { reduce: reduce, knock: 130 });
          this.particles.burst(b.x, b.y, '#ff9c6b', 7, { speed: 120 });
          if (p.dead) this.handleDeath(p);
          this.bullets.splice(i, 1);
          break;
        }
      }

      if (b.dead) {
        if (b.kind === 'pearl' && b.owner && !b.owner.dead) this.teleport(b.owner, b.x, b.y);
        this.bullets.splice(this.bullets.indexOf(b), 1);
      }
    }
  }

  /** 珍珠传送（自动向上寻找空位） */
  teleport(p, x, y) {
    const T = this.T;
    let tx = Math.floor(x / T);
    for (let ty = Math.floor(y / T); ty > 0; ty--) {
      const t = this.grid[ty][tx];
      const def = SK.BW_BLOCK[t];
      if (!def || !def.solid) {
        p.x = tx * T + (T - p.w) / 2;
        p.y = ty * T - p.h;
        p.vx = 0;
        p.vy = 0;
        this.particles.ring(p.x + p.w / 2, p.y + p.h / 2, '#9dffce');
        SK.Core.Audio.play('respawn');
        return;
      }
    }
  }

  /* ================= 玩家交互 ================= */

  /** 切换手持武器（剑 / 弓） */
  handleSwitch(p) {
    if (!p.input.switchPressed) return;
    if (!p.inv.bow && p.inv.arrows <= 0) {
      if (!p.isBot) SK.UI.toast('还没有弓，去商店购买');
      return;
    }
    p.selected = p.selected === 'bow' ? 'sword' : 'bow';
    if (!p.isBot) SK.UI.toast(p.selected === 'bow' ? '切换到弓箭' : '切换到近战');
  }

  /**
   * 终极技能：按住 Shift（dash 键）触发，冷却结束即可释放
   * @param {object} p 玩家
   * @param {number} dt 帧间隔
   */
  updateUlt(p, dt) {
    // 冷却与持续时间递减
    p.ultCd = Math.max(0, p.ultCd - dt);
    if (p.ultT > 0) p.ultT = Math.max(0, p.ultT - dt);
    const held = p.input && p.input.dash;
    if (held && !p._ultHeld) {
      p._ultHeld = true;
      this.tryUlt(p);
    } else if (!held) {
      p._ultHeld = false;
    }
  }

  /** 释放职业终极技能 */
  tryUlt(p) {
    const cls = p.cls;
    if (!cls) return;
    if (p.ultCd > 0) {
      if (!p.isBot) SK.UI.toast('终极技能冷却中 ' + Math.ceil(p.ultCd) + 's');
      return;
    }
    p.ultCd = cls.ult.cd;
    p.ultT = cls.ult.dur;
    SK.Core.Audio.play('win');
    if (!p.isBot) SK.UI.toast('终极技能：' + cls.ult.name);
    // 弓箭手：立即降下箭雨
    if (cls.key === 'archer') this.arrowRain(p);
  }

  /** 弓箭手箭雨：从上空倾泻 12 支箭 */
  arrowRain(p) {
    for (let i = 0; i < 12; i++) {
      this.bullets.push(new SK.Entities.Bullet({
        x: p.x + p.w / 2 + (i - 6) * 26,
        y: p.y - 180,
        vx: 0,
        vy: 460,
        kind: 'arrow',
        damage: 14,
        owner: p,
        team: p.team,
        color: '#ffe08a',
        life: 3
      }));
    }
    this.particles.burst(p.x + p.w / 2, p.y, '#ffe08a', 20, { speed: 220 });
  }

  /** 交互键：商店 > 农田 > 放置方块 > 珍珠 > 面包 */
  handleInteract(p) {
    if (!p.input.interactPressed) return;

    if (this.nearShop(p)) {
      p.storeOpen = true;
      p.storeIndex = 0;
      p.vx = 0;
      SK.Core.Audio.play('buy');
      return;
    }
    if (this.tryFarm(p)) return;
    if (this.tryPlace(p)) return;
    if (p.inv.pearl > 0) {
      p.inv.pearl--;
      const a = p.face > 0 ? -0.35 : Math.PI + 0.35;
      this.bullets.push(new SK.Entities.Bullet({
        x: p.x + p.w / 2, y: p.y + p.h * 0.4,
        vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
        kind: 'pearl', owner: p, team: p.team, life: 2.2, color: '#9dffce'
      }));
      SK.Core.Audio.play('shoot');
      return;
    }
    if (p.inv.bread > 0) {
      this.useBread(p);
    }
  }

  /** 是否靠近本队商店 */
  nearShop(p) {
    const shopX = this.fac[p.teamId].shopX;
    const shopY = this.fac[p.teamId].shopY;
    return Math.abs(p.x + p.w / 2 - shopX) < 54 &&
      Math.abs(p.y + p.h - (shopY + 20)) < 90;
  }

  /** 种田 / 收获 */
  tryFarm(p) {
    const team = this.getTeam(p.teamId);
    const tx = Math.floor((p.x + p.w / 2) / this.T);
    const tyGround = Math.floor((p.y + p.h + 4) / this.T);
    const ty = tyGround - 1;
    let plot = null;
    for (let i = 0; i < team.soil.length; i++) {
      if (team.soil[i].tx === tx && team.soil[i].ty === ty) {
        plot = team.soil[i];
        break;
      }
    }
    if (!plot) return false;

    if (plot.stage === 0) {
      plot.stage = 1;
      plot.timer = 0;
      SK.Core.Audio.play('place');
      this.particles.burst(plot.tx * this.T + 16, plot.ty * this.T + 20, '#7fd97f', 6, { speed: 60 });
      if (!p.isBot) SK.UI.toast('播种完成，等待成熟');
    } else if (plot.stage >= 3) {
      plot.stage = 0;
      plot.timer = 0;
      p.inv.wheat += 1;
      SK.Core.Audio.play('coin');
      this.particles.burst(plot.tx * this.T + 16, plot.ty * this.T + 16, '#e8c341', 10, { speed: 110 });
      if (!p.isBot) SK.UI.toast('收获 1 小麦（可在商店出售）');
    } else if (!p.isBot) {
      SK.UI.toast('作物还在生长中…');
    }
    return true;
  }

  /** 放置羊毛 / 石料方块 */
  tryPlace(p) {
    const wool = p.inv.blocks.wool;
    const stone = p.inv.blocks.stone;
    // 工程师终极技能期间可免费放置方块
    const freeUlt = p.cls && p.cls.key === 'engineer' && p.ultT > 0;
    if (wool <= 0 && stone <= 0 && !freeUlt) return false;

    const T = this.T;
    const frontX = p.x + p.w / 2 + p.face * 44;
    const tx = Math.floor(frontX / T);
    const tyFoot = Math.floor((p.y + p.h + 6) / T);

    const cands = [
      { tx: tx, ty: tyFoot },
      { tx: tx, ty: tyFoot - 1 },
      { tx: tx, ty: tyFoot - 2 }
    ];

    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (c.tx < 0 || c.tx >= this.cols || c.ty < 0 || c.ty >= this.rows) continue;
      if (this.grid[c.ty][c.tx] !== 0) continue;

      const rect = { x: c.tx * T, y: c.ty * T, w: T, h: T };
      let blockedByPlayer = false;
      for (let j = 0; j < this.players.length; j++) {
        const q = this.players[j];
        if (!q.dead && SK.Util.overlap(q, rect)) { blockedByPlayer = true; break; }
      }
      if (blockedByPlayer) continue;

      const type = wool > 0 ? SK.TILE.WOOL : SK.TILE.STONE;
      this.grid[c.ty][c.tx] = type;
      if (!freeUlt) {
        if (wool > 0) p.inv.blocks.wool--;
        else p.inv.blocks.stone--;
      }

      this.particles.burst(c.tx * T + 16, c.ty * T + 16, type === SK.TILE.WOOL ? '#e6dfcd' : '#9aa3ad', 6, { speed: 70 });
      SK.Core.Audio.play('place');
      return true;
    }
    return false;
  }

  /** 吃面包回血 */
  useBread(p) {
    if (p.inv.bread <= 0) return false;
    if (p.hp >= p.maxHp) {
      if (!p.isBot) SK.UI.toast('生命值已满');
      return false;
    }
    p.inv.bread--;
    p.heal(40);
    SK.Core.Audio.play('buy');
    this.particles.burst(p.x + p.w / 2, p.y, '#7fd97f', 8, { speed: 80 });
    if (!p.isBot) SK.UI.toast('食用面包，恢复 40 生命');
    return true;
  }

  /** 主动作：弓箭 / 近战 / 挖掘 */
  actionTick(p, dt) {
    if (!p.input.action) {
      p.mineKey = '';
      p.mineT = 0;
      p.mineProgress = 0;
      return;
    }
    p.attackCd = Math.max(0, p.attackCd - dt);

    // 弓箭
    if (p.selected === 'bow') {
      const hasArrow = p.inv.arrows > 0 || (p.cls && p.cls.arrowInfinite);
      if (hasArrow && p.attackCd <= 0) {
        this.shootArrow(p);
      }
      return;
    }

    // 攻击敌方玩家
    const foe = this.playerInFront(p);
    if (foe && p.attackCd <= 0) {
      let dmg = { fist: 4, stone: 9, diamond: 15 }[p.inv.sword] || 4;
      dmg *= (p.cls && p.cls.meleeBonus) || 1;   // 职业近战加成
      if (p.ultT > 0) dmg *= 2;                  // 狂暴期间伤害翻倍
      const reduce = { none: 0, iron: 0.2, diamond: 0.35 }[foe.inv.armor] || 0;
      foe.takeDamage(dmg, p.face, { reduce: reduce, knock: 210, invuln: 0.35 });
      p.swing();
      p.attackCd = 0.48;
      this.particles.burst(foe.x + foe.w / 2, foe.y + foe.h * 0.5, '#ff9c6b', 8, { speed: 140 });
      if (foe.dead) {
        p.kills++;
        this.handleDeath(foe);
      }
      return;
    }

    // 挖掘方块 / 拆床
    const tile = this.frontTile(p);
    if (!tile) {
      p.mineT = 0;
      p.mineProgress = 0;
      return;
    }
    const def = SK.BW_BLOCK[tile.type];
    if (!def || !def.destructible) {
      p.mineT = 0;
      p.mineProgress = 0;
      return;
    }
    // 不能拆自己的床
    if (def.bed && this.ownerOfBed(tile.tx, tile.ty) === p.teamId) {
      p.mineT = 0;
      p.mineProgress = 0;
      return;
    }

    const key = tile.tx + ',' + tile.ty;
    if (p.mineKey !== key) {
      p.mineKey = key;
      p.mineT = 0;
    }
    const isOre = (tile.type >= 3 && tile.type <= 6) || tile.type === 10;
    const mul = isOre ? ({ none: 1, wood: 1.8, iron: 3 }[p.inv.pickaxe] || 1) : 1;
    p.mineT += dt * mul * ((p.cls && p.cls.blockHardness) || 1);   // 工程师挖掘更快
    p.mineProgress = Math.min(1, p.mineT / def.hardness);

    if (p.mineT >= def.hardness) {
      this.breakTile(tile.tx, tile.ty, p);
      p.mineT = 0;
      p.mineKey = '';
      p.mineProgress = 0;
    }
  }

  /** 身前 52px 内的敌对玩家 */
  playerInFront(p) {
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    let best = null;
    let bestD = 1e9;
    for (let i = 0; i < this.players.length; i++) {
      const q = this.players[i];
      if (q === p || q.dead || q.team === p.team) continue;
      const dx = (q.x + q.w / 2) - cx;
      if (dx * p.face <= 0) continue;
      if (Math.abs(dx) > 54) continue;
      if (Math.abs((q.y + q.h / 2) - cy) > 44) continue;
      const d = Math.abs(dx);
      if (d < bestD) { bestD = d; best = q; }
    }
    return best;
  }

  /** 身前可破坏方块（依次尝试脚下 / 脚踝 / 胸口高度） */
  frontTile(p) {
    const T = this.T;
    const tx = Math.floor((p.x + p.w / 2 + p.face * 30) / T);
    const rows = [
      Math.floor((p.y + p.h + 8) / T),
      Math.floor((p.y + p.h - 8) / T),
      Math.floor((p.y + p.h - 40) / T)
    ];
    for (let i = 0; i < rows.length; i++) {
      const ty = rows[i];
      if (tx < 0 || tx >= this.cols || ty < 0 || ty >= this.rows) continue;
      const t = this.grid[ty][tx];
      if (t === 0) continue;
      const def = SK.BW_BLOCK[t];
      if (def && def.destructible) return { tx: tx, ty: ty, type: t };
    }
    return null;
  }

  /** 某格床属于哪个队伍 */
  ownerOfBed(tx, ty) {
    for (let i = 0; i < this.teams.length; i++) {
      const t = this.teams[i];
      for (let j = 0; j < t.bed.tiles.length; j++) {
        const b = t.bed.tiles[j];
        if (b.tx === tx && b.ty === ty) return t.id;
      }
    }
    return null;
  }

  /** 破坏方块 / 拆床 */
  breakTile(tx, ty, p) {
    const type = this.grid[ty][tx];
    if (type === 0) return;
    const def = SK.BW_BLOCK[type];
    const wx = tx * this.T + this.T / 2;
    const wy = ty * this.T + this.T / 2;

    if (def.bed) {
      const teamId = this.ownerOfBed(tx, ty);
      const team = this.getTeam(teamId);
      if (team && team.bed.alive && teamId !== p.teamId) {
        team.bed.alive = false;
        team.bed.tiles.forEach((b) => { this.grid[b.ty][b.tx] = 0; });
        SK.UI.toast(team.name + '的床被摧毁了！该队将无法复活');
        SK.Core.Audio.play('break');
        this.cameras.forEach((c) => c.shake(7, 0.35));
        this.particles.burst(wx, wy, team.color, 26, { speed: 240 });
      }
      return;
    }

    this.grid[ty][tx] = 0;
    SK.Core.Audio.play('break');
    this.particles.burst(wx, wy, def.color, 10, { speed: 140 });

    if (def.drop) {
      for (const k in def.drop) {
        // 工程师采集加成：掉落数量按倍率放大
        const n = Math.round(def.drop[k] * ((p.cls && p.cls.gatherMul) || 1));
        for (let i = 0; i < n; i++) this.spawnDrop(k, wx, wy);
      }
    }
  }

  /** 射箭 */
  shootArrow(p) {
    // 弓箭手：箭矢不消耗，且伤害加成
    if (p.inv.arrows > 0) p.inv.arrows--;
    p.attackCd = 0.7;
    p.shootFlash = 0.12;
    const a = p.face > 0 ? -0.08 : Math.PI + 0.08;
    this.bullets.push(new SK.Entities.Bullet({
      x: p.x + p.w / 2 + p.face * 14,
      y: p.y + p.h * 0.42,
      vx: Math.cos(a) * 760,
      vy: Math.sin(a) * 760,
      kind: 'arrow',
      damage: 18 * ((p.cls && p.cls.arrowBonus) || 1),
      owner: p,
      team: p.team,
      color: '#ffe08a',
      life: 1.5
    }));
    SK.Core.Audio.play('shoot');
  }

  /** 处理死亡（决定复活或淘汰） */
  handleDeath(p) {
    if (p._deathHandled) return;
    p._deathHandled = true;
    const team = this.getTeam(p.teamId);
    p.dead = true;
    p.storeOpen = false;
    p.mineT = 0;
    p.mineKey = '';
    p.mineProgress = 0;

    if (!team.bed.alive) {
      p.eliminated = true;
      if (!p.isBot) SK.UI.toast('你的床已被摧毁，已被淘汰');
    } else {
      p.respawnT = SK.CONF.RESPAWN_TIME;
      if (!p.isBot) SK.UI.toast('你倒下了，' + SK.CONF.RESPAWN_TIME + ' 秒后复活');
    }
  }

  /** 复活倒计时 */
  updateRespawn(p, dt) {
    if (p.eliminated) return;
    p.respawnT -= dt;
    if (p.respawnT > 0) return;

    const team = this.getTeam(p.teamId);
    if (!team.bed.alive) {
      p.eliminated = true;
      return;
    }
    const idx = team.members.indexOf(p);
    const armor = p.inv.armor;
    p.reset(team.spawn.x + (idx % 2) * 40, team.spawn.y);
    p.inv = this.newInventory();
    p.inv.armor = armor;
    p.selected = 'sword';
    p.invuln = 1.2;
    p._deathHandled = false;
    SK.Core.Audio.play('respawn');
    this.particles.ring(p.x + p.w / 2, p.y + p.h / 2, p.color);
  }

  /**
   * 商店输入：支持鼠标左键点击任意条目直接购买（比键盘逐项选择快）
   * @param {object} p 玩家
   */
  handleStore(p) {
    const st = SK.Core.Input.snapshot(p.id);
    p.vx = 0;
    p.vy = 0;

    // 鼠标左键：命中条目则直接购买，点空白关闭商店
    if (p.id === 1 && SK.Core.Input.consumeMouseClick()) {
      const vp = this.views[0];
      const lay = SK.UI.Store.layout(vp, SK.BW_ITEMS.length);
      const m = SK.Core.Input.mousePos();
      let hit = -1;
      for (let i = 0; i < lay.rows.length; i++) {
        const r = lay.rows[i];
        if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) { hit = i; break; }
      }
      if (hit >= 0) {
        p.storeIndex = hit;
        this.buy(p, SK.BW_ITEMS[hit].id);
        return;                    // 购买后保持商店打开，方便连续消费
      }
      p.storeOpen = false;
      SK.Core.Audio.play('place');
      return;
    }

    if (st.switchPressed) {
      p.storeIndex = (p.storeIndex + 1) % SK.BW_ITEMS.length;
      SK.Core.Audio.play('step');
    }
    if (st.interactPressed) {
      const item = SK.BW_ITEMS[p.storeIndex];
      if (item) this.buy(p, item.id);
    }
    if (st.actionPressed) {
      p.storeOpen = false;
      SK.Core.Audio.play('place');
    }
  }

  /* ================= 商店 ================= */

  /** 是否买得起 */
  canAffordItem(p, id) {
    const item = SK.BW_ITEMS.find((i) => i.id === id);
    if (!item) return false;
    return SK.UI.Store.canAfford(p, item);
  }

  /** 某商品是否还需要 */
  needsItem(p, id) {
    const inv = p.inv;
    switch (id) {
      case 'pick_wood': return inv.pickaxe === 'none';
      case 'pick_iron': return inv.pickaxe === 'wood';
      case 'sword_stone': return inv.sword === 'fist';
      case 'sword_diamond': return inv.sword === 'stone';
      case 'wool': return (inv.blocks.wool + inv.blocks.stone) < 16;
      case 'armor_iron': return inv.armor === 'none';
      case 'bow': return !inv.bow;
      case 'bread': return inv.bread < 1;
      default: return false;
    }
  }

  /** 购买 */
  buy(p, id) {
    const item = SK.BW_ITEMS.find((i) => i.id === id);
    if (!item) return false;

    if (id === 'sell_wheat') {
      if (p.inv.wheat < 3) {
        if (!p.isBot) SK.UI.toast('需要 3 个小麦');
        if (!p.isBot) SK.Core.Audio.play('deny');
        return false;
      }
      p.inv.wheat -= 3;
      p.inv.gold += 1;
      SK.Core.Audio.play('buy');
      if (!p.isBot) SK.UI.toast('出售 3 小麦 → 1 金');
      return true;
    }

    if (!SK.UI.Store.canAfford(p, item)) {
      if (!p.isBot) {
        SK.UI.toast('资源不足，还需要更多资源');
        SK.Core.Audio.play('deny');
      }
      return false;
    }
    for (const k in item.cost) p.inv[k] -= item.cost[k];

    switch (id) {
      case 'wool': p.inv.blocks.wool += 16; break;
      case 'pick_wood': p.inv.pickaxe = 'wood'; break;
      case 'pick_iron': p.inv.pickaxe = 'iron'; break;
      case 'sword_stone': p.inv.sword = 'stone'; break;
      case 'sword_diamond': p.inv.sword = 'diamond'; break;
      case 'bow': p.inv.bow = true; p.inv.arrows += 8; break;
      case 'armor_iron': p.inv.armor = 'iron'; break;
      case 'armor_diamond': p.inv.armor = 'diamond'; break;
      case 'bread': p.inv.bread += 2; break;
      case 'tnt': p.inv.tnt += 2; break;
      case 'pearl': p.inv.pearl += 2; break;
      default: break;
    }

    SK.Core.Audio.play('buy');
    if (!p.isBot) SK.UI.toast('购买：' + item.name);
    return true;
  }

  /* ================= AI 接口 ================= */

  /** 最近的敌方玩家 */
  nearestEnemyPlayer(p) {
    let best = null;
    let bestD = 1e9;
    for (let i = 0; i < this.players.length; i++) {
      const q = this.players[i];
      if (q === p || q.dead || q.team === p.team) continue;
      const d = Math.abs(q.x - p.x) + Math.abs(q.y - p.y) * 0.5;
      if (d < bestD) { bestD = d; best = q; }
    }
    return best;
  }

  /** 前方是否为缺口 */
  gapAhead(p, dir) {
    const tx = Math.floor((p.x + p.w / 2 + dir * 46) / this.T);
    const ty = Math.floor((p.y + p.h + 4) / this.T);
    if (tx < 0 || tx >= this.cols || ty < 0 || ty >= this.rows) return true;
    if (this.grid[ty][tx] === 0) return true;
    // 更远一格也是空的则早一点起跳
    const tx2 = Math.floor((p.x + p.w / 2 + dir * 78) / this.T);
    if (tx2 >= 0 && tx2 < this.cols && this.grid[ty][tx2] === 0) return true;
    return false;
  }

  /* ================= 队伍与胜负 ================= */

  /** 更新队伍淘汰状态 */
  updateTeams() {
    for (let i = 0; i < this.teams.length; i++) {
      const t = this.teams[i];
      if (t.eliminated) continue;
      if (!t.bed.alive && t.members.every((m) => m.dead || m.eliminated)) {
        t.eliminated = true;
      }
    }
  }

  /** 判定胜负 */
  updateMatch() {
    if (this.state !== 'playing') return;
    const alive = this.teams.filter((t) => !t.eliminated);
    if (alive.length === 1) {
      this.finish(alive[0]);
    }
  }

  /** 结束对局 */
  finish(winner) {
    if (this.state === 'over') return;
    this.state = 'over';
    const myTeam = this.players[0].teamId;
    const win = winner.id === myTeam;
    SK.Core.Audio.play(win ? 'win' : 'lose');

    const stats = [];
    for (let i = 0; i < this.playerCount; i++) {
      const p = this.players[i];
      stats.push({ k: 'P' + (i + 1) + ' 击杀', v: String(p.kills) });
    }
    this.teams.forEach((t) => {
      stats.push({ k: t.name + '床', v: t.bed.alive ? '完好' : '已毁' });
    });

    SK.UI.Overlay.result({
      title: win ? '胜利！' : '失败',
      desc: winner.name + ' 取得了最终胜利' + (win ? '' : ' · 你们的床被摧毁了'),
      stats: stats,
      win: win,
      actions: [
        { label: '再来一局', action: () => this.restart() },
        { label: '返回主菜单', action: () => SK.App.toMenu() }
      ]
    });
  }

  /* ================= 渲染 ================= */

  /** 渲染 */
  render(ctx) {
    ctx.clearRect(0, 0, SK.CONF.W, SK.CONF.H);

    for (let i = 0; i < this.views.length; i++) {
      const vp = this.views[i];
      const cam = this.cameras[i];

      SK.Core.R.gradient(ctx, vp.x, vp.y, vp.w, vp.h, '#17324a', '#0a1119');

      SK.Core.R.begin(ctx, vp, cam);
      this.drawClouds(ctx, cam);
      this.drawTiles(ctx, cam);
      this.drawBeds(ctx);
      this.drawShops(ctx);
      this.drawFarms(ctx);
      this.drawGenerators(ctx);
      this.drawDrops(ctx);
      this.drawTnts(ctx);

      for (let j = 0; j < this.players.length; j++) {
        const p = this.players[j];
        if (p.dead) continue;
        p.draw(ctx, {
          showName: !p.isBot,
          nameColor: p.color,
          bodyColor: j === i ? '#f2f6fb' : 'rgba(225,235,245,0.8)'
        });
        this.drawPlayerOverhead(ctx, p, j === i);
      }

      for (let b = 0; b < this.bullets.length; b++) this.bullets[b].render(ctx);
      this.particles.render(ctx);
      SK.Core.R.end(ctx);

      this.drawHud(ctx, vp, i);

      if (this.players[i].storeOpen) {
        SK.UI.Store.render(ctx, this, this.players[i], vp);
      }
    }

    if (this.views.length > 1) {
      ctx.fillStyle = 'rgba(130,190,255,0.35)';
      ctx.fillRect(SK.CONF.W / 2 - 1, 0, 2, SK.CONF.H);
    }
  }

  /** 远景云层 */
  drawClouds(ctx, cam) {
    const px = cam.x * 0.2;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = -1; i < 9; i++) {
      const bx = px + i * 460;
      ctx.beginPath();
      ctx.ellipse(bx, 260, 110, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(bx + 90, 240, 70, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 绘制可见范围内的方块 */
  drawTiles(ctx, cam) {
    const T = this.T;
    const x0 = Math.max(0, Math.floor(cam.x / T) - 1);
    const x1 = Math.min(this.cols - 1, Math.floor((cam.x + cam.w) / T) + 1);
    const y0 = Math.max(0, Math.floor(cam.y / T) - 1);
    const y1 = Math.min(this.rows - 1, Math.floor((cam.y + cam.h) / T) + 1);

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const t = this.grid[ty][tx];
        if (t === 0 || t === SK.TILE.BED || t === SK.TILE.SHOP || t === SK.TILE.SOIL) continue;
        const def = SK.BW_BLOCK[t];
        if (!def) continue;
        const x = tx * T;
        const y = ty * T;

        ctx.fillStyle = def.color;
        ctx.fillRect(x, y, T, T);

        if (t === SK.TILE.GROUND) {
          const above = ty > 0 ? this.grid[ty - 1][tx] : 0;
          if (above === 0) {
            ctx.fillStyle = def.topColor;
            ctx.fillRect(x, y, T, 7);
          }
          ctx.fillStyle = 'rgba(0,0,0,0.14)';
          ctx.fillRect(x, y + T - 3, T, 3);
        } else if (t === SK.TILE.WOOL) {
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(x + 2, y + 2, T - 4, T - 4);
          ctx.strokeStyle = 'rgba(20,28,38,0.22)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 2.5, y + 2.5, T - 5, T - 5);
        } else if (t === SK.TILE.STONE) {
          ctx.fillStyle = 'rgba(255,255,255,0.1)';
          ctx.fillRect(x + 4, y + 5, 8, 6);
          ctx.fillRect(x + 18, y + 16, 7, 7);
        } else {
          // 矿石：按格子坐标生成稳定斑点
          const speck = (t === SK.TILE.IRON) ? '#dfe6ee'
            : (t === SK.TILE.GOLD) ? '#ffd166'
              : (t === SK.TILE.DIAMOND) ? '#8fe9ff' : '#7df5a8';
          ctx.fillStyle = speck;
          for (let k = 0; k < 4; k++) {
            const sx = x + ((tx * 13 + k * 29) % 24) + 3;
            const sy = y + ((ty * 17 + k * 21) % 24) + 3;
            ctx.fillRect(sx, sy, 4, 4);
          }
        }
      }
    }
  }

  /** 绘制双方的床 */
  drawBeds(ctx) {
    const T = this.T;
    for (let i = 0; i < this.teams.length; i++) {
      const team = this.teams[i];
      const b0 = team.bed.tiles[0];
      const b1 = team.bed.tiles[1];
      const x = b0.tx * T;
      const y = b0.ty * T;
      const w = (b1.tx - b0.tx + 1) * T;

      if (team.bed.alive) {
        // 床架
        ctx.fillStyle = '#5b4130';
        SK.Util.roundRect(ctx, x + 2, y + 14, w - 4, 16, 3);
        ctx.fill();
        // 床垫
        ctx.fillStyle = team.color;
        SK.Util.roundRect(ctx, x + 3, y + 6, w - 6, 13, 4);
        ctx.fill();
        // 枕头
        ctx.fillStyle = '#f4f7fb';
        SK.Util.roundRect(ctx, x + 6, y + 8, 16, 9, 3);
        ctx.fill();
        // 光晕
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(x + 4, y + 4, w - 8, 2);
      } else {
        ctx.fillStyle = 'rgba(70,58,48,0.7)';
        ctx.fillRect(x + 2, y + 22, w - 4, 8);
        ctx.strokeStyle = 'rgba(255,90,90,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 6, y + 8);
        ctx.lineTo(x + w - 8, y + 24);
        ctx.moveTo(x + w - 8, y + 8);
        ctx.lineTo(x + 6, y + 24);
        ctx.stroke();
      }
    }
  }

  /** 绘制商店摊位 */
  drawShops(ctx) {
    for (let i = 0; i < this.teams.length; i++) {
      const t = this.teams[i];
      const x = t.shop.tx * this.T;
      const y = t.shop.ty * this.T;
      ctx.fillStyle = '#4a3a22';
      ctx.fillRect(x + 2, y + 20, 28, 10);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(x + 4, y + 6, 24, 14);
      ctx.fillStyle = 'rgba(20,20,20,0.6)';
      ctx.fillRect(x + 7, y + 10, 18, 6);
      SK.Core.R.text(ctx, '商店', x + 16, y + 2, {
        size: 10, align: 'center', color: '#ffe6a3', shadow: false
      });
    }
  }

  /** 绘制农田与作物 */
  drawFarms(ctx) {
    const T = this.T;
    for (let i = 0; i < this.teams.length; i++) {
      const team = this.teams[i];
      for (let j = 0; j < team.soil.length; j++) {
        const s = team.soil[j];
        const x = s.tx * T;
        const y = s.ty * T;
        // 土块
        ctx.fillStyle = '#5a4630';
        ctx.fillRect(x, y + T - 12, T, 12);
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(x, y + T - 12, T, 2);

        if (s.stage === 0) continue;
        const ready = s.stage >= 3;
        const h = 6 + s.stage * 5;
        ctx.strokeStyle = ready ? '#e8c341' : '#7fd97f';
        ctx.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          const sx = x + 7 + k * 9;
          ctx.beginPath();
          ctx.moveTo(sx, y + T - 12);
          ctx.lineTo(sx, y + T - 12 - h);
          ctx.stroke();
        }
        if (ready) {
          ctx.fillStyle = '#ffe08a';
          for (let k = 0; k < 3; k++) {
            ctx.beginPath();
            ctx.arc(x + 7 + k * 9, y + T - 14 - h, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(255,224,138,0.2)';
          ctx.fillRect(x + 2, y + 2, T - 4, T - 14);
        }
      }
    }
  }

  /** 绘制资源生成器 */
  drawGenerators(ctx) {
    for (let i = 0; i < this.map.gens.length; i++) {
      const g = this.map.gens[i];
      const bob = Math.sin(this.time * 2 + g.x * 0.01) * 4;
      const color = this.colors[g.type] || '#ffd166';
      const pct = SK.Util.clamp(g.timer / g.interval, 0, 1);

      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + 2, 18, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      SK.Core.R.diamond(ctx, g.x, g.y - 26 + bob, 9, color);
      SK.Core.R.bar(ctx, g.x - 16, g.y - 8, 32, 4, pct, color, { r: 2 });
    }
  }

  /** 绘制掉落资源 */
  drawDrops(ctx) {
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      const bob = Math.sin(d.bob) * 3;
      const color = this.colors[d.type] || '#ffd166';
      if (d.type === 'stone') {
        ctx.fillStyle = color;
        ctx.fillRect(d.x - 5, d.y - 5 + bob, 10, 10);
      } else {
        SK.Core.R.diamond(ctx, d.x, d.y + bob, 6, color);
      }
    }
  }

  /** 绘制 TNT */
  drawTnts(ctx) {
    for (let i = 0; i < this.tnts.length; i++) {
      const t = this.tnts[i];
      const blink = Math.sin(this.time * 18) > 0 ? '#ff5c5c' : '#ffd166';
      ctx.fillStyle = '#b3382f';
      ctx.fillRect(t.x - 12, t.y - 12, 24, 24);
      ctx.strokeStyle = '#f0e6d2';
      ctx.lineWidth = 2;
      ctx.strokeRect(t.x - 10, t.y - 10, 20, 20);
      ctx.fillStyle = blink;
      ctx.beginPath();
      ctx.arc(t.x, t.y - 16, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 玩家头顶：血条 / 挖掘进度 / 背包信息 */
  drawPlayerOverhead(ctx, p, isSelf) {
    SK.Core.R.bar(ctx, p.x - 8, p.y - 16, p.w + 16, 4, p.hp / p.maxHp,
      p.team === 'red' ? SK.COLORS.p1 : SK.COLORS.p2, { r: 2 });

    if (p.mineProgress > 0) {
      SK.Core.R.bar(ctx, p.x - 10, p.y - 26, p.w + 20, 5, p.mineProgress, '#ffd166', { r: 2 });
    }

    const armorIcon = { none: '无甲', iron: '铁甲', diamond: '钻甲' }[p.inv.armor] || '无甲';
    if (isSelf) {
      SK.Core.R.text(ctx, armorIcon + ' · ' + (p.selected === 'bow' ? '弓' : '剑'), p.x + p.w / 2, p.y - 20, {
        size: 10, align: 'center', color: 'rgba(220,235,250,0.85)'
      });
    }
  }

  /** 单位 HUD */
  drawHud(ctx, vp, i) {
    const p = this.players[i];
    const team = this.getTeam(p.teamId);

    SK.UI.HUD.card(ctx, {
      x: vp.x + 14,
      y: vp.y + 14,
      w: 268,
      name: p.name + ' · ' + team.name,
      color: team.color,
      hp: p.hp,
      maxHp: p.maxHp,
      badge: { none: '无甲', iron: '铁甲', diamond: '钻甲' }[p.inv.armor] || '无甲',
      rows: [
        { text: (p.selected === 'bow' ? '弓 ' + p.inv.arrows : '剑 ' + ({ fist: '拳头', stone: '石剑', diamond: '钻剑' }[p.inv.sword] || '拳头')), color: '#ffd166' },
        { text: '方块 ' + (p.inv.blocks.wool + p.inv.blocks.stone) },
        // 职业与终极技能状态（Shift 释放）
        {
          text: (p.cls ? p.cls.name + ' · ' : '') + (p.ultT > 0 ? '必杀中' : (p.ultCd > 0 ? '必杀 ' + Math.ceil(p.ultCd) + 's' : '必杀就绪(Shift)')),
          color: p.ultT > 0 ? '#ff9b42' : (p.ultCd > 0 ? '#9fb6cf' : '#5ad1ff')
        }
      ]
    });

    // 资源栏（卡片高度随行数增长，向下留出间距）
    let rx = vp.x + 14;
    const resY = vp.y + 124;
    const resList = [
      { k: 'iron', c: '#d8dde3', n: '铁' },
      { k: 'gold', c: '#f4c542', n: '金' },
      { k: 'diamond', c: '#5ad0e6', n: '钻' },
      { k: 'emerald', c: '#35c26a', n: '绿' }
    ];
    resList.forEach((r) => {
      SK.Core.R.diamond(ctx, rx + 6, resY, 6, r.c);
      SK.Core.R.text(ctx, r.n + ' ' + (p.inv[r.k] || 0), rx + 16, resY + 4, {
        size: 12, color: '#dbe6f3', shadow: false
      });
      rx += 66;
    });

    // 床状态
    const bedY = vp.y + 124;
    this.teams.forEach((t, idx) => {
      const x = vp.x + 14 + idx * 150;
      SK.Core.R.text(ctx, t.name + ' 床：' + (t.bed.alive ? '完好' : '已毁'),
        x, bedY, {
          size: 12, shadow: false,
          color: t.bed.alive ? t.color : 'rgba(255,110,110,0.9)'
        });
    });

    // 背包信息（小麦 / 面包 / TNT / 珍珠）
    const infoY = vp.y + 146;
    SK.Core.R.text(ctx,
      '小麦 ' + p.inv.wheat + ' · 面包 ' + p.inv.bread + ' · TNT ' + p.inv.tnt + ' · 珍珠 ' + p.inv.pearl,
      vp.x + 14, infoY, { size: 11, color: 'rgba(180,200,220,0.85)', shadow: false });

    // 提示（P1 额外显示鼠标操作）
    if (!p.dead) {
      if (this.nearShop(p) && !p.storeOpen) {
        SK.UI.HUD.hint(ctx, vp, i === 0 ? '鼠标右键 / E 打开商店' : '按 E / . 打开商店', vp.y + vp.h - 42);
      } else if (i === 0) {
        SK.UI.HUD.hint(ctx, vp, '鼠标左键 攻击/挖掘 · 右键 交互(商店/种田/放方块) · Q 切换武器', vp.y + vp.h - 18);
      } else {
        SK.UI.HUD.hint(ctx, vp, '空格/回车 攻击或挖掘 · E/. 交互（商店/种田/放方块）· Q/, 切换武器', vp.y + vp.h - 18);
      }
    }

    // 复活读秒
    if (p.dead && !p.eliminated) {
      SK.Core.R.text(ctx, '复活中 ' + Math.max(0, p.respawnT).toFixed(1) + 's',
        vp.x + vp.w / 2, vp.y + vp.h / 2, {
          size: 24, align: 'center', color: SK.COLORS.danger, weight: 800
        });
    } else if (p.dead && p.eliminated) {
      SK.Core.R.text(ctx, '已被淘汰 · 等待队友',
        vp.x + vp.w / 2, vp.y + vp.h / 2, {
          size: 22, align: 'center', color: SK.COLORS.danger, weight: 800
        });
    }
  }
};
