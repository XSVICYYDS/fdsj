/**
 * car.js —— 赛车实体（俯视角，简化车辆物理）
 * 含速度、朝向角速度、漂移。
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

SK.Entities.Car = class {
  /**
   * @param {object} o {x, y, angle, color, isBot}
   */
  constructor(o) {
    this.x = o.x;
    this.y = o.y;
    this.angle = o.angle || 0;
    this.color = o.color || SK.COLORS.p1;
    this.isBot = !!o.isBot;
    this.w = SK.RACING.carW;
    this.h = SK.RACING.carH;
    this.speed = 0;
    this.vx = 0;
    this.vy = 0;
    this.angularVel = 0;
    this.drifting = false;
    this.lap = 0;
    this.checkpoint = 0;
    this.finished = false;
  }

  /**
   * 每帧更新
   * @param {number} dt
   * @param {object} input {accel, brake, left, right}
   */
  update(dt, input) {
    const R = SK.RACING;
    if (this.finished) return;

    // 加速 / 刹车
    if (input.accel) this.speed += R.accel * dt;
    else if (input.brake) this.speed -= R.brake * dt;
    else this.speed *= Math.pow(R.friction, dt * 60);

    this.speed = SK.Util.clamp(this.speed, -R.maxSpeed * 0.4, R.maxSpeed);

    // 转向（速度越快转向越灵敏，但有上限）
    const turnFactor = SK.Util.clamp(Math.abs(this.speed) / R.maxSpeed, 0.2, 1);
    if (input.left) this.angularVel = -R.turnSpeed * turnFactor;
    else if (input.right) this.angularVel = R.turnSpeed * turnFactor;
    else this.angularVel *= 0.8;

    this.angle += this.angularVel * dt;

    // 漂移：方向键 + 高速时侧滑
    this.drifting = (input.left || input.right) && Math.abs(this.speed) > R.maxSpeed * 0.6;
    const drift = this.drifting ? R.driftFactor : 0.98;

    // 速度方向 = 车头方向
    const forwardX = Math.cos(this.angle);
    const forwardY = Math.sin(this.angle);
    const targetVx = forwardX * this.speed;
    const targetVy = forwardY * this.speed;
    this.vx = SK.Util.damp(this.vx, targetVx, this.drifting ? 4 : 12, dt);
    this.vy = SK.Util.damp(this.vy, targetVy, this.drifting ? 4 : 12, dt);

    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  /** 绘制赛车（俯视矩形 + 车轮） */
  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle + Math.PI / 2);
    // 车身
    ctx.fillStyle = this.color;
    SK.Util.roundRect(ctx, -this.w / 2, -this.h / 2, this.w, this.h, 5);
    ctx.fill();
    // 车窗
    ctx.fillStyle = 'rgba(10,20,30,0.6)';
    SK.Util.roundRect(ctx, -this.w / 2 + 3, -this.h / 2 + 8, this.w - 6, this.h * 0.35, 3);
    ctx.fill();
    // 前后灯
    ctx.fillStyle = '#ffeb3b';
    ctx.fillRect(-this.w / 2 + 2, -this.h / 2, 4, 3);
    ctx.fillRect(this.w / 2 - 6, -this.h / 2, 4, 3);
    ctx.fillStyle = '#ff4444';
    ctx.fillRect(-this.w / 2 + 2, this.h / 2 - 3, 4, 3);
    ctx.fillRect(this.w / 2 - 6, this.h / 2 - 3, 4, 3);
    ctx.restore();
  }
};
