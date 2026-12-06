/**
 * overlay.js —— 提示条、暂停对话框、结算对话框
 */
window.SK = window.SK || {};
SK.UI = SK.UI || {};

/** 顶部轻提示 */
SK.UI.toast = function (msg, duration) {
  const layer = document.getElementById('toast-layer');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  layer.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s ease';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 260);
  }, duration || 1700);
};

SK.UI.Overlay = {
  root: null,
  active: false,
  index: 0,
  actions: [],
  _keyHandler: null,

  /** 初始化 */
  init() {
    this.root = document.getElementById('dialog-root');
    this._keyHandler = (e) => this.onKey(e);
    window.addEventListener('keydown', this._keyHandler);
  },

  /**
   * 打开暂停面板
   * @param {object} o {onRestart, title, desc}
   */
  pause(o) {
    o = o || {};
    this.show({
      title: o.title || '游戏已暂停',
      desc: o.desc || '按 Esc 继续游戏',
      stats: [],
      actions: [
        { label: '继续游戏', action: () => { } },
        { label: '重新开始', action: o.onRestart || null },
        { label: '返回主菜单', action: () => SK.App.toMenu() }
      ]
    });
  },

  /**
   * 打开结算面板
   * @param {object} o {title, desc, stats:[{k,v}], actions:[{label,action}]}
   */
  result(o) {
    this.show({
      title: o.title || '结算',
      desc: o.desc || '',
      stats: o.stats || [],
      actions: o.actions || [{ label: '返回主菜单', action: () => SK.App.toMenu() }],
      win: o.win
    });
  },

  /** 渲染对话框 */
  show(o) {
    this.active = true;
    this.index = 0;
    this.actions = o.actions.slice();
    SK.Core.Loop.paused = true;
    SK.Core.Input.block(true);

    const mask = document.createElement('div');
    mask.className = 'dialog-mask';

    const box = document.createElement('div');
    box.className = 'dialog';

    const h = document.createElement('h2');
    h.textContent = o.title || '';
    if (o.win === true) h.style.color = SK.COLORS.gold;
    if (o.win === false) h.style.color = SK.COLORS.danger;
    box.appendChild(h);

    if (o.desc) {
      const p = document.createElement('p');
      p.textContent = o.desc;
      box.appendChild(p);
    }

    if (o.stats && o.stats.length) {
      const stats = document.createElement('div');
      stats.className = 'stats';
      o.stats.forEach((s) => {
        const item = document.createElement('div');
        item.className = 'stat';
        const v = document.createElement('div');
        v.className = 'v';
        v.textContent = s.v;
        const k = document.createElement('div');
        k.className = 'k';
        k.textContent = s.k;
        item.appendChild(v);
        item.appendChild(k);
        stats.appendChild(item);
      });
      box.appendChild(stats);
    }

    const acts = document.createElement('div');
    acts.className = 'dialog-actions';
    this.actions.forEach((a, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn' + (i === 0 ? ' active' : '') + (i > 0 ? ' ghost' : '');
      btn.textContent = a.label;
      btn.addEventListener('mouseenter', () => { this.index = i; this._highlight(); });
      btn.addEventListener('click', () => { this.index = i; this.activate(); });
      acts.appendChild(btn);
    });
    box.appendChild(acts);

    const hint = document.createElement('div');
    hint.className = 'menu-hint';
    hint.style.justifyContent = 'center';
    hint.innerHTML = '<span><span class="keycap">← →</span> 选择</span><span><span class="keycap">Space</span> / <span class="keycap">Enter</span> 确认</span>';
    box.appendChild(hint);

    mask.appendChild(box);
    this.root.innerHTML = '';
    this.root.appendChild(mask);
    this.root.style.display = 'flex';
  },

  /** 高亮按钮 */
  _highlight() {
    this.root.querySelectorAll('.btn').forEach((b, i) => {
      b.classList.toggle('active', i === this.index);
    });
  },

  /** 键盘处理 */
  onKey(e) {
    if (!this.active) return;
    const k = e.code;
    if (k === 'ArrowLeft' || k === 'KeyA' || k === 'ArrowUp' || k === 'KeyW') {
      e.preventDefault();
      this.index = (this.index - 1 + this.actions.length) % this.actions.length;
      this._highlight();
    } else if (k === 'ArrowRight' || k === 'KeyD' || k === 'ArrowDown' || k === 'KeyS') {
      e.preventDefault();
      this.index = (this.index + 1) % this.actions.length;
      this._highlight();
    } else if (k === 'Space' || k === 'Enter') {
      e.preventDefault();
      this.activate();
    } else if (k === 'Escape') {
      e.preventDefault();
      this.close();          // Esc 直接关闭对话框（继续游戏）
    }
  },

  /** 执行当前按钮 */
  activate() {
    const action = this.actions[this.index] && this.actions[this.index].action;
    SK.Core.Audio.play('buy');
    this.close();
    if (action) action();
  },

  /** 关闭对话框并恢复游戏 */
  close() {
    this.active = false;
    this.actions = [];
    if (this.root) {
      this.root.innerHTML = '';
      this.root.style.display = 'none';
    }
    SK.Core.Loop.paused = false;
    SK.Core.Input.block(false);
  }
};
