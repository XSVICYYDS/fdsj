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
      starGate: false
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
    inventory: {
      spear: 0,
      ironSpear: 0,
      cleaver: 0,
      hideArmor: 0,
      ironArmor: 0,
      potion: 0,
      pack: 0
    },
    stats: { trips: 0, maxDist: 0, raids: 0, combats: 0 },
    combat: null,
    /** 进行中的小游戏任务；非空时主游戏心跳暂停（见 engine.advanceSecond） */
    mission: null,
    log: [...OPENING]
  }
}

export function saveGame(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state))
    return true
  } catch (e) {
    return false
  }
}

export function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (saved.v !== 1) return null
    const base = createInitialState()
    // 深度合并：旧存档缺少的新字段回落到默认值，避免读取后直接崩溃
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
      people: Array.isArray(saved.people) ? saved.people : base.people,
      frags: Array.isArray(saved.frags) ? saved.frags : base.frags,
      log: Array.isArray(saved.log) ? saved.log : base.log
    }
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

export function pushLog(state, ...lines) {
  state.log.unshift(...lines.filter(Boolean))
  state.log.length = Math.min(state.log.length, 8)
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
