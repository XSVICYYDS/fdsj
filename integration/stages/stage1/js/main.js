/**
 * main.js —— 启动入口、全局应用状态、模式切换与注册表
 */
window.SK = window.SK || {};

SK.App = {
  /** 跑酷进度：unlocked 已解锁关卡数，best 各关最佳时间 */
  progress: { unlocked: 1, best: {} },
  currentMode: null,

  /** 初始化全部子系统 */
  init() {
    // 加载设置（深合并默认值，保证新字段存在）
    const saved = SK.Util.load('sk.settings', {});
    SK.SETTINGS = SK.Util.deepMerge(JSON.parse(JSON.stringify(SK.SETTINGS_DEFAULTS)), saved);

    this.progress = SK.Util.load('sk.parkour.progress', { unlocked: 1, best: {} });
    if (!this.progress.best) this.progress.best = {};

    SK.Core.R.setup(document.getElementById('game'));
    SK.Core.Input.init();
    SK.Core.Fullscreen.init();
    SK.Core.Audio.init();
    SK.UI.Overlay.init();
    SK.UI.Settings.init();
    SK.UI.Menu.init();
    SK.Core.Touch.init();

    // 注册全部模式到注册表（菜单从这里动态读取）
    this._registerModes();

    // 首次交互后解锁音频
    const unlock = () => {
      SK.Core.Audio.init();
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('mousedown', unlock);
    };
    window.addEventListener('keydown', unlock);
    window.addEventListener('mousedown', unlock);

    SK.Core.Loop.start();
    SK.UI.Menu.open(SK.UI.Menu.screenMain());
  },

  /** 注册所有模式（已有 + 新增） */
  _registerModes() {
    SK.ModeRegistry.register({
      id: 'parkour', name: '跑酷模式', desc: '10+ 关卡 · 尖刺/弹簧/道具', badge: '1',
      players: [1, 2],
      start: (o) => this.startParkour(o)
    });
    SK.ModeRegistry.register({
      id: 'shooter', name: '枪战模式', desc: '平台对射 · 多武器 · PVP/合作', badge: '2',
      players: [1, 2],
      start: (o) => this.startShooter(o)
    });
    SK.ModeRegistry.register({
      id: 'bedwars', name: '起床战争', desc: '种田/挖矿/护床/拆床', badge: '3',
      players: [1, 2],
      start: (o) => this.startBedwars(o)
    });
    SK.ModeRegistry.register({
      id: 'soccer', name: '火柴人足球', desc: '带球射门 · 先进 3 球胜', badge: '4',
      players: [1, 2],
      start: (o) => this.startSoccer(o)
    });
    SK.ModeRegistry.register({
      id: 'archery', name: '射箭对战', desc: '抛物线瞄准 · 命中得分', badge: '5',
      players: [1, 2],
      start: (o) => this.startArchery(o)
    });
    SK.ModeRegistry.register({
      id: 'boxing', name: '拳击格斗', desc: '连招/闪避/必杀 · 血条决胜', badge: '6',
      players: [1, 2],
      start: (o) => this.startBoxing(o)
    });
    SK.ModeRegistry.register({
      id: 'maze', name: '迷宫寻宝', desc: '随机迷宫 · 找钥匙逃生', badge: '7',
      players: [1, 2],
      start: (o) => this.startMaze(o)
    });
    SK.ModeRegistry.register({
      id: 'racing', name: '赛车竞速', desc: '俯视角赛道 · 漂移/道具', badge: '8',
      players: [1, 2],
      start: (o) => this.startRacing(o)
    });
  },

  /** 保存跑酷进度 */
  saveParkour(levelId, time) {
    if (levelId >= this.progress.unlocked && this.progress.unlocked < SK.LEVELS.length) {
      this.progress.unlocked = Math.min(SK.LEVELS.length, levelId + 1);
    }
    const prev = this.progress.best[levelId];
    if (!prev || time < prev) this.progress.best[levelId] = time;
    SK.Util.save('sk.parkour.progress', this.progress);
    // 成就
    if (this.progress.unlocked >= SK.LEVELS.length) SK.Achievements.unlock('parkour_all');
    if (time < 30) SK.Achievements.unlock('speedrun');
    SK.Records.submit('parkour_' + levelId, time, true);
  },

  /* ============ 启动各模式 ============ */

  /** 若设置开启自动全屏，则进入全屏（需在用户点击手势内调用） */
  _autoFullscreen() {
    if (SK.SETTINGS && SK.SETTINGS.fullscreen && !SK.Core.Fullscreen.isFullscreen()) {
      SK.Core.Fullscreen.enter();
    }
  },

  /** 启动跑酷 */
  startParkour(o) {
    SK.UI.Menu.close();
    SK.Core.Loop.paused = false;
    SK.Core.Audio.init();
    this._autoFullscreen();
    this.currentMode = 'parkour';
    SK.Core.Loop.replace(new SK.Modes.Parkour(o));
  },

  /** 启动枪战 */
  startShooter(o) {
    SK.UI.Menu.close();
    SK.Core.Loop.paused = false;
    SK.Core.Audio.init();
    this._autoFullscreen();
    this.currentMode = 'shooter';
    SK.Core.Loop.replace(new SK.Modes.Shooter(o));
  },

  /** 启动起床战争 */
  startBedwars(o) {
    SK.UI.Menu.close();
    SK.Core.Loop.paused = false;
    SK.Core.Audio.init();
    this._autoFullscreen();
    this.currentMode = 'bedwars';
    SK.Core.Loop.replace(new SK.Modes.Bedwars(o));
  },

  /** 启动足球 */
  startSoccer(o = {}) {
    SK.UI.Menu.close();
    SK.Core.Loop.paused = false;
    SK.Core.Audio.init();
    this._autoFullscreen();
    this.currentMode = 'soccer';
    SK.Core.Loop.replace(new SK.Modes.Soccer(o));
  },

  /** 启动射箭 */
  startArchery(o = {}) {
    SK.UI.Menu.close();
    SK.Core.Loop.paused = false;
    SK.Core.Audio.init();
    this._autoFullscreen();
    this.currentMode = 'archery';
    SK.Core.Loop.replace(new SK.Modes.Archery(o));
  },

  /** 启动拳击 */
  startBoxing(o = {}) {
    SK.UI.Menu.close();
    SK.Core.Loop.paused = false;
    SK.Core.Audio.init();
    this._autoFullscreen();
    this.currentMode = 'boxing';
    SK.Core.Loop.replace(new SK.Modes.Boxing(o));
  },

  /** 启动迷宫 */
  startMaze(o = {}) {
    SK.UI.Menu.close();
    SK.Core.Loop.paused = false;
    SK.Core.Audio.init();
    this._autoFullscreen();
    this.currentMode = 'maze';
    SK.Core.Loop.replace(new SK.Modes.Maze(o));
  },

  /** 启动赛车 */
  startRacing(o = {}) {
    SK.UI.Menu.close();
    SK.Core.Loop.paused = false;
    SK.Core.Audio.init();
    this._autoFullscreen();
    this.currentMode = 'racing';
    SK.Core.Loop.replace(new SK.Modes.Racing(o));
  },

  /** 返回主菜单 */
  toMenu() {
    this.currentMode = null;
    SK.Core.Loop.paused = false;
    SK.Core.Loop.clear();
    SK.Core.Input.block(false);
    SK.UI.Menu.open(SK.UI.Menu.screenMain());
  }
};

window.addEventListener('load', function () {
  SK.App.init();
});
