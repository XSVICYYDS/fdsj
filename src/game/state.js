import { CFG } from './config.js'
import { OPENING } from './content.js'

export const SAVE_KEY = 'fang-world-save-v1'
export const RES_KEYS = ['fuel', 'wood', 'stone', 'iron', 'fiber', 'raw', 'food']
export const BAG_KEYS = [...RES_KEYS, 'frag', 'core']

const emptyBag = () => Object.fromEntries(BAG_KEYS.map((k) => [k, 0]))
const emptyRes = () => Object.fromEntries(RES_KEYS.map((k) => [k, 0]))

export function createInitialState() {
  return {
    v: 1,
    t: 0,
    speed: 1,   // 游戏倍速：1 或 2；只影响时间推进快慢，不改变任何数值规则
    // 自动化操作：独立按键 + 全局开关。按键触发与手动点击走同一 dispatch 路径。
    auto: {
      enabled: false,
      keys: { listen: 'KeyL', gather: 'KeyG', scavenge: 'KeyX' }
    },
    seed: 20261129,
    started: false,
    ending: null,
    endless: false,
    title: '方的世界',
    res: { ...emptyRes(), fuel: CFG.initial.fuel },
    chamber: CFG.lamp.chamberCap,
    chamberCapBase: CFG.lamp.chamberCap,
    burnTicks: 0,
    lampBurnS: 0,
    hp: CFG.combat.playerHp,
    cd: {},
    buildings: Object.fromEntries(Object.keys(CFG.buildings).map((k) => [k, 0])),
    people: [],
    nextResidentId: 1,
    flags: {
      visitor: false,
      workshop: false,
      stake: false,
      survey: false,
      beast: false,
      wick: false,
      drawing: false,
      knock: false,
      rainWhispers: false,
      gate: false,
      tank: false,
      sword: false,
      starGate: false,
      tunnel: false,
      pixelColor: false,
      alienShip: false,
      planet3d: false
    },
    acc: { lamp: 0, job: 0, eat: 0, trap: 0, stove: 0, dark: 0, visitor: 0, ironFrac: 0, settle: 0 },
    raid: { nextAtS: 0, count: 0 },
    event: {
      nextAtS: 180 + Math.floor(Math.random() * 180),
      kindness: 0,
      rewardGiven: false,
      omen: 0,
      rainUntil: 0,
      rainActive: false,
      done: {},
      current: null
    },
    travel: {
      x: 0,
      y: 0,
      bag: emptyBag(),
      halfFood: 0,
      steps: 0,
      outposts: [],
      visited: [],
      autoPath: [],
      autoTimer: 0,
      lastDir: null,
      mileage: 0,
      tripFrags: [],
      tripCores: 0
    },
    wallStock: { cores: 0, iron: 0, stone: 0 },
    frags: [],
    cores: 0,
    // 彩色像素包：在漫漫尘途收集，集满后全局进入彩色（只影响视觉，不改任何数值）
    pixels: [],
    inventory: {
      spear: 0,
      ironSpear: 0,
      cleaver: 0,
      hideArmor: 0,
      ironArmor: 0,
      potion: 0,
      pack: 0,
      sword: 0
    },
    stats: { trips: 0, maxDist: 0, raids: 0, combats: 0 },
    combat: null,
    /** 进行中的小游戏任务；非空时主游戏心跳暂停（见 engine.advanceSecond） */
    mission: null,
    log: [...OPENING]
  }
}

/** 旧存档迁移：把历史版本里可能遗留的字段补正，避免读档后状态不一致。 */
function migrate(saved) {
  // 冷却表只保留当前动作表里真实存在的键，负值归零
  const cd = {}
  for (const k of Object.keys(saved.cd || {})) {
    const v = saved.cd[k]
    if (typeof v === 'number' && Number.isFinite(v)) cd[k] = Math.max(0, v)
  }
  // 倍速非法值（旧档无此字段或手工篡改）回落到 1，避免推进 0 步或加速异常
  const speed = saved.speed === 2 ? 2 : 1
  // 日志顺序在旧版是倒序（pushLog 曾用 unshift），无法判定版本，保持原样交给调用方
  return { ...saved, cd, speed }
}

export function saveGame(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state))
    return true
  } catch (e) {
    return false
  }
}

/**
 * 把任意存档对象归一化为完整状态：迁移旧字段 + 深度补全缺失字段。
 * 读档与导入共用同一条路径，保证 JSON 导入后不会因缺字段崩溃。
 * 返回 null 表示数据不可用（版本不对或结构非法）。
 */
export function normalizeSave(savedRaw) {
  if (!savedRaw || typeof savedRaw !== 'object' || Array.isArray(savedRaw)) return null
  const saved = migrate(savedRaw)
  if (saved.v !== 1) return null
  const base = createInitialState()
  return {
    ...base, ...saved,
    res: { ...base.res, ...saved.res },
    cd: { ...base.cd, ...saved.cd },
    buildings: { ...base.buildings, ...saved.buildings },
    flags: { ...base.flags, ...saved.flags },
    acc: { ...base.acc, ...saved.acc },
    event: { ...base.event, ...saved.event, done: { ...base.event.done, ...saved.event?.done } },
    raid: { ...base.raid, ...saved.raid },
    wallStock: { ...base.wallStock, ...saved.wallStock },
    inventory: { ...base.inventory, ...saved.inventory },
    stats: { ...base.stats, ...saved.stats },
    travel: { ...base.travel, ...saved.travel, bag: { ...base.travel.bag, ...saved.travel?.bag } },
    auto: { ...base.auto, ...saved.auto, keys: { ...base.auto.keys, ...saved.auto?.keys } },
    people: Array.isArray(saved.people) ? saved.people : base.people,
    frags: Array.isArray(saved.frags) ? saved.frags : base.frags,
    pixels: Array.isArray(saved.pixels) ? saved.pixels : base.pixels,
    log: Array.isArray(saved.log) ? saved.log : base.log
  }
}

export function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return null
    return normalizeSave(JSON.parse(raw))
  } catch (e) {
    return null
  }
}

/** 导出状态为格式化 JSON 文本 */
export function exportSave(state) {
  return JSON.stringify(state, null, 2)
}

/** 从 JSON 文本导入，返回完整状态或 null（结构/内容非法） */
export function importSave(text) {
  try {
    if (typeof text !== 'string') return null
    const data = JSON.parse(text)
    return normalizeSave(data)
  } catch (e) {
    return null
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY)
  } catch (e) {
    /* ignore */
  }
}

export function rand(state) {
  state.seed = (state.seed + 0x6d2b79f5) | 0
  let t = state.seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function randInt(state, min, max) {
  return min + Math.floor(rand(state) * (max - min + 1))
}

/**
 * 日志按时间顺序追加（同一次结算的几行保持原序），界面从尾部取最近的若干行。
 * 原实现用 unshift，同批文本会倒序，叙事因果被打乱。
 */
export function pushLog(state, ...lines) {
  state.log.push(...lines.filter(Boolean))
  if (state.log.length > 8) state.log.splice(0, state.log.length - 8)
}

export function dist(x, y) {
  return Math.abs(x) + Math.abs(y)
}

/** 探索半径 R(t)：无尽模式冻结于 44。 */
export function rectRadius(state) {
  if (state.endless) return CFG.rect.RMin
  return Math.max(CFG.rect.RMin, CFG.rect.R0 - Math.floor(state.t / 60 / 45))
}

export function lampState(state) {
  if (state.chamber >= CFG.lamp.brightMin) return 'bright'
  if (state.chamber >= CFG.lamp.dimMin) return 'dim'
  return 'out'
}

export function housingCap(state) {
  return Math.min(CFG.resident.cap, 2 + state.buildings.hut * CFG.housing.hut + state.buildings.stonehouse * CFG.housing.stonehouse)
}

export function resourceCap(state, key) {
  const c = CFG.caps[key]
  if (!c) return Infinity
  let cap = c.base
  for (const [building, amount] of Object.entries(c.per)) cap += state.buildings[building] * amount
  return cap
}

export function gainRes(state, key, amount) {
  const cap = resourceCap(state, key)
  const actual = Math.max(0, Math.min(amount, cap - state.res[key]))
  state.res[key] += actual
  return actual
}

export function canAfford(state, cost) {
  return Object.entries(cost).every(([k, v]) => state.res[k] >= v)
}

export function pay(state, cost) {
  if (!canAfford(state, cost)) return false
  for (const [k, v] of Object.entries(cost)) state.res[k] -= v
  return true
}

export function buildingCost(state, key) {
  const def = CFG.buildings[key]
  const cost = {}
  for (const [res, base] of Object.entries(def.base)) cost[res] = Math.floor(base * def.mult ** state.buildings[key])
  return cost
}

export function carryCap(state) {
  return CFG.travel.carryBase + state.inventory.pack * CFG.travel.carryPerPack
}

export function bagWeight(bag) {
  let w = 0
  for (const [k, n] of Object.entries(bag)) w += (CFG.weights[k] || 1) * n
  return w
}

export function putInBag(bag, key, amount, cap) {
  const n = Math.max(0, Math.floor(amount))
  if (n <= 0) return 0
  const unit = CFG.weights[key] || 1
  const room = Math.max(0, Math.floor((cap - bagWeight(bag)) / unit))
  const actual = Math.min(n, room)
  bag[key] += actual
  return actual
}

export function depositBag(state) {
  for (const k of RES_KEYS) {
    if (state.travel.bag[k] > 0) {
      const moved = gainRes(state, k, state.travel.bag[k])
      state.travel.bag[k] -= moved
    }
  }
  state.travel.bag.frag = 0
  state.travel.bag.core = 0
}

export function hpMax(state) {
  return CFG.combat.playerHp + (state.inventory.ironArmor > 0 ? CFG.combat.armors.ironArmor :
    state.inventory.hideArmor > 0 ? CFG.combat.armors.hideArmor : 0)
}

export function playerAttack(state) {
  const w = CFG.combat.weapons
  if (state.inventory.sword > 0) return CFG.combat.playerBaseAtk + w.sword
  if (state.inventory.cleaver > 0) return CFG.combat.playerBaseAtk + w.cleaver
  if (state.inventory.ironSpear > 0) return CFG.combat.playerBaseAtk + w.ironSpear
  if (state.inventory.spear > 0) return CFG.combat.playerBaseAtk + w.spear
  return CFG.combat.playerBaseAtk
}

export function defense(state) {
  if (lampState(state) === 'dim') return -2
  if (lampState(state) === 'out') return 0
  const people = state.people.filter((p) => p.job === 'guard' && p.hungerS === 0 && p.sickS <= 0 && p.injuryS <= 0)
  return people.length * CFG.jobs.guardDef +
    state.inventory.spear * 1 + state.inventory.ironSpear * 2 + state.inventory.cleaver * 3
}

export function effectiveWorkers(state, job) {
  return state.people.filter((p) => p.job === job && p.hungerS === 0 && p.sickS <= 0 && p.injuryS <= 0).length
}

export function jobAvailable(state, job) {
  if (job === 'stone') return state.people.length >= CFG.jobUnlock.stone
  if (job === 'iron') return state.buildings.workshop >= 1
  if (job === 'cook') return state.buildings.stove >= 1
  if (job === 'survey') return state.buildings.survey >= 1
  return true
}

export function phase(state) {
  if (state.ending) return 'ending'
  if (!state.flags.visitor) return 'newbie'
  if (!state.flags.stake) return 'growth'
  if (state.frags.length < 6) return 'explore'
  return 'endgame'
}

/** 自动化操作：动作 ↔ 按键映射（纯函数，无副作用） */
export const AUTO_ACTIONS = ['listen', 'gather', 'scavenge']
export const AUTO_ACTION_NAMES = { listen: '倾听', gather: '采集', scavenge: '拾掇' }

/** 由按键码反查自动化动作；未启用或按键不匹配时返回 null */
export function autoActionForCode(state, code) {
  if (!state.auto || !state.auto.enabled) return null
  const keys = state.auto.keys || {}
  for (const action of AUTO_ACTIONS) {
    if (keys[action] === code) return action
  }
  return null
}

/** 切换自动化全局开关，返回新状态 */
export function setAutoEnabled(state, enabled) {
  if (!state.auto) state.auto = { enabled: false, keys: {} }
  state.auto.enabled = !!enabled
  return state.auto.enabled
}
