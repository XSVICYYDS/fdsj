/**
 * render.js —— 画布初始化、视口/分屏、摄像机、通用绘制助手
 */
window.SK = window.SK || {};
SK.Core = SK.Core || {};

SK.Core.R = {
  canvas: null,
  ctx: null,

  /** 初始化画布：固定逻辑分辨率 1280×720，按窗口等比缩放并适配高分屏 */
  setup(canvas) {
    this.canvas = canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SK.CONF.W * dpr;
    canvas.height = SK.CONF.H * dpr;
    this.ctx = canvas.getContext('2d');
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.applyQuality();
    this._fitWindow();
    window.addEventListener('resize', () => this._fitWindow());
    // 全屏切换后窗口尺寸变化，重新适配画布
    document.addEventListener('fullscreenchange', () => this._fitWindow());
    document.addEventListener('webkitfullscreenchange', () => this._fitWindow());
  },

  /** 根据画质设置切换平滑 */
  applyQuality() {
    if (!this.ctx) return;
    const q = (SK.SETTINGS && SK.SETTINGS.quality) || 'high';
    this.ctx.imageSmoothingEnabled = q !== 'low';
  },

  /** 按窗口尺寸计算画布 CSS 显示大小（保持 16:9 比例） */
  _fitWindow() {
    if (!this.canvas) return;
    const ratio = SK.CONF.W / SK.CONF.H;
    let w = window.innerWidth;
    let h = window.innerHeight;
    if (w / h > ratio) w = h * ratio;
    else h = w / ratio;
    this.canvas.style.width = Math.floor(w) + 'px';
    this.canvas.style.height = Math.floor(h) + 'px';
  },

  /**
   * 生成视口列表
   * @param {number} n 玩家数量（1 或 2）
   */
  viewports(n) {
    if (n >= 2) {
      return [
        { x: 0, y: 0, w: SK.CONF.W / 2, h: SK.CONF.H, index: 0 },
        { x: SK.CONF.W / 2, y: 0, w: SK.CONF.W / 2, h: SK.CONF.H, index: 1 }
      ];
    }
    return [{ x: 0, y: 0, w: SK.CONF.W, h: SK.CONF.H, index: 0 }];
  },

  /** 进入某个视口的世界坐标系（裁剪 + 相机偏移 + 抖动） */
  begin(ctx, vp, cam) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();
    ctx.translate(vp.x - cam.x + cam.ox, vp.y - cam.y + cam.oy);
    return ctx;
  },

  /** 结束视口绘制，恢复屏幕坐标系 */
  end(ctx) {
    ctx.restore();
  },

  /** 绘制竖直渐变背景 */
  gradient(ctx, x, y, w, h, top, bottom) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  },

  /** 绘制带阴影的文本 */
  text(ctx, str, x, y, opt) {
    opt = opt || {};
    ctx.save();
    ctx.font = `${opt.weight || 600} ${opt.size || 16}px "Segoe UI", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = opt.align || 'left';
    ctx.textBaseline = opt.baseline || 'alphabetic';
    if (opt.shadow !== false) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(str, x + 1.5, y + 1.5);
    }
    ctx.fillStyle = opt.color || '#e9eef5';
    ctx.fillText(str, x, y);
    ctx.restore();
  },

  /** 绘制进度条 */
  bar(ctx, x, y, w, h, pct, color, opt) {
    opt = opt || {};
    pct = SK.Util.clamp(pct, 0, 1);
    ctx.fillStyle = opt.back || 'rgba(0,0,0,0.45)';
    SK.Util.roundRect(ctx, x, y, w, h, opt.r != null ? opt.r : 3);
    ctx.fill();
    if (pct > 0) {
      ctx.fillStyle = color;
      SK.Util.roundRect(ctx, x, y, Math.max(2, w * pct), h, opt.r != null ? opt.r : 3);
      ctx.fill();
    }
    if (opt.border) {
      ctx.strokeStyle = opt.border;
      ctx.lineWidth = 1;
      SK.Util.roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, opt.r != null ? opt.r : 3);
      ctx.stroke();
    }
  },

  /** 绘制面板块 */
  panel(ctx, x, y, w, h, opt) {
    opt = opt || {};
    ctx.save();
    ctx.fillStyle = opt.fill || 'rgba(12,18,26,0.88)';
    SK.Util.roundRect(ctx, x, y, w, h, opt.r || 10);
    ctx.fill();
    if (opt.border !== false) {
      ctx.strokeStyle = opt.border || 'rgba(120,190,255,0.28)';
      ctx.lineWidth = 1;
      SK.Util.roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, opt.r || 10);
      ctx.stroke();
    }
    ctx.restore();
  },

  /** 绘制一个漂浮的菱形道具图标 */
  diamond(ctx, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.72, 0);
    ctx.lineTo(0, size);
    ctx.lineTo(-size * 0.72, 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
};

/**
 * 摄像机：平滑跟随目标并限制在世界边界内
 */
SK.Core.Camera = class {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.x = 0;
    this.y = 0;
    this.ox = 0;       // 抖动偏移
    this.oy = 0;
    this.shakeMag = 0;
    this.shakeT = 0;
    this.shakeDuration = 0;
    this.lookAhead = 0;
  }

  /** 立即定位到目标 */
  snapTo(target, bounds) {
    this.x = target.x + target.w / 2 - this.w / 2;
    this.y = target.y + target.h / 2 - this.h / 2;
    this.clamp(bounds);
  }

  /** 平滑跟随目标（lookAhead 让镜头稍微领先朝向） */
  follow(target, bounds, dt) {
    const tx = target.x + target.w / 2 - this.w / 2 + (target.face || 1) * 42;
    const ty = target.y + target.h / 2 - this.h * 0.58;
    this.x = SK.Util.damp(this.x, tx, 9, dt);
    this.y = SK.Util.damp(this.y, ty, 9, dt);
    this.clamp(bounds);
  }

  /** 限制在关卡边界内 */
  clamp(bounds) {
    this.x = SK.Util.clamp(this.x, 0, Math.max(0, bounds.w - this.w));
    this.y = SK.Util.clamp(this.y, 0, Math.max(0, bounds.h - this.h));
  }

  /** 触发屏幕抖动（受全局屏震开关控制） */
  shake(mag, duration) {
    if (SK.SETTINGS && SK.SETTINGS.screenShake === false) return;
    if (mag > this.shakeMag || this.shakeT <= 0) {
      this.shakeMag = mag;
      this.shakeT = duration || 0.22;
      this.shakeDuration = this.shakeT;
    }
  }

  /** 更新抖动衰减 */
  update(dt) {
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const k = Math.max(0, this.shakeT / this.shakeDuration);
      this.ox = SK.Util.rand(-1, 1) * this.shakeMag * k;
      this.oy = SK.Util.rand(-1, 1) * this.shakeMag * k;
    } else {
      this.ox = 0;
      this.oy = 0;
      this.shakeMag = 0;
    }
  }
};
