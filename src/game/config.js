export const CFG = {
  tick: 5,
  lamp: { burnPerMin: 1, chamberCap: 10, brightMin: 3, dimMin: 1, feedAmount: 5, feedCd: 2 },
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
    weapons: { spear: 2, ironSpear: 4, cleaver: 7 },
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
    tank: { name: '履带车', cost: { iron: 25, wood: 20 } }
  },
  event: { intervalS: [180, 360], p: 0.5 },
  save: { intervalS: 30 }
}