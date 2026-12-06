/**
 * settings.js —— 设置面板
 * 支持音量、屏震、粒子、画质、皮肤与键位重绑定，所有改动即时持久化。
 */
window.SK = window.SK || {};
SK.UI = SK.UI || {};

SK.UI.Settings = {
  root: null,
  active: false,
  _rebind: null,   // {pid, action} 当前等待按键捕获的项

  /** 初始化容器 */
  init() {
    this.root = document.getElementById('dialog-root');
    window.addEventListener('keydown', (e) => this.onKey(e));
  },

  /** 打开设置面板 */
  open() {
    this.active = true;
    SK.Core.Loop.paused = true;
    SK.Core.Input.block(true);
    this._render();
    this.root.style.display = 'flex';
  },

  /** 关闭并恢复 */
  close() {
    this.active = false;
    this._rebind = null;
    if (this.root) {
      this.root.innerHTML = '';
      this.root.style.display = 'none';
    }
    SK.Core.Loop.paused = false;
    SK.Core.Input.block(false);
  },

  /** 构建面板 DOM */
  _render() {
    const s = SK.SETTINGS;
    const mask = document.createElement('div');
    mask.className = 'dialog-mask';

    const box = document.createElement('div');
    box.className = 'dialog';
    box.style.maxWidth = '640px';

    const h = document.createElement('h2');
    h.textContent = '设置';
    box.appendChild(h);

    // ---- 音量 ----
    box.appendChild(this._sliderRow('主音量', s.volume, (v) => {
      s.volume = v; this._save(); SK.Core.Audio.applyVolume();
    }));
    box.appendChild(this._sliderRow('音效音量', s.sfx, (v) => {
      s.sfx = v; this._save(); SK.Core.Audio.applyVolume();
    }));

    // ---- 开关 ----
    box.appendChild(this._toggleRow('屏幕震动', s.screenShake, (v) => { s.screenShake = v; this._save(); }));
    box.appendChild(this._toggleRow('粒子效果', s.particles, (v) => { s.particles = v; this._save(); }));

    // ---- 画质 ----
    box.appendChild(this._choiceRow('画质', ['low', 'mid', 'high'], { low: '低', mid: '中', high: '高' }, s.quality, (v) => {
      s.quality = v; this._save();
    }));

    // ---- 全屏 ----
    box.appendChild(this._toggleRow('全屏模式', SK.Core.Fullscreen.isFullscreen(), (v) => {
      if (v) SK.Core.Fullscreen.enter(); else SK.Core.Fullscreen.exit();
      s.fullscreen = v; this._save();
    }));

    // ---- 触控按键（移动端虚拟按键）----
    box.appendChild(this._choiceRow('触控按键', ['auto', 'on', 'off'], { auto: '自动', on: '开启', off: '关闭' }, s.touchControls, (v) => {
      s.touchControls = v; this._save();
    }));

    // ---- 皮肤 ----
    const skinRow = document.createElement('div');
    skinRow.className = 'setting-row';
    const skinLabel = document.createElement('span');
    skinLabel.textContent = '皮肤';
    skinRow.appendChild(skinLabel);
    const skinBox = document.createElement('div');
    skinBox.className = 'skin-picker';
    SK.SKIN_LIST.forEach((k) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'skin-btn' + (s.skin === k ? ' active' : '');
      btn.textContent = SK.SKINS[k].name;
      btn.addEventListener('click', () => {
        s.skin = k;
        this._save();
        this._render();
      });
      skinBox.appendChild(btn);
    });
    skinRow.appendChild(skinBox);
    box.appendChild(skinRow);

    // ---- 键位重绑定 ----
    const keyTitle = document.createElement('div');
    keyTitle.className = 'setting-section-title';
    keyTitle.textContent = '键位设置（点击后按下新按键）';
    box.appendChild(keyTitle);

    [1, 2].forEach((pid) => {
      const row = document.createElement('div');
      row.className = 'keybind-group';
      const grpTitle = document.createElement('div');
      grpTitle.className = 'setting-sub-title';
      grpTitle.textContent = '玩家 ' + pid;
      row.appendChild(grpTitle);

      const grid = document.createElement('div');
      grid.className = 'keybind-grid';
      const actions = ['left', 'right', 'up', 'down', 'action', 'switch', 'interact', 'dash'];
      const actionNames = { left: '左移', right: '右移', up: '上/跳', down: '下/蹲', action: '动作', switch: '切换', interact: '交互', dash: '冲刺' };
      actions.forEach((a) => {
        grid.appendChild(this._keybindBtn(pid, a, actionNames[a]));
      });
      row.appendChild(grid);
      box.appendChild(row);
    });

    // ---- 关闭按钮 ----
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn active';
    closeBtn.textContent = '完成';
    closeBtn.style.marginTop = '16px';
    closeBtn.addEventListener('click', () => this.close());
    box.appendChild(closeBtn);

    mask.appendChild(box);
    this.root.innerHTML = '';
    this.root.appendChild(mask);
  },

  /** 生成滑条行 */
  _sliderRow(label, value, onChange) {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const lab = document.createElement('span');
    lab.textContent = label;
    row.appendChild(lab);
    const wrap = document.createElement('div');
    wrap.className = 'slider-wrap';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '1';
    input.step = '0.05';
    input.value = value;
    const val = document.createElement('span');
    val.className = 'slider-val';
    val.textContent = Math.round(value * 100) + '%';
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      val.textContent = Math.round(v * 100) + '%';
      onChange(v);
    });
    wrap.appendChild(input);
    wrap.appendChild(val);
    row.appendChild(wrap);
    return row;
  },

  /** 生成开关行 */
  _toggleRow(label, value, onChange) {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const lab = document.createElement('span');
    lab.textContent = label;
    row.appendChild(lab);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toggle' + (value ? ' on' : '');
    btn.textContent = value ? '开启' : '关闭';
    btn.addEventListener('click', () => {
      const v = !value;
      btn.className = 'toggle' + (v ? ' on' : '');
      btn.textContent = v ? '开启' : '关闭';
      onChange(v);
    });
    row.appendChild(btn);
    return row;
  },

  /** 生成单选行 */
  _choiceRow(label, options, names, value, onChange) {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const lab = document.createElement('span');
    lab.textContent = label;
    row.appendChild(lab);
    const box = document.createElement('div');
    box.className = 'choice-group';
    options.forEach((o) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice' + (o === value ? ' active' : '');
      btn.textContent = names[o] || o;
      btn.addEventListener('click', () => onChange(o));
      box.appendChild(btn);
    });
    row.appendChild(box);
    return row;
  },

  /** 生成键位按钮 */
  _keybindBtn(pid, action, name) {
    const wrap = document.createElement('div');
    wrap.className = 'keybind-item';
    const lab = document.createElement('span');
    lab.textContent = name;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'keycap keycap-btn';
    btn.textContent = SK.Core.Input.keyLabel(pid, action);
    btn.addEventListener('click', () => {
      this._rebind = { pid: pid, action: action };
      btn.textContent = '...';
      SK.UI.toast('请按下新按键（Esc 取消）');
    });
    wrap.appendChild(lab);
    wrap.appendChild(btn);
    return wrap;
  },

  /** 持久化设置 */
  _save() {
    SK.Util.save('sk.settings', SK.SETTINGS);
  },

  /** 处理按键（用于键位捕获与关闭） */
  onKey(e) {
    if (!this.active) return;
    if (this._rebind) {
      e.preventDefault();
      const code = e.code;
      if (code === 'Escape') {
        this._rebind = null;
        this._render();
        return;
      }
      SK.Core.Input.bindKey(this._rebind.pid, this._rebind.action, code);
      this._rebind = null;
      this._render();
      SK.UI.toast('键位已更新');
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      this.close();
    }
  }
};
