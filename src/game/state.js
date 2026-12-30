import { CFG } from './config.js'
import { OPENING } from './content.js'
import { MISSION_STAGE } from './mission.js'

export const SAVE_KEY = 'fang-world-save-v1'
/** 「从头开始」自动备份用的独立槽位，不覆盖主存档 */
export const BACKUP_KEY = 'fang-world-save-backup-v1'
export const RES_KEYS = ['fuel', 'wood', 'stone', 'iron', 'fiber', 'raw', 'food']
export const BAG_KEYS = [...RES_KEYS, 'frag', 'core']

const emptyBag = () => Object.fromEntries(BAG_KEYS.map((k) => [k, 0]))
const emptyRes = () => Object.fromEntries(RES_KEYS.map((k) => [k, 0]))

export function createInitialState() {
  return {
    v: 1,
    t: 0,
    speed: 1,   // 游戏倍速：1 或 2；只影响时间推进快慢，不改变任何数值规则
    // 自动化操作：全局开关 + 按键（手动快捷键）+ 循环动作勾选。
    // 三条路径（按键、自动循环、手动点击）都走同一个 performAction，冷却与数值完全一致。
    auto: {
      enabled: false,
      keys: { listen: 'KeyL', gather: 'KeyG', scavenge: 'KeyX' },
      // 自动循环勾选的"天赋点"：拾掇/倾听/采集在冷却归零后自动再次点击，形成无限循环；
      // 添柴仅在有守夜人且灯膛余量降到阈值时触发。
      actions: { scavenge: true, listen: true, gather: false, feed: true },
      feedThreshold: CFG.auto.feedThreshold
    },
    // 辅助模式渐弱：默认开；uses 记录一键前往次数，fade 显式设为 false 才关闭（恒为精确档）
    assist: { uses: 0, fade: true },
    // 体验开关：沉浸模式（收起下一步与一键前往）、离开即暂停（不补算后台时间）、固定种子（复现用）
    immersion: false,
    offlinePause: false,
    fixedSeed: false,
    // 叙事强度：关闭（默认）时火灾/瘟疫/战争只致伤与损失物资，不造成居民死亡
    narrativeDanger: false,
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
    acc: { lamp: 0, job: 0, eat: 0, trap: 0, stove: 0, dark: 0, visitor: 0, ironFrac: 0, fuelFrac: 0, stoneFrac: 0, cookFrac: 0, settle: 0 },
    raid: { nextAtS: 0, count: 0 },
    event: {
      // 分级触发计时器：小型 4h、中型 6h、大型 12h（游戏内时间）。
      // nextAtS 即小型档计时器，沿用旧字段保证旧读档/测试语义不变。
      nextAtS: 4 * 60,
      nextMediumAtS: 6 * 60,
      nextLargeAtS: 12 * 60,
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
      boneFork: 0,
      ironSpear: 0,
      cleaver: 0,
      boneArmor: 0,
      hideArmor: 0,
      ironArmor: 0,
      potion: 0,
      pack: 0,
      sword: 0
    },
    // 只读情报层：explored 记录由居民/哑商线索点亮的 POI（U5-a）
    intel: { explored: [] },
    // 哑商限时驻留（U5-c）：null 表示不在场；驻留期间可多次交易、每日刷新货单
    merchantStay: null,
    // 科技研究（U8）：warp 为空间折跃解锁标志，progress 按游戏秒推进
    tech: { warp: false, started: false, progress: 0 },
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
  // 分级事件计时器：旧档只有 nextAtS，中/大型档缺失时按当前时间顺延一个周期，
  // 避免读档瞬间三个档位同时到点连弹三个事件。
  const event = { ...(saved.event || {}) }
  const t = Number.isFinite(saved.t) ? saved.t : 0
  if (!Number.isFinite(event.nextAtS)) event.nextAtS = t + 4 * 60
  if (!Number.isFinite(event.nextMediumAtS)) event.nextMediumAtS = t + 6 * 60
  if (!Number.isFinite(event.nextLargeAtS)) event.nextLargeAtS = t + 12 * 60
  // 日志顺序在旧版是倒序（pushLog 曾用 unshift），无法判定版本，保持原样交给调用方
  return { ...saved, cd, speed, event }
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
/** 数值清洗：非有限值回落默认值，并钳制到 [min, max] */
function safeNum(v, d, min = -Infinity, max = Infinity) {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : d
  return Math.max(min, Math.min(max, n))
}

const DIR_KEYS = ['E', 'S', 'W', 'N']

/** 导入/读档的深度校验：把手工编辑或损坏 JSON 里的畸形字段清洗成可安全结算的形状 */
function sanitizeState(out) {
  for (const k of RES_KEYS) out.res[k] = safeNum(out.res[k], 0, 0, 1e6)
  out.t = safeNum(out.t, 0, 0, 1e9)
  out.chamberCapBase = safeNum(out.chamberCapBase, CFG.lamp.chamberCap, CFG.lamp.chamberCap, 100)
  out.chamber = safeNum(out.chamber, 0, 0, 1000)
  out.hp = safeNum(out.hp, CFG.combat.playerHp, 0, 1000)
  out.nextResidentId = Math.max(1, Math.round(safeNum(out.nextResidentId, 1, 1, 1e6)))
  out.frags = Array.isArray(out.frags) ? out.frags.filter((x) => typeof x === 'string') : []
  out.pixels = Array.isArray(out.pixels) ? out.pixels.filter((x) => typeof x === 'string') : []
  out.log = Array.isArray(out.log) ? out.log.filter((x) => typeof x === 'string').slice(-8) : [...OPENING]
  out.people = Array.isArray(out.people)
    ? out.people.filter((p) => p && typeof p === 'object' && Number.isFinite(p.id)).map((p) => ({
      id: Math.max(1, Math.round(p.id)),
      job: typeof p.job === 'string' ? p.job : 'idle',
      hungerS: safeNum(p.hungerS, 0, 0, 1e9),
      injuryS: safeNum(p.injuryS, 0, 0, 1e9),
      sickS: safeNum(p.sickS, 0, 0, 1e9)
    }))
    : []
  for (const k of Object.keys(out.inventory)) out.inventory[k] = safeNum(out.inventory[k], 0, 0, 999)
  for (const k of Object.keys(out.buildings)) out.buildings[k] = Math.round(safeNum(out.buildings[k], 0, 0, 999))
  out.intel = {
    explored: Array.isArray(out.intel?.explored)
      ? out.intel.explored.filter((x) => typeof x === 'string')
      : []
  }
  out.tech = {
    warp: out.tech?.warp === true,
    started: out.tech?.started === true,
    progress: safeNum(out.tech?.progress, 0, 0, CFG.tech.warp.researchS)
  }
  const ms = out.merchantStay
  out.merchantStay = ms && typeof ms === 'object' && Number.isFinite(ms.leaveAtS)
    ? {
      leaveAtS: safeNum(ms.leaveAtS, 0, 0, 1e9),
      refreshedAtS: safeNum(ms.refreshedAtS, 0, 0, 1e9),
      coupon: Math.round(safeNum(ms.coupon, 0, 0, CFG.merchant.promo.coupon.max))
    }
    : null
  const tr = out.travel
  tr.x = Math.round(safeNum(tr.x, 0, -1e4, 1e4))
  tr.y = Math.round(safeNum(tr.y, 0, -1e4, 1e4))
  tr.steps = safeNum(tr.steps, 0, 0, 1e9)
  tr.halfFood = safeNum(tr.halfFood, 0, 0, 1)
  tr.autoTimer = safeNum(tr.autoTimer, 0, 0, 1e9)
  tr.mileage = safeNum(tr.mileage, 0, 0, 1e6)
  tr.tripCores = Math.max(0, Math.round(safeNum(tr.tripCores, 0, 0, 1e6)))
  tr.lastDir = DIR_KEYS.includes(tr.lastDir) ? tr.lastDir : null
  tr.autoPath = Array.isArray(tr.autoPath) ? tr.autoPath.filter((d) => DIR_KEYS.includes(d)) : []
  tr.visited = Array.isArray(tr.visited) ? tr.visited.filter((x) => typeof x === 'string') : []
  tr.tripFrags = Array.isArray(tr.tripFrags) ? tr.tripFrags.filter((x) => typeof x === 'string') : []
  tr.outposts = Array.isArray(tr.outposts)
    ? tr.outposts.filter((o) => o && Number.isFinite(o.x) && Number.isFinite(o.y)).map((o) => ({
      x: Math.round(o.x), y: Math.round(o.y), rested: o.rested === true
    }))
    : []
  for (const k of Object.keys(tr.bag)) tr.bag[k] = safeNum(tr.bag[k], 0, 0, 1e6)
  // 事件弹窗：非法结构直接丢弃，避免读档后卡在无法关闭的弹窗上
  if (out.event.current && (typeof out.event.current !== 'object' || typeof out.event.current.id !== 'string')) {
    out.event.current = null
  }
  out.event.done = out.event.done && typeof out.event.done === 'object' ? out.event.done : {}
  // 任务：kind 必须在白名单内，params 必须是对象，否则整体清空（主循环会因此解冻）
  const m = out.mission
  if (!m || typeof m !== 'object' || !MISSION_STAGE[m.kind] || !m.params || typeof m.params !== 'object') {
    out.mission = null
  }
  // 战斗：敌人必须是已知敌种
  const c = out.combat
  if (!c || typeof c !== 'object' || !CFG.combat.enemies[c.key]) {
    out.combat = null
  }
  return out
}

export function normalizeSave(savedRaw) {
  if (!savedRaw || typeof savedRaw !== 'object' || Array.isArray(savedRaw)) return null
  const saved = migrate(savedRaw)
  if (saved.v !== 1) return null
  const base = createInitialState()
  const out = {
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
    intel: { ...base.intel, ...saved.intel },
    tech: { ...base.tech, ...saved.tech },
    merchantStay: saved.merchantStay === undefined ? base.merchantStay : saved.merchantStay,
    travel: { ...base.travel, ...saved.travel, bag: { ...base.travel.bag, ...saved.travel?.bag } },
    auto: {
      ...base.auto, ...saved.auto,
      keys: { ...base.auto.keys, ...saved.auto?.keys },
      actions: { ...base.auto.actions, ...saved.auto?.actions },
      feedThreshold: Number.isFinite(saved.auto?.feedThreshold) ? saved.auto.feedThreshold : base.auto.feedThreshold
    },
    // 渐弱默认开：只有显式 false 才是关闭，旧档缺省/null 一律按开处理
    assist: { ...base.assist, ...saved.assist, fade: saved.assist?.fade !== false },
    immersion: saved.immersion === true,
    offlinePause: saved.offlinePause === true,
    fixedSeed: saved.fixedSeed === true,
    narrativeDanger: saved.narrativeDanger === true,
    people: Array.isArray(saved.people) ? saved.people : base.people,
    frags: Array.isArray(saved.frags) ? saved.frags : base.frags,
    pixels: Array.isArray(saved.pixels) ? saved.pixels : base.pixels,
    log: Array.isArray(saved.log) ? saved.log : base.log
  }
  return sanitizeState(out)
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

/** 从头开始前的自动备份：只在已有进度时写入，返回是否写入成功 */
export function backupSave(state) {
  try {
    if (!state || !state.started) return false
    localStorage.setItem(BACKUP_KEY, JSON.stringify(state))
    return true
  } catch (e) {
    return false
  }
}

/** 读取自动备份，结构与主存档走同一套归一化 */
export function loadBackup() {
  try {
    const raw = localStorage.getItem(BACKUP_KEY)
    if (!raw) return null
    return normalizeSave(JSON.parse(raw))
  } catch (e) {
    return null
  }
}

export function hasBackup() {
  try {
    return !!localStorage.getItem(BACKUP_KEY)
  } catch (e) {
    return false
  }
}

export function clearBackup() {
  try {
    localStorage.removeItem(BACKUP_KEY)
  } catch (e) {
    /* ignore */
  }
}

/**
 * 新档随机种子：时间戳与随机数混合，避免二周目事件、劫掠与拾取结果完全一致。
 * 设置中开启「固定种子」时仍使用 createInitialState 的 20261129，便于速通与复现。
 */
export function newSeed() {
  const t = Date.now() >>> 0
  let r = 0
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const a = new Uint32Array(1)
    crypto.getRandomValues(a)
    r = a[0]
  } else {
    r = Math.floor(Math.random() * 0xffffffff)
  }
  return ((t ^ r) | 0) || 20261129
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
  for (const line of lines) {
    if (!line) continue
    const last = state.log[state.log.length - 1]
    const m = typeof last === 'string' && last.match(/ ×(\d+)$/)
    const base = m ? last.slice(0, -m[0].length) : last
    // 连续相同的日志合并为「… ×N」，避免连续添柴「灯膛满了。」/连续抽奖刷屏
    if (base === line) state.log[state.log.length - 1] = `${line} ×${m ? Number(m[1]) + 1 : 2}`
    else state.log.push(line)
  }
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

/**
 * 建筑列表可见性：买不起的隐藏；但一旦拥有过（或已建满），即使当下买不起也保留，
 * 让玩家能看到已建建筑的后续升级。纯只读，不改任何资源与成本。
 */
export function buildingVisible(state, key, cost) {
  return (state.buildings?.[key] || 0) > 0 || canAfford(state, cost)
}

export function pay(state, cost) {
  if (!canAfford(state, cost)) return false
  for (const [k, v] of Object.entries(cost)) state.res[k] -= v
  return true
}

export function buildingCost(state, key) {
  const def = CFG.buildings[key]
  const cost = {}
  const level = state.buildings?.[key] || 0
  for (const [res, base] of Object.entries(def.base)) cost[res] = Math.floor(base * def.mult ** level)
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
  const a = CFG.combat.armors
  if (state.inventory.ironArmor > 0) return CFG.combat.playerHp + a.ironArmor
  if (state.inventory.hideArmor > 0) return CFG.combat.playerHp + a.hideArmor
  if (state.inventory.boneArmor > 0) return CFG.combat.playerHp + a.boneArmor
  return CFG.combat.playerHp
}

export function playerAttack(state) {
  const w = CFG.combat.weapons
  for (const key of ['sword', 'cleaver', 'ironSpear', 'boneFork', 'spear']) {
    if (state.inventory[key] > 0) return CFG.combat.playerBaseAtk + w[key]
  }
  return CFG.combat.playerBaseAtk
}

export function defense(state) {
  const ls = lampState(state)
  if (ls === 'out') return 0
  const people = state.people.filter((p) => p.job === 'guard' && p.hungerS === 0 && p.sickS <= 0 && p.injuryS <= 0)
  const computed = people.length * CFG.jobs.guardDef +
    state.inventory.spear * 1 + state.inventory.boneFork * 1 + state.inventory.ironSpear * 2 + state.inventory.cleaver * 3
  // 设计语义：灯「微」时在算出的防御上 −2（仍保留守夜人与武器加成），最低归零
  if (ls === 'dim') return Math.max(0, computed - 2)
  return computed
}

export function effectiveWorkers(state, job) {
  return state.people.filter((p) => p.job === job && p.hungerS === 0 && p.sickS <= 0 && p.injuryS <= 0).length
}

/**
 * 岗位产出系数：吃饱的居民计 1，饥饿居民计 0.5（设计文档 2.6「饥饿产出 ×0.5」），
 * 伤病居民不计。effectiveWorkers 仍保持「可战斗/可守夜/可自动添柴」的整数口径不变。
 */
export function workerOutput(state, job) {
  let n = 0
  for (const p of state.people) {
    if (p.job !== job || p.sickS > 0 || p.injuryS > 0) continue
    n += p.hungerS === 0 ? 1 : 0.5
  }
  return n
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

/** 切换某个自动循环动作（拾掇/倾听/采集/添柴）的勾选 */
export const AUTO_LOOP_ACTIONS = ['scavenge', 'listen', 'gather', 'feed']
export function toggleAutoAction(state, key) {
  if (!AUTO_LOOP_ACTIONS.includes(key)) return false
  if (!state.auto) state.auto = { enabled: false, keys: {} }
  if (!state.auto.actions) state.auto.actions = { scavenge: true, listen: true, gather: false, feed: true }
  state.auto.actions[key] = !state.auto.actions[key]
  return state.auto.actions[key]
}

/** 设置自动添柴的灯膛阈值（1..灯膛上限），返回是否发生变化 */
export function setAutoFeedThreshold(state, value) {
  if (!state.auto) state.auto = { enabled: false, keys: {} }
  const n = Math.max(1, Math.min(state.chamberCapBase || CFG.lamp.chamberCap, Math.round(Number(value) || 0)))
  if (state.auto.feedThreshold === n) return false
  state.auto.feedThreshold = n
  return true
}
