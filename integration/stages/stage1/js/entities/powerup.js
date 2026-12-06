/**
 * powerup.js —— 跑酷 / 通用道具实体
 * 类型：speed（加速）、doubleJump（二段跳）、shield（护盾）、magnet（磁铁吸金币）
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

SK.Entities.Powerup = class {
  /**
   * @param {object} o {type, x, y}
   */
  constructor(o) {
    this.type = o.type || 'speed';
    this.x = o.x;
    this.y = o.y;
    this.w = 22;
    this.h = 22;
    this.collected = false;
    this.bobT = Math.random() * Math.PI * 2;
  }

  /** 每帧更新（漂浮动画） */
  update(dt) {
    this.bobT += dt * 3;
  }

  /** 绘制道具（菱形 + 类型色） */
  draw(ctx) {
    const colors = { speed: '#5ad1ff', doubleJump: '#ffd166', shield: '#9be3a0', magnet: '#ff8ab8' };
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2 + Math.sin(this.bobT) * 3;
    SK.Core.R.diamond(ctx, cx, cy, 12, colors[this.type] || '#fff');
    // 类型首字母
    ctx.fillStyle = '#0b0f14';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = { speed: 'S', doubleJump: 'J', shield: 'D', magnet: 'M' }[this.type] || '?';
    ctx.fillText(label, cx, cy + 1);
  }
};
