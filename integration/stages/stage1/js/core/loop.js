/**
 * loop.js —— 固定步长游戏循环 + 场景栈
 */
window.SK = window.SK || {};
SK.Core = SK.Core || {};

SK.Core.Loop = {
  stack: [],
  paused: false,
  running: false,
  _acc: 0,
  _last: 0,
  _fps: 0,
  _fpsAcc: 0,
  _fpsFrames: 0,
  showFps: false,

  /** 启动主循环（只调用一次） */
  start() {
    if (this.running) return;
    this.running = true;
    this._last = performance.now();
    requestAnimationFrame((t) => this._frame(t));
  },

  /** 压入一个新场景（不清理旧场景） */
  push(scene) {
    this.stack.push(scene);
    if (scene.enter) scene.enter();
  },

  /** 弹出栈顶场景 */
  pop() {
    const scene = this.stack.pop();
    if (scene && scene.exit) scene.exit();
    return scene;
  },

  /** 替换当前场景（清空栈后进入新场景） */
  replace(scene) {
    this.clear();
    this.push(scene);
  },

  /** 清空所有场景 */
  clear() {
    while (this.stack.length) {
      const s = this.stack.pop();
      if (s && s.exit) s.exit();
    }
  },

  /** 当前栈顶场景 */
  top() {
    return this.stack.length ? this.stack[this.stack.length - 1] : null;
  },

  /** 每帧驱动 */
  _frame(now) {
    const ctx = SK.Core.R.ctx;
    let dtRaw = (now - this._last) / 1000;
    this._last = now;
    if (!isFinite(dtRaw) || dtRaw < 0) dtRaw = 0;

    // FPS 统计
    this._fpsAcc += dtRaw;
    this._fpsFrames++;
    if (this._fpsAcc >= 0.5) {
      this._fps = Math.round(this._fpsFrames / this._fpsAcc);
      this._fpsAcc = 0;
      this._fpsFrames = 0;
    }

    const scene = this.top();

    if (scene && !this.paused) {
      // 固定步长更新（限制最大步数，避免卡顿后追赶过久）
      this._acc += Math.min(dtRaw, 0.25);
      let steps = 0;
      while (this._acc >= SK.CONF.FIXED_DT && steps < 6) {
        scene.update(SK.CONF.FIXED_DT);
        this._acc -= SK.CONF.FIXED_DT;
        steps++;
      }
      if (steps === 6) this._acc = 0;
    } else if (!scene) {
      // 无场景时保持空白画面
      ctx.clearRect(0, 0, SK.CONF.W, SK.CONF.H);
      SK.Core.R.gradient(ctx, 0, 0, SK.CONF.W, SK.CONF.H, '#101a26', '#070a0f');
    }

    if (scene) scene.render(ctx);

    // FPS 显示
    if (this.showFps) {
      SK.Core.R.text(ctx, this._fps + ' FPS', SK.CONF.W - 14, 22, {
        size: 13, align: 'right', color: 'rgba(200,220,240,0.7)', shadow: false
      });
    }

    SK.Core.Input.endFrame();
    requestAnimationFrame((t) => this._frame(t));
  }
};
