/**
 * registry.js —— 模式注册表
 * 所有模式在此注册，菜单与主入口统一从这里读取，避免硬编码。
 */
window.SK = window.SK || {};
SK.ModeRegistry = {
  _modes: [],

  /**
   * 注册一个模式
   * @param {object} m {id, name, desc, badge, players:[1,2], start(options)}
   */
  register(m) {
    if (!m || !m.id) return;
    const idx = this._modes.findIndex(x => x.id === m.id);
    if (idx >= 0) this._modes[idx] = m;
    else this._modes.push(m);
  },

  /** 返回所有已注册模式（按注册顺序） */
  list() {
    return this._modes.slice();
  },

  /** 按 id 取模式 */
  get(id) {
    return this._modes.find(x => x.id === id);
  }
};
