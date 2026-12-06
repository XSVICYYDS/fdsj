/**
 * boxing.js —— 拳击格斗模式
 * 近身对战：拳（轻击）、脚（重击）、格挡、闪避、必杀技（能量满）。
 */
window.SK = window.SK || {};
SK.Modes = SK.Modes || {};

SK.Modes.Boxing = class {
  /**
   * @param {object} o {players, style, level}
   */
  constructor(o = {}) {
    this.players = o.players || 1;
    this.style = o.style || 'solo';
    this.level = Math.max(1, o.level || 1);
    this.world = { w: SK.CONF.W, h: SK.CONF.H };
    this.fighters = [];
    this.state = 'playing';
    this.round = this.level;
    this.comboMsg = '';
    this.comboT = 0;
    // 整合版新增：数值飘字、命中闪光与打击顿帧（对齐《火柴人大战》反馈节奏）
    this.floaters = [];
    this.flash = null;
    this.hitStop = 0;
    // 随关卡提升：对手更耐打、攻击更快更重
    const diff = Math.min(1, (this.level - 1) / 499);
    this.oppHp = Math.round(120 + diff * 180);
    this.oppDmgMul = 1 + diff * 0.8;
    this.oppSpeedMul = 1 + diff * 0.5;

    this.fighters.push(this._makeFighter(1, SK.COLORS.p1, 400, 540, false));
    if (this.players === 2) {
      this.fighters.push(this._makeFighter(2, SK.COLORS.p2, SK.CONF.W - 400, 540, false));
    } else {
      this.fighters.push(this._makeFighter(2, SK.COLORS.ai, SK.CONF.W - 400, 540, true));
    }
  }

  /** 创建格斗者 */
  _makeFighter(id, color, x, y, isBot) {
    const p = new SK.Entities.Player({ id, color, name: 'P' + id, x, y, isBot });
    p.maxHp = isBot ? this.oppHp : 120;
    p.hp = p.maxHp;
    p.energy = 0;            // 能量槽 0..100
    p.combo = 0;             // 连击数
    p.comboT = 0;            // 连击计时
    p.attackCd = 0;          // 攻击冷却
    p.blocking = false;      // 格挡中
    p.dodgeT = 0;            // 闪避无敌时间
    p.dodgeVx = 0;
    p.face = x < SK.CONF.W / 2 ? 1 : -1;
    return p;
  }

  /** 每帧更新 */
  update(dt) {
    if (this.state === 'over') return;
    // 命中瞬间短暂停顿，强化打击重量感
    if (this.hitStop > 0) { this.hitStop -= dt; return; }

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t -= dt;
      f.y -= 42 * dt;
      if (f.t <= 0) this.floaters.splice(i, 1);
    }
    if (this.flash) {
      this.flash.t -= dt;
      if (this.flash.t <= 0) this.flash = null;
    }

    const groundY = 600;
    const solids = [{ x: 0, y: groundY, w: SK.CONF.W, h: 120 }];

    for (const p of this.fighters) {
      if (p.isBot) this._botAI(p, dt);
      else this._humanInput(p);
      p.attackCd = Math.max(0, p.attackCd - dt);
      p.comboT = Math.max(0, p.comboT - dt);
      if (p.comboT <= 0) p.combo = 0;
      p.dodgeT = Math.max(0, p.dodgeT - dt);

      // 闪避位移
      if (p.dodgeT > 0) {
        p.x += p.dodgeVx * dt;
        p.invuln = Math.max(p.invuln, p.dodgeT);
      }

      p.update(dt, solids, { gravity: SK.CONF.GRAVITY * 0.8, speed: 220 });
      p.x = SK.Util.clamp(p.x, 20, SK.CONF.W - p.w - 20);

      // 朝向对手
      const opp = this.fighters.find(f => f.id !== p.id);
      if (opp) p.face = opp.x > p.x ? 1 : -1;
    }

    // 碰撞攻击判定
    for (const p of this.fighters) {
      if (p._pendingHit) {
        this._resolveHit(p, p._pendingHit);
        p._pendingHit = null;
      }
    }

    this.comboT = Math.max(0, this.comboT - dt);
  }

  /** 人类玩家输入映射到格斗动作 */
  _humanInput(p) {
    const st = SK.Core.Input.snapshot(p.id);
    p.input = st;
    p.blocking = !!st.down && p.onGround;
    // 拳（动作键，短按）
    if (st.actionPressed && p.attackCd <= 0 && !p.blocking) {
      this._attack(p, 'punch');
    }
    // 脚（交互键）
    if (st.interactPressed && p.attackCd <= 0 && !p.blocking) {
      this._attack(p, 'kick');
    }
    // 闪避（冲刺键）
    if (st.dash && p.attackCd <= 0 && p.dodgeT <= 0) {
      p.dodgeT = 0.28;
      p.attackCd = 0.4;
      p.dodgeVx = p.face * 380;
      SK.Core.Audio.play('step');
    }
    // 必杀（切换键，能量满）
    if (st.switchPressed && p.energy >= 100) {
      this._ultimate(p);
    }
  }

  /** 简单 AI */
  _botAI(p, dt) {
    const opp = this.fighters.find(f => f.id !== p.id);
    if (!opp) return;
    const dx = opp.x - p.x;
    const dist = Math.abs(dx);
    let input = { left: false, right: false, actionPressed: false, interactPressed: false, down: false, dash: false };
    if (dist > 80) {
      input.left = dx < -10;
      input.right = dx > 10;
    } else {
      // 近身：攻击或格挡
      if (Math.random() < 0.04) input.actionPressed = true;
      else if (Math.random() < 0.02) input.interactPressed = true;
      else if (Math.random() < 0.03) input.down = true;
      else if (Math.random() < 0.01) input.dash = true;
    }
    p.setInput(input);
    p.blocking = !!input.down;
    if (input.actionPressed && p.attackCd <= 0) this._attack(p, 'punch', this.oppDmgMul, this.oppSpeedMul);
    if (input.interactPressed && p.attackCd <= 0) this._attack(p, 'kick', this.oppDmgMul, this.oppSpeedMul);
    if (p.energy >= 100 && Math.random() < 0.05) this._ultimate(p);
    if (input.dash && p.dodgeT <= 0) {
      p.dodgeT = 0.28; p.attackCd = 0.4; p.dodgeVx = -p.face * 380;
    }
  }

  /**
   * 执行攻击
   * @param {object} p 攻击者
   * @param {string} type punch|kick
   * @param {number} [dmgMul] 伤害倍率
   * @param {number} [cdMul] 冷却倍率（越快越小）
   */
  _attack(p, type, dmgMul, cdMul) {
    const dmg = Math.round((type === 'punch' ? 8 : 16) * (dmgMul || 1));
    const range = type === 'punch' ? 50 : 60;
    const cd = (type === 'punch' ? 0.35 : 0.55) / (cdMul || 1);
    p.attackCd = cd;
    p.state = 'melee';
    p.meleeTimer = cd * 0.6;
    SK.Core.Audio.play(type === 'punch' ? 'melee' : 'hit');
    p._pendingHit = { type, damage: dmg, range };
  }

  /** 必杀技 */
  _ultimate(p) {
    p.energy = 0;
    p.attackCd = 0.8;
    SK.Core.Audio.play('sniper');
    SK.UI.toast('必杀技！');
    p._pendingHit = { type: 'ult', damage: 40, range: 100 };
  }

  /** 解析命中 */
  _resolveHit(attacker, hit) {
    const opp = this.fighters.find(f => f.id !== attacker.id);
    if (!opp) return;
    const dx = (opp.x + opp.w / 2) - (attacker.x + attacker.w / 2);
    if (Math.sign(dx) !== attacker.face || Math.abs(dx) > hit.range) return;
    if (opp.dodgeT > 0) return;
    // 格挡减伤
    let dmg = hit.damage;
    if (opp.blocking && hit.type !== 'ult') {
      dmg *= 0.2;
      opp.energy = Math.min(100, opp.energy + 8);
      SK.Core.Audio.play('deny');
    } else {
      opp.combo = 0;
      attacker.combo++;
      attacker.comboT = 1.5;
      attacker.energy = Math.min(100, attacker.energy + 12);
      opp.energy = Math.min(100, opp.energy + 5);
    }
    // 连击加成
    if (attacker.combo > 1) dmg *= 1 + attacker.combo * 0.1;
    opp.takeDamage(dmg, attacker.face, { invuln: 0.3, knock: hit.type === 'ult' ? 300 : 120 });
    const hx = opp.x + opp.w / 2;
    const hy = opp.y + opp.h / 2;
    this.floaters.push({
      x: hx, y: hy - 12, t: 0.8,
      text: '−' + Math.round(dmg),
      color: hit.type === 'ult' ? '#ffd166' : (opp.blocking ? '#9fb4c8' : '#ff8b6b')
    });
    this.flash = { x: hx, y: hy, t: hit.type === 'ult' ? 0.12 : 0.07 };
    this.hitStop = hit.type === 'ult' ? 0.1 : 0.045;
    if (SK.Core.Audio && SK.Core.Audio.play) SK.Core.Audio.play('hit');
    if (attacker.combo >= 3) {
      this.comboMsg = attacker.combo + ' 连击！';
      this.comboT = 1;
    }
    if (opp.hp <= 0) {
      this._endMatch(attacker);
    }
  }

  /** 结束对局 */
  _endMatch(winner) {
    this.state = 'over';
    SK.Core.Audio.play(winner.id === 1 ? 'win' : 'lose');
    if (winner.id === 1) SK.Achievements.unlock('boxing_ko');
    SK.UI.Overlay.result({
      title: '玩家 ' + winner.id + ' 获胜！',
      desc: 'KO！拳击对决结束',
      stats: [
        { k: 'P1 血量', v: Math.ceil(this.fighters[0].hp) },
        { k: 'P2 血量', v: Math.ceil(this.fighters[1].hp) }
      ],
      actions: [
        { label: '再战一场', action: () => SK.App.startBoxing({ players: this.players, style: this.style }) },
        { label: '返回主菜单', action: () => SK.App.toMenu() }
      ]
    });
  }

  /** 绘制 */
  render(ctx) {
    // 擂台背景
    SK.Core.R.gradient(ctx, 0, 0, SK.CONF.W, SK.CONF.H, '#2a1a2a', '#100818');
    // 擂台
    ctx.fillStyle = '#7a4a2a';
    ctx.fillRect(60, 560, SK.CONF.W - 120, 60);
    ctx.fillStyle = '#9a6a3a';
    ctx.fillRect(60, 560, SK.CONF.W - 120, 8);
    // 围绳
    ctx.strokeStyle = 'rgba(200,200,200,0.6)';
    ctx.lineWidth = 3;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      ctx.moveTo(60, 470 + r * 22);
      ctx.lineTo(SK.CONF.W - 60, 470 + r * 22);
      ctx.stroke();
    }

    // 格斗者
    for (const p of this.fighters) {
      p.draw(ctx, { showName: true });
      // 格挡标识
      if (p.blocking) {
        ctx.strokeStyle = 'rgba(120,200,255,0.7)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.y + p.h / 2, p.w, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 命中闪光：短促的十字亮线，出现在受击者躯干
    if (this.flash) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, this.flash.t * 12));
      ctx.strokeStyle = '#fff3d6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(this.flash.x - 16, this.flash.y);
      ctx.lineTo(this.flash.x + 16, this.flash.y);
      ctx.moveTo(this.flash.x, this.flash.y - 16);
      ctx.lineTo(this.flash.x, this.flash.y + 16);
      ctx.stroke();
      ctx.restore();
    }
    // 数值飘字
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, f.t * 2));
      SK.Core.R.text(ctx, f.text, f.x, f.y, {
        size: 26, align: 'center', color: f.color, weight: 800
      });
      ctx.restore();
    }

    // HUD：血条 + 能量条
    this._drawFighterHUD(ctx, this.fighters[0], 40, 40, 1);
    this._drawFighterHUD(ctx, this.fighters[1], SK.CONF.W - 340, 40, -1);

    // 连击提示
    if (this.comboT > 0) {
      SK.Core.R.text(ctx, this.comboMsg, SK.CONF.W / 2, SK.CONF.H / 2 - 40, {
        size: 48, align: 'center', color: '#ffd166', weight: 800
      });
    }
  }

  /** 绘制单个格斗者 HUD */
  _drawFighterHUD(ctx, p, x, y, align) {
    SK.Core.R.text(ctx, 'P' + p.id, x + (align > 0 ? 0 : 300), y - 6, {
      size: 16, color: p.color, align: align > 0 ? 'left' : 'right', weight: 700
    });
    SK.Core.R.bar(ctx, x, y, 300, 18, p.hp / p.maxHp, '#e14b4b', { r: 4 });
    SK.Core.R.bar(ctx, x, y + 22, 300, 8, p.energy / 100, '#ffd166', { r: 3 });
    SK.Core.R.text(ctx, Math.ceil(p.hp) + ' / ' + p.maxHp, x + 150, y + 14, {
      size: 12, align: 'center', color: '#fff'
    });
  }

  destroy() {}
};
