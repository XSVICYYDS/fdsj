/**
 * bot.js —— AI 控制器：枪战对战 AI 与起床战争推塔 AI
 * AI 通过给 Player 注入虚拟输入来复用同一套移动/物理逻辑。
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

/* ============ 枪战 AI ============ */
SK.Entities.ShooterBot = class {
  /**
   * @param {SK.Entities.Player} player
   * @param {object} opt {weapon, skill}
   */
  constructor(player, opt) {
    opt = opt || {};
    this.p = player;
    this.p.isBot = true;
    this.weapon = opt.weapon || 'smg';
    this.skill = opt.skill || 1;          // 1 = 普通, 1.6 = 精准
    this.fireCd = 0;
    this.reactionT = 0.45;                // 初次发现目标后的反应延迟
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = SK.Util.rand(0.4, 1.0);
    this.jumpCd = 0;
    this.targetX = SK.Util.rand(200, 1500);
    this.retargetT = 2;
    this.homeX = player.x;                // 驻守点：离太远就回防，避免一路贴脸追打
    this.lastFoe = null;                  // 上一个目标（切换目标时重新反应）
    this.burstT = 0;                      // 本次连续射击时长
    this.restT = 0;                       // 扫射间歇（停火）
  }

  /**
   * @param {number} dt
   * @param {object} w {players, solids, map, shoot(bot)}
   */
  think(dt, w) {
    const p = this.p;
    this.fireCd -= dt;
    this.jumpCd -= dt;
    this.reactionT -= dt;
    this.strafeT -= dt;
    this.retargetT -= dt;
    if (this.restT > 0) this.restT -= dt;

    if (p.dead) {
      p.setInput({});
      this.lastFoe = null;
      return;
    }

    let foe = null;
    let best = 1e9;
    for (let i = 0; i < w.players.length; i++) {
      const o = w.players[i];
      if (o === p || o.dead || o.team === p.team) continue;
      const d = SK.Util.dist(p.x, p.y, o.x, o.y);
      if (d < best) { best = d; foe = o; }
    }

    if (!foe) {
      p.setInput({});
      this.lastFoe = null;
      return;
    }

    // 切换目标：重置反应延迟与点射节奏（给玩家留出脱身/上高台的窗口）
    if (foe !== this.lastFoe) {
      this.lastFoe = foe;
      this.reactionT = 0.45;
      this.burstT = 0;
      this.restT = 0;
    }

    const dx = (foe.x + foe.w / 2) - (p.x + p.w / 2);
    const dy = (foe.y + foe.h / 2) - (p.y + p.h / 2);
    const dist = Math.hypot(dx, dy);
    const dir = SK.Util.sign(dx) || 1;
    p.face = dir;
    p.aim = Math.atan2(dy, dx);
    p.aiming = true;

    const cx = p.x + p.w / 2;

    // ---- 脱战：离驻守点太远时回防，不再无限追击 ----
    const leash = 520;
    if (Math.abs(cx - this.homeX) > leash && dist > 200) {
      const back = SK.Util.sign(this.homeX - cx) || 1;
      p.face = back;
      p.setInput(back > 0 ? { right: true } : { left: true });
      return;
    }

    // ---- 玩家站在高处：不追高、不跳跃，只在下方横向走位并保持距离 ----
    const foeAbove = dy < -95;
    const input = {};
    if (foeAbove) {
      // 后撤到安全距离，避免贴脸压制
      if (dist < 300) {
        if (dir > 0) input.left = true; else input.right = true;
      } else if (this.strafeT <= 0) {
        this.strafeDir *= -1;
        this.strafeT = SK.Util.rand(0.6, 1.4);
      }
      if (!input.left && !input.right) {
        if (this.strafeDir > 0) input.right = true; else input.left = true;
      }
      p.setInput(input);
      return;   // 玩家在高处时不开火，给玩家拿枪的机会
    }

    // 保持理想交战距离（240px），过远靠近、过近后撤
    if (dist > 270) {
      if (dir > 0) input.right = true; else input.left = true;
    } else if (dist < 150) {
      if (dir > 0) input.left = true; else input.right = true;
    } else {
      // 左右横跳走位
      if (this.strafeT <= 0) {
        this.strafeDir *= -1;
        this.strafeT = SK.Util.rand(0.5, 1.2);
      }
      if (this.strafeDir > 0) input.right = true; else input.left = true;
    }

    // 高低差跳跃：只在目标与自己在同一层时才跳，避免一路跳着追人
    if (p.onGround && Math.abs(dy) < 45 && Math.abs(dx) < 150 && this.jumpCd <= 0) {
      input.up = true;
      this.jumpCd = 1.1;
    }
    // 被墙挡住时尝试跳
    if (p.onGround && Math.abs(p.vx) < 30 && (input.left || input.right) && this.jumpCd <= 0) {
      input.up = true;
      this.jumpCd = 0.8;
    }

    p.setInput(input);

    // ---- 开火：反应延迟 + 点射节奏（连续射击 1.2s 后停火 0.55s）----
    if (this.restT > 0 || this.reactionT > 0) return;
    if (Math.abs(dy) < 55 && dist < 480 && this.fireCd <= 0) {
      this.fireCd = SK.WEAPONS[this.weapon].cooldown * (1.2 - 0.2 * this.skill);
      w.shoot(this, foe);
      this.burstT += this.fireCd;
      if (this.burstT >= 1.2) {
        this.burstT = 0;
        this.restT = 0.55;
      }
    }
  }
};

/* ============ 起床战争 AI ============ */
SK.Entities.BwBot = class {
  /**
   * @param {SK.Entities.Player} player
   * @param {object} opt {team, skill}
   */
  constructor(player, opt) {
    opt = opt || {};
    this.p = player;
    this.p.isBot = true;
    this.teamId = opt.team;
    this.mode = 'base';
    this.timer = SK.Util.rand(12, 18);   // 开局先在基地发育，避免一上来就冲家
    this.buyCd = 0;
    this.stuckT = 0;
    this.lastX = player.x;
  }

  /** 购买优先级 */
  static BUY_ORDER = ['pick_wood', 'sword_stone', 'wool', 'armor_iron', 'pick_iron', 'sword_diamond', 'bow', 'bread'];

  /**
   * @param {number} dt
   * @param {object} w 世界接口（由起床战争场景提供）
   */
  think(dt, w) {
    const p = this.p;
    this.buyCd -= dt;

    if (p.dead || !p.inv) {
      p.setInput({});
      return;
    }

    const homeX = w.teamSpawnX(this.teamId);
    const enemy = w.enemyTeam(this.teamId);

    // ---- 危险时撤退：血量低且离基地较远 ----
    if (p.hp < 32 && Math.abs(p.x - homeX) > 160) {
      this._retreat(p, homeX, w);
      return;
    }

    // ---- 已经站到敌方床前：先拆床，避免被附近敌人反复打断进度 ----
    if (enemy.bed.alive) {
      const bedX = w.bedX(enemy.id);
      const bedY = w.bedY(enemy.id);
      const cxNow = p.x + p.w / 2;
      const dirTo = SK.Util.sign(bedX - cxNow) || 1;
      const standX = bedX - dirTo * 30;   // 让“身前一格”正好落在床上
      if (Math.abs(p.y + p.h - bedY) < 46 && Math.abs(cxNow - standX) < 16) {
        p.face = dirTo;
        p.setInput({ action: true });
        return;
      }
    }

    // ---- 近身有敌人：优先攻击玩家 ----
    const foe = w.nearestEnemyPlayer(p);
    if (foe && Math.abs(foe.y - p.y) < 70 && Math.abs(foe.x - p.x) < 130) {
      const dir = SK.Util.sign((foe.x + foe.w / 2) - (p.x + p.w / 2)) || 1;
      p.face = dir;
      p.setInput({ action: true });
      return;
    }

    // ---- 状态切换 ----
    this.timer -= dt;
    if (this.timer <= 0) {
      this.mode = this.mode === 'base' ? 'rush' : 'base';
      this.timer = this.mode === 'base' ? 7 : 16;
    }

    // ---- 基地：购买 / 收集掉落物 ----
    if (this.mode === 'base') {
      const shopX = w.shopX(this.teamId);
      if (Math.abs(p.x - shopX) < 70) {
        this._tryBuy(p, w);
        // 买完后去捡基地附近最近的资源，形成“采集 → 购买”循环
        const drop = w.nearestDrop ? w.nearestDrop(p) : null;
        if (drop) {
          this._walk(p, drop.x, w);
          return;
        }
        p.setInput({});
        return;
      }
      this._walk(p, shopX, w);
      return;
    }

    // ---- 进攻：走向敌方床 ----
    if (enemy.bed.alive) {
      const bedX = w.bedX(enemy.id);
      const cxNow = p.x + p.w / 2;
      const dirTo = SK.Util.sign(bedX - cxNow) || 1;
      this._walk(p, bedX - dirTo * 30, w);
      return;
    }

    // 敌床已毁：追击玩家
    if (foe) {
      const dir = SK.Util.sign((foe.x + foe.w / 2) - (p.x + p.w / 2)) || 1;
      p.face = dir;
      p.setInput({ action: Math.abs(foe.x - p.x) < 60 });
      this._walk(p, foe.x, w);
      return;
    }
    this._walk(p, w.bedX(enemy.id), w);
  }

  /** 撤退：向基地走，顺手吃面包 */
  _retreat(p, homeX, w) {
    if (p.inv.bread > 0 && p.hp < 70 && this.buyCd <= 0) {
      w.useBread(p);
      this.buyCd = 1.5;
    }
    this._walk(p, homeX, w);
  }

  /** 沿地面向目标 x 行走，遇到缺口就跳 */
  _walk(p, targetX, w) {
    const cx = p.x + p.w / 2;
    const dx = targetX - cx;
    if (Math.abs(dx) < 14) {
      p.setInput({});
      return;
    }
    const dir = dx > 0 ? 1 : -1;
    p.face = dir;
    const input = dir > 0 ? { right: true } : { left: true };

    // 卡住检测：原地不动则尝试跳跃
    if (Math.abs(p.x - this.lastX) < 1 && p.onGround) {
      this.stuckT += SK.CONF.FIXED_DT;
      if (this.stuckT > 0.35) {
        input.up = true;
        this.stuckT = 0;
      }
    } else {
      this.stuckT = 0;
    }
    this.lastX = p.x;

    // 前方一格没有地面 → 起跳
    if (p.onGround && w.gapAhead(p, dir)) input.up = true;

    p.setInput(input);
  }

  /** 按优先级尝试购买一件买得起的商品 */
  _tryBuy(p, w) {
    const order = SK.Entities.BwBot.BUY_ORDER;
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      if (w.needsItem(p, id) && w.canAfford(p, id)) {
        w.buy(p, id);
        return;
      }
    }
  }
};
