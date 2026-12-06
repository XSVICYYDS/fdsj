/**
 * 塔防大战 · 实体模块
 * 定义敌人、炮塔、子弹、地雷、基地五类游戏实体。
 */

/* ================= 敌人 ================= */

/**
 * 敌人单位：沿路径前进，抵达基地则造成伤害
 */
TD.Enemy = class Enemy {
  /**
   * @param {string} type 敌人类型键
   * @param {Object} opts 可选参数：path 行走路径、team 阵营、hpMul 血量倍率、basePos 目标基地位置
   */
  constructor(type, opts) {
    var o = opts || {};
    var cfg = TD.ENEMIES[type];
    this.type = type;
    this.cfg = cfg;
    this.team = o.team || 'enemy';
    this.maxHp = Math.round(cfg.hp * (o.hpMul || 1));
    this.hp = this.maxHp;
    this.speed = cfg.speed * TD.GRID.cell;
    this.radius = cfg.radius;
    this.flying = !!cfg.flying;
    this.boss = !!cfg.boss;
    this.path = (o.path || []).slice();
    this.pathIdx = 1;
    this.basePos = o.basePos || null;
    var first = this.path[0] || { gx: 0, gy: 0 };
    var fp = TD.cellToPixel(first.gx, first.gy);
    this.pos = { x: fp.x, y: fp.y };
    this.age = 0;
    this.travel = 0;
    this.dir = 0;
    this.slowUntil = 0;
    this.slowFactor = 1;
    this.hitFlash = 0;
    this.alive = true;
    this.arrived = false;
  }

  /**
   * 重新绑定路径（迷宫模式建塔后调用），并取最近的节点继续前进
   * @param {Array<{gx:number,gy:number}>} path 新的路径
   */
  repath(path) {
    if (!path || path.length < 2) return;
    this.path = path.slice();
    var best = 0;
    var bestD = Infinity;
    for (var i = 0; i < path.length; i++) {
      var p = TD.cellToPixel(path[i].gx, path[i].gy);
      var d = TD.dist2(p, this.pos);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    this.pathIdx = Math.min(best + 1, path.length - 1);
  }

  /**
   * 受到伤害
   * @param {number} dmg 伤害值
   * @param {Object} opts 选项：pierce 无视护甲
   * @returns {boolean} 是否被击杀
   */
  takeDamage(dmg, opts) {
    if (!this.alive) return false;
    var d = dmg;
    if (this.cfg.armor && !(opts && opts.pierce)) {
      d *= 1 - this.cfg.armor;
    }
    this.hp -= d;
    this.hitFlash = 0.12;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      return true;
    }
    return false;
  }

  /**
   * 施加减速
   * @param {number} factor 速度倍率（如 0.55）
   * @param {number} dur 持续秒数
   */
  applySlow(factor, dur) {
    this.slowFactor = Math.min(this.slowFactor, factor);
    this.slowUntil = Math.max(this.slowUntil, this.age + dur);
  }

  /**
   * 每帧更新：移动或直飞基地
   * @param {number} dt 时间步长
   * @param {Object} game 游戏实例
   */
  update(dt, game) {
    this.age += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    var spd = this.speed * (this.age < this.slowUntil ? this.slowFactor : 1);

    if (this.flying) {
      if (!this.basePos) return;
      var dx = this.basePos.x - this.pos.x;
      var dy = this.basePos.y - this.pos.y;
      var dd = Math.sqrt(dx * dx + dy * dy);
      this.dir = Math.atan2(dy, dx);
      var step = spd * dt;
      if (dd <= step + 6) {
        this.pos = { x: this.basePos.x, y: this.basePos.y };
        game.onEnemyReachBase(this);
        return;
      }
      this.pos.x += (dx / dd) * step;
      this.pos.y += (dy / dd) * step;
      this.travel += step;
      return;
    }

    var node = this.path[this.pathIdx];
    if (!node) {
      game.onEnemyReachBase(this);
      return;
    }
    var tp = TD.cellToPixel(node.gx, node.gy);
    var vx = tp.x - this.pos.x;
    var vy = tp.y - this.pos.y;
    var d = Math.sqrt(vx * vx + vy * vy);
    this.dir = Math.atan2(vy, vx);
    var move = spd * dt;
    if (d <= move) {
      this.pos = tp;
      this.travel += d;
      this.pathIdx++;
      if (this.pathIdx >= this.path.length) {
        game.onEnemyReachBase(this);
      }
    } else {
      this.pos.x += (vx / d) * move;
      this.pos.y += (vy / d) * move;
      this.travel += move;
    }
  }

  /**
   * 绘制敌人
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  draw(ctx) {
    var x = this.pos.x;
    var y = this.pos.y;
    var r = this.radius;
    ctx.save();

    if (this.flying) {
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(x, y + 14, r * 0.9, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 阵营描边：敌方红色，玩家派出的单位青色
    var ringColor = this.team === 'player' ? '#5ee7ff' : '#ff6b8a';
    ctx.strokeStyle = TD.rgba(ringColor, 0.85);
    ctx.lineWidth = 2;
    ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : this.cfg.color;
    ctx.shadowColor = this.cfg.color;
    ctx.shadowBlur = this.boss ? 18 : 8;
    ctx.beginPath();
    if (this.boss) {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    } else if (this.flying) {
      // 菱形表示飞行单位
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
    } else {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();

    // 减速状态：蓝色外环
    if (this.age < this.slowUntil) {
      ctx.strokeStyle = TD.rgba('#7cc6ff', 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r + 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 朝向标记
    ctx.fillStyle = TD.rgba('#000', 0.6);
    ctx.beginPath();
    ctx.arc(x + Math.cos(this.dir) * r * 0.45, y + Math.sin(this.dir) * r * 0.45, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // 血条
    if (this.hp < this.maxHp) {
      var w = this.boss ? 52 : 28;
      var bh = this.boss ? 6 : 4;
      var by = y - r - 10;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x - w / 2, by, w, bh);
      ctx.fillStyle = '#ff5c7a';
      ctx.fillRect(x - w / 2, by, w * (this.hp / this.maxHp), bh);
    }
    ctx.restore();
  }
};

/* ================= 炮塔 ================= */

/**
 * 炮塔：自动索敌并开火，可升级、可售出
 */
TD.Tower = class Tower {
  /**
   * @param {string} key 炮塔类型键
   * @param {{gx:number,gy:number}} cell 所在格
   * @param {string} team 所属阵营
   */
  constructor(key, cell, team) {
    this.key = key;
    this.cfg = TD.TOWERS[key];
    this.cell = { gx: cell.gx, gy: cell.gy };
    this.pos = TD.cellToPixel(cell.gx, cell.gy);
    this.team = team || 'player';
    this.level = 1;
    this.invested = this.cfg.cost;
    this.cd = 0;
    this.angle = -Math.PI / 2;
    this.recoil = 0;
    this.alive = true;
    this.kills = 0;
  }

  /** 当前等级伤害 */
  get dmg() {
    return this.cfg.dmg * Math.pow(TD.BALANCE.upgradeDmgMul, this.level - 1);
  }

  /** 当前等级射程（像素） */
  get range() {
    return this.cfg.range * Math.pow(TD.BALANCE.upgradeRangeMul, this.level - 1) * TD.GRID.cell;
  }

  /**
   * 升级所需金币
   * @returns {number} 费用
   */
  upgradeCost() {
    return Math.round(this.cfg.cost * TD.BALANCE.upgradeCostMul * this.level);
  }

  /**
   * 售出可得金币
   * @returns {number} 返还金额
   */
  sellValue() {
    return Math.round(this.invested * TD.BALANCE.sellRatio);
  }

  /**
   * 在敌人列表中挑选目标：狙击塔优先高血量，其余优先走得最远的
   * @param {Object} game 游戏实例
   * @returns {Object|null} 目标敌人
   */
  findTarget(game) {
    var best = null;
    var bestScore = -1;
    var r2 = this.range * this.range;
    for (var i = 0; i < game.enemies.length; i++) {
      var e = game.enemies[i];
      if (!e.alive || e.team === this.team) continue;
      if (TD.dist2(e.pos, this.pos) > r2) continue;
      var score = this.cfg.kind === 'sniper' ? e.hp : e.travel;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  /**
   * 每帧更新：转向、冷却、开火
   * @param {number} dt 时间步长
   * @param {Object} game 游戏实例
   */
  update(dt, game) {
    if (this.cd > 0) this.cd -= dt;
    if (this.recoil > 0) this.recoil -= dt * 4;

    var target = this.findTarget(game);
    if (target) {
      var ang = TD.angleTo(this.pos, target.pos);
      this.angle = TD.angleLerp(this.angle, ang, dt * 12);
    }
    if (target && this.cd <= 0) {
      this.fire(target, game);
      this.cd = this.cfg.cd;
    }
  }

  /**
   * 开火（按武器类型产生不同表现）
   * @param {Object} target 目标敌人
   * @param {Object} game 游戏实例
   */
  fire(target, game) {
    var cfg = this.cfg;
    this.recoil = 1;

    if (cfg.kind === 'laser') {
      game.damageEnemy(target, this.dmg);
      TD.fx.beam(this.pos, target.pos, cfg.color, 0.18, 5);
      var second = null;
      for (var i = 0; i < game.enemies.length; i++) {
        var e = game.enemies[i];
        if (!e.alive || e === target || e.team === this.team) continue;
        if (TD.dist(e.pos, target.pos) < TD.GRID.cell * 1.2) {
          second = e;
          break;
        }
      }
      if (second) {
        game.damageEnemy(second, this.dmg * 0.5);
        TD.fx.beam(target.pos, second.pos, cfg.color, 0.14, 3);
      }
      TD.audio.sfx('laser');
      return;
    }

    if (cfg.kind === 'tesla') {
      var pts = [this.pos];
      var cur = target;
      var hit = [];
      for (var c = 0; c < cfg.chain; c++) {
        if (!cur || !cur.alive) break;
        var base = cur.pos;
        game.damageEnemy(cur, this.dmg * Math.pow(0.85, c));
        pts.push(base);
        hit.push(cur);
        var next = null;
        for (var j = 0; j < game.enemies.length; j++) {
          var en = game.enemies[j];
          if (!en.alive || en.team === this.team) continue;
          if (hit.indexOf(en) >= 0) continue;
          if (TD.dist(en.pos, base) < TD.GRID.cell * 1.9) {
            next = en;
            break;
          }
        }
        cur = next;
      }
      for (var b = 1; b < pts.length; b++) {
        TD.fx.beam(pts[b - 1], pts[b], cfg.color, 0.16, 3, true);
      }
      TD.audio.sfx('tesla');
      return;
    }

    game.projectiles.push(new TD.Projectile({
      from: this.pos,
      target: target,
      dmg: this.dmg,
      kind: cfg.kind,
      splash: cfg.splash || 0,
      slow: cfg.slow || 0,
      slowDur: cfg.slowDur || 0,
      color: cfg.color,
      team: this.team
    }));
    TD.audio.sfx(cfg.kind === 'shell' ? 'cannon' : 'shoot');
  }

  /**
   * 绘制炮塔
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   * @param {boolean} selected 是否选中（绘制射程圈）
   * @param {number} time 全局时间戳（用于呼吸动画）
   */
  draw(ctx, selected, time) {
    var x = this.pos.x;
    var y = this.pos.y;
    var cfg = this.cfg;
    var teamColor = this.team === 'player' ? cfg.color : '#ff6b8a';

    if (selected) {
      ctx.save();
      ctx.strokeStyle = TD.rgba(teamColor, 0.5);
      ctx.fillStyle = TD.rgba(teamColor, 0.08);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, this.range, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);

    // 底座
    ctx.fillStyle = 'rgba(10, 18, 30, 0.9)';
    ctx.strokeStyle = TD.rgba(teamColor, 0.65);
    ctx.lineWidth = 2;
    TD.roundRect(ctx, -15, -15, 30, 30, 8);
    ctx.fill();
    ctx.stroke();

    // 炮管（随目标旋转，开火时后坐）
    var recoil = Math.max(0, this.recoil) * 4;
    ctx.save();
    ctx.rotate(this.angle);
    ctx.fillStyle = teamColor;
    ctx.shadowColor = teamColor;
    ctx.shadowBlur = 8;
    ctx.fillRect(4 - recoil, -3, 16, 6);
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();

    // 等级星标
    for (var i = 0; i < this.level; i++) {
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(-12 + i * 8, 12, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 呼吸光点
    ctx.globalAlpha = 0.5 + Math.sin(time * 3 + this.cell.gx) * 0.3;
    ctx.fillStyle = teamColor;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
};

/* ================= 子弹 ================= */

/**
 * 子弹：追踪目标，命中后结算伤害（炮弹类附带溅射）
 */
TD.Projectile = class Projectile {
  constructor(opts) {
    this.pos = { x: opts.from.x, y: opts.from.y };
    this.target = opts.target;
    this.dmg = opts.dmg;
    this.kind = opts.kind;
    this.splash = opts.splash || 0;
    this.slow = opts.slow || 0;
    this.slowDur = opts.slowDur || 0;
    this.color = opts.color;
    this.team = opts.team;
    this.speed = this.kind === 'sniper' ? 900 : this.kind === 'shell' ? 520 : 640;
    this.alive = true;
    this.angle = 0;
    this.trail = [];
  }

  /**
   * 每帧更新：追踪并命中
   * @param {number} dt 时间步长
   * @param {Object} game 游戏实例
   */
  update(dt, game) {
    if (!this.target || !this.target.alive) {
      if (this.splash > 0) {
        this.explode(game, this.pos);
      } else {
        this.alive = false;
      }
      return;
    }
    var tp = this.target.pos;
    var dx = tp.x - this.pos.x;
    var dy = tp.y - this.pos.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    this.angle = Math.atan2(dy, dx);
    var step = this.speed * dt;
    if (d <= step + this.target.radius * 0.7) {
      this.explode(game, tp);
      return;
    }
    this.pos.x += (dx / d) * step;
    this.pos.y += (dy / d) * step;
  }

  /**
   * 命中结算：普通子弹单体伤害，炮弹范围伤害
   * @param {Object} game 游戏实例
   * @param {{x:number,y:number}} pos 命中位置
   */
  explode(game, pos) {
    this.alive = false;
    if (this.splash > 0) {
      game.damageArea(pos, this.splash * TD.GRID.cell, this.dmg, { pierce: true });
      TD.fx.explode(pos, this.splash * TD.GRID.cell * 0.8, this.color, 10);
      TD.audio.sfx('boom');
    } else if (this.target && this.target.alive) {
      var killed = game.damageEnemy(this.target, this.dmg, { slow: this.slow, slowDur: this.slowDur });
      TD.fx.particles.push({
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        life: 0.2,
        maxLife: 0.2,
        size: 7,
        color: this.color
      });
      if (killed) this.target = null;
    }
  }

  /**
   * 绘制子弹
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  draw(ctx) {
    ctx.save();
    ctx.fillStyle = this.color;
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 10;
    var size = this.kind === 'shell' ? 5 : 3.2;
    ctx.beginPath();
    ctx.arc(this.pos.x, this.pos.y, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
};

/* ================= 地雷 ================= */

/**
 * 地雷：放置在地面，敌人靠近时引爆
 */
TD.Bomb = class Bomb {
  /**
   * @param {string} kind 炸弹类型键（当前仅 mine 使用）
   * @param {{gx:number,gy:number}} cell 所在格
   */
  constructor(kind, cell) {
    this.kind = kind;
    this.cfg = TD.BOMBS[kind];
    this.cell = { gx: cell.gx, gy: cell.gy };
    this.pos = TD.cellToPixel(cell.gx, cell.gy);
    this.age = 0;
    this.armed = false;
    this.alive = true;
  }

  /**
   * 每帧更新：装填完成检测触发
   * @param {number} dt 时间步长
   * @param {Object} game 游戏实例
   */
  update(dt, game) {
    this.age += dt;
    if (!this.armed && this.age > 0.4) this.armed = true;
    if (!this.armed) return;
    for (var i = 0; i < game.enemies.length; i++) {
      var e = game.enemies[i];
      if (!e.alive || e.team !== 'enemy' || e.flying) continue;
      if (TD.dist(e.pos, this.pos) < TD.GRID.cell * 0.55) {
        this.alive = false;
        game.damageArea(this.pos, this.cfg.radius * TD.GRID.cell, this.cfg.dmg, { pierce: true, groundOnly: true });
        TD.fx.explode(this.pos, this.cfg.radius * TD.GRID.cell, this.cfg.color, 22);
        TD.fx.shake(6);
        TD.audio.sfx('boom');
        game.mineCount = Math.max(0, game.mineCount - 1);
        return;
      }
    }
  }

  /**
   * 绘制地雷（装填中呈灰暗，装填完成后闪烁红灯）
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   * @param {number} time 全局时间戳
   */
  draw(ctx, time) {
    var x = this.pos.x;
    var y = this.pos.y;
    ctx.save();
    ctx.fillStyle = this.armed ? '#3a2c10' : '#222';
    ctx.strokeStyle = this.armed ? this.cfg.color : '#666';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (this.armed && Math.sin(time * 6) > 0) {
      ctx.fillStyle = '#ff4d4d';
      ctx.shadowColor = '#ff4d4d';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
};

/* ================= 基地 ================= */

/**
 * 基地：受到伤害则扣血，血量归零判负
 */
TD.Base = class Base {
  /**
   * @param {string} team 所属阵营
   * @param {{gx:number,gy:number}} cell 所在格
   * @param {number} hp 血量
   */
  constructor(team, cell, hp) {
    this.team = team;
    this.cell = { gx: cell.gx, gy: cell.gy };
    this.pos = TD.cellToPixel(cell.gx, cell.gy);
    this.maxHp = hp;
    this.hp = hp;
    this.shake = 0;
    this.alive = true;
  }

  /**
   * 受到伤害
   * @param {number} dmg 伤害值
   * @param {Object} game 游戏实例
   */
  hit(dmg, game) {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.shake = 0.4;
    TD.fx.explode(this.pos, 26, this.team === 'player' ? '#5ee7ff' : '#ff6b8a', 8);
    TD.fx.shake(4);
    TD.audio.sfx('leak');
    if (this.hp <= 0) {
      this.alive = false;
      TD.fx.explode(this.pos, 80, '#ff4d6d', 40);
      TD.fx.shake(16);
      TD.audio.sfx('boom');
    }
  }

  /**
   * 绘制基地
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   * @param {number} time 全局时间戳
   */
  draw(ctx, time) {
    var x = this.pos.x;
    var y = this.pos.y;
    var color = this.team === 'player' ? '#3ee08f' : '#ff6b8a';
    var offset = this.shake > 0 ? TD.rnd(-3, 3) : 0;
    if (this.shake > 0) this.shake -= 0.02;

    ctx.save();
    ctx.translate(offset, offset);

    // 外环
    ctx.strokeStyle = TD.rgba(color, 0.5);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 22 + Math.sin(time * 2) * 2, 0, Math.PI * 2);
    ctx.stroke();

    // 核心
    ctx.fillStyle = TD.rgba(color, 0.22);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 血量条
    var w = 46;
    var by = y + 30;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x - w / 2, by, w, 5);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, by, w * (this.hp / this.maxHp), 5);
  }
};
