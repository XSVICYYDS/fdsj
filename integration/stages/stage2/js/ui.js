/**
 * 塔防大战 · 界面模块
 * 负责 HUD、建造面板、炸弹栏、派兵面板、开始菜单、炮塔操作弹窗与结算层。
 */

/** 三种模式定义（模式与地图一一对应） */
TD.MODES = [
  { id: 'wave', map: 'canyon', name: '经典波次', tag: '防守', desc: '敌军沿两条路线分批进攻，守住全部 15 波' },
  { id: 'vs', map: 'frontline', name: '双向对战', tag: '对战', desc: '派兵攻打敌方基地，同时守住自己的基地' },
  { id: 'maze', map: 'labyrinth', name: '迷宫建造', tag: '策略', desc: '用炮塔改变敌人路线，但禁止完全封死' }
];

TD.UI = class UI {
  /**
   * @param {Object} game 游戏实例
   */
  constructor(game) {
    this.game = game;
    this.selectedMode = 'wave';
    this.selectedDiff = 'normal';
    this.lastHud = {};
    this.toastTimer = 0;

    this.dom = {
      hud: document.getElementById('hud'),
      hudGold: document.getElementById('hud-gold'),
      hudLives: document.getElementById('hud-lives'),
      hudLivesLabel: document.getElementById('hud-lives-label'),
      hudWave: document.getElementById('hud-wave'),
      hudWaveLabel: document.getElementById('hud-wave-label'),
      hudScore: document.getElementById('hud-score'),
      btnSpeed: document.getElementById('btn-speed'),
      btnPause: document.getElementById('btn-pause'),
      btnMute: document.getElementById('btn-mute'),
      btnFullscreen: document.getElementById('btn-fullscreen'),
      btnMenu: document.getElementById('btn-menu'),
      towerPanel: document.getElementById('tower-panel'),
      bombPanel: document.getElementById('bomb-panel'),
      deployPanel: document.getElementById('deploy-panel'),
      nextWave: document.getElementById('btn-nextwave'),
      minimap: document.getElementById('minimap'),
      minimapCanvas: document.getElementById('minimap-canvas'),
      zoomLabel: document.getElementById('zoom-label'),
      btnZoomIn: document.getElementById('btn-zoom-in'),
      btnZoomOut: document.getElementById('btn-zoom-out'),
      btnZoomFit: document.getElementById('btn-zoom-fit'),
      popup: document.getElementById('popup'),
      toasts: document.getElementById('toasts'),
      menu: document.getElementById('menu'),
      result: document.getElementById('result'),
      resultTitle: document.getElementById('result-title'),
      resultSub: document.getElementById('result-sub'),
      resultStats: document.getElementById('result-stats'),
      modeList: document.getElementById('mode-list'),
      diffList: document.getElementById('diff-list'),
      btnStart: document.getElementById('btn-start'),
      btnRetry: document.getElementById('btn-retry'),
      btnBack: document.getElementById('btn-back')
    };

    this.loadPrefs();
    this.buildTowerPanel();
    this.buildBombPanel();
    this.buildDeployPanel();
    this.buildMenu();
    this.bindEvents();
    this.game.initMinimap();
    this.showMenu();
  }

  /* ================= 偏好存储 ================= */

  /**
   * 读取本地偏好（模式、难度、静音）
   */
  loadPrefs() {
    try {
      var mode = localStorage.getItem('td_mode');
      var diff = localStorage.getItem('td_diff');
      var muted = localStorage.getItem('td_muted');
      if (mode && TD.MODES.some(function (m) { return m.id === mode; })) this.selectedMode = mode;
      if (diff && TD.BALANCE.difficulty[diff]) this.selectedDiff = diff;
      if (muted === '1') {
        TD.audio.setMuted(true);
      }
    } catch (e) {
      // 隐私模式下 localStorage 不可用时忽略
    }
  }

  /**
   * 保存本地偏好
   */
  savePrefs() {
    try {
      localStorage.setItem('td_mode', this.selectedMode);
      localStorage.setItem('td_diff', this.selectedDiff);
      localStorage.setItem('td_muted', TD.audio.muted ? '1' : '0');
    } catch (e) {
      // 忽略存储异常
    }
  }

  /* ================= 面板构建 ================= */

  /**
   * 构建左侧武器面板
   */
  buildTowerPanel() {
    var html = '<div class="panel-title">武器库</div>';
    Object.keys(TD.TOWERS).forEach(function (key, i) {
      var t = TD.TOWERS[key];
      html +=
        '<button class="card" data-key="' + key + '" title="' + t.desc + '">' +
          '<span class="badge" style="color:' + t.color + ';border-color:' + TD.rgba(t.color, 0.5) + '">' + t.short + '</span>' +
          '<span class="card-main">' +
            '<span class="card-name">' + t.name + '</span>' +
            '<span class="card-desc">' + t.desc + '</span>' +
          '</span>' +
          '<span class="cost">' + t.cost + '</span>' +
          '<span class="hotkey">' + (i + 1) + '</span>' +
        '</button>';
    });
    this.dom.towerPanel.innerHTML = html;
  }

  /**
   * 构建底部炸弹栏
   */
  buildBombPanel() {
    var html = '<div class="panel-title">炸弹</div>';
    Object.keys(TD.BOMBS).forEach(function (key) {
      var b = TD.BOMBS[key];
      var hk = key === 'grenade' ? 'Q' : key === 'mine' ? 'W' : 'E';
      html +=
        '<button class="bomb" data-key="' + key + '" title="' + b.desc + '">' +
          '<span class="badge" style="color:' + b.color + ';border-color:' + TD.rgba(b.color, 0.5) + '">' + b.short + '</span>' +
          '<span class="bomb-main">' +
            '<span class="card-name">' + b.name + '</span>' +
            '<span class="cost">' + b.cost + '</span>' +
          '</span>' +
          '<span class="cd-mask"></span>' +
          '<span class="cd-text"></span>' +
          '<span class="hotkey">' + hk + '</span>' +
        '</button>';
    });
    this.dom.bombPanel.innerHTML = html;
  }

  /**
   * 构建右侧派兵面板（仅双向对战模式显示）
   */
  buildDeployPanel() {
    var html = '<div class="panel-title">派兵进攻</div>';
    TD.BALANCE.versus.units.forEach(function (u) {
      var cfg = TD.ENEMIES[u.type];
      html +=
        '<button class="card deploy" data-type="' + u.type + '">' +
          '<span class="badge" style="color:' + cfg.color + ';border-color:' + TD.rgba(cfg.color, 0.5) + '">兵</span>' +
          '<span class="card-main">' +
            '<span class="card-name">' + u.name + '</span>' +
            '<span class="card-desc">' + cfg.name + ' ·  HP ' + cfg.hp + '</span>' +
          '</span>' +
          '<span class="cost">' + u.cost + '</span>' +
        '</button>';
    });
    html += '<div class="deploy-tip">派出的部队会沿路线进攻敌方基地</div>';
    this.dom.deployPanel.innerHTML = html;
  }

  /**
   * 生成地图缩略图
   * @param {Object} map 地图数据
   * @returns {HTMLCanvasElement} 缩略图画布
   */
  makeThumb(map) {
    var c = document.createElement('canvas');
    c.width = 180;
    c.height = 108;
    var g = c.getContext('2d');
    var cw = c.width / TD.GRID.cols;
    var ch = c.height / TD.GRID.rows;
    var parsed = TD.parseMap(map);

    g.fillStyle = map.theme.bg;
    g.fillRect(0, 0, c.width, c.height);

    parsed.blocked.forEach(function (k) {
      var p = TD.parseKey(k);
      g.fillStyle = map.theme.wall;
      g.fillRect(p.gx * cw, p.gy * ch, cw, ch);
    });
    parsed.road.forEach(function (k) {
      var p = TD.parseKey(k);
      g.fillStyle = TD.rgba(map.theme.accent, 0.35);
      g.fillRect(p.gx * cw, p.gy * ch, cw, ch);
    });
    parsed.bases.forEach(function (b) {
      g.fillStyle = '#3ee08f';
      g.fillRect(b.gx * cw, b.gy * ch, cw, ch);
    });
    parsed.spawns.forEach(function (s) {
      g.fillStyle = '#ff6b8a';
      g.fillRect(s.gx * cw, s.gy * ch, cw, ch);
    });
    return c;
  }

  /**
   * 构建开始菜单（模式卡片与难度按钮）
   */
  buildMenu() {
    var self = this;
    this.dom.modeList.innerHTML = '';
    TD.MODES.forEach(function (m) {
      var map = TD.getMap(m.map);
      var card = document.createElement('button');
      card.className = 'mode-card';
      card.dataset.mode = m.id;

      var thumb = self.makeThumb(map);
      thumb.className = 'mode-thumb';

      var body = document.createElement('span');
      body.className = 'mode-body';
      body.innerHTML =
        '<span class="mode-head"><b>' + m.name + '</b><em>' + m.tag + '</em></span>' +
        '<span class="mode-map">地图：' + map.name + '</span>' +
        '<span class="mode-desc">' + m.desc + '</span>';

      card.appendChild(thumb);
      card.appendChild(body);
      if (self.selectedMode === m.id) card.classList.add('active');
      card.addEventListener('click', function () {
        self.selectedMode = m.id;
        TD.audio.init();
        TD.audio.sfx('click');
        Array.prototype.forEach.call(self.dom.modeList.children, function (el) {
          el.classList.toggle('active', el.dataset.mode === self.selectedMode);
        });
        self.savePrefs();
      });
      self.dom.modeList.appendChild(card);
    });

    this.dom.diffList.innerHTML = '';
    var diffs = ['easy', 'normal', 'hard'];
    diffs.forEach(function (key) {
      var d = TD.BALANCE.difficulty[key];
      var btn = document.createElement('button');
      btn.className = 'diff-btn' + (self.selectedDiff === key ? ' active' : '');
      btn.dataset.diff = key;
      btn.textContent = d.label;
      btn.addEventListener('click', function () {
        self.selectedDiff = key;
        TD.audio.sfx('click');
        Array.prototype.forEach.call(self.dom.diffList.children, function (el) {
          el.classList.toggle('active', el.dataset.diff === self.selectedDiff);
        });
        self.savePrefs();
      });
      self.dom.diffList.appendChild(btn);
    });
  }

  /* ================= 事件绑定 ================= */

  /**
   * 绑定所有界面交互事件
   */
  bindEvents() {
    var self = this;
    var game = this.game;

    document.addEventListener('pointerdown', function () {
      TD.audio.init();
    });

    this.dom.towerPanel.addEventListener('click', function (e) {
      var card = e.target.closest('.card');
      if (!card) return;
      game.selectTower(card.dataset.key);
    });

    this.dom.bombPanel.addEventListener('click', function (e) {
      var btn = e.target.closest('.bomb');
      if (!btn) return;
      game.selectBomb(btn.dataset.key);
    });

    this.dom.deployPanel.addEventListener('click', function (e) {
      var card = e.target.closest('.card');
      if (!card) return;
      if (game.mode && game.mode.deployPlayerUnit) {
        game.mode.deployPlayerUnit(card.dataset.type);
      }
    });

    this.dom.btnSpeed.addEventListener('click', function () {
      game.cycleSpeed();
    });

    this.dom.btnPause.addEventListener('click', function () {
      game.togglePause();
    });

    this.dom.btnMute.addEventListener('click', function () {
      TD.audio.setMuted(!TD.audio.muted);
      self.savePrefs();
      self.syncMute();
    });

    this.dom.btnFullscreen.addEventListener('click', function () {
      game.toggleFullscreen();
    });

    this.dom.btnZoomIn.addEventListener('click', function () {
      game.setZoom(game.camera.zoom + TD.CAMERA.step);
    });

    this.dom.btnZoomOut.addEventListener('click', function () {
      game.setZoom(game.camera.zoom - TD.CAMERA.step);
    });

    this.dom.btnZoomFit.addEventListener('click', function () {
      game.resetCamera();
    });

    this.dom.btnMenu.addEventListener('click', function () {
      self.showMenu();
    });

    this.dom.btnStart.addEventListener('click', function () {
      self.startGame();
    });

    this.dom.btnRetry.addEventListener('click', function () {
      self.startGame();
    });

    this.dom.btnBack.addEventListener('click', function () {
      self.showMenu();
    });

    this.dom.nextWave.addEventListener('click', function () {
      if (game.mode && game.mode.manualStart) game.mode.manualStart();
    });

    this.dom.popup.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.dataset.act;
      if (act === 'upgrade') game.upgradeSelected();
      else if (act === 'sell') game.sellSelected();
      else if (act === 'close') game.clearSelection();
    });
  }

  /* ================= 菜单与开局 ================= */

  /**
   * 显示开始菜单
   */
  showMenu() {
    this.game.state = 'menu';
    this.game.paused = false;
    this.dom.menu.classList.remove('hidden');
    this.dom.result.classList.add('hidden');
    this.dom.hud.classList.add('hidden');
    this.dom.towerPanel.classList.add('hidden');
    this.dom.bombPanel.classList.add('hidden');
    this.dom.deployPanel.classList.add('hidden');
    this.dom.nextWave.classList.add('hidden');
    this.dom.minimap.classList.add('hidden');
    this.dom.popup.classList.add('hidden');
    this.setHudEnabled(false);
    TD.audio.sfx('click');
  }

  /**
   * 用当前选择的模式与难度开始游戏
   */
  startGame() {
    var m = TD.MODES.filter(function (x) { return x.id === this.selectedMode; }, this)[0] || TD.MODES[0];
    this.game.start(m.id, m.map, this.selectedDiff);
    this.savePrefs();
  }

  /**
   * 开局后的界面切换
   */
  onGameStart() {
    this.dom.menu.classList.add('hidden');
    this.dom.result.classList.add('hidden');
    this.dom.hud.classList.remove('hidden');
    this.dom.towerPanel.classList.remove('hidden');
    this.dom.bombPanel.classList.remove('hidden');
    this.dom.deployPanel.classList.toggle('hidden', this.game.modeId !== 'vs');
    this.dom.nextWave.classList.toggle('hidden', this.game.modeId === 'vs');
    this.dom.minimap.classList.remove('hidden');
    this.setHudEnabled(true);
    this.syncMute();
    this.syncFullscreen();
    this.setZoomLabel();
    this.game.drawMinimap();
    this.toast(this.game.modeId === 'vs'
      ? '守住左侧基地，派兵摧毁右侧敌方基地'
      : '在敌人行进路线旁建造武器，阻止他们抵达基地');
  }

  /**
   * 显示结算层
   * @param {string} result 'win' 或 'lose'
   */
  showResult(result) {
    var win = result === 'win';
    this.dom.resultTitle.textContent = win ? '守卫成功' : '基地失守';
    this.dom.resultTitle.className = win ? 'win' : 'lose';
    this.dom.resultSub.textContent = win
      ? '你成功阻止了敌军的全部进攻'
      : '敌军突破了防线，下次再战';
    var g = this.game;
    var rows = [
      ['击退波次', g.wavesCleared + ' 波'],
      ['击杀数量', g.kills + ''],
      ['最终分数', g.score + ''],
      ['剩余生命', g.lives + ' / ' + g.maxLives]
    ];
    this.dom.resultStats.innerHTML = rows.map(function (r) {
      return '<div class="stat-row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join('');
    this.dom.result.classList.remove('hidden');
    this.dom.popup.classList.add('hidden');
  }

  /**
   * 设置 HUD 可用状态
   * @param {boolean} on 是否启用
   */
  setHudEnabled(on) {
    this.dom.btnSpeed.classList.toggle('disabled', !on);
    this.dom.btnPause.classList.toggle('disabled', !on);
  }

  /* ================= 每帧刷新 ================= */

  /**
   * 每帧刷新界面数值与状态
   */
  update() {
    var g = this.game;
    var hud = this.lastHud;

    var gold = String(Math.floor(g.gold));
    if (hud.gold !== gold) {
      this.dom.hudGold.textContent = gold;
      hud.gold = gold;
    }
    var lives = g.maxLives ? (String(Math.max(0, Math.floor(g.lives))) + ' / ' + g.maxLives) : '0';
    if (hud.lives !== lives) {
      this.dom.hudLives.textContent = lives;
      hud.lives = lives;
    }
    var livesLabel = g.modeId === 'vs' ? '我方基地' : '生命';
    if (hud.livesLabel !== livesLabel) {
      this.dom.hudLivesLabel.textContent = livesLabel;
      hud.livesLabel = livesLabel;
    }

    if (g.mode) {
      var mh = g.mode.getHud();
      if (hud.wave !== mh.waveValue) {
        this.dom.hudWave.textContent = mh.waveValue;
        hud.wave = mh.waveValue;
      }
      if (hud.waveLabel !== mh.waveLabel) {
        this.dom.hudWaveLabel.textContent = mh.waveLabel;
        hud.waveLabel = mh.waveLabel;
      }
    }

    var score = String(g.score);
    if (hud.score !== score) {
      this.dom.hudScore.textContent = score;
      hud.score = score;
    }

    var speedLabel = '×' + TD.BALANCE.speeds[g.speedIdx];
    if (hud.speed !== speedLabel) {
      this.dom.btnSpeed.textContent = speedLabel;
      hud.speed = speedLabel;
    }
    var pauseLabel = g.paused ? '继续' : '暂停';
    if (hud.paused !== pauseLabel) {
      this.dom.btnPause.textContent = pauseLabel;
      hud.paused = pauseLabel;
    }

    this.updateCards();
    this.updatePopup();
    this.updateNextWave();
  }

  /**
   * 刷新卡片选中态与可负担状态
   */
  updateCards() {
    var g = this.game;
    var self = this;
    Array.prototype.forEach.call(this.dom.towerPanel.querySelectorAll('.card'), function (el) {
      var key = el.dataset.key;
      el.classList.toggle('active', g.selectedTowerKey === key);
      el.classList.toggle('unaffordable', g.gold < TD.TOWERS[key].cost);
    });
    Array.prototype.forEach.call(this.dom.bombPanel.querySelectorAll('.bomb'), function (el) {
      var key = el.dataset.key;
      var cfg = TD.BOMBS[key];
      el.classList.toggle('active', g.selectedBombKey === key);
      el.classList.toggle('unaffordable', g.gold < cfg.cost);
      var cd = g.bombCd[key] || 0;
      var mask = el.querySelector('.cd-mask');
      var text = el.querySelector('.cd-text');
      if (cd > 0) {
        mask.style.height = Math.round((cd / cfg.cd) * 100) + '%';
        text.textContent = cd.toFixed(1) + 's';
        mask.classList.remove('hidden');
        text.classList.remove('hidden');
      } else {
        mask.classList.add('hidden');
        if (key === 'nuke') {
          text.textContent = '剩 ' + g.nukeLeft;
          text.classList.remove('hidden');
        } else {
          text.classList.add('hidden');
        }
      }
      if (key === 'nuke' && g.nukeLeft <= 0) el.classList.add('unaffordable');
    });
    Array.prototype.forEach.call(this.dom.deployPanel.querySelectorAll('.card'), function (el) {
      var unit = null;
      TD.BALANCE.versus.units.forEach(function (u) {
        if (u.type === el.dataset.type) unit = u;
      });
      if (unit) el.classList.toggle('unaffordable', g.gold < unit.cost);
    });
    self.lastHud.dummy = true;
  }

  /**
   * 刷新炮塔操作弹窗
   */
  updatePopup() {
    var g = this.game;
    var t = g.selectedExisting;
    if (!t || g.state !== 'playing' || this.dom.menu.classList.contains('hidden') === false) {
      this.dom.popup.classList.add('hidden');
      this.popupKey = null;
      return;
    }
    // 世界坐标 → 画布 CSS 坐标（受相机缩放与平移影响）
    var sp = g.worldToScreen(t.pos);
    // 炮塔被移出可见区域时隐藏弹窗，避免贴边遮挡其他面板
    if (sp.x < 0 || sp.y < 0 || sp.x > g.cssW || sp.y > g.cssH) {
      this.dom.popup.classList.add('hidden');
      this.popupKey = null;
      return;
    }
    var canvasRect = g.canvas.getBoundingClientRect();
    var stageRect = document.getElementById('stage').getBoundingClientRect();
    var maxed = t.level >= TD.BALANCE.maxLevel;
    var upCost = t.upgradeCost();
    var sellVal = t.sellValue();

    // 仅在内容变化时重建，避免每帧覆盖 DOM 导致按钮点击失效
    var key = TD.key(t.cell.gx, t.cell.gy) + ':' + t.level + ':' + maxed + ':' + upCost + ':' + sellVal;
    if (this.popupKey !== key) {
      this.popupKey = key;
      this.dom.popup.innerHTML =
        '<div class="popup-title">' + t.cfg.name + ' · Lv' + t.level + '</div>' +
        '<div class="popup-sub">伤害 ' + TD.fmt(t.dmg) + ' · 射程 ' + TD.fmt(t.range / TD.GRID.cell) + ' 格</div>' +
        '<div class="popup-actions">' +
          '<button data-act="upgrade"' + (maxed ? ' disabled' : '') + '>' +
            (maxed ? '已满级' : '升级 ' + upCost) +
          '</button>' +
          '<button data-act="sell">售出 +' + sellVal + '</button>' +
          '<button data-act="close" class="ghost">关闭</button>' +
        '</div>';
    }

    // 画布在 #stage 内的偏移（弹窗以 #stage 为定位基准）
    var ox = canvasRect.left - stageRect.left;
    var oy = canvasRect.top - stageRect.top;
    var popupW = 196;
    var popupH = 112;
    var left = ox + sp.x + 26;
    var top = oy + sp.y - 84;

    // 右侧空间不足时翻转到炮塔左侧
    if (left + popupW > stageRect.width - 6) left = ox + sp.x - popupW - 26;
    left = TD.clamp(left, 6, Math.max(6, stageRect.width - popupW - 6));
    top = TD.clamp(top, 6, Math.max(6, stageRect.height - popupH - 6));

    this.dom.popup.style.left = left + 'px';
    this.dom.popup.style.top = top + 'px';
    this.dom.popup.classList.remove('hidden');
  }

  /**
   * 刷新"开始下一波"按钮
   */
  updateNextWave() {
    var g = this.game;
    if (g.modeId === 'vs' || !g.mode) {
      this.dom.nextWave.classList.add('hidden');
      return;
    }
    this.dom.nextWave.classList.remove('hidden');
    if (g.mode.state === 'prep') {
      this.dom.nextWave.disabled = false;
      this.dom.nextWave.textContent = '开始下一波（空格）';
    } else {
      this.dom.nextWave.disabled = true;
      this.dom.nextWave.textContent = '敌军进攻中…';
    }
  }

  /**
   * 同步静音按钮文本
   */
  syncMute() {
    this.dom.btnMute.textContent = TD.audio.muted ? '音效 关' : '音效 开';
  }

  /**
   * 同步缩放倍率标签（仅在变化时写入 DOM）
   */
  setZoomLabel() {
    var text = this.game.camera.zoom.toFixed(1) + '×';
    if (this.lastZoom === text) return;
    this.lastZoom = text;
    this.dom.zoomLabel.textContent = text;
  }

  /**
   * 同步全屏按钮文本
   */
  syncFullscreen() {
    this.dom.btnFullscreen.textContent = document.fullscreenElement ? '退出全屏' : '全屏';
  }

  /**
   * 弹出提示气泡
   * @param {string} msg 文本
   */
  toast(msg) {
    var div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    this.dom.toasts.appendChild(div);
    while (this.dom.toasts.children.length > 4) {
      this.dom.toasts.removeChild(this.dom.toasts.firstChild);
    }
    setTimeout(function () {
      if (div.parentNode) div.parentNode.removeChild(div);
    }, 2000);
  }
};
