/** 日历：1 游戏秒 = 1 现实秒（1 倍速）。一天 24 分钟 = 1440 秒，共 360 天 = 144 小时。 */
export const CALENDAR = {
  daySeconds: 24 * 60,   // 1440 秒 / 天
  totalDays: 360,
  totalSeconds: 360 * 24 * 60,  // 518400 秒 = 144 小时（1×），72 小时（2×）
  hoursTotal1x: 144,
  hoursTotal2x: 72
}

export const CFG = {
  tick: 5,
  // burnTickDry/burnTickRain：灯膛每减 1 柴所需的秒数（常态 60、雨天 40，即雨天耗速 ×1.5）。
  // 引擎结算与界面倒计时共用这一对常量，避免两处硬编码漂移。
  lamp: {
    burnPerMin: 1, chamberCap: 10, brightMin: 3, dimMin: 1, feedAmount: 5, feedCd: 2,
    burnTickDry: 60, burnTickRain: 40
  },
  initial: { fuel: 10 },
  actions: {
    scavenge: { cd: 30, fuel: [1, 2], woodP: 0.25, fiberP: 0.05 },
    gather: { cd: 20, fuel: [2, 3], woodP: 0.5, fiberP: 0.2, rawP: 0.1 },
    listen: { cd: 120 },
    whittle: { cd: 60, cost: { wood: 5 } },
    craft: { cd: 30 }
  },
  jobs: { fuel: 3, stone: 1, iron: 0.5, guardDef: 2 },
  jobUnlock: { stone: 3 },
  resident: { eatPer3Min: 1, starveLeaveMin: 10, cap: 24, injuryMin: 5, sickMin: 8 },
  visitor: { intervalMin: 5, p: 0.6, count: [1, 2], firstAtLampS: 600 },
  trap: { rawPer3Min: 1, fiberP: 0.3, max: 12, cycleS: 180 },
  stove: { cycleS: 120, in: { raw: 2, fuel: 1 }, out: { food: 4 }, max: 3 },
  raid: { intervalS: [480, 900], atkBase: 2, atkPer30Min: 2, atkCap: 16, winLossP: 0.05, loseP: 0.2 },
  travel: {
    stepS: 20, fastStepS: 5, foodPer2Steps: 1, carryBase: 20, carryPerPack: 10, packMax: 3,
    encounterP: 0.10, lootP: 0.25, hintP: 0.05, safeRadius: 2, hintRange: 10,
    outpostMax: 8, outpostCost: { wood: 15, stone: 10 }, restHeal: 5,
    fleeFood: 2, faintChamberLoss: 5, noFoodReturnHpPerStep: 1
  },
  rect: { R0: 60, shrinkPer45Min: 1, RMin: 44 },
  combat: {
    playerHp: 20, playerBaseAtk: 1,
    // sword 为新增的剑类武器：伤害与裁刀同档，触发火柴人射击玩法，不改变既有武器数值
    weapons: { spear: 2, ironSpear: 4, cleaver: 7, sword: 7 },
    armors: { hideArmor: 5, ironArmor: 10 },
    potionHeal: 8,
    enemies: {
      shade: { name: '蚀影', hp: 6, atk: 2, def: 0 },
      warden: { name: '巡方者', hp: 14, atk: 4, def: 1 },
      beast: { name: '界兽', hp: 30, atk: 6, def: 2 }
    }
  },
  gate: { cores: 4, iron: 60, stone: 100, fragRequired: 8 },
  wallDistance: 40,
  fragTotal: 12,
  coreTotal: 4,
  weights: { fuel: 1, wood: 1, stone: 1, iron: 1, fiber: 1, raw: 1, food: 1, frag: 2, core: 3 },
  caps: {
    fuel: { base: 50, per: { woodpile: 50 } },
    wood: { base: 50, per: { rack: 50 } },
    stone: { base: 30, per: { silo: 50 } },
    iron: { base: 20, per: { silo: 20 } },
    fiber: { base: 30, per: {} },
    raw: { base: 20, per: { jar: 20 } },
    food: { base: 30, per: { jar: 40 } }
  },
  buildings: {
    woodpile: { name: '柴堆', base: { wood: 10 }, mult: 1.5, max: 5 },
    hut: { name: '棚屋', base: { wood: 20 }, mult: 1.6, max: 6 },
    stonehouse: { name: '石屋', base: { wood: 30, stone: 30 }, mult: 1.6, max: 3 },
    trap: { name: '陷阱', base: { wood: 10 }, mult: 1.2, max: 12 },
    stove: { name: '灶', base: { wood: 20, stone: 10 }, mult: 1.0, max: 3 },
    rack: { name: '木架', base: { wood: 15 }, mult: 1.5, max: 4 },
    silo: { name: '石仓', base: { stone: 20 }, mult: 1.5, max: 4 },
    jar: { name: '粮瓮', base: { wood: 10, stone: 5 }, mult: 1.5, max: 4 },
    workshop: { name: '工坊', base: { wood: 40, stone: 30 }, mult: 1, max: 1 },
    stake: { name: '界桩', base: { wood: 20, stone: 10 }, mult: 1, max: 1 },
    survey: { name: '测绘台', base: { stone: 30, iron: 5 }, mult: 1, max: 1 }
  },
  housing: { hut: 2, stonehouse: 4 },
  crafts: {
    ironSpear: { name: '铁矛', cost: { iron: 3, wood: 2 } },
    cleaver: { name: '裁刀', cost: { iron: 12, stone: 6 } },
    hideArmor: { name: '皮甲', cost: { fiber: 8 } },
    ironArmor: { name: '铁甲', cost: { iron: 6, fiber: 2 } },
    potion: { name: '汤药', cost: { fiber: 4, raw: 2 } },
    pack: { name: '背架', cost: { fiber: 6 }, mult: 1.6, max: 3 },
    // 新增：履带车是「坦克远征」小游戏的入场券，不占用原有产出曲线
    tank: { name: '履带车', cost: { iron: 25, wood: 20 } },
    // 新增：剑解锁「火柴人射击」玩法；成本取裁刀同档，不改动既有曲线
    sword: { name: '剑', cost: { iron: 12, stone: 6 } }
  },
  // 视觉发现：像素包集满即全局转彩色；飞船是灰原上的一次性剧情节点，剧情完成后解锁 3D 星球。
  // 纯视觉/剧情开关，不参与任何资源产出与消耗。
  discovery: {
    pixelTotal: 3,       // 灰原上彩色像素包数量，集满即切换彩色
    shipX: 21,           // 外星飞船坐标（界墙外、裁剪半径内的灰原边缘）
    shipY: -21,
    planetDistance: 60   // 3D 星球逃离目标格数（复用 stage4 体素场景）
  },
  // 事件分级触发：1 游戏小时 = 60 游戏秒（一天 1440 秒映射 24 小时）。
  // 小型每 4 小时（240 秒）、中型每 6 小时（360 秒）、大型每 12 小时（720 秒）各触发一次。
  // 只改触发时机与事件的 size 归属，事件本身的文案与结算数值保持原样。
  event: { small: 4 * 60, medium: 6 * 60, large: 12 * 60 },
  // 自动化：有守夜人时，灯膛余量降到该阈值即自动添柴（沿用手动添柴的消耗与冷却）
  auto: { feedThreshold: 3 },
  // 哑商报价：文案、付出、所得集中定义，事件文案/结算/界面置灰三处共用，避免数值漂移。
  merchant: {
    offers: [
      { label: '方石10换铁料4', cost: { stone: 10 }, gain: { iron: 4 }, reply: '他递过四块铁料。' },
      { label: '干粮10换纤维6', cost: { food: 10 }, gain: { fiber: 6 }, reply: '他递过六束纤维。' }
    ],
    leave: '离开'
  },
  // 自动存档间隔：每 4 游戏小时存档一次（1 游戏小时 = 60 游戏秒，故 240 秒）
  save: { intervalS: 4 * 60 }
}