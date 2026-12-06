import { CFG } from './config.js'
import { POIS, FRAGMENTS, FLAVORS, ENDINGS, RES_NAMES } from './content.js'
import { buildMission, expeditionTargets, FINALE_DISTANCE } from './mission.js'
import {
  rand, randInt, pushLog, dist, rectRadius, carryCap, bagWeight, putInBag, depositBag,
  hpMax, playerAttack, lampState, BAG_KEYS
} from './state.js'

const DIR_VEC = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1] }
const DIR_NAME = { E: '东', S: '南', W: '西', N: '北' }
const BAG_KEY_NAMES = { ...RES_NAMES, frag: '残片', core: '界桩核心' }

function emptyBag() {
  return { fuel: 0, wood: 0, stone: 0, iron: 0, fiber: 0, raw: 0, food: 0, frag: 0, core: 0 }
}

function loadFoodAtHome(state) {
  const tr = state.travel
  if (tr.x !== 0 || tr.y !== 0 || tr.steps !== 0 || state.res.food <= 0) return
  const room = carryCap(state) - bagWeight(tr.bag)
  const n = Math.min(state.res.food, Math.floor(room))
  if (n <= 0) return
  state.res.food -= n
  tr.bag.food += n
}

export function startCombat(state, key, reward = null) {
  const e = CFG.combat.enemies[key]
  state.combat = { key, hp: e.hp, maxHp: e.hp, atk: e.atk, def: e.def, reward }
  state.stats.combats++
  pushLog(state, `${e.name}挡在面前。`)
  // 遭遇同时开一个「它挡在面前」任务：界面层据此拉起拳击小游戏。
  // 文字战斗保留为降级路径（小游戏加载失败时仍可打完）。
  if (!state.mission) state.mission = buildMission('combat', { key, reward })
}

/** 野外丢弃携带的一份资源，用于负重卡死时脱困。 */
export function dropItem(state, key) {
  if (!state.flags.stake || state.combat || state.event.current) return false
  const tr = state.travel
  if (tr.x === 0 && tr.y === 0) return false
  if (!BAG_KEYS.includes(key) || tr.bag[key] <= 0) return false
  tr.bag[key] -= 1
  pushLog(state, `你把一份${BAG_KEY_NAMES[key] || key}丢在灰原上。`)
  return true
}

function faint(state) {
  pushLog(state, '你在灰原上醒来。', '携带的东西都不见了。')
  const tr = state.travel
  for (const f of tr.tripFrags) state.frags = state.frags.filter((x) => x !== f)
  state.cores = Math.max(0, state.cores - tr.tripCores)
  tr.bag = emptyBag()
  tr.halfFood = 0
  tr.x = 0
  tr.y = 0
  tr.steps = 0
  tr.autoPath = []
  tr.tripFrags = []
  tr.tripCores = 0
  state.hp = hpMax(state)
  state.chamber = Math.max(0, state.chamber - CFG.travel.faintChamberLoss)
  state.combat = null
  state.mission = null
}

function victory(state) {
  const c = state.combat
  if (!c) return
  if (c.key === 'beast') {
    state.flags.beast = true
    pushLog(state, '界兽不动了。门等着一个回答。')
  } else if (c.reward) {
    if (c.reward.frag && !state.frags.includes(c.reward.frag)) {
      state.frags.push(c.reward.frag)
      state.travel.tripFrags.push(c.reward.frag)
      pushLog(state, ...FRAGMENTS[c.reward.frag])
    }
    if (c.reward.core) {
      state.cores++
      state.travel.tripCores++
      pushLog(state, '你取下了一枚界桩核心。')
    }
  } else {
    pushLog(state, '阴影散开了。')
  }
  state.combat = null
  state.mission = null
}

/**
 * 拳击小游戏结算：胜负直接映射回原战斗的胜/负分支，
 * 掉落、残片、核心、昏迷规则全部沿用，不新增数值。
 */
export function settleCombatMission(state, progress) {
  const m = state.mission
  if (!m || m.kind !== 'combat' || !state.combat) return false
  if (progress && progress.win) victory(state)
  else faint(state)
  state.mission = null
  return true
}

export function combatAction(state, choice) {
  const c = state.combat
  if (!c || !['stab', 'block', 'flee', 'potion'].includes(choice)) return false
  const lines = []
  if (choice === 'flee') {
    if (state.travel.bag.food < CFG.travel.fleeFood) {
      pushLog(state, '干粮不够，退不了。')
      return false
    }
    state.travel.bag.food -= CFG.travel.fleeFood
    // 有来时方向则原路退一步；快速旅行抵达（lastDir 为空）则朝方室方向退一步
    let [dx, dy] = DIR_VEC[state.travel.lastDir] || [0, 0]
    if (!dx && !dy) {
      const { x, y } = state.travel
      if (Math.abs(x) >= Math.abs(y) && x !== 0) dx = x > 0 ? 1 : -1
      else if (y !== 0) dy = y > 0 ? 1 : -1
    }
    state.travel.x -= dx
    state.travel.y -= dy
    state.combat = null
    state.cd.move = CFG.travel.stepS
    pushLog(state, '你退走了一步。')
    return true
  }
  let blocked = false
  if (choice === 'stab') {
    const dmg = Math.max(1, playerAttack(state) - c.def)
    c.hp -= dmg
    lines.push(`你刺出一击，造成 ${dmg} 点伤害。`)
  } else if (choice === 'block') {
    blocked = true
    lines.push('你侧身格挡。')
  } else if (choice === 'potion') {
    if (state.inventory.potion <= 0) {
      pushLog(state, '没有汤药。')
      return false
    }
    state.inventory.potion--
    state.hp = Math.min(hpMax(state), state.hp + CFG.combat.potionHeal)
    lines.push('你喝下汤药。')
  }
  if (c.hp <= 0) {
    pushLog(state, ...lines)
    victory(state)
    return true
  }
  let dmg = Math.max(1, c.atk)
  if (blocked) dmg = Math.floor(dmg / 2)
  state.hp -= dmg
  lines.push(`对方还击，你受到 ${dmg} 点伤害。`)
  pushLog(state, ...lines)
  if (state.hp <= 0) faint(state)
  return true
}

function resolvePOI(state, poi) {
  const tr = state.travel
  tr.visited.push(poi.id)
  pushLog(state, `你抵达${poi.name}。`)
  if (poi.core) {
    startCombat(state, 'warden', { frag: poi.frag, core: 1 })
    return
  }
  const cap = carryCap(state)
  if (poi.loot) {
    for (const [k, n] of Object.entries(poi.loot)) {
      const got = putInBag(tr.bag, k, n, cap)
      if (got === 0) pushLog(state, '背不动了。')
    }
  }
  if (poi.potion) state.inventory.potion += poi.potion
  if (poi.frag && !state.frags.includes(poi.frag)) {
    const got = putInBag(tr.bag, 'frag', 1, cap)
    if (got === 0) pushLog(state, '背不动了。')
    else {
      state.frags.push(poi.frag)
      tr.tripFrags.push(poi.frag)
      pushLog(state, ...FRAGMENTS[poi.frag])
    }
  }
}

function stepEvent(state) {
  const tr = state.travel
  if (dist(tr.x, tr.y) <= CFG.travel.safeRadius) {
    if (rand(state) < 0.5) pushLog(state, FLAVORS[randInt(state, 0, FLAVORS.length - 1)])
    return
  }
  const r = rand(state)
  if (r < 0.60) {
    pushLog(state, FLAVORS[randInt(state, 0, FLAVORS.length - 1)])
  } else if (r < 0.85) {
    const kinds = [
      ['fuel', randInt(state, 2, 5)], ['stone', randInt(state, 1, 3)],
      ['fiber', randInt(state, 1, 2)], ['raw', 1]
    ]
    const [key, n] = kinds[randInt(state, 0, kinds.length - 1)]
    const got = putInBag(tr.bag, key, n, carryCap(state))
    pushLog(state, got > 0 ? `你捡到 ${got} 份${key === 'fuel' ? '柴薪' : key === 'stone' ? '方石' : key === 'fiber' ? '纤维' : '生料'}。` : '背不动了。')
  } else if (r < 0.95) {
    const warden = dist(tr.x, tr.y) > 20 && rand(state) < 0.2
    startCombat(state, warden ? 'warden' : 'shade')
  } else {
    let best = null
    let bestD = Infinity
    for (const p of POIS) {
      if (tr.visited.includes(p.id)) continue
      const d = dist(p.x - tr.x, p.y - tr.y)
      if (d <= CFG.travel.hintRange && d < bestD) { best = p; bestD = d }
    }
    if (!best) pushLog(state, '风里没有方向。')
    else {
      const dx = best.x - tr.x
      const dy = best.y - tr.y
      const dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? '东' : '西') : (dy > 0 ? '南' : '北')
      pushLog(state, `有东西在${dir}边，不远。`)
    }
  }
}

export function move(state, dir, auto = false) {
  if (!state.started || state.ending || state.combat || state.event.current) return false
  if (!state.flags.stake || !DIR_VEC[dir] || state.cd.move > 0) return false
  if (lampState(state) === 'out' && !auto) return false
  const tr = state.travel
  const [dx, dy] = DIR_VEC[dir]
  const nx = tr.x + dx
  const ny = tr.y + dy
  if (dist(nx, ny) > rectRadius(state)) {
    pushLog(state, '前方已被裁剪。')
    return false
  }
  loadFoodAtHome(state)
  // 履带车里程：每消耗 1 里程可免费前进一方（不耗干粮），这是坦克小游戏的回写口
  if (tr.mileage > 0) {
    tr.mileage -= 1
    tr.halfFood = 0
  } else {
    const needFood = tr.halfFood + 0.5 >= 1
    if (needFood && tr.bag.food < 1 && !auto) {
      pushLog(state, '走不动了。')
      return false
    }
    // 粮尽时保持背包为 0，不再扣成负数；auto 分支据此每步扣 HP
    if (needFood) { tr.bag.food = Math.max(0, tr.bag.food - 1); tr.halfFood -= 1 }
    tr.halfFood += 0.5
  }
  const leftHome = tr.x === 0 && tr.y === 0 && (nx !== 0 || ny !== 0)
  tr.x = nx
  tr.y = ny
  tr.steps++
  tr.lastDir = dir
  state.cd.move = CFG.travel.stepS
  if (leftHome) state.stats.trips++
  state.stats.maxDist = Math.max(state.stats.maxDist, dist(nx, ny))
  if (auto && tr.bag.food === 0) {
    state.hp -= CFG.travel.noFoodReturnHpPerStep
    if (state.hp <= 0) { faint(state); return true }
  }
  pushLog(state, `你向${DIR_NAME[dir]}走了一方。`)
  const outpost = tr.outposts.find((o) => o.x === nx && o.y === ny && !o.rested)
  if (outpost) {
    outpost.rested = true
    state.hp = Math.min(hpMax(state), state.hp + CFG.travel.restHeal)
    pushLog(state, '你在界桩边歇了一会儿。')
  }
  const poi = POIS.find((p) => p.x === nx && p.y === ny && !tr.visited.includes(p.id))
  if (poi) { resolvePOI(state, poi); return true }
  if (dist(nx, ny) === CFG.wallDistance) {
    pushLog(state, state.frags.length >= CFG.gate.fragRequired ?
      '墙上有一处未完成的轮廓。它缺一扇门。' : '界墙。墙上有一处未完成的门的轮廓。')
    return true
  }
  stepEvent(state)
  // 返回途中抵达方室：卸下背包
  if (nx === 0 && ny === 0 && tr.autoPath.length === 0 && tr.steps > 0) {
    depositBag(state)
    tr.steps = 0
    tr.halfFood = 0
    tr.tripFrags = []
    tr.tripCores = 0
    tr.outposts.forEach((o) => { o.rested = false })
    pushLog(state, '你回到方室。携带的东西归了库。')
  }
  return true
}

export function returnHome(state) {
  if (!state.flags.stake || state.combat || state.event.current) return false
  const tr = state.travel
  if (tr.x === 0 && tr.y === 0) return false
  const path = []
  let x = tr.x
  let y = tr.y
  while (x > 0) { path.push('W'); x-- }
  while (x < 0) { path.push('E'); x++ }
  while (y > 0) { path.push('N'); y-- }
  while (y < 0) { path.push('S'); y++ }
  tr.autoPath = path
  tr.autoTimer = 0
  pushLog(state, '你沿着来路往回走。')
  return true
}

export function stopTravel(state) {
  const tr = state.travel
  if (!tr.autoPath.length) return false
  tr.autoPath = []
  tr.autoTimer = 0
  pushLog(state, '你停了下来。')
  return true
}

export function buildOutpost(state) {
  if (!state.flags.stake || state.combat || state.event.current) return false
  const tr = state.travel
  if (tr.x === 0 && tr.y === 0) return false
  if (tr.outposts.length >= CFG.travel.outpostMax) {
    pushLog(state, '界桩已经太多了。')
    return false
  }
  if (POIS.some((p) => p.x === tr.x && p.y === tr.y)) {
    pushLog(state, '这里不是立桩的地方。')
    return false
  }
  const cost = CFG.travel.outpostCost
  if (tr.bag.wood < cost.wood || tr.bag.stone < cost.stone) {
    pushLog(state, '身上没有足够的方木和方石。')
    return false
  }
  tr.bag.wood -= cost.wood
  tr.bag.stone -= cost.stone
  tr.outposts.push({ x: tr.x, y: tr.y, rested: false })
  pushLog(state, '你立下一处中继界桩。')
  return true
}

export function fastTravel(state, index) {
  if (!state.flags.stake || state.combat || state.event.current) return false
  const tr = state.travel
  if (tr.x !== 0 || tr.y !== 0 || state.cd.fast > 0) return false
  const o = tr.outposts[index]
  if (!o) return false
  const need = Math.ceil(dist(o.x, o.y) / 2)
  if (state.res.food < need) {
    pushLog(state, '干粮不够。')
    return false
  }
  state.res.food -= need
  tr.x = o.x
  tr.y = o.y
  tr.steps = dist(o.x, o.y)
  // halfFood 与已走步数奇偶对齐，避免快进后下一步扣粮错乱
  tr.halfFood = (tr.steps % 2) * 0.5
  tr.lastDir = null
  state.cd.fast = 10
  pushLog(state, `你沿界桩的线到了 (${o.x},${o.y})。`)
  const poi = POIS.find((p) => p.x === o.x && p.y === o.y && !tr.visited.includes(p.id))
  if (poi) resolvePOI(state, poi)
  return true
}

export function unloadAtWall(state) {
  if (!state.flags.stake || state.combat || state.event.current) return false
  const tr = state.travel
  if (dist(tr.x, tr.y) !== CFG.wallDistance) return false
  const iron = tr.bag.iron
  const stone = tr.bag.stone
  state.wallStock.iron += iron
  state.wallStock.stone += stone
  tr.bag.iron = 0
  tr.bag.stone = 0
  state.wallStock.cores = state.cores
  pushLog(state, `墙下多了铁料 ${iron}、方石 ${stone}。核心 ${state.wallStock.cores}。`)
  return true
}

export function buildGate(state) {
  if (state.flags.gate || state.combat || state.event.current) return false
  if (dist(state.travel.x, state.travel.y) !== CFG.wallDistance) return false
  if (state.frags.length < CFG.gate.fragRequired) return false
  const w = state.wallStock
  if (w.cores < CFG.gate.cores || w.iron < CFG.gate.iron || w.stone < CFG.gate.stone) {
    pushLog(state, '材料还不够。')
    return false
  }
  w.cores -= CFG.gate.cores
  w.iron -= CFG.gate.iron
  w.stone -= CFG.gate.stone
  state.flags.gate = true
  pushLog(state, '门有了轮廓。门后有什么东西动了。')
  startCombat(state, 'beast')
  return true
}

export function chooseEnding(state, key) {
  if (!state.flags.beast || !ENDINGS[key]) return false
  if (key === 'C' && state.frags.length !== CFG.fragTotal) return false
  // 结局 A 要真的走过门后（星门开启）；B/C 不受此限
  if (key === 'A' && !state.flags.starGate) return false
  state.title = ENDINGS[key].title
  if (key === 'B') {
    // 无尽模式：标题变更、R(t) 冻结于 44，但游戏继续
    state.endless = true
    state.flags.beast = false
    pushLog(state, ...ENDINGS[key].lines, '裁剪停在了四十四步之外。灰原还在，你还得添柴。')
    return true
  }
  state.ending = key
  return true
}

/**
 * 「履带碾过灰原」：开坦克远征，击毁靶车换里程。
 * 里程是主游戏里的一种新凭证——每点里程可免费前进一方且不耗干粮。
 */
export function startTankExpedition(state) {
  if (!state.flags.tank) {
    pushLog(state, '灰原上还没有履带车。')
    return false
  }
  if (state.mission || state.combat || state.ending) return false
  state.mission = buildMission('expedition', { targets: expeditionTargets(state) })
  pushLog(state, '履带压过格子线。灰原退到后面去了。')
  return true
}

export function settleExpeditionMission(state, progress) {
  const m = state.mission
  if (!m || m.kind !== 'expedition') return false
  const kills = Math.max(0, Math.min(m.params.targets, Math.round(progress.kills || 0)))
  const tr = state.travel
  tr.mileage = (tr.mileage || 0) + kills
  state.mission = null
  pushLog(state, kills > 0
    ? `履带车带回 ${kills} 方里程。往回走的路不用脚了。`
    : '履带车空着回来了。')
  return true
}

/** 「门后」：跨过门槛之后的世界。走够 500 格，星门才亮。 */
export function startFinaleMission(state) {
  if (!state.flags.beast || state.mission || state.ending) return false
  state.mission = buildMission('finale', {})
  pushLog(state, '你跨过门槛。门后没有灰原。')
  return true
}

export function settleFinaleMission(state, progress) {
  const m = state.mission
  if (!m || m.kind !== 'finale') return false
  const d = Math.max(0, Math.round(progress.distance || 0))
  state.mission = null
  if (d >= FINALE_DISTANCE) {
    state.flags.starGate = true
    pushLog(state, '门后走到尽头。星门亮着，像一盏没有灯的灯。')
  } else {
    pushLog(state, `门后走了 ${d} 格。星门还很远。`)
  }
  return true
}

/** 中途放弃遭遇：按原「退走」规则扣干粮，不昏迷、不丢背包。 */
export function forfeitCombat(state) {
  if (!state.combat) return false
  const tr = state.travel
  if (tr.bag.food >= CFG.travel.fleeFood) {
    tr.bag.food -= CFG.travel.fleeFood
    pushLog(state, '你退走了。干粮少了两份。')
  } else {
    pushLog(state, '你退走了。身上没有干粮。')
  }
  state.combat = null
  state.mission = null
  return true
}

export { DIR_VEC, DIR_NAME }
