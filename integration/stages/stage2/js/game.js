/**
 * 塔防大战 · 游戏主模块
 * 负责状态机、主循环（固定步长）、输入、经济系统与渲染分层。
 */

TD.Game = class Game {
  /**
   * @param {HTMLCanvasElement} canvas 游戏画布
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;

    this.state = 'menu';
    this.modeId = 'wave';
    this.mapId = 'canyon';
    this.diffKey = 'normal';
    this.diff = TD.BALANCE.difficulty.normal;

    this.map = null;
    this.parsed = null;
    this.mode = null;
    this.ui = null;

    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.mines = [];
    this.bases = [];
    this.occupied = new Set();

    this.gold = 0;
    this.score = 0;
    this.kills = 0;
    this.wavesCleared = 0;

    this.bombCd = { grenade: 0, mine: 0, nuke: 0 };
    this.mineCount = 0;
    this.nukeLeft = TD.BOMBS.nuke.times;

    this.selectedTowerKey = null;
    this.selectedBombKey = null;
    this.selectedExisting = null;
    this.hoverCell = null;

    this.speedIdx = 0;
    this.paused = false;
    this.result = null;
    this.time = 0;
    this.elapsed = 0;

    this.acc = 0;
    this.lastTs = 0;
    this.bg = null;

    // 相机（视野）：zoom 为相对“适配全图”的倍率，cx/cy 为视野中心（世界坐标）
    this.camera = { zoom: TD.CAMERA.min, cx: TD.GRID.width / 2, cy: TD.GRID.height / 2 };
    // 每帧由 updateCamera() 生成的实际视图参数
    this.view = { scale: 1, x: 0, y: 0, w: TD.GRID.width, h: TD.GRID.height, padX: 0, padY: 0, fit: 1 };
    this.cssW = 0;
    this.cssH = 0;
    this.drag = null;
    this.setupQueued = false;

    // 小地图
    this.miniCanvas = null;
    this.miniCtx = null;
    this.miniDrag = false;
    this.miniTimer = 0;

    this.setupCanvas();
    this.bindInput();

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /* ================= 基础访问器 ================= */

  /** 玩家基地 */
  get playerBase() {
    for (var i = 0; i < this.bases.length; i++) {
      if (this.bases[i].team === 'player') return this.bases[i];
    }
    return null;
  }

  /** 当前生命值（基地血量） */
  get lives() {
    var b = this.playerBase;
    return b ? b.hp : 0;
  }

  /** 生命上限 */
  get maxLives() {
    var b = this.playerBase;
    return b ? b.maxHp : 0;
  }

  /* ================= 画布与输入 ================= */

  /**
   * 按画布实际显示尺寸与设备像素比重建后备缓冲，并同步相机视图
   * 画布 CSS 尺寸跟随 #stage（100% × 100%），缩放与留白都由相机负责
   */
  setupCanvas() {
    var rect = this.canvas.getBoundingClientRect();
    var cssW = Math.max(1, Math.floor(rect.width));
    var cssH = Math.max(1, Math.floor(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cssW === this.cssW && cssH === this.cssH && dpr === this.dpr) {
      this.updateCamera();
      return;
    }
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.updateCamera();
  }

  /**
   * 合并同一帧内的多次尺寸变化（HUD 显隐、全屏切换、窗口缩放等）
   */
  requestSetup() {
    if (this.setupQueued) return;
    this.setupQueued = true;
    var self = this;
    requestAnimationFrame(function () {
      self.setupQueued = false;
      self.setupCanvas();
    });
  }

  /* ================= 相机（视野） ================= */

  /**
   * 根据相机倍率与画布尺寸计算可见世界区域、留白与缩放比
   * view.x/view.y 为可见区域左上角的世界坐标；padX/padY 为世界小于视口时的居中留白
   */
  updateCamera() {
    var W = TD.GRID.width;
    var H = TD.GRID.height;
    var cssW = this.cssW || W;
    var cssH = this.cssH || H;
    var fit = Math.min(cssW / W, cssH / H);
    var scale = fit * this.camera.zoom;
    var viewW = Math.min(W, cssW / scale);
    var viewH = Math.min(H, cssH / scale);
    var halfW = viewW / 2;
    var halfH = viewH / 2;

    // 中心点夹紧：放大时视野不能越出世界
    this.camera.cx = TD.clamp(this.camera.cx, halfW, W - halfW);
    this.camera.cy = TD.clamp(this.camera.cy, halfH, H - halfH);

    this.view.fit = fit;
    this.view.scale = scale;
    this.view.w = viewW;
    this.view.h = viewH;
    this.view.x = this.camera.cx - halfW;
    this.view.y = this.camera.cy - halfH;
    this.view.padX = (cssW - viewW * scale) / 2;
    this.view.padY = (cssH - viewH * scale) / 2;
  }

  /**
   * 设置世界层绘制变换（世界坐标 → 画布像素）
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  applyWorldTransform(ctx) {
    var s = this.view.scale;
    var d = this.dpr;
    ctx.setTransform(d * s, 0, 0, d * s, d * (this.view.padX - this.view.x * s), d * (this.view.padY - this.view.y * s));
  }

  /**
   * 世界坐标换算为画布内 CSS 坐标（相对画布左上角）
   * @param {{x:number,y:number}} pt 世界坐标
   * @returns {{x:number,y:number}} CSS 坐标
   */
  worldToScreen(pt) {
    var s = this.view.scale;
    return {
      x: this.view.padX + (pt.x - this.view.x) * s,
      y: this.view.padY + (pt.y - this.view.y) * s
    };
  }

  /**
   * 客户端坐标（鼠标事件）换算为世界坐标
   * @param {number} clientX 客户端 X
   * @param {number} clientY 客户端 Y
   * @returns {{x:number,y:number}} 世界坐标
   */
  screenToWorld(clientX, clientY) {
    var rect = this.canvas.getBoundingClientRect();
    var s = this.view.scale || 1;
    return {
      x: (clientX - rect.left - this.view.padX) / s + this.view.x,
      y: (clientY - rect.top - this.view.padY) / s + this.view.y
    };
  }

  /**
   * 设置缩放倍率，可选保持某个客户端点为缩放锚点
   * @param {number} z 目标倍率
   * @param {{x:number,y:number}=} anchor 客户端坐标锚点（如滚轮位置）
   */
  setZoom(z, anchor) {
    var cam = this.camera;
    var nz = TD.clamp(z, TD.CAMERA.min, TD.CAMERA.max);
    if (Math.abs(nz - cam.zoom) < 1e-4) return;
    if (anchor) {
      var before = this.screenToWorld(anchor.x, anchor.y);
      cam.zoom = nz;
      this.updateCamera();
      var after = this.screenToWorld(anchor.x, anchor.y);
      cam.cx += before.x - after.x;
      cam.cy += before.y - after.y;
    } else {
      cam.zoom = nz;
    }
    if (cam.zoom <= TD.CAMERA.min + 1e-4) {
      cam.cx = TD.GRID.width / 2;
      cam.cy = TD.GRID.height / 2;
    }
    this.updateCamera();
    if (this.ui) this.ui.setZoomLabel();
  }

  /**
   * 按屏幕位移平移视野（拖动画布时调用）
   * @param {number} dxScreen 屏幕横向位移（像素）
   * @param {number} dyScreen 屏幕纵向位移（像素）
   */
  panBy(dxScreen, dyScreen) {
    if (this.camera.zoom <= TD.CAMERA.min + 1e-4) return;
    var s = this.view.scale || 1;
    this.camera.cx -= dxScreen / s;
    this.camera.cy -= dyScreen / s;
    this.updateCamera();
  }

  /**
   * 把视野中心移动到指定世界坐标（小地图点击/拖拽使用）
   * @param {number} wx 世界 X
   * @param {number} wy 世界 Y
   */
  setCenterFromWorld(wx, wy) {
    this.camera.cx = wx;
    this.camera.cy = wy;
    this.updateCamera();
  }

  /**
   * 恢复默认视野：1× 适配全图并居中
   */
  resetCamera() {
    this.camera.zoom = TD.CAMERA.min;
    this.camera.cx = TD.GRID.width / 2;
    this.camera.cy = TD.GRID.height / 2;
    this.updateCamera();
    if (this.ui) this.ui.setZoomLabel();
  }

  /**
   * 切换浏览器全屏
   */
  toggleFullscreen() {
    var app = document.getElementById('app');
    if (!app) return;
    var p;
    if (document.fullscreenElement) {
      p = document.exitFullscreen();
    } else if (app.requestFullscreen) {
      p = app.requestFullscreen();
    } else {
      this.toast('当前浏览器不支持全屏');
      return;
    }
    if (p && p.catch) {
      p.catch(function () {
        if (this && this.toast) this.toast('当前浏览器不允许全屏');
      }.bind(this));
    }
  }

  /* ================= 小地图 ================= */

  /**
   * 初始化小地图画布与交互：点击/拖拽定位视野中心，滚轮缩放
   */
  initMinimap() {
    var c = document.getElementById('minimap-canvas');
    if (!c) return;
    this.miniCanvas = c;
    this.miniCtx = c.getContext('2d');
    var self = this;

    c.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (self.state !== 'playing') return;
      self.miniDrag = true;
      if (c.setPointerCapture) c.setPointerCapture(e.pointerId);
      self.miniMoveTo(e);
    });
    c.addEventListener('pointermove', function (e) {
      if (self.miniDrag) self.miniMoveTo(e);
    });
    c.addEventListener('pointerup', function () {
      self.miniDrag = false;
    });
    c.addEventListener('pointercancel', function () {
      self.miniDrag = false;
    });
    c.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (self.state !== 'playing') return;
      var factor = e.deltaY < 0 ? TD.CAMERA.wheel : 1 / TD.CAMERA.wheel;
      self.setZoom(self.camera.zoom * factor);
    }, { passive: false });

    this.drawMinimap();
  }

  /**
   * 把小地图上的指针位置换算为世界坐标，并把视野中心移过去
   * @param {PointerEvent} e 指针事件
   */
  miniMoveTo(e) {
    if (!this.miniCanvas) return;
    var rect = this.miniCanvas.getBoundingClientRect();
    var wx = ((e.clientX - rect.left) / (rect.width || 1)) * TD.GRID.width;
    var wy = ((e.clientY - rect.top) / (rect.height || 1)) * TD.GRID.height;
    this.setCenterFromWorld(wx, wy);
  }

  /**
   * 绘制小地图：地形、路线、基地与单位，以及当前视野框
   */
  drawMinimap() {
    var c = this.miniCanvas;
    var g = this.miniCtx;
    if (!c || !g) return;
    var mw = c.width;
    var mh = c.height;
    var W = TD.GRID.width;
    var H = TD.GRID.height;
    var sx = mw / W;
    var sy = mh / H;
    var cw = TD.GRID.cell * sx;
    var ch = TD.GRID.cell * sy;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, mw, mh);

    if (!this.map || !this.parsed) {
      g.fillStyle = '#0a1119';
      g.fillRect(0, 0, mw, mh);
      return;
    }

    var theme = this.map.theme;
    g.fillStyle = theme.bg;
    g.fillRect(0, 0, mw, mh);

    // 障碍格
    g.fillStyle = theme.wall;
    this.parsed.blocked.forEach(function (k) {
      var p = TD.parseKey(k);
      g.fillRect(p.gx * cw, p.gy * ch, cw, ch);
    });

    // 路线（静态路线 + 迷宫等动态路线）
    g.fillStyle = TD.rgba(theme.accent, 0.3);
    this.parsed.road.forEach(function (k) {
      var p = TD.parseKey(k);
      g.fillRect(p.gx * cw, p.gy * ch, cw, ch);
    });
    if (this.mode && this.mode.getRenderPaths) {
      var paths = this.mode.getRenderPaths() || [];
      for (var i = 0; i < paths.length; i++) {
        var path = paths[i] || [];
        for (var j = 0; j < path.length; j++) {
          g.fillRect(path[j].gx * cw, path[j].gy * ch, cw, ch);
        }
      }
    }

    // 出生点
    g.fillStyle = '#ff6b8a';
    this.parsed.spawns.forEach(function (s) {
      g.fillRect(s.gx * cw, s.gy * ch, cw, ch);
    });

    // 基地（对战中双方基地用不同颜色）
    for (var b = 0; b < this.bases.length; b++) {
      var base = this.bases[b];
      g.fillStyle = base.team === 'player' ? '#3ee08f' : '#ff6b8a';
      g.fillRect(base.cell.gx * cw, base.cell.gy * ch, cw, ch);
    }

    // 炮塔：3px 方点
    for (var t = 0; t < this.towers.length; t++) {
      var tower = this.towers[t];
      g.fillStyle = tower.team === 'player' ? '#5ee7ff' : '#ff6b8a';
      g.fillRect(tower.cell.gx * cw + cw / 2 - 1.5, tower.cell.gy * ch + ch / 2 - 1.5, 3, 3);
    }

    // 敌人：2px 小点
    for (var n = 0; n < this.enemies.length; n++) {
      var enemy = this.enemies[n];
      g.fillStyle = enemy.team === 'player' ? '#5ee7ff' : '#ff4d6d';
      g.fillRect(enemy.pos.x * sx - 1, enemy.pos.y * sy - 1, 2, 2);
    }

    // 视野框：放大时显示当前可见区域，并把框外压暗
    if (this.camera.zoom > TD.CAMERA.min + 1e-4) {
      var vx = this.view.x * sx;
      var vy = this.view.y * sy;
      var vw = this.view.w * sx;
      var vh = this.view.h * sy;
      g.fillStyle = 'rgba(3, 8, 14, 0.45)';
      if (vy > 0) g.fillRect(0, 0, mw, vy);
      if (vy + vh < mh) g.fillRect(0, vy + vh, mw, mh - vy - vh);
      if (vx > 0) g.fillRect(0, vy, vx, vh);
      if (vx + vw < mw) g.fillRect(vx + vw, vy, mw - vx - vw, vh);
      g.strokeStyle = 'rgba(94, 231, 255, 0.9)';
      g.lineWidth = 2;
      g.strokeRect(vx + 1, vy + 1, vw - 2, vh - 2);
    }
  }

  /**
   * 绑定画布与键盘输入（含缩放、平移、全屏）
   */
  bindInput() {
    var self = this;

    this.canvas.addEventListener('pointermove', function (e) {
      self.onPointerMove(e);
    });
    this.canvas.addEventListener('pointerleave', function () {
      self.hoverCell = null;
    });
    this.canvas.addEventListener('pointerdown', function (e) {
      self.onPointerDown(e);
    });
    this.canvas.addEventListener('pointerup', function (e) {
      self.onPointerUp(e);
    });
    this.canvas.addEventListener('pointercancel', function () {
      self.endDrag();
    });
    // 指针在画布外抬起时也要结束拖拽，避免拖拽状态残留
    window.addEventListener('pointerup', function () {
      if (self.drag) self.endDrag();
    });
    this.canvas.addEventListener('auxclick', function (e) {
      if (e.button === 1) e.preventDefault();
    });
    this.canvas.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });
    this.canvas.addEventListener('wheel', function (e) {
      self.onWheel(e);
    }, { passive: false });

    window.addEventListener('keydown', function (e) {
      self.onKeyDown(e);
    });
    window.addEventListener('resize', function () {
      self.requestSetup();
    });
    document.addEventListener('fullscreenchange', function () {
      self.requestSetup();
      if (self.ui) self.ui.syncFullscreen();
    });

    // 观察画布尺寸变化：HUD 显隐、全屏、窗口缩放、面板出现都会触发
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(function () {
        self.requestSetup();
      });
      this.ro.observe(this.canvas);
    }
  }

  /**
   * 指针移动：更新悬停格，拖拽时平移视野
   * @param {PointerEvent} e 事件
   */
  onPointerMove(e) {
    this.hoverCell = this.eventCell(e);
    var d = this.drag;
    if (!d) return;
    var dx = e.clientX - d.lastX;
    var dy = e.clientY - d.lastY;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    if (!d.moved) {
      var total = Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY);
      if (total > 4) {
        d.moved = true;
        this.canvas.classList.add('panning');
      }
    }
    if (d.moved) this.panBy(dx, dy);
  }

  /**
   * 指针按下：左键建造/投放，中键或右键进入拖拽平移
   * @param {PointerEvent} e 事件
   */
  onPointerDown(e) {
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      this.drag = {
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false
      };
      return;
    }
    if (this.state !== 'playing' || this.paused) return;
    TD.audio.init();
    var cell = this.eventCell(e);
    if (!cell) return;
    this.handleCellAction(cell);
  }

  /**
   * 指针抬起：结束拖拽；右键未拖动时视为“取消选择”
   * @param {PointerEvent} e 事件
   */
  onPointerUp(e) {
    if (!this.drag) return;
    var moved = this.drag.moved;
    var button = this.drag.button;
    this.endDrag();
    if (button === 2 && !moved) this.clearSelection();
  }

  /**
   * 结束拖拽状态
   */
  endDrag() {
    this.drag = null;
    this.canvas.classList.remove('panning');
  }

  /**
   * 滚轮缩放：以光标位置为锚点
   * @param {WheelEvent} e 事件
   */
  onWheel(e) {
    e.preventDefault();
    var factor = e.deltaY < 0 ? TD.CAMERA.wheel : 1 / TD.CAMERA.wheel;
    this.setZoom(this.camera.zoom * factor, { x: e.clientX, y: e.clientY });
  }

  /**
   * 键盘入口：相机快捷键（任何状态可用）优先，其余交给 onKey
   * @param {KeyboardEvent} e 事件
   */
  onKeyDown(e) {
    var k = (e.key || '').toLowerCase();
    if (k === 'f') {
      e.preventDefault();
      this.toggleFullscreen();
      return;
    }
    if (k === '+' || k === '=') {
      e.preventDefault();
      this.setZoom(this.camera.zoom + TD.CAMERA.step);
      return;
    }
    if (k === '-' || k === '_') {
      e.preventDefault();
      this.setZoom(this.camera.zoom - TD.CAMERA.step);
      return;
    }
    if (k === '0') {
      e.preventDefault();
      this.resetCamera();
      return;
    }
    if (k.indexOf('arrow') === 0) {
      e.preventDefault();
      this.panByKeys(k);
      return;
    }
    this.onKey(e);
  }

  /**
   * 方向键平移视野
   * @param {string} k 按键名（arrowleft/right/up/down）
   */
  panByKeys(k) {
    if (this.camera.zoom <= TD.CAMERA.min + 1e-4) return;
    var stepX = this.view.w * 0.25;
    var stepY = this.view.h * 0.25;
    var dx = k === 'arrowleft' ? -stepX : k === 'arrowright' ? stepX : 0;
    var dy = k === 'arrowup' ? -stepY : k === 'arrowdown' ? stepY : 0;
    this.setCenterFromWorld(this.camera.cx + dx, this.camera.cy + dy);
  }

  /**
   * 将鼠标事件换算为格坐标（经相机变换，支持缩放与平移）
   * @param {PointerEvent} e 事件
   * @returns {{gx:number,gy:number}|null} 格坐标
   */
  eventCell(e) {
    if (!this.view || !this.view.scale) return null;
    var w = this.screenToWorld(e.clientX, e.clientY);
    if (w.x < 0 || w.y < 0 || w.x >= TD.GRID.width || w.y >= TD.GRID.height) return null;
    return TD.pixelToCell(w.x, w.y);
  }

  /**
   * 键盘快捷键
   * @param {KeyboardEvent} e 键盘事件
   */
  onKey(e) {
    if (this.state !== 'playing') return;
    var k = (e.key || '').toLowerCase();
    var towerKeys = Object.keys(TD.TOWERS);
    if (k >= '1' && k <= '6') {
      this.selectTower(towerKeys[parseInt(k, 10) - 1]);
      e.preventDefault();
    } else if (k === 'q') {
      this.selectBomb('grenade');
    } else if (k === 'w') {
      this.selectBomb('mine');
    } else if (k === 'e') {
      this.selectBomb('nuke');
    } else if (k === 'escape') {
      this.clearSelection();
    } else if (k === ' ') {
      e.preventDefault();
      if (this.mode && this.mode.canStartWave()) this.mode.manualStart();
    } else if (k === 'u') {
      this.upgradeSelected();
    } else if (k === 'x') {
      this.sellSelected();
    }
  }

  /* ================= 开局与状态控制 ================= */

  /**
   * 开始一局游戏
   * @param {string} modeId 模式 wave / vs / maze
   * @param {string} mapId 地图 id
   * @param {string} diffKey 难度键
   */
  start(modeId, mapId, diffKey) {
    this.modeId = modeId || this.modeId;
    this.mapId = mapId || this.mapId;
    this.diffKey = diffKey || this.diffKey;
    this.diff = TD.BALANCE.difficulty[this.diffKey] || TD.BALANCE.difficulty.normal;

    this.map = TD.getMap(this.mapId);
    this.parsed = TD.parseMap(this.map);

    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.mines = [];
    this.bases = [];
    this.occupied = new Set();
    this.selectedTowerKey = null;
    this.selectedBombKey = null;
    this.selectedExisting = null;
    this.hoverCell = null;
    this.result = null;

    this.gold = Math.round((TD.BALANCE.gold[this.modeId] || 300) * this.diff.goldMul);
    this.score = 0;
    this.kills = 0;
    this.wavesCleared = 0;
    this.bombCd = { grenade: 0, mine: 0, nuke: 0 };
    this.mineCount = 0;
    this.nukeLeft = TD.BOMBS.nuke.times;

    this.elapsed = 0;
    this.time = 0;
    this.acc = 0;
    this.speedIdx = 0;
    this.paused = false;

    TD.fx.reset();
    TD.touchPath();
    this.buildBackground();

    if (this.modeId === 'maze') {
      this.mode = new TD.MazeMode(this, this.map, this.parsed);
    } else if (this.modeId === 'vs') {
      this.mode = new TD.VersusMode(this, this.map, this.parsed);
    } else {
      this.mode = new TD.WaveMode(this, this.map, this.parsed);
    }
    this.mode.init();

    this.state = 'playing';
    this.resetCamera();
    if (this.ui) this.ui.onGameStart();
  }

  /**
   * 结束一局
   * @param {string} result 'win' 或 'lose'
   */
  endGame(result) {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.result = result;
    TD.audio.sfx(result === 'win' ? 'win' : 'lose');
    if (this.ui) this.ui.showResult(result);
  }

  /**
   * 切换暂停
   */
  togglePause() {
    if (this.state !== 'playing') return;
    this.paused = !this.paused;
    TD.audio.sfx('click');
  }

  /**
   * 切换倍速档位（1x → 2x → 3x → 1x）
   */
  cycleSpeed() {
    this.speedIdx = (this.speedIdx + 1) % TD.BALANCE.speeds.length;
    TD.audio.sfx('click');
  }

  /* ================= 经济系统 ================= */

  /**
   * 获得金币
   * @param {number} n 数量
   */
  earn(n) {
    this.gold += n;
  }

  /**
   * 是否拥有足够金币
   * @param {number} n 数量
   * @returns {boolean} 是否足够
   */
  canAfford(n) {
    return this.gold >= n;
  }

  /**
   * 弹出提示（委托给 UI）
   * @param {string} msg 文本
   */
  toast(msg) {
    if (this.ui) this.ui.toast(msg);
  }

  /* ================= 选择与建造 ================= */

  /**
   * 选择炮塔类型
   * @param {string} key 炮塔键
   */
  selectTower(key) {
    if (!key) return;
    this.selectedTowerKey = key;
    this.selectedBombKey = null;
    this.selectedExisting = null;
    TD.audio.sfx('click');
  }

  /**
   * 选择炸弹类型
   * @param {string} key 炸弹键
   */
  selectBomb(key) {
    if (!key) return;
    this.selectedBombKey = key;
    this.selectedTowerKey = null;
    this.selectedExisting = null;
    TD.audio.sfx('click');
  }

  /**
   * 取消所有选择
   */
  clearSelection() {
    this.selectedTowerKey = null;
    this.selectedBombKey = null;
    this.selectedExisting = null;
  }

  /**
   * 查询某格上的炮塔
   * @param {{gx:number,gy:number}} cell 格坐标
   * @returns {Object|null} 炮塔
   */
  towerAt(cell) {
    for (var i = 0; i < this.towers.length; i++) {
      var t = this.towers[i];
      if (t.cell.gx === cell.gx && t.cell.gy === cell.gy) return t;
    }
    return null;
  }

  /**
   * 处理画布点击
   * @param {{gx:number,gy:number}} cell 点击格
   */
  handleCellAction(cell) {
    var tower = this.towerAt(cell);
    if (tower) {
      this.selectedExisting = this.selectedExisting === tower ? null : tower;
      this.selectedTowerKey = null;
      this.selectedBombKey = null;
      TD.audio.sfx('click');
      return;
    }
    this.selectedExisting = null;
    if (this.selectedBombKey) {
      this.dropBomb(cell);
    } else if (this.selectedTowerKey) {
      this.buildSelected(cell);
    } else {
      this.toast('请先在左侧选择武器，或在底部选择炸弹');
    }
  }

  /**
   * 校验某格是否可建造
   * @param {{gx:number,gy:number}} cell 格坐标
   * @returns {{ok:boolean,reason:string}} 校验结果
   */
  checkBuild(cell) {
    var k = TD.key(cell.gx, cell.gy);
    if (!this.parsed.buildable.has(k)) return { ok: false, reason: '此处不可建造' };
    if (this.occupied.has(k)) return { ok: false, reason: '该位置已有建筑' };
    if (this.mode && !this.mode.checkPlacement(cell)) {
      return { ok: false, reason: '不能完全封死敌人的路线' };
    }
    return { ok: true, reason: '' };
  }

  /**
   * 用当前选中的炮塔建造
   * @param {{gx:number,gy:number}} cell 格坐标
   */
  buildSelected(cell) {
    var key = this.selectedTowerKey;
    if (!key) return;
    var cfg = TD.TOWERS[key];
    if (this.gold < cfg.cost) {
      this.toast('金币不足，' + cfg.name + '需要 ' + cfg.cost + ' 金币');
      return;
    }
    var check = this.checkBuild(cell);
    if (!check.ok) {
      this.toast(check.reason);
      return;
    }
    this.gold -= cfg.cost;
    this.addTower(key, cell, 'player');
    this.score += 5;
    TD.audio.sfx('place');
  }

  /**
   * 直接添加炮塔（不处理扣费，供玩家/AI 共用）
   * @param {string} key 炮塔键
   * @param {{gx:number,gy:number}} cell 格坐标
   * @param {string} team 阵营
   * @returns {Object|null} 塔实例
   */
  addTower(key, cell, team) {
    var k = TD.key(cell.gx, cell.gy);
    if (!this.parsed.buildable.has(k) || this.occupied.has(k)) return null;
    var tower = new TD.Tower(key, cell, team || 'player');
    this.towers.push(tower);
    this.occupied.add(k);
    TD.touchPath();
    if (this.mode) this.mode.handleMapChange();
    return tower;
  }

  /**
   * 售出当前选中的已有炮塔
   */
  sellSelected() {
    var tower = this.selectedExisting;
    if (!tower) return;
    var idx = this.towers.indexOf(tower);
    if (idx < 0) return;
    this.gold += tower.sellValue();
    this.towers.splice(idx, 1);
    this.occupied.delete(TD.key(tower.cell.gx, tower.cell.gy));
    this.selectedExisting = null;
    TD.touchPath();
    if (this.mode) this.mode.handleMapChange();
    TD.audio.sfx('sell');
    this.toast('已售出，返还 ' + tower.sellValue() + ' 金币');
  }

  /**
   * 升级当前选中的已有炮塔
   */
  upgradeSelected() {
    var tower = this.selectedExisting;
    if (!tower) return;
    if (tower.level >= TD.BALANCE.maxLevel) {
      this.toast('该炮塔已达到最高等级');
      return;
    }
    var cost = tower.upgradeCost();
    if (this.gold < cost) {
      this.toast('金币不足，升级需要 ' + cost + ' 金币');
      return;
    }
    this.gold -= cost;
    tower.level++;
    tower.invested += cost;
    TD.audio.sfx('place');
    this.toast(tower.cfg.name + ' 升级到 ' + tower.level + ' 级');
  }

  /**
   * 投放炸弹
   * @param {{gx:number,gy:number}} cell 目标格
   */
  dropBomb(cell) {
    var key = this.selectedBombKey;
    if (!key) return;
    var cfg = TD.BOMBS[key];
    if (this.bombCd[key] > 0) {
      this.toast(cfg.name + ' 冷却中，还需要 ' + this.bombCd[key].toFixed(1) + ' 秒');
      return;
    }
    if (this.gold < cfg.cost) {
      this.toast('金币不足，' + cfg.name + '需要 ' + cfg.cost + ' 金币');
      return;
    }
    var k = TD.key(cell.gx, cell.gy);
    if (this.parsed.blocked.has(k)) {
      this.toast('此处无法放置');
      return;
    }

    if (cfg.mode === 'place') {
      if (this.mineCount >= cfg.limit) {
        this.toast('地雷数量已达上限');
        return;
      }
      this.mines.push(new TD.Bomb(key, cell));
      this.mineCount++;
    } else {
      if (key === 'nuke' && this.nukeLeft <= 0) {
        this.toast('核弹次数已用尽');
        return;
      }
      if (key === 'nuke') this.nukeLeft--;
      var pos = TD.cellToPixel(cell.gx, cell.gy);
      this.damageArea(pos, cfg.radius * TD.GRID.cell, cfg.dmg, { pierce: true });
      TD.fx.explode(pos, cfg.radius * TD.GRID.cell, cfg.color, key === 'nuke' ? 46 : 22);
      TD.fx.shake(key === 'nuke' ? 18 : 5);
      TD.audio.sfx('boom');
    }

    this.gold -= cfg.cost;
    this.bombCd[key] = cfg.cd;
  }

  /* ================= 伤害结算 ================= */

  /**
   * 对单个敌人造成伤害
   * @param {Object} enemy 敌人
   * @param {number} dmg 伤害
   * @param {Object} opts 选项：pierce / slow / slowDur
   * @returns {boolean} 是否击杀
   */
  damageEnemy(enemy, dmg, opts) {
    if (!enemy || !enemy.alive) return false;
    var killed = enemy.takeDamage(dmg, opts);
    if (opts && opts.slow) enemy.applySlow(1 - opts.slow, opts.slowDur || 1.5);
    if (killed) this.handleKill(enemy);
    return killed;
  }

  /**
   * 范围伤害
   * @param {{x:number,y:number}} pos 中心点
   * @param {number} radius 半径（像素）
   * @param {number} dmg 伤害
   * @param {Object} opts 选项：pierce / groundOnly
   */
  damageArea(pos, radius, dmg, opts) {
    var o = opts || {};
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (!e.alive || e.team !== 'enemy') continue;
      if (o.groundOnly && e.flying) continue;
      if (TD.dist(e.pos, pos) <= radius + e.radius) {
        this.damageEnemy(e, dmg, o);
      }
    }
  }

  /**
   * 击杀结算：金币、分数、特效
   * @param {Object} enemy 被击杀的敌人
   */
  handleKill(enemy) {
    this.kills++;
    var cfg = enemy.cfg;
    if (enemy.team === 'enemy') {
      this.gold += cfg.gold;
      this.score += 10;
      TD.fx.text({ x: enemy.pos.x, y: enemy.pos.y - 12 }, '+' + cfg.gold, '#ffd166');
    }
    TD.fx.explode(enemy.pos, enemy.radius * 1.8, cfg.color, enemy.boss ? 30 : 10);
  }

  /**
   * 敌人抵达基地
   * @param {Object} enemy 敌人
   */
  onEnemyReachBase(enemy) {
    if (!enemy.alive && enemy.arrived) return;
    enemy.arrived = true;
    enemy.alive = false;
    if (this.modeId === 'vs') {
      var target = null;
      for (var i = 0; i < this.bases.length; i++) {
        if (this.bases[i].team !== enemy.team) target = this.bases[i];
      }
      if (target) target.hit(enemy.cfg.vsDamage, this);
      return;
    }
    var base = this.playerBase;
    if (base) base.hit(enemy.cfg.leak, this);
    if (base && base.hp <= 0) this.endGame('lose');
  }

  /* ================= 主循环 ================= */

  /**
   * requestAnimationFrame 主循环：固定步长更新 + 逐帧渲染
   * @param {number} ts 时间戳
   */
  loop(ts) {
    if (!this.lastTs) this.lastTs = ts;
    var realDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    realDt = Math.min(realDt, 0.05);

    if (this.state === 'playing' && !this.paused) {
      var speed = TD.BALANCE.speeds[this.speedIdx];
      this.acc += realDt * speed;
      var step = 1 / 60;
      var steps = 0;
      while (this.acc >= step && steps < 8) {
        this.update(step);
        this.acc -= step;
        steps++;
      }
      if (this.acc > 0.5) this.acc = 0;
    }

    this.draw();

    // 小地图以约 12fps 刷新，避免每帧重绘带来的额外开销
    if (this.state === 'playing') {
      this.miniTimer += realDt;
      if (this.miniTimer >= 1 / 12) {
        this.miniTimer = 0;
        this.drawMinimap();
      }
    }

    if (this.ui) this.ui.update();
    requestAnimationFrame(this.loop);
  }

  /**
   * 逻辑更新
   * @param {number} dt 固定步长
   */
  update(dt) {
    this.time += dt;
    this.elapsed += dt;

    for (var bk in this.bombCd) {
      if (this.bombCd[bk] > 0) this.bombCd[bk] = Math.max(0, this.bombCd[bk] - dt);
    }

    if (this.mode) this.mode.update(dt);

    var i;
    for (i = 0; i < this.towers.length; i++) {
      this.towers[i].update(dt, this);
    }

    for (i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.alive) e.update(dt, this);
    }
    this.enemies = this.enemies.filter(function (en) { return en.alive; });

    for (i = 0; i < this.projectiles.length; i++) {
      this.projectiles[i].update(dt, this);
    }
    this.projectiles = this.projectiles.filter(function (p) { return p.alive; });

    for (i = 0; i < this.mines.length; i++) {
      this.mines[i].update(dt, this);
    }
    this.mines = this.mines.filter(function (m) { return m.alive; });

    TD.fx.update(dt);

    if (this.modeId === 'vs' && this.state === 'playing') {
      var pb = this.bases[0];
      var eb = this.bases[1];
      if (pb && pb.hp <= 0) this.endGame('lose');
      else if (eb && eb.hp <= 0) this.endGame('win');
    }
  }

  /* ================= 渲染 ================= */

  /**
   * 预渲染静态背景（地图底色、网格、障碍块）
   */
  buildBackground() {
    var W = TD.GRID.width;
    var H = TD.GRID.height;
    var cell = TD.GRID.cell;
    var theme = this.map.theme;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var g = c.getContext('2d');

    var grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, theme.bg);
    grad.addColorStop(1, '#05090f');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    g.strokeStyle = theme.grid;
    g.lineWidth = 1;
    for (var gx = 0; gx <= TD.GRID.cols; gx++) {
      g.beginPath();
      g.moveTo(gx * cell + 0.5, 0);
      g.lineTo(gx * cell + 0.5, H);
      g.stroke();
    }
    for (var gy = 0; gy <= TD.GRID.rows; gy++) {
      g.beginPath();
      g.moveTo(0, gy * cell + 0.5);
      g.lineTo(W, gy * cell + 0.5);
      g.stroke();
    }

    var self = this;
    this.parsed.blocked.forEach(function (k) {
      var p = TD.parseKey(k);
      var x = p.gx * cell;
      var y = p.gy * cell;
      g.fillStyle = theme.wall;
      g.fillRect(x, y, cell, cell);
      g.strokeStyle = theme.wallEdge;
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    });

    this.bg = c;
  }

  /**
   * 主渲染：先清屏留白，再按相机变换绘制世界层，最后用屏幕坐标绘制覆盖层
   */
  draw() {
    var ctx = this.ctx;
    var dpr = this.dpr;

    // 屏幕空间清屏与留白底色
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#060a10';
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    // 世界空间绘制
    this.applyWorldTransform(ctx);
    ctx.save();
    var shake = TD.fx.shakeAmt;
    if (shake > 0.1) {
      ctx.translate(TD.rnd(-shake, shake) * 0.5, TD.rnd(-shake, shake) * 0.5);
    }

    if (this.state === 'menu' || !this.parsed) {
      this.drawIdleBackdrop(ctx);
    } else {
      if (this.bg) ctx.drawImage(this.bg, 0, 0);
      this.drawRoads(ctx);
      this.drawSpawnMarkers(ctx);
      this.drawMines(ctx);
      this.drawBases(ctx);
      this.drawEnemies(ctx);
      this.drawTowers(ctx);
      this.drawProjectiles(ctx);
      TD.fx.draw(ctx);
      if (this.state === 'playing' && !this.paused) this.drawPreview(ctx);
    }

    ctx.restore();

    // 屏幕空间覆盖层（不随缩放变化）
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.state === 'playing') this.drawBanner(ctx);
    if (this.paused && this.state === 'playing') this.drawPausedMask(ctx);
  }

  /**
   * 菜单状态下的静态背景
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawIdleBackdrop(ctx) {
    var W = TD.GRID.width;
    var H = TD.GRID.height;
    var grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0b1622');
    grad.addColorStop(0.55, '#0a1119');
    grad.addColorStop(1, '#060a10');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(94, 231, 255, 0.08)';
    ctx.lineWidth = 1;
    var cell = TD.GRID.cell;
    for (var x = 0; x <= W; x += cell) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, H);
      ctx.stroke();
    }
    for (var y = 0; y <= H; y += cell) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(94, 231, 255, 0.16)';
    ctx.font = 'bold 64px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('塔 防 大 战', W / 2, H / 2 + 10);
    ctx.fillStyle = 'rgba(200, 230, 255, 0.35)';
    ctx.font = '18px "Microsoft YaHei", sans-serif';
    ctx.fillText('选择模式与难度，开始守卫你的基地', W / 2, H / 2 + 52);
  }

  /**
   * 绘制所有路线
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawRoads(ctx) {
    if (!this.mode) return;
    var paths = this.mode.getRenderPaths();
    var cell = TD.GRID.cell;
    var theme = this.map.theme;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var i = 0; i < paths.length; i++) {
      var p = paths[i];
      if (!p || p.length < 2) continue;
      var pts = p.map(function (c) { return TD.cellToPixel(c.gx, c.gy); });
      ctx.strokeStyle = theme.road;
      ctx.lineWidth = cell * 0.94;
      ctx.beginPath();
      for (var j = 0; j < pts.length; j++) {
        if (j === 0) ctx.moveTo(pts[j].x, pts[j].y);
        else ctx.lineTo(pts[j].x, pts[j].y);
      }
      ctx.stroke();

      ctx.strokeStyle = TD.rgba(theme.roadEdge, 0.9);
      ctx.lineWidth = cell * 0.8;
      ctx.stroke();
    }

    ctx.setLineDash([9, 12]);
    ctx.lineDashOffset = -this.time * 26;
    ctx.strokeStyle = TD.rgba(theme.accent, 0.32);
    ctx.lineWidth = 2;
    for (var m = 0; m < paths.length; m++) {
      var q = paths[m];
      if (!q || q.length < 2) continue;
      var qp = q.map(function (c) { return TD.cellToPixel(c.gx, c.gy); });
      ctx.beginPath();
      for (var n = 0; n < qp.length; n++) {
        if (n === 0) ctx.moveTo(qp[n].x, qp[n].y);
        else ctx.lineTo(qp[n].x, qp[n].y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  /**
   * 绘制出生点脉冲标记
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawSpawnMarkers(ctx) {
    var accent = this.map.theme.accent;
    for (var i = 0; i < this.parsed.spawns.length; i++) {
      var c = this.parsed.spawns[i];
      var p = TD.cellToPixel(c.gx, c.gy);
      var r = 10 + Math.sin(this.time * 3 + i) * 3;
      ctx.save();
      ctx.strokeStyle = TD.rgba(accent, 0.5);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = TD.rgba(accent, 0.12);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * 绘制基地
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawBases(ctx) {
    for (var i = 0; i < this.bases.length; i++) {
      this.bases[i].draw(ctx, this.time);
    }
  }

  /**
   * 绘制地雷
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawMines(ctx) {
    for (var i = 0; i < this.mines.length; i++) {
      this.mines[i].draw(ctx, this.time);
    }
  }

  /**
   * 绘制敌人
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawEnemies(ctx) {
    for (var i = 0; i < this.enemies.length; i++) {
      this.enemies[i].draw(ctx);
    }
  }

  /**
   * 绘制炮塔
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawTowers(ctx) {
    for (var i = 0; i < this.towers.length; i++) {
      var t = this.towers[i];
      t.draw(ctx, this.selectedExisting === t, this.time);
    }
  }

  /**
   * 绘制子弹
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawProjectiles(ctx) {
    for (var i = 0; i < this.projectiles.length; i++) {
      this.projectiles[i].draw(ctx);
    }
  }

  /**
   * 绘制建造预览（幽灵塔 + 射程圈 / 炸弹半径）
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawPreview(ctx) {
    var cell = this.hoverCell;
    if (!cell) return;
    var p = TD.cellToPixel(cell.gx, cell.gy);
    var cellPx = TD.GRID.cell;

    if (this.selectedTowerKey) {
      var cfg = TD.TOWERS[this.selectedTowerKey];
      var check = this.checkBuild(cell);
      var afford = this.canAfford(cfg.cost);
      var ok = check.ok && afford;
      var color = ok ? '#3ee08f' : '#ff6b8a';
      ctx.save();
      ctx.strokeStyle = TD.rgba(color, 0.9);
      ctx.fillStyle = TD.rgba(color, 0.14);
      ctx.lineWidth = 2;
      ctx.fillRect(cell.gx * cellPx, cell.gy * cellPx, cellPx, cellPx);
      ctx.strokeRect(cell.gx * cellPx + 0.5, cell.gy * cellPx + 0.5, cellPx - 1, cellPx - 1);
      ctx.strokeStyle = TD.rgba(color, 0.45);
      ctx.beginPath();
      ctx.arc(p.x, p.y, cfg.range * cellPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = TD.rgba(cfg.color, 0.5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (this.selectedBombKey) {
      var bcfg = TD.BOMBS[this.selectedBombKey];
      ctx.save();
      ctx.strokeStyle = TD.rgba(bcfg.color, 0.85);
      ctx.fillStyle = TD.rgba(bcfg.color, 0.12);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, bcfg.radius * cellPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cell.gx * cellPx + 0.5, cell.gy * cellPx + 0.5, cellPx - 1, cellPx - 1);
      ctx.restore();
    }
  }

  /**
   * 绘制顶部横幅（倒计时 / 对战状态）
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawBanner(ctx) {
    if (!this.mode) return;
    var text = this.mode.getBanner();
    if (!text) return;
    // 屏幕坐标：横幅固定在画布顶部居中，不随视野缩放
    var cw = this.cssW || TD.GRID.width;
    ctx.save();
    ctx.font = 'bold 16px "Microsoft YaHei", sans-serif';
    var w = ctx.measureText(text).width + 48;
    var x = cw / 2 - w / 2;
    ctx.fillStyle = 'rgba(6, 12, 20, 0.78)';
    ctx.strokeStyle = 'rgba(94, 231, 255, 0.35)';
    ctx.lineWidth = 1;
    TD.roundRect(ctx, x, 14, w, 34, 17);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cfeeff';
    ctx.textAlign = 'center';
    ctx.fillText(text, cw / 2, 37);
    ctx.restore();
  }

  /**
   * 暂停遮罩
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  drawPausedMask(ctx) {
    // 屏幕坐标：暂停遮罩覆盖整个画布，文字居中，不随视野缩放
    var cw = this.cssW || TD.GRID.width;
    var ch = this.cssH || TD.GRID.height;
    ctx.save();
    ctx.fillStyle = 'rgba(3, 8, 14, 0.72)';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = '#cfeeff';
    ctx.font = 'bold 40px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('已暂停', cw / 2, ch / 2 - 6);
    ctx.font = '16px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(207, 238, 255, 0.65)';
    ctx.fillText('点击右上角「继续」恢复战斗', cw / 2, ch / 2 + 32);
    ctx.restore();
  }
};
