/**
 * archery.js —— 射箭对战模式（类 Ragdoll Archers）
 * 系统：体力（Stamina）、箭袋（Arrow Slots）、金币、升级商店、多种箭矢、按住蓄力松开发射、跳跃、鼠标瞄准。
 */
window.SK = window.SK || {};
SK.Modes = SK.Modes || {};

/* ==================== 升级定义 ==================== */
SK.ARCHERY_UPGRADES = [
  { id: 'armor',    name: '护甲',       icon: '🛡', cost: 10,  max: 10, desc: '每级减少 1 点受到的伤害' },
  { id: 'health',   name: '生命',       icon: '❤', cost: 10,  max: 10, desc: '每级 +20 最大生命' },
  { id: 'lives',    name: '复活次数',   icon: '☠', cost: 100, max: 5,  desc: '每级 +1 条命' },
  { id: 'stamina',  name: '体力上限',   icon: '⚡', cost: 10,  max: 10, desc: '每级 +20 最大体力' },
  { id: 'stamRegen',name: '体力恢复',   icon: '↻', cost: 10,  max: 10, desc: '每级 +1.5 体力/秒' },
  { id: 'pullSpeed',name: '拉弓速度',   icon: '🎯', cost: 10,  max: 10, desc: '每级 +20% 蓄力速度' },
  { id: 'damage',   name: '伤害',       icon: '💥', cost: 10,  max: 10, desc: '每级 +6 箭矢伤害' },
  { id: 'arrows',   name: '箭袋容量',   icon: '🏹', cost: 50,  max: 10, desc: '每级 +1 最大箭矢' }
];

/* ==================== 箭矢类型定义 ==================== */
SK.ARCHERY_ARROWS = [
  { id: 'default',   name: '普通箭', color: '#c8a060', cost: 1, stamCost: 25, dmgMul: 1.0,  desc: '标准箭矢' },
  { id: 'poison',    name: '毒箭',   color: '#7be36a', cost: 1, stamCost: 30, dmgMul: 0.7,  dot: { type: 'poison', dps: 6, dur: 4 },  desc: '命中后持续中毒' },
  { id: 'fire',      name: '火箭',   color: '#ff6b3d', cost: 1, stamCost: 30, dmgMul: 0.8,  dot: { type: 'burn', dps: 8, dur: 3 },    desc: '命中后燃烧' },
  { id: 'explosive', name: '爆炸箭', color: '#ffd166', cost: 1, stamCost: 45, dmgMul: 0.9,  explode: { radius: 70, dmg: 25 },        desc: '落地/命中爆炸' },
  { id: 'triple',    name: '三连箭', color: '#7ed6ff', cost: 3, stamCost: 40, dmgMul: 0.75, spread: 3,                              desc: '一次射出 3 支箭' },
  { id: 'fast',      name: '速射箭', color: '#ffffff', cost: 1, stamCost: 12, dmgMul: 0.5,  speedMul: 1.6,                          desc: '低消耗高速低伤' }
];

SK.Modes.Archery = class {
  /**
   * @param {object} o {players, style, level}
   */
  constructor(o = {}) {
    this.players = o.players || 1;
    this.style = o.style || 'solo';
    this.level = Math.max(1, o.level || 1);
    this.world = { w: SK.CONF.W, h: SK.CONF.H };
    this.arrows = [];
    this.particles = [];
    this.state = 'playing';
    this.round = this.level;
    this.groundY = 620;
    this.solids = [{ x: 0, y: this.groundY, w: this.world.w, h: 200, type: 'solid' }];

    // 难度：随关卡提升 AI 与靶子
    const diff = Math.min(1, (this.level - 1) / 499);
    this.targetR = Math.max(14, 30 - diff * 14);
    this.targetSpeed = 30 + diff * 110;
    this.targetCount = 3 + Math.floor(diff * 3);

    // 双方弓箭手
    this.archers = [];
    this.archers.push(this._makeArcher(1, SK.COLORS.p1, 200, this.groundY - SK.CONF.HIT_H, false, 1));
    if (this.players === 2) {
      this.archers.push(this._makeArcher(2, SK.COLORS.p2, SK.CONF.W - 200, this.groundY - SK.CONF.HIT_H, false, -1));
    } else {
      this.archers.push(this._makeArcher(2, SK.COLORS.ai, SK.CONF.W - 200, this.groundY - SK.CONF.HIT_H, true, -1));
    }

    // 靶场模式靶子
    this.targets = this.style === 'solo' ? this._makeTargets() : [];
    this.score = { p1: 0, p2: 0 };
    this.targetScore = this.style === 'solo' ? (10 + Math.floor(diff * 15)) : 5;

    // 商店开关与命中提示
    this.shopOpen = false;
    this.hitMsg = null;
    this.hitMsgT = 0;
  }

  /** 创建弓箭手并初始化体力/箭袋/升级/金币等状态 */
  _makeArcher(id, color, x, y, isBot, face) {
    const p = new SK.Entities.Player({ id, color, name: isBot ? 'AI' : 'P' + id, x, y, isBot });
    p.face = face;
    p.bow = new SK.Entities.Bow();
    p.aimAngle = face > 0 ? -0.5 : Math.PI + 0.5;
    p.maxHp = 100;
    p.hp = 100;
    // ---- 射箭专属状态 ----
    p.stamina = 100;
    p.maxStamina = 100;
    p.stamRegen = 10;             // 每秒恢复
    p.arrows = 5;
    p.maxArrows = 5;
    p.arrowRegenT = 0;            // 箭再生计时
    p.arrowRegenInterval = 3;     // 每 3 秒回 1 支
    p.pullSpeed = 1.6;            // 蓄力速度
    p.damageBonus = 0;            // 伤害加成
    p.armor = 0;                  // 减伤
    p.lives = 3;                  // 剩余复活次数
    p.coins = 0;                  // 金币
    p.upgrades = {};              // 升级等级
    p.arrowIdx = 0;               // 当前箭矢类型索引
    p.dots = [];                  // 身上的持续伤害效果
    return p;
  }

  /** 根据升级等级重新计算属性 */
  _applyUpgrades(p) {
    const U = SK.ARCHERY_UPGRADES;
    const lvl = (id) => p.upgrades[id] || 0;
    p.armor = lvl('armor');
    p.maxHp = 100 + lvl('health') * 20;
    p.lives = 3 + lvl('lives');
    p.maxStamina = 100 + lvl('stamina') * 20;
    p.stamRegen = 10 + lvl('stamRegen') * 1.5;
    p.pullSpeed = 1.6 * (1 + lvl('pullSpeed') * 0.2);
    p.damageBonus = lvl('damage') * 6;
    p.maxArrows = 5 + lvl('arrows');
    p.hp = Math.min(p.hp, p.maxHp);
    p.stamina = Math.min(p.stamina, p.maxStamina);
    p.arrows = Math.min(p.arrows, p.maxArrows);
  }

  /** 购买某项升级 */
  _buyUpgrade(p, id) {
    const def = SK.ARCHERY_UPGRADES.find(u => u.id === id);
    if (!def) return false;
    const cur = p.upgrades[id] || 0;
    if (cur >= def.max) return false;
    if (p.coins < def.cost) return false;
    p.coins -= def.cost;
    p.upgrades[id] = cur + 1;
    this._applyUpgrades(p);
    // 购买后立即补满相关资源
    if (id === 'health' || id === 'lives') p.hp = p.maxHp;
    if (id === 'stamina') p.stamina = p.maxStamina;
    if (id === 'arrows') p.arrows = p.maxArrows;
    SK.Core.Audio.play('coin');
    return true;
  }

  /** 生成移动靶子 */
  _makeTargets() {
    const arr = [];
    const rng = SK.Util.seeded(this.level * 31337 + 5);
    for (let i = 0; i < this.targetCount; i++) {
      arr.push({
        x: 560 + i * (520 / Math.max(1, this.targetCount - 1)),
        y: 240 + rng.range(0, 160),
        r: this.targetR,
        vy: (this.targetSpeed + rng.range(-20, 20)) * (rng.chance(0.5) ? 1 : -1),
        hit: false,
        respawn: 0
      });
    }
    return arr;
  }

  /** 每帧更新 */
  update(dt) {
    if (this.state === 'over') return;

    // 商店开启时只处理关闭输入
    if (this.shopOpen) {
      this._shopUpdate();
      return;
    }

    for (const p of this.archers) {
      // 持续伤害结算
      this._tickDots(p, dt);
      if (p.hp <= 0) {
        this._onArcherDeath(p);
        continue;
      }
      // 体力与箭矢恢复
      p.stamina = Math.min(p.maxStamina, p.stamina + p.stamRegen * dt);
      p.arrowRegenT += dt;
      if (p.arrowRegenT >= p.arrowRegenInterval && p.arrows < p.maxArrows) {
        p.arrowRegenT = 0;
        p.arrows++;
      }
      // 输入 / AI
      if (p.isBot) this._botAI(p, dt);
      else this._humanInput(p, dt);
      // 平台物理（移动 + 跳跃 + 重力）
      p.update(dt, this.solids, {
        gravity: SK.CONF.GRAVITY,
        speed: SK.CONF.MOVE_SPEED * 0.9,
        jumpVy: SK.CONF.JUMP_VY,
        jumpOnAction: false,       // 空格用于蓄力，不触发跳跃
        oneway: true
      });
      p.bow.update(dt);
    }

    // 箭的更新与碰撞
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.update(dt, SK.CONF.GRAVITY * 0.55);
      if (a.dead || a.x < -80 || a.x > this.world.w + 80 || a.y > this.world.h + 80) {
        // 爆炸箭落地爆炸
        if (a.kind === 'explosive' && !a.exploded) this._explode(a.x, a.y, a.owner, a.explode);
        this.arrows.splice(i, 1);
        continue;
      }
      // 命中弓箭手
      let hit = false;
      for (const p of this.archers) {
        if (p.id === a.owner || p.hp <= 0) continue;
        if (a.x > p.x && a.x < p.x + p.w && a.y > p.y && a.y < p.y + p.h) {
          this._onArrowHitArcher(a, p);
          hit = true;
          break;
        }
      }
      if (hit) { this.arrows.splice(i, 1); continue; }
      // 命中靶子（仅单人靶场计分）
      for (const t of this.targets) {
        if (t.hit) continue;
        if (Math.hypot(a.x - t.x, a.y - t.y) < t.r) {
          t.hit = true;
          t.respawn = 2;
          this.score.p1++;
          const owner = this.archers.find(x => x.id === a.owner);
          if (owner) { owner.coins += 10; this._popHit('+10 金币', a.x, a.y); }
          SK.Core.Audio.play('coin');
          if (a.kind === 'explosive') this._explode(a.x, a.y, a.owner, a.explode);
          hit = true;
          this._checkWin();
          break;
        }
      }
      if (hit) { this.arrows.splice(i, 1); continue; }
      // 落地：爆炸箭引爆
      if (a.y >= this.groundY - 2 && a.vy >= 0) {
        if (a.kind === 'explosive') this._explode(a.x, this.groundY, a.owner, a.explode);
        this.arrows.splice(i, 1);
      }
    }

    // 靶子移动与重生
    for (const t of this.targets) {
      if (t.hit) {
        t.respawn -= dt;
        if (t.respawn <= 0) { t.hit = false; t.x = SK.Util.rand(500, 1100); t.y = SK.Util.rand(200, 450); }
      } else {
        t.y += t.vy * dt;
        if (t.y < 150 || t.y > 500) t.vy *= -1;
      }
    }

    // 粒子
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vy += 300 * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    // 命中提示
    if (this.hitMsgT > 0) this.hitMsgT -= dt;
  }

  /** 结算持续伤害（毒/火） */
  _tickDots(p, dt) {
    for (let i = p.dots.length - 1; i >= 0; i--) {
      const d = p.dots[i];
      d.t -= dt;
      p.hp -= d.dps * dt;
      if (d.t <= 0) p.dots.splice(i, 1);
    }
    if (p.hp < 0) p.hp = 0;
  }

  /** 箭矢命中弓箭手：计算伤害、护甲减伤、DOT、爆炸 */
  _onArrowHitArcher(a, p) {
    const dmg = Math.max(1, Math.round(a.damage - p.armor));
    p.takeDamage(dmg, a.vx > 0 ? 1 : -1, { invuln: 0.4, knock: 60 });
    SK.Core.Audio.play('hit');
    // 持续伤害
    if (a.dot) {
      p.dots.push({ type: a.dot.type, dps: a.dot.dps, t: a.dot.dur });
    }
    // 爆炸
    if (a.kind === 'explosive') this._explode(a.x, a.y, a.owner, a.explode);
    // 金币奖励
    const owner = this.archers.find(x => x.id === a.owner);
    if (owner && owner.id !== p.id) {
      owner.coins += 10;
      this._popHit('+10', a.x, a.y);
    }
    if (p.hp <= 0) this._onArcherDeath(p, a.owner);
  }

  /** 爆炸：范围内所有目标受伤害 */
  _explode(x, y, ownerId, cfg) {
    cfg = cfg || { radius: 70, dmg: 25 };
    for (const p of this.archers) {
      if (p.hp <= 0) continue;
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      if (Math.hypot(cx - x, cy - y) < cfg.radius) {
        const dmg = Math.max(1, Math.round(cfg.dmg - p.armor * 0.5));
        p.takeDamage(dmg, cx > x ? 1 : -1, { invuln: 0.3, knock: 120 });
        if (p.hp <= 0) this._onArcherDeath(p, ownerId);
      }
    }
    // 爆炸粒子
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      this.particles.push({
        x, y, vx: Math.cos(ang) * 200, vy: Math.sin(ang) * 200 - 50,
        life: 0.5, color: i % 2 ? '#ff6b3d' : '#ffd166'
      });
    }
    SK.Core.Audio.play('explosion');
  }

  /** 弓箭手死亡处理（计分/复活/胜负） */
  _onArcherDeath(p, killerId) {
    if (p._deadHandled) return;
    p._deadHandled = true;
    if (killerId != null) {
      const killer = this.archers.find(x => x.id === killerId);
      if (killer && killer.id !== p.id) {
        killer.coins += 50;
        if (killerId === 1) this.score.p1++;
        else this.score.p2++;
        this._popHit('+50 击杀', p.x, p.y);
      }
    }
    this._checkWin();
    if (this.state !== 'over' && p.lives > 0) {
      this._respawnArcher(p);
    } else if (this.state !== 'over') {
      // 命数耗尽
      const winner = p.id === 1 ? 2 : 1;
      if (winner === 1) this.score.p1 += 99; else this.score.p2 += 99;
      this._checkWin();
    }
  }

  /** 重生弓箭手 */
  _respawnArcher(p) {
    p.lives--;
    p.reset(p.face > 0 ? 200 : SK.CONF.W - 200, this.groundY - SK.CONF.HIT_H);
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    p.arrows = p.maxArrows;
    p.dots = [];
    p.face = p.x < SK.CONF.W / 2 ? 1 : -1;
    p._deadHandled = false;
  }

  /** 弹出命中飘字 */
  _popHit(text, x, y) {
    this.hitMsg = { text, x, y };
    this.hitMsgT = 1;
  }

  /** 人类玩家输入：鼠标瞄准 + 蓄力发射 + 切换箭矢 + 商店 + 跳跃 */
  _humanInput(p, dt) {
    const st = SK.Core.Input.snapshot(p.id);
    // ---- 瞄准：P1 用鼠标，P2 用 W/S ----
    if (p.id === 1) {
      const m = SK.Core.Input.mousePos();
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h * 0.35;
      p.aimAngle = Math.atan2(m.y - cy, m.x - cx);
      // 朝向跟随鼠标
      if (m.x < cx) p.face = -1; else p.face = 1;
    } else {
      if (st.up) p.aimAngle -= 1.6 * dt;
      if (st.down) p.aimAngle += 1.6 * dt;
      p.aimAngle = SK.Util.clamp(p.aimAngle, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
      if (p.face < 0) p.aimAngle = Math.PI - p.aimAngle;
    }

    // ---- 蓄力发射（空格按住蓄力，松开发射）----
    if (st.action) {
      if (!p.bow.charging && p.stamina > 5 && p.arrows > 0) {
        p.bow.startCharge();
      }
    } else if (p.bow.charging) {
      const c = p.bow.release();
      if (c > 0.15 && p.stamina > 5 && p.arrows > 0) {
        this._shoot(p, c);
      }
    }
    // 蓄力时加速消耗体力（模拟拉弓费力）
    if (p.bow.charging) {
      p.stamina = Math.max(0, p.stamina - 8 * dt);
    }

    // ---- 切换箭矢类型（Q）----
    if (st.switchPressed) {
      p.arrowIdx = (p.arrowIdx + 1) % SK.ARCHERY_ARROWS.length;
      SK.Core.Audio.play('step');
    }

    // ---- 打开商店（E）----
    if (st.interactPressed && !p.isBot) {
      this.shopOpen = true;
      this._shopPid = p.id;
      SK.Core.Audio.play('place');
    }

    p.input = st;
  }

  /** AI 瞄准与射击 */
  _botAI(p, dt) {
    let target;
    if (this.style === 'solo') {
      target = this.targets.find(t => !t.hit) || this.targets[0];
    } else {
      target = this.archers.find(a => a.id !== p.id && a.hp > 0);
    }
    if (target) {
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const desired = Math.atan2(dy, dx);
      p.aimAngle += SK.Util.clamp(desired - p.aimAngle, -3 * dt, 3 * dt);
      if (p.face < 0 && p.aimAngle > 0) p.aimAngle = -p.aimAngle;
      if (p.face > 0 && p.aimAngle < -Math.PI / 2) p.aimAngle = Math.PI + p.aimAngle;
      if (!p.bow.charging && p.stamina > 30 && p.arrows > 0 && Math.random() < 0.03) {
        p.bow.startCharge();
      }
    }
    if (p.bow.charging && p.bow.charge > 0.75) {
      const c = p.bow.release();
      if (c > 0.2 && p.stamina > 5 && p.arrows > 0) this._shoot(p, c);
    }
    p.input = { left: false, right: false, up: false, down: false, action: false, actionPressed: false, switchPressed: false, interactPressed: false, dash: false };
  }

  /** 射箭：根据当前箭矢类型生成一支或多支箭 */
  _shoot(p, charge) {
    const arrowDef = SK.ARCHERY_ARROWS[p.arrowIdx];
    if (!arrowDef) return;
    // 消耗体力与箭矢
    const stamCost = arrowDef.stamCost * (0.5 + charge * 0.5);
    if (p.stamina < stamCost || p.arrows < arrowDef.cost) {
      p.bow.charging = false; p.bow.charge = 0;
      return;
    }
    p.stamina -= stamCost;
    p.arrows -= arrowDef.cost;

    const power = (320 + charge * 520) * (arrowDef.speedMul || 1);
    const baseDmg = (18 + charge * 28 + p.damageBonus) * arrowDef.dmgMul;
    const sx = p.x + p.w / 2 + Math.cos(p.aimAngle) * 22;
    const sy = p.y + p.h * 0.35 + Math.sin(p.aimAngle) * 22;

    const make = (ang) => {
      const a = new SK.Entities.Arrow({
        x: sx, y: sy,
        vx: Math.cos(ang) * power,
        vy: Math.sin(ang) * power,
        damage: Math.round(baseDmg),
        owner: p.id
      });
      a.kind = arrowDef.id;
      a.color = arrowDef.color;
      if (arrowDef.dot) a.dot = arrowDef.dot;
      if (arrowDef.explode) a.explode = arrowDef.explode;
      this.arrows.push(a);
    };

    if (arrowDef.spread && arrowDef.spread > 1) {
      const spreadAng = 0.18;
      for (let i = 0; i < arrowDef.spread; i++) {
        const off = (i - (arrowDef.spread - 1) / 2) * spreadAng;
        make(p.aimAngle + off);
      }
    } else {
      make(p.aimAngle);
    }
    SK.Core.Audio.play('shoot');
  }

  /** 商店更新：鼠标点击购买或关闭 */
  _shopUpdate() {
    if (!SK.Core.Input.consumeMouseClick()) {
      // E 或右键关闭
      const st = SK.Core.Input.snapshot(this._shopPid || 1);
      if (st.interactPressed || SK.Core.Input.rightClicked()) {
        this.shopOpen = false;
        SK.Core.Audio.play('place');
      }
      return;
    }
    const lay = this._shopLayout();
    const m = SK.Core.Input.mousePos();
    // 关闭按钮
    if (m.x >= lay.closeX && m.x <= lay.closeX + 30 && m.y >= lay.y && m.y <= lay.y + 30) {
      this.shopOpen = false;
      SK.Core.Audio.play('place');
      return;
    }
    // 购买条目
    const p = this.archers.find(x => x.id === (this._shopPid || 1));
    if (!p) return;
    for (let i = 0; i < lay.rows.length; i++) {
      const r = lay.rows[i];
      if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) {
        this._buyUpgrade(p, SK.ARCHERY_UPGRADES[i].id);
        return;
      }
    }
    // 点击商店外关闭
    if (m.x < lay.x || m.x > lay.x + lay.w || m.y < lay.y || m.y > lay.y + lay.h) {
      this.shopOpen = false;
    }
  }

  /** 商店面板布局（渲染与点击共用） */
  _shopLayout() {
    const n = SK.ARCHERY_UPGRADES.length;
    const rowH = 42;
    const w = 380;
    const h = 60 + n * rowH + 20;
    const x = (SK.CONF.W - w) / 2;
    const y = (SK.CONF.H - h) / 2;
    const rows = [];
    for (let i = 0; i < n; i++) {
      rows.push({ x: x + 16, y: y + 56 + i * rowH, w: w - 32, h: rowH - 6, index: i });
    }
    return { x, y, w, h, rowH, rows, closeX: x + w - 36 };
  }

  /** 检查胜利 */
  _checkWin() {
    const target = this.targetScore;
    if (this.score.p1 >= target || this.score.p2 >= target) {
      this.state = 'over';
      const p1Win = this.score.p1 >= target;
      SK.Core.Audio.play(p1Win ? 'win' : 'lose');
      SK.UI.Overlay.result({
        title: p1Win ? '玩家 1 获胜！' : '玩家 2 获胜！',
        desc: this.style === 'solo' ? '靶场挑战完成' : '对射对决结束',
        stats: [
          { k: 'P1 得分', v: this.score.p1 },
          { k: 'P2 得分', v: this.score.p2 }
        ],
        actions: [
          { label: '再来一局', action: () => SK.App.startArchery({ players: this.players, style: this.style, level: this.level }) },
          { label: '返回主菜单', action: () => SK.App.toMenu() }
        ]
      });
    }
  }

  /** 绘制 */
  render(ctx) {
    // 背景
    SK.Core.R.gradient(ctx, 0, 0, SK.CONF.W, SK.CONF.H, '#1a2540', '#0b1020');
    // 远山
    ctx.fillStyle = 'rgba(60,80,100,0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 500);
    for (let x = 0; x <= SK.CONF.W; x += 80) {
      ctx.lineTo(x, 500 - Math.sin(x * 0.012) * 60 - 30);
    }
    ctx.lineTo(SK.CONF.W, this.groundY);
    ctx.lineTo(0, this.groundY);
    ctx.fill();
    // 地面
    ctx.fillStyle = '#3a4a3a';
    ctx.fillRect(0, this.groundY, SK.CONF.W, SK.CONF.H - this.groundY);
    ctx.fillStyle = '#2d3d2d';
    ctx.fillRect(0, this.groundY, SK.CONF.W, 6);

    // 靶子
    for (const t of this.targets) {
      if (t.hit) continue;
      for (let r = t.r; r > 0; r -= 7) {
        ctx.fillStyle = r % 14 < 7 ? '#c0392b' : '#fff';
        ctx.beginPath();
        ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 粒子
    for (const pt of this.particles) {
      ctx.globalAlpha = Math.max(0, pt.life * 2);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;

    // 弓箭手
    for (const p of this.archers) {
      this._drawArcher(ctx, p);
    }

    // 箭
    for (const a of this.arrows) a.draw(ctx);

    // 命中飘字
    if (this.hitMsg && this.hitMsgT > 0) {
      ctx.globalAlpha = Math.min(1, this.hitMsgT);
      SK.Core.R.text(ctx, this.hitMsg.text, this.hitMsg.x, this.hitMsg.y - (1 - this.hitMsgT) * 30, {
        size: 18, align: 'center', color: '#ffd166', weight: 700
      });
      ctx.globalAlpha = 1;
    }

    // HUD
    this._drawHUD(ctx);

    // 商店
    if (this.shopOpen) this._drawShop(ctx);
  }

  /** 绘制弓箭手 + 弓 + 状态条 */
  _drawArcher(ctx, p) {
    p.draw(ctx, { showName: true });
    const shx = p.x + p.w / 2;
    const shy = p.y + p.h * 0.35;
    // 弓臂颜色随箭矢类型
    const def = SK.ARCHERY_ARROWS[p.arrowIdx];
    p.bow.draw(ctx, shx, shy, p.aimAngle, p.bow.charge, def ? def.color : '#a07040');
    // 蓄力条
    if (p.bow.charging) {
      SK.Core.R.bar(ctx, p.x - 5, p.y - 18, p.w + 10, 5, p.bow.charge, '#ffd166');
    }
    // 血条
    SK.Core.R.bar(ctx, p.x - 5, p.y - 12, p.w + 10, 4, p.hp / p.maxHp, '#e74c3c');
    // 体力条
    SK.Core.R.bar(ctx, p.x - 5, p.y - 7, p.w + 10, 4, p.stamina / p.maxStamina, '#3498db');
    // DOT 状态指示
    if (p.dots.length) {
      const hasPoison = p.dots.some(d => d.type === 'poison');
      const hasBurn = p.dots.some(d => d.type === 'burn');
      if (hasPoison) { ctx.fillStyle = '#7be36a'; ctx.beginPath(); ctx.arc(p.x - 4, p.y - 22, 3, 0, Math.PI * 2); ctx.fill(); }
      if (hasBurn) { ctx.fillStyle = '#ff6b3d'; ctx.beginPath(); ctx.arc(p.x + 8, p.y - 22, 3, 0, Math.PI * 2); ctx.fill(); }
    }
    // 命数
    SK.Core.R.text(ctx, '☠' + p.lives, p.x + p.w / 2, p.y - 20, { size: 11, align: 'center', color: '#fff', shadow: true });
  }

  /** 顶部 HUD：分数、金币、箭矢、体力 */
  _drawHUD(ctx) {
    SK.Core.R.text(ctx, 'P1: ' + this.score.p1 + '  |  P2: ' + this.score.p2, SK.CONF.W / 2, 34, {
      size: 22, align: 'center', color: '#fff', weight: 700
    });
    SK.Core.R.text(ctx, '目标 ' + this.targetScore + ' 分', SK.CONF.W / 2, 54, {
      size: 12, align: 'center', color: '#9fb6cf'
    });

    // 玩家状态卡（左右两侧）
    for (const p of this.archers) {
      const left = p.face > 0;
      const bx = left ? 16 : SK.CONF.W - 216;
      const def = SK.ARCHERY_ARROWS[p.arrowIdx];
      SK.Core.R.panel(ctx, bx, 70, 200, 96, { fill: 'rgba(10,16,26,0.78)' });
      SK.Core.R.text(ctx, p.name + (p.isBot ? ' (AI)' : ''), bx + 12, 92, { size: 14, color: p.color, weight: 700 });
      SK.Core.R.text(ctx, '❤ ' + Math.ceil(p.hp) + '/' + p.maxHp, bx + 12, 110, { size: 12, color: '#e74c3c' });
      SK.Core.R.text(ctx, '⚡ ' + Math.ceil(p.stamina) + '/' + p.maxStamina, bx + 12, 126, { size: 12, color: '#3498db' });
      SK.Core.R.text(ctx, '🏹 ' + p.arrows + '/' + p.maxArrows, bx + 12, 142, { size: 12, color: '#f1c40f' });
      SK.Core.R.text(ctx, '🪙 ' + p.coins, bx + 110, 110, { size: 12, color: '#ffd166' });
      SK.Core.R.text(ctx, '☠ ' + p.lives, bx + 110, 126, { size: 12, color: '#bbb' });
      SK.Core.R.text(ctx, '箭: ' + (def ? def.name : ''), bx + 110, 142, { size: 11, color: def ? def.color : '#fff' });
    }

    // 底部操作提示
    const hint = 'A/D 移动 · Shift 跳跃 · 鼠标瞄准 · 空格蓄力松开发射 · Q 切换箭矢 · E 商店';
    SK.UI.HUD.hint(ctx, { x: 0, y: 0, w: SK.CONF.W, h: SK.CONF.H }, hint, SK.CONF.H - 24);
  }

  /** 绘制升级商店面板 */
  _drawShop(ctx) {
    // 半透明遮罩
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, SK.CONF.W, SK.CONF.H);

    const lay = this._shopLayout();
    const p = this.archers.find(x => x.id === (this._shopPid || 1));
    SK.Core.R.panel(ctx, lay.x, lay.y, lay.w, lay.h, { fill: 'rgba(14,20,30,0.96)', border: 'rgba(120,190,255,0.4)' });
    SK.Core.R.text(ctx, '升级商店', lay.x + 20, lay.y + 34, { size: 20, color: '#ffd166', weight: 700 });
    SK.Core.R.text(ctx, '🪙 ' + (p ? p.coins : 0), lay.x + 140, lay.y + 34, { size: 16, color: '#ffd166' });
    // 关闭按钮
    SK.Core.R.text(ctx, '✕', lay.closeX + 15, lay.y + 24, { size: 18, color: '#fff', align: 'center' });

    const m = SK.Core.Input.mousePos();
    for (let i = 0; i < SK.ARCHERY_UPGRADES.length; i++) {
      const u = SK.ARCHERY_UPGRADES[i];
      const r = lay.rows[i];
      const cur = p ? (p.upgrades[u.id] || 0) : 0;
      const maxed = cur >= u.max;
      const afford = p && p.coins >= u.cost;
      const hover = m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h;
      // 行背景
      ctx.fillStyle = hover ? 'rgba(120,190,255,0.18)' : 'rgba(255,255,255,0.04)';
      SK.Util.roundRect(ctx, r.x, r.y, r.w, r.h, 5);
      ctx.fill();
      // 图标
      SK.Core.R.text(ctx, u.icon, r.x + 10, r.y + 22, { size: 18, color: maxed ? '#888' : '#ffd166' });
      // 名称 + 等级
      SK.Core.R.text(ctx, u.name + '  Lv.' + cur + '/' + u.max, r.x + 38, r.y + 17, { size: 14, color: '#fff', weight: 600 });
      SK.Core.R.text(ctx, u.desc, r.x + 38, r.y + 33, { size: 11, color: '#9fb6cf' });
      // 价格
      const priceColor = maxed ? '#888' : (afford ? '#7be36a' : '#e74c3c');
      SK.Core.R.text(ctx, maxed ? '已满级' : ('🪙 ' + u.cost), r.x + r.w - 12, r.y + 22, {
        size: 14, align: 'right', color: priceColor, weight: 600
      });
    }
    SK.UI.HUD.hint(ctx, { x: 0, y: 0, w: SK.CONF.W, h: SK.CONF.H }, '鼠标左键购买 · E / 右键 关闭', SK.CONF.H - 24);
  }

  destroy() {}
};
