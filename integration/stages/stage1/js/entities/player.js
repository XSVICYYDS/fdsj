/**
 * player.js —— 玩家控制器：输入、移动、跳跃、受击、动画状态
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

SK.Entities.Player = class {
  /**
   * @param {object} o {id, team, color, name, x, y, isBot}
   */
  constructor(o) {
    o = o || {};
    this.id = o.id || 1;
    this.team = o.team || ('p' + this.id);
    this.color = o.color || SK.COLORS['p' + this.id] || SK.COLORS.ai;
    this.name = o.name || ('玩家 ' + this.id);
    this.isBot = !!o.isBot;
    this.skin = o.skin || (SK.SETTINGS && SK.SETTINGS.skin) || 'classic';
    this.w = SK.CONF.HIT_W;
    this.h = SK.CONF.HIT_H;
    this.maxHp = SK.CONF.HP_MAX;
    this.reset(o.x || 100, o.y || 500);
    this.input = {
      left: false, right: false, up: false, down: false,
      action: false, actionPressed: false, switchPressed: false,
      interactPressed: false, dash: false
    };
    this.dashCd = 0;
    this.dashT = 0;
    this.stepTimer = 0;
  }

  /** 重置状态到指定位置（保留击杀等统计） */
  reset(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.ground = null;
    this.face = 1;
    this.hp = this.maxHp;
    this.dead = false;
    this.invuln = 0;
    this.hurtTimer = 0;
    this.state = 'idle';
    this.animT = 0;
    this.crouch = false;
    this.aim = 0;
    this.aiming = false;
    this.meleeTimer = 0;
    this.meleeProgress = 0;
    this.shootFlash = 0;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.regenT = 0;
    this.dashCd = 0;
    this.dashT = 0;
    // 增益 buff 计时（秒）
    this.buffs = { speed: 0, doubleJump: 0, shield: 0, magnet: 0 };
    this.jumpsLeft = 1;       // 二段跳剩余次数
    this.armor = 0;           // 护盾护甲值（枪战）
  }

  /** 读取人类输入（AI 玩家不调用） */
  readInput() {
    this.input = SK.Core.Input.snapshot(this.id);
  }

  /** AI 设置虚拟输入（部分覆盖） */
  setInput(partial) {
    const base = {
      left: false, right: false, up: false, down: false,
      action: false, actionPressed: false, switchPressed: false,
      interactPressed: false, dash: false
    };
    this.input = Object.assign(base, partial || {});
  }

  /**
   * 每帧更新：状态计时 + 移动 + 物理 + 动画
   * @param {number} dt
   * @param {Array} solids 碰撞矩形
   * @param {object} cfg {speed, jumpVy, gravity, jumpOnAction, dropThrough, oneway}
   */
  update(dt, solids, cfg) {
    cfg = cfg || {};
    if (this.dead) {
      this.updateTimers(dt);
      this.state = 'dead';
      this.animT += dt;
      return;
    }
    if (!this.isBot) this.readInput();
    this.updateTimers(dt);

    const st = this.input;
    const speedMul = this.buffs.speed > 0 ? 1.5 : 1;
    const speed = (cfg.speed || SK.CONF.MOVE_SPEED) * speedMul;
    let dir = (st.right ? 1 : 0) - (st.left ? 1 : 0);
    if (dir !== 0) this.face = dir;

    // ---- 冲刺冲刺 ----
    if (cfg.dash !== false) {
      this.dashCd = Math.max(0, this.dashCd - dt);
      if (st.dash && this.dashCd <= 0 && this.onGround) {
        this.dashT = 0.16;
        this.dashCd = 1.1;
        SK.Core.Audio.play('step');
      }
    }

    if (this.dashT > 0) {
      this.dashT -= dt;
      this.vx = this.face * 480;
    } else if (this.onGround) {
      this.vx = dir * speed;
    } else {
      const target = dir * speed;
      this.vx = SK.Util.clamp(this.vx + dir * SK.CONF.AIR_ACCEL * dt, -speed * 1.35, speed * 1.35);
      if (dir === 0) this.vx = SK.Util.damp(this.vx, 0, 3, dt);
    }

    // ---- 跳跃（土狼时间 + 输入缓冲 + 二段跳）----
    const jumpPressed = st.up || (cfg.jumpOnAction !== false && st.actionPressed);
    if (this.onGround) {
      this.coyote = SK.CONF.COYOTE_TIME;
      this.jumpsLeft = this.buffs.doubleJump > 0 ? 2 : 1;
    } else {
      this.coyote = Math.max(0, this.coyote - dt);
    }

    if (jumpPressed) this.jumpBuf = SK.CONF.JUMP_BUFFER;
    else this.jumpBuf = Math.max(0, this.jumpBuf - dt);

    if (this.jumpBuf > 0 && cfg.allowJump !== false) {
      if (this.coyote > 0) {
        // 地面跳
        this.vy = cfg.jumpVy || SK.CONF.JUMP_VY;
        this.onGround = false;
        this.coyote = 0;
        this.jumpBuf = 0;
        this.jumpsLeft = Math.max(0, this.jumpsLeft - 1);
        SK.Core.Audio.play('jump');
      } else if (this.jumpsLeft > 0) {
        // 二段跳
        this.vy = (cfg.jumpVy || SK.CONF.JUMP_VY) * 0.9;
        this.jumpsLeft--;
        this.jumpBuf = 0;
        SK.Core.Audio.play('jump');
      }
    }

    // ---- 物理 ----
    SK.Core.Physics.move(this, dt, solids || [], {
      gravity: cfg.gravity != null ? cfg.gravity : SK.CONF.GRAVITY,
      dropThrough: !!st.down && cfg.oneway !== false
    });

    this.crouch = !!st.down && this.onGround;

    // 脚步声
    if (this.onGround && Math.abs(this.vx) > 60) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.26;
        SK.Core.Audio.play('step');
      }
    }

    // ---- 动画状态 ----
    this.aiming = false;
    this.animT += dt;
    this.updateState();
  }

  /** 更新各类计时器与自然回血 */
  updateTimers(dt) {
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this.meleeTimer = Math.max(0, this.meleeTimer - dt);
    this.shootFlash = Math.max(0, this.shootFlash - dt);
    this.meleeProgress = this.meleeTimer > 0 ? 1 - this.meleeTimer / 0.28 : 0;

    // 递减所有 buff
    if (this.buffs) {
      for (const k in this.buffs) this.buffs[k] = Math.max(0, this.buffs[k] - dt);
    }

    if (this.hp > 0 && this.hp < this.maxHp) {
      if (this.regenT > 0) {
        this.regenT -= dt;
      } else {
        this.hp = Math.min(this.maxHp, this.hp + SK.CONF.REGEN_RATE * dt);
      }
    }
  }

  /** 根据运动状态切换动画 */
  updateState() {
    if (this.hurtTimer > 0) this.state = 'hurt';
    else if (this.meleeTimer > 0) this.state = 'melee';
    else if (this.shootFlash > 0 || this.aiming) this.state = 'shoot';
    else if (!this.onGround) this.state = this.vy < 0 ? 'jump' : 'fall';
    else if (this.crouch) this.state = 'crouch';
    else if (Math.abs(this.vx) > 50) this.state = 'run';
    else this.state = 'idle';
  }

  /**
   * 受到伤害
   * @param {number} dmg 伤害值
   * @param {number} dirX 伤害来源方向（-1 左侧 / 1 右侧）
   * @param {object} opt {reduce 减伤比例, invuln 无敌时间, knock 击退强度}
   * @returns {boolean} 是否真正造成了伤害
   */
  takeDamage(dmg, dirX, opt) {
    opt = opt || {};
    if (this.dead || this.invuln > 0) return false;
    // 护盾 buff 完全免疫一次
    if (this.buffs && this.buffs.shield > 0) {
      this.buffs.shield = 0;
      SK.Core.Audio.play('deny');
      return false;
    }
    let reduce = opt.reduce || 0;
    // 护甲值吸收伤害
    let real = dmg;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, real * 0.6);
      this.armor -= absorbed;
      real -= absorbed;
    }
    real = Math.max(1, Math.round(real * (1 - reduce)));
    this.hp -= real;
    this.invuln = opt.invuln != null ? opt.invuln : 0.4;
    this.hurtTimer = 0.18;
    this.regenT = SK.CONF.REGEN_DELAY;

    const knock = opt.knock != null ? opt.knock : 170;
    this.vx = (dirX || 1) * knock;
    if (this.onGround) this.vy = -150;

    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.state = 'dead';
      SK.Core.Audio.play('die');
    } else {
      SK.Core.Audio.play('hit');
    }
    return true;
  }

  /** 恢复生命 */
  heal(n) {
    this.hp = Math.min(this.maxHp, this.hp + n);
  }

  /**
   * 应用一个 buff
   * @param {string} type speed|doubleJump|shield|magnet
   * @param {number} duration 秒
   */
  applyBuff(type, duration) {
    if (!this.buffs) this.buffs = {};
    this.buffs[type] = Math.max(this.buffs[type] || 0, duration);
    if (type === 'doubleJump') this.jumpsLeft = 2;
  }

  /** 触发一次近战挥砍动画 */
  swing() {
    this.meleeTimer = 0.28;
    this.state = 'melee';
    SK.Core.Audio.play('melee');
  }

  /**
   * 绘制（含无敌闪烁与名牌）
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} opt {showName, nameColor, alpha}
   */
  draw(ctx, opt) {
    opt = opt || {};
    if (this.invuln > 0 && Math.floor(this.invuln * 24) % 2 === 0 && !this.dead) return;

    SK.Entities.Stickman.draw(ctx, {
      x: this.x,
      y: this.y,
      w: this.w,
      h: this.h,
      face: this.face,
      state: this.state,
      animT: this.animT,
      color: this.color,
      bodyColor: opt.bodyColor,
      skin: this.skin,
      aim: this.state === 'shoot' ? (this.aim || (this.face > 0 ? 0 : Math.PI)) : null,
      melee: this.state === 'melee' ? this.meleeProgress : null,
      hurt: this.hurtTimer > 0
    });

    if (opt.showName && !this.dead) {
      SK.Core.R.text(ctx, this.name, this.x + this.w / 2, this.y - 8, {
        size: 11, align: 'center', color: opt.nameColor || 'rgba(220,235,250,0.9)'
      });
    }
  }
};
