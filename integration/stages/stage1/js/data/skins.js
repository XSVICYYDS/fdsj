/**
 * skins.js —— 火柴人皮肤定义
 * 每套皮肤定义头部颜色、身体线条颜色、线宽与装饰标识。
 */
window.SK = window.SK || {};

SK.SKINS = {
  classic: {
    key: 'classic',
    name: '经典',
    head: null,        // null 表示使用队伍色
    body: '#f2f6fb',
    lineWidth: 3,
    accessory: null    // 无装饰
  },
  ninja: {
    key: 'ninja',
    name: '忍者',
    head: '#1a1a1a',
    body: '#3a3f47',
    lineWidth: 3,
    accessory: 'scarf' // 头巾 + 飘带
  },
  mech: {
    key: 'mech',
    name: '机甲',
    head: '#5a6470',
    body: '#9fb0c2',
    lineWidth: 4,
    accessory: 'armor' // 护甲板
  }
};

SK.SKIN_LIST = ['classic', 'ninja', 'mech'];
