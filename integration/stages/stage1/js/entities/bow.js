/**
 * bow.js —— 弓实体（附加在玩家身上，用于蓄力与瞄准）
 * charge: 0..1 蓄力进度，蓄力越满箭速越快。
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

SK.Entities.Bow = class {
  constructor() {
    this.charge = 0;
    this.charging = false;
  }

  /** 开始蓄力 */
  startCharge() {
    this.charging = true;
  }

  /** 停止蓄力并返回释放（0..1） */
  release() {
    const c = this.charge;
    this.charging = false;
    this.charge = 0;
    return c;
  }

  /** 每帧更新蓄力进度 */
  update(dt) {
    if (this.charging) {
      this.charge = Math.min(1, this.charge + dt * 1.6);
    }
  }

  /**
   * 绘制弓（在玩家肩部位置，跟随瞄准方向）
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x 肩部 x
   * @param {number} y 肩部 y
   * @param {number} angle 瞄准角度
   * @param {number} charge 蓄力 0..1
   * @param {string} [bowColor] 弓臂颜色（随箭矢类型变化）
   */
  draw(ctx, x, y, angle, charge, bowColor) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const pull = charge * 8;
    // 弓臂
    ctx.strokeStyle = bowColor || '#a07040';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, -Math.PI / 2.2, Math.PI / 2.2);
    ctx.stroke();
    // 弓弦
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(18 * Math.cos(-Math.PI / 2.2), 18 * Math.sin(-Math.PI / 2.2));
    ctx.lineTo(-pull, 0);
    ctx.lineTo(18 * Math.cos(Math.PI / 2.2), 18 * Math.sin(Math.PI / 2.2));
    ctx.stroke();
    ctx.restore();
  }
};
