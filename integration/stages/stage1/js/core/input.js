/**
 * input.js —— 键盘输入：原始按键状态、边沿检测、双人抽象动作
 */
window.SK = window.SK || {};
SK.Core = SK.Core || {};

SK.Core.Input = {
  _held: Object.create(null),     // 当前按住的物理键
  _pressed: Object.create(null),  // 本帧刚按下的物理键
  _blocked: false,                // 被对话框接管时禁止游戏响应
  // 鼠标状态（逻辑坐标）：左键≈主动作，右键≈交互
  _mouse: { x: 0, y: 0, left: false, right: false, leftPressed: false, rightPressed: false },
  // 触控状态（移动端虚拟按键）：pid 指定控制的玩家，边沿型动作单独记录 pressed
  _touch: {
    pid: 1,
    left: false, right: false, up: false, down: false,
    action: false, actionPressed: false,
    switch: false, switchPressed: false,
    interact: false, interactPressed: false,
    dash: false
  },

  /** 注册全局键盘 / 鼠标事件 */
  init() {
    window.addEventListener('keydown', (e) => {
      // 防止方向键 / 空格滚动页面
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;
      this._held[e.code] = true;
      this._pressed[e.code] = true;
    });

    window.addEventListener('keyup', (e) => {
      this._held[e.code] = false;
    });

    // 窗口失焦时清空按键 / 鼠标 / 触控，避免“粘键”
    window.addEventListener('blur', () => {
      this._held = Object.create(null);
      this._mouse.left = false;
      this._mouse.right = false;
      this._clearTouchState();
    });

    // ---- 鼠标：把屏幕坐标换算成 1280×720 逻辑坐标 ----
    window.addEventListener('mousemove', (e) => {
      const p = this._toLogical(e);
      this._mouse.x = p.x;
      this._mouse.y = p.y;
    });
    window.addEventListener('mousedown', (e) => {
      const p = this._toLogical(e);
      this._mouse.x = p.x;
      this._mouse.y = p.y;
      if (e.button === 0) { this._mouse.left = true; this._mouse.leftPressed = true; }
      if (e.button === 2) { this._mouse.right = true; this._mouse.rightPressed = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this._mouse.left = false;
      if (e.button === 2) this._mouse.right = false;
    });
    // 禁用右键菜单，避免影响游戏内右键交互
    window.addEventListener('contextmenu', (e) => {
      if (SK.Core.R.canvas && e.target === SK.Core.R.canvas) e.preventDefault();
    });
  },

  /** 把浏览器事件坐标转换为画布逻辑坐标 */
  _toLogical(e) {
    const c = SK.Core.R.canvas;
    if (!c) return { x: 0, y: 0 };
    const rect = c.getBoundingClientRect();
    const sx = rect.width ? SK.CONF.W / rect.width : 1;
    const sy = rect.height ? SK.CONF.H / rect.height : 1;
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
  },

  /** 当前鼠标逻辑坐标 */
  mousePos() {
    return { x: this._mouse.x, y: this._mouse.y };
  },

  /** 本帧鼠标是否发生左键点击（边沿） */
  mouseClicked() {
    return this._mouse.leftPressed;
  },

  /** 消费本帧左键点击：同一帧内只触发一次（避免固定步长多步更新时重复购买） */
  consumeMouseClick() {
    const v = this._mouse.leftPressed;
    this._mouse.leftPressed = false;
    return v;
  },

  /** 本帧鼠标是否发生右键点击（边沿） */
  rightClicked() {
    return this._mouse.rightPressed;
  },

  /** 物理键是否按住 */
  held(code) {
    return !!this._held[code];
  },

  /** 物理键是否在本帧刚按下 */
  pressed(code) {
    return !!this._pressed[code];
  },

  /** 某玩家的抽象动作是否按住 */
  action(pid, name) {
    const code = this._keys(pid)[name];
    return code ? !!this._held[code] : false;
  },

  /** 某玩家的抽象动作是否刚按下 */
  pressedAction(pid, name) {
    const code = this._keys(pid)[name];
    return code ? !!this._pressed[code] : false;
  },

  /** 获取某玩家的键位映射（优先使用设置中的自定义键位） */
  _keys(pid) {
    if (SK.SETTINGS && SK.SETTINGS.keys && SK.SETTINGS.keys[pid]) {
      return SK.SETTINGS.keys[pid];
    }
    return SK.PLAYER_KEYS[pid];
  },

  /** 重绑某玩家的动作键（写入设置并持久化） */
  bindKey(pid, action, code) {
    if (!SK.SETTINGS) return;
    if (!SK.SETTINGS.keys) SK.SETTINGS.keys = {};
    if (!SK.SETTINGS.keys[pid]) {
      SK.SETTINGS.keys[pid] = Object.assign({}, SK.PLAYER_KEYS[pid]);
    }
    SK.SETTINGS.keys[pid][action] = code;
    SK.Util.save('sk.settings', SK.SETTINGS);
  },

  /** 返回某玩家动作键的可读标签 */
  keyLabel(pid, action) {
    const code = this._keys(pid)[action];
    if (!code) return '?';
    const map = {
      Space: '空格', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
      Enter: '回车', ShiftLeft: 'LShift', ShiftRight: 'RShift',
      ControlLeft: 'LCtrl', AltLeft: 'LAlt', Tab: 'Tab', Backspace: '退格',
      Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
      BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '='
    };
    if (map[code]) return map[code];
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    return code;
  },

  /** 是否任意玩家触发了暂停键 */
  pausePressed() {
    return !!this._pressed['Escape'];
  },

  /**
   * 构建某位玩家的输入快照，供 Player.readInput 使用
   * @param {number} pid 1 或 2
   * @returns {object} 抽象动作快照
   */
  snapshot(pid) {
    if (this._blocked) {
      return {
        left: false, right: false, up: false, down: false,
        action: false, actionPressed: false, switchPressed: false,
        interactPressed: false, dash: false
      };
    }
    const snap = {
      left: this.action(pid, 'left'),
      right: this.action(pid, 'right'),
      up: this.action(pid, 'up'),
      down: this.action(pid, 'down'),
      action: this.action(pid, 'action'),
      actionPressed: this.pressedAction(pid, 'action'),
      switchPressed: this.pressedAction(pid, 'switch'),
      interactPressed: this.pressedAction(pid, 'interact'),
      dash: this.action(pid, 'dash')
    };
    // 玩家 1 同时支持鼠标：左键 = 主动作（攻击/射击/踢球），右键 = 交互
    if (pid === 1) {
      snap.action = snap.action || this._mouse.left;
      snap.actionPressed = snap.actionPressed || this._mouse.leftPressed;
      snap.interactPressed = snap.interactPressed || this._mouse.rightPressed;
    }
    // 触控：合并虚拟按键（默认控制玩家 1）
    if (this._touch.pid === pid) {
      snap.left = snap.left || this._touch.left;
      snap.right = snap.right || this._touch.right;
      snap.up = snap.up || this._touch.up;
      snap.down = snap.down || this._touch.down;
      snap.action = snap.action || this._touch.action;
      snap.actionPressed = snap.actionPressed || this._touch.actionPressed;
      snap.switchPressed = snap.switchPressed || this._touch.switchPressed;
      snap.interactPressed = snap.interactPressed || this._touch.interactPressed;
      snap.dash = snap.dash || this._touch.dash;
    }
    return snap;
  },

  /** 清空触控按住状态（边沿仍由 endFrame 处理） */
  _clearTouchState() {
    const t = this._touch;
    t.left = t.right = t.up = t.down = false;
    t.action = t.switch = t.interact = t.dash = false;
  },

  /** 帧末清空边沿标记（由主循环调用） */
  endFrame() {
    this._pressed = Object.create(null);
    this._mouse.leftPressed = false;
    this._mouse.rightPressed = false;
    this._touch.actionPressed = false;
    this._touch.switchPressed = false;
    this._touch.interactPressed = false;
  },

  /** 对话框打开时屏蔽游戏输入 */
  block(v) {
    this._blocked = v;
    // 打开对话框时清空触控按住状态，避免菜单操作后按键卡住
    if (v) this._clearTouchState();
  }
};
