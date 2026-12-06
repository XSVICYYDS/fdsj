/**
 * records.js —— 各模式本地最高分 / 最佳记录
 * 键为模式 id，值为数字（越小越好的用 bestLower，越大越好的用 bestHigher）。
 */
window.SK = window.SK || {};

SK.Records = {
  _data: null,

  /** 读取记录 */
  _load() {
    if (this._data === null) {
      this._data = SK.Util.load('sk.records', {});
    }
    return this._data;
  },

  /**
   * 提交一次成绩
   * @param {string} mode 模式 id
   * @param {number} value 成绩数值
   * @param {boolean} lowerBetter true 表示越小越好
   * @returns {boolean} 是否打破记录
   */
  submit(mode, value, lowerBetter) {
    const data = this._load();
    const prev = data[mode];
    let better = false;
    if (prev == null) better = true;
    else if (lowerBetter) better = value < prev;
    else better = value > prev;
    if (better) {
      data[mode] = value;
      SK.Util.save('sk.records', data);
    }
    return better;
  },

  /** 读取某模式最佳成绩 */
  get(mode) {
    return this._load()[mode];
  },

  /** 返回全部记录 */
  list() {
    return Object.assign({}, this._load());
  }
};
