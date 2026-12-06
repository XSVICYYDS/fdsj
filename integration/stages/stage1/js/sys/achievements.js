/**
 * achievements.js —— 成就系统
 * 本地存储已解锁成就 id 集合，触发解锁时弹出提示。
 */
window.SK = window.SK || {};

SK.ACHIEVEMENTS = [
  { id: 'first_kill', name: '初露锋芒', desc: '完成首次击杀', icon: '⚔' },
  { id: 'win_10', name: '十战十胜', desc: '累计获胜 10 次', icon: '🏆' },
  { id: 'parkour_all', name: '跑酷达人', desc: '通关全部跑酷关卡', icon: '🏃' },
  { id: 'speedrun', name: '速通王', desc: '单关用时低于 30 秒', icon: '⚡' },
  { id: 'bedwars_win', name: '拆床专家', desc: '在起床战争中获胜', icon: '🛏' },
  { id: 'shooter_ace', name: '神射手', desc: '单局爆头 5 次', icon: '🎯' },
  { id: 'soccer_hattrick', name: '帽子戏法', desc: '足球单场进 3 球', icon: '⚽' },
  { id: 'boxing_ko', name: '一拳 KO', desc: '拳击模式一击制胜', icon: '👊' },
  { id: 'maze_master', name: '迷宫大师', desc: '60 秒内逃出迷宫', icon: '🗝' },
  { id: 'racing_champion', name: '赛道之王', desc: '赛车模式夺冠', icon: '🏁' }
];

SK.Achievements = {
  _unlocked: null,

  /** 读取已解锁成就 */
  _load() {
    if (this._unlocked === null) {
      this._unlocked = new Set(SK.Util.load('sk.achievements', []));
    }
    return this._unlocked;
  },

  /** 解锁成就并提示 */
  unlock(id) {
    const set = this._load();
    if (set.has(id)) return false;
    set.add(id);
    SK.Util.save('sk.achievements', Array.from(set));
    const a = SK.ACHIEVEMENTS.find(x => x.id === id);
    if (a) SK.UI.toast('成就解锁：' + a.name + ' ' + (a.icon || ''));
    return true;
  },

  /** 是否已解锁 */
  has(id) {
    return this._load().has(id);
  },

  /** 返回全部成就及解锁状态 */
  list() {
    const set = this._load();
    return SK.ACHIEVEMENTS.map(a => Object.assign({}, a, { unlocked: set.has(a.id) }));
  },

  /** 重置全部成就 */
  reset() {
    this._unlocked = new Set();
    SK.Util.save('sk.achievements', []);
  }
};
