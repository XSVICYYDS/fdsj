/**
 * touch.js —— 移动端触控模块
 * 提供虚拟方向键（左下）、动作键（右下：A 动作 / Q 切换 / E 交互 / ⇧ 冲刺），
 * 射箭模式额外提供屏幕瞄准区（触摸即瞄准、按住蓄力、松开发射）。
 * 触控状态写入 SK.Core.Input._touch，由 Input.snapshot 合并进玩家输入。
 */
window.SK = window.SK || {};
SK.Core = SK.Core || {};

SK.Core.Touch = {
  root: null,          // 触控层容器
  aim: null,           // 射箭瞄准区
  fsBtn: null,         // 浮动全屏按钮
  rotateHint: null,    // 横屏提示
  _pointerMap: {},     // pointerId -> 按钮动作

  /** 是否为触屏设备 */
  isTouchDevice() {
    return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  },

  /** 初始化：创建 DOM 并绑定事件，启动可见性轮询 */
  init() {
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    this.root.className = 'touch-controls';
    this.root.style.display = 'none';

    // 射箭瞄准区（覆盖全屏，仅射箭模式可见）
    this.aim = document.createElement('div');
    this.aim.className = 'touch-aim';
    this.root.appendChild(this.aim);

    // 左下方向键
    const dpad = document.createElement('div');
    dpad.className = 'touch-dpad';
    dpad.innerHTML =
      '<button class="tc tc-up" data-act="up" aria-label="上">▲</button>' +
      '<button class="tc tc-left" data-act="left" aria-label="左">◀</button>' +
      '<button class="tc tc-right" data-act="right" aria-label="右">▶</button>' +
      '<button class="tc tc-down" data-act="down" aria-label="下">▼</button>';
    this.root.appendChild(dpad);

    // 右下动作键
    const actions = document.createElement('div');
    actions.className = 'touch-actions';
    actions.innerHTML =
      '<button class="tc tc-dash" data-act="dash" aria-label="冲刺">⇧</button>' +
      '<button class="tc tc-switch" data-act="switch" aria-label="切换">Q</button>' +
      '<button class="tc tc-interact" data-act="interact" aria-label="交互">E</button>' +
      '<button class="tc tc-action" data-act="action" aria-label="动作">A</button>';
    this.root.appendChild(actions);

    document.body.appendChild(this.root);

    // 浮动全屏按钮（PC/手机均显示，便于进入全屏）
    this.fsBtn = document.createElement('button');
    this.fsBtn.id = 'fs-btn';
    this.fsBtn.textContent = '⛶';
    this.fsBtn.title = '全屏';
    this.fsBtn.addEventListener('click', () => {
      SK.Core.Fullscreen.toggle();
      this._updateFsBtn();
    });
    document.body.appendChild(this.fsBtn);

    // 横屏提示
    this.rotateHint = document.createElement('div');
    this.rotateHint.className = 'rotate-hint';
    this.rotateHint.innerHTML = '<div class="rotate-icon">📱↻</div><div>请横屏游玩</div>';
    document.body.appendChild(this.rotateHint);

    // 绑定按钮事件（用 pointer 事件，支持多点触控）
    this._bindButtons();
    // 绑定射箭瞄准区
    this._bindAim();

    // 可见性轮询
    setInterval(() => this._sync(), 200);
    window.addEventListener('resize', () => this._syncRotateHint());
    this._sync();
  },

  /** 绑定方向键 / 动作键的指针事件 */
  _bindButtons() {
    const buttons = this.root.querySelectorAll('.tc');
    buttons.forEach((btn) => {
      const act = btn.dataset.act;
      const set = (v) => {
        const t = SK.Core.Input._touch;
        if (!t) return;
        t[act] = v;
        // 边沿触发型动作（动作/切换/交互）记录 pressed
        if (v) {
          if (act === 'action') t.actionPressed = true;
          else if (act === 'switch') t.switchPressed = true;
          else if (act === 'interact') t.interactPressed = true;
        }
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        this._pointerMap[e.pointerId] = act;
        set(true);
        btn.classList.add('active');
      });
      const release = (e) => {
        if (this._pointerMap[e.pointerId] === act) {
          delete this._pointerMap[e.pointerId];
          set(false);
          btn.classList.remove('active');
        }
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', (e) => {
        // 滑出按钮不立即释放（允许按住拖动），仅在 pointerup 时释放
      });
    });
  },

  /** 绑定射箭瞄准区：触摸设置鼠标坐标（瞄准），按住=蓄力，松开=发射 */
  _bindAim() {
    const aim = this.aim;
    const toLogical = (clientX, clientY) => {
      const c = SK.Core.R.canvas;
      if (!c) return { x: 0, y: 0 };
      const rect = c.getBoundingClientRect();
      const sx = rect.width ? SK.CONF.W / rect.width : 1;
      const sy = rect.height ? SK.CONF.H / rect.height : 1;
      return {
        x: Math.max(0, Math.min(SK.CONF.W, (clientX - rect.left) * sx)),
        y: Math.max(0, Math.min(SK.CONF.H, (clientY - rect.top) * sy))
      };
    };
    aim.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      aim.setPointerCapture(e.pointerId);
      const p = toLogical(e.clientX, e.clientY);
      const m = SK.Core.Input._mouse;
      m.x = p.x; m.y = p.y;
      m.left = true; m.leftPressed = true;
    });
    aim.addEventListener('pointermove', (e) => {
      if (!SK.Core.Input._mouse.left) return;
      const p = toLogical(e.clientX, e.clientY);
      SK.Core.Input._mouse.x = p.x;
      SK.Core.Input._mouse.y = p.y;
    });
    const endAim = (e) => {
      const m = SK.Core.Input._mouse;
      m.left = false;
    };
    aim.addEventListener('pointerup', endAim);
    aim.addEventListener('pointercancel', endAim);
  },

  /** 根据设置 / 当前模式切换触控层与瞄准区可见性 */
  _sync() {
    const s = (SK.SETTINGS && SK.SETTINGS.touchControls) || 'auto';
    const inGame = !!(SK.App && SK.App.currentMode);
    const blocked = !!(SK.Core.Input && SK.Core.Input._blocked);
    const show = (s === 'on') || (s === 'auto' && this.isTouchDevice());
    const display = show && inGame && !blocked ? 'block' : 'none';
    if (this.root.style.display !== display) {
      this.root.style.display = display;
      // 进入游戏时清空触控状态，避免残留按键
      if (display === 'none') this._clearTouch();
    }
    // 射箭模式显示瞄准区
    const isArchery = SK.App && SK.App.currentMode === 'archery';
    this.aim.style.display = (show && inGame && !blocked && isArchery) ? 'block' : 'none';
    this._syncRotateHint();
    this._updateFsBtn();
  },

  /** 清空触控状态（防止切场景后按键卡住） */
  _clearTouch() {
    const t = SK.Core.Input._touch;
    if (!t) return;
    t.left = t.right = t.up = t.down = false;
    t.action = t.switch = t.interact = t.dash = false;
    t.actionPressed = t.switchPressed = t.interactPressed = false;
    const m = SK.Core.Input._mouse;
    m.left = false; m.right = false;
    const buttons = this.root.querySelectorAll('.tc');
    buttons.forEach((b) => b.classList.remove('active'));
  },

  /** 横屏提示：触屏设备且竖屏时显示 */
  _syncRotateHint() {
    const show = this.isTouchDevice() && window.innerHeight > window.innerWidth;
    this.rotateHint.style.display = show ? 'flex' : 'none';
  },

  /** 更新全屏按钮图标状态 */
  _updateFsBtn() {
    if (!this.fsBtn) return;
    this.fsBtn.textContent = SK.Core.Fullscreen.isFullscreen() ? '⤢' : '⛶';
  }
};
