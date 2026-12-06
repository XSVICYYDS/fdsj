/**
 * classes.js —— 起床战争职业定义
 * 每个职业有被动属性与终极技能（冷却 + 效果）。
 */
window.SK = window.SK || {};

SK.CLASSES = {
  warrior: {
    key: 'warrior', name: '战士',
    desc: '近战强力，剑伤害+30%，移动速度+10%',
    meleeBonus: 1.3,
    speedMul: 1.1,
    ult: { name: '狂暴', cd: 25, dur: 6, desc: '6 秒内伤害×2 且免疫击退' }
  },
  archer: {
    key: 'archer', name: '弓箭手',
    desc: '远程精准，弓箭伤害+40%，箭矢不消耗',
    arrowBonus: 1.4,
    arrowInfinite: true,
    ult: { name: '箭雨', cd: 30, dur: 0, desc: '向天空射出 12 支箭覆盖区域' }
  },
  engineer: {
    key: 'engineer', name: '工程师',
    desc: '建造大师，方块硬度+50%，资源采集+50%',
    blockHardness: 1.5,
    gatherMul: 1.5,
    ult: { name: '堡垒', cd: 35, dur: 8, desc: '8 秒内可免费放置方块' }
  }
};

SK.CLASS_LIST = ['warrior', 'archer', 'engineer'];
