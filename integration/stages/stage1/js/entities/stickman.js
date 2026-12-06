/**
 * stickman.js —— 火柴人骨骼绘制与程序化动画
 * 以“脚底中心”为原点计算各关节，支持跑动 / 跳跃 / 蹲下 / 挥砍 / 射击 / 死亡姿态。
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

SK.Entities.Stickman = {
  /**
   * 绘制火柴人
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} o 参数
   *   x,y,w,h    碰撞盒
   *   face       朝向 1/-1
   *   state      idle|run|jump|fall|crouch|melee|shoot|hurt|dead
   *   animT      动画计时
   *   color      头部队伍颜色
   *   bodyColor  身体线条颜色
   *   aim        瞄准弧度（0 朝右）
   *   melee      挥砍进度 0..1
   *   weapon     当前武器 key
   */
  draw(ctx, o) {
    const H = o.h * (o.state === 'crouch' ? 0.76 : 1);
    const cx = o.x + o.w / 2;
    const feet = o.y + o.h;
    const f = o.face || 1;
    // 皮肤覆盖：若指定 skin 且其 head 非 null，则用皮肤色替换头部色
    const skin = (o.skin && SK.SKINS && SK.SKINS[o.skin]) ? SK.SKINS[o.skin] : null;
    const headColor = (skin && skin.head != null) ? skin.head : o.color;
    const body = (skin && skin.body) ? skin.body : (o.bodyColor || SK.COLORS.body);
    const lw = (skin && skin.lineWidth) ? skin.lineWidth : 3;

    // 世界坐标关键点
    const hip = { x: cx, y: feet - H * 0.42 };
    const neck = { x: cx, y: feet - H * 0.86 };
    const headR = H * 0.145;
    const head = { x: cx, y: neck.y - headR * 0.9 };
    const shoulder = { x: cx, y: neck.y + H * 0.06 };

    // ---- 腿部 ----
    let lFoot = { x: cx - 8, y: feet };
    let rFoot = { x: cx + 8, y: feet };
    let lKnee = { x: cx - 6, y: feet - H * 0.2 };
    let rKnee = { x: cx + 6, y: feet - H * 0.2 };

    if (o.state === 'run') {
      const s = Math.sin((o.animT || 0) * 15);
      const c = Math.cos((o.animT || 0) * 15);
      lFoot = { x: cx - 7 + s * 10 * f, y: feet - Math.max(0, c) * 7 };
      rFoot = { x: cx + 7 - s * 10 * f, y: feet - Math.max(0, -c) * 7 };
      lKnee = { x: (hip.x + lFoot.x) / 2 - 3 * f, y: (hip.y + lFoot.y) / 2 };
      rKnee = { x: (hip.x + rFoot.x) / 2 + 3 * f, y: (hip.y + rFoot.y) / 2 };
    } else if (o.state === 'jump' || o.state === 'fall') {
      lFoot = { x: cx - 6, y: feet - H * 0.06 };
      rFoot = { x: cx + 9, y: feet - H * 0.16 };
      lKnee = { x: cx - 6, y: feet - H * 0.22 };
      rKnee = { x: cx + 8, y: feet - H * 0.24 };
    } else if (o.state === 'dead') {
      lFoot = { x: cx - 14, y: feet - 4 };
      rFoot = { x: cx + 16, y: feet - 2 };
      lKnee = { x: cx - 8, y: feet - 8 };
      rKnee = { x: cx + 9, y: feet - 6 };
    }

    // ---- 手臂 ----
    let lHand, rHand, lElbow, rElbow;

    if (o.state === 'shoot' && o.aim != null) {
      const a = o.aim;
      const len = H * 0.34;
      const gunX = shoulder.x + Math.cos(a) * len;
      const gunY = shoulder.y + Math.sin(a) * len;
      lHand = { x: gunX - Math.cos(a) * 4, y: gunY - 2 };
      rHand = { x: gunX, y: gunY };
      lElbow = { x: shoulder.x + Math.cos(a) * len * 0.55 + 2, y: shoulder.y + Math.sin(a) * len * 0.55 + 3 };
      rElbow = { x: shoulder.x + Math.cos(a) * len * 0.6, y: shoulder.y + Math.sin(a) * len * 0.6 + 5 };
    } else if (o.state === 'melee') {
      const t = o.melee != null ? o.melee : 0.5;
      const swing = -1.6 + t * 2.6;         // 从后上方挥到前下方
      const a = swing * f;
      const len = H * 0.36;
      rHand = { x: shoulder.x + Math.cos(a) * len * f, y: shoulder.y + Math.sin(a) * len };
      rElbow = { x: shoulder.x + Math.cos(a) * len * 0.55 * f, y: shoulder.y + Math.sin(a) * len * 0.55 };
      lHand = { x: shoulder.x - 6 * f, y: shoulder.y + H * 0.2 };
      lElbow = { x: shoulder.x - 4 * f, y: shoulder.y + H * 0.12 };
    } else if (o.state === 'run') {
      const s = Math.sin((o.animT || 0) * 15);
      lElbow = { x: cx - 5 * f - s * 4, y: shoulder.y + H * 0.12 };
      lHand = { x: cx - 7 * f - s * 7, y: shoulder.y + H * 0.24 };
      rElbow = { x: cx + 5 * f + s * 4, y: shoulder.y + H * 0.12 };
      rHand = { x: cx + 7 * f + s * 7, y: shoulder.y + H * 0.24 };
    } else if (o.state === 'jump' || o.state === 'fall') {
      lElbow = { x: cx - 8, y: shoulder.y + H * 0.02 };
      lHand = { x: cx - 13, y: shoulder.y - H * 0.12 };
      rElbow = { x: cx + 8, y: shoulder.y + H * 0.02 };
      rHand = { x: cx + 13, y: shoulder.y - H * 0.12 };
    } else {
      lElbow = { x: cx - 5 * f, y: shoulder.y + H * 0.12 };
      lHand = { x: cx - 6 * f, y: shoulder.y + H * 0.2 };
      rElbow = { x: cx + 5 * f, y: shoulder.y + H * 0.12 };
      rHand = { x: cx + 6 * f, y: shoulder.y + H * 0.2 };
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = o.hurt ? '#ff6b6b' : body;
    ctx.lineWidth = lw;

    // 腿部
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(lKnee.x, lKnee.y); ctx.lineTo(lFoot.x, lFoot.y);
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(rKnee.x, rKnee.y); ctx.lineTo(rFoot.x, rFoot.y);
    ctx.stroke();

    // 躯干
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(neck.x, neck.y);
    ctx.stroke();

    // 手臂
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y); ctx.lineTo(lElbow.x, lElbow.y); ctx.lineTo(lHand.x, lHand.y);
    ctx.moveTo(shoulder.x, shoulder.y); ctx.lineTo(rElbow.x, rElbow.y); ctx.lineTo(rHand.x, rHand.y);
    ctx.stroke();

    // 武器（射击时画一把枪，近战时画一道剑光）
    if (o.state === 'shoot' && o.aim != null) {
      const a = o.aim;
      const gunLen = 15;
      const gx = rHand.x;
      const gy = rHand.y;
      ctx.strokeStyle = '#cfd8e3';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + Math.cos(a) * gunLen, gy + Math.sin(a) * gunLen);
      ctx.stroke();
      ctx.fillStyle = o.color;
      ctx.beginPath();
      ctx.arc(gx + Math.cos(a) * gunLen, gy + Math.sin(a) * gunLen, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.state === 'melee') {
      ctx.strokeStyle = 'rgba(255, 240, 190, 0.85)';
      ctx.lineWidth = 2;
      const t = o.melee != null ? o.melee : 0.5;
      const arc = -1.0 + t * 2.2;
      ctx.beginPath();
      ctx.arc(shoulder.x, shoulder.y, H * 0.42, arc - 0.5, arc + 0.5);
      ctx.stroke();
    }

    // 头部
    ctx.fillStyle = headColor;
    ctx.beginPath();
    ctx.arc(head.x, head.y, headR + 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,12,18,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // ---- 皮肤装饰 ----
    if (skin && skin.accessory === 'scarf') {
      // 忍者头巾 + 飘带
      ctx.fillStyle = '#c0392b';
      ctx.beginPath();
      ctx.arc(head.x, head.y - headR * 0.3, headR + 1.6, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c0392b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(head.x - f * headR, head.y - 2);
      ctx.lineTo(head.x - f * (headR + 12), head.y + 6 + Math.sin(o.animT * 8) * 2);
      ctx.stroke();
    } else if (skin && skin.accessory === 'armor') {
      // 机甲护甲板
      ctx.fillStyle = 'rgba(180,200,220,0.85)';
      ctx.fillRect(hip.x - 7, hip.y - 2, 14, 10);
      ctx.strokeStyle = 'rgba(120,140,160,0.9)';
      ctx.lineWidth = 1;
      ctx.strokeRect(hip.x - 7, hip.y - 2, 14, 10);
    }

    // 简单的朝向眼睛
    ctx.fillStyle = 'rgba(10,14,20,0.85)';
    ctx.beginPath();
    ctx.arc(head.x + f * (headR * 0.45), head.y - 1, 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
};
