import { CFG, CALENDAR } from './config.js'
import { EVENTS, WHISPERS, WHISPERS_EXTRA, MARK_LINES, RES_NAMES } from './content.js'
import { merchantOffers, merchantIntel, residentIntel, shouldGiveIntel, rollMerchantLottery } from './intel.js'
import { buildMission, RAID_WAVES } from './mission.js'
import {
  rand, randInt, pushLog, gainRes, canAfford, pay, buildingCost, lampState, housingCap,
  effectiveWorkers, workerOutput, jobAvailable, defense, rectRadius, phase, hpMax, playerAttack
} from './state.js'
import {
  move, returnHome, travelTo, stopTravel, buildOutpost, fastTravel, unloadAtWall, buildGate, combatAction,
  chooseEnding, dropItem, settleCombatMission, settleExpeditionMission, settleFinaleMission,
  startTankExpedition, startFinaleMission, forfeitCombat, startTunnel,
  settleTunnelMission, settleShooterMission, startPlanetMission, settlePlanetMission
} from './travel.js'

const DIRS = {
  E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1]
}

export function chamberCap(state) {
  return state.chamberCapBase
}

export function markLine(state) {
  if (state.endless) return '灯还亮着。方还在。'
  if (state.flags.gate) return MARK_LINES.gate
  if (state.frags.length >= 6) return MARK_LINES.edge
  if (state.flags.stake) return MARK_LINES.stake
  if (state.flags.visitor) return MARK_LINES.visitor
  return MARK_LINES.start
}

function addResident(state) {
  if (state.people.length >= housingCap(state) || state.people.length >= CFG.resident.cap) return false
  // id 必须单调递增：loadGame 会深合并存档，旧存档若缺 nextResidentId 会回落为 1，
  // 而 people 里的 id 仍在，直接沿用会造成重号（界面按 id 分配岗位会错人）。
  let id = Math.max(1, state.nextResidentId || 1)
  while (state.people.some((p) => p.id === id)) id++
  state.nextResidentId = id + 1
  state.people.push({ id, job: 'idle', hungerS: 0, injuryS: 0, sickS: 0 })
  return true
}

function processResidents(state) {
  // 饥饿按「秒」累积：进食刻（每 3 分钟）未吃饱则 +180s，其余时间不自动衰减。
  // 只有进食成功才清零（见 processEating）——否则「饿→干活」的缺口无法自愈。
  // 累积达到 starveLeaveMin 即离场；原实现在此每 tick 减 5，与 10 分钟阈值永不可达。
  for (const p of state.people) {
    p.injuryS = Math.max(0, p.injuryS - 5)
    p.sickS = Math.max(0, p.sickS - 5)
  }
  const leaveAt = CFG.resident.starveLeaveMin * 60
  const before = state.people.length
  state.people = state.people.filter((p) => p.hungerS < leaveAt)
  if (state.people.length < before) {
    pushLog(state, '一个居民不见了。他的格子空着。')
  }
}

function processLamp(state) {
  // 雨：灯耗 ×1.5（burnTickRain 秒/柴，常态 burnTickDry 秒/柴），速率统一取自 CFG
  const dry = CFG.lamp.burnTickDry
  const wet = CFG.lamp.burnTickRain
  const raining = state.t < state.event.rainUntil
  if (state.event.rainActive !== raining) {
    // 切换燃烧速率时按比例换算已烧 tick，保证灯剩余时间连续、不突刺
    const oldRate = state.event.rainActive ? wet : dry
    const newRate = raining ? wet : dry
    state.burnTicks = Math.round(state.burnTicks * newRate / oldRate)
    state.event.rainActive = raining
  }
  if (state.chamber > 0) {
    const burnThreshold = raining ? wet : dry
    state.burnTicks += 5
    state.lampBurnS += 5
    if (state.burnTicks >= burnThreshold) {
      state.burnTicks -= burnThreshold
      state.chamber = Math.max(0, state.chamber - 1)
      if (state.chamber === 0) pushLog(state, '灯焰缩成一点。')
    }
  } else {
    state.acc.dark += 5
    if (state.acc.dark >= 300) {
      state.acc.dark = 0
      if (state.people.length > 0) {
        state.people.pop()
        pushLog(state, '阴影从灯膛边带走了一个人。')
      }
    }
  }
}

function processVisitor(state) {
  if (!state.flags.visitor && state.lampBurnS >= CFG.visitor.firstAtLampS) {
    state.flags.visitor = true
    state.buildings.woodpile = Math.max(1, state.buildings.woodpile)
    addResident(state)
    pushLog(state, '一个来访者站在门外。', '他没有说话，把柴堆垒好，然后住了下来。')
    return
  }
  if (!state.flags.visitor) return
  state.acc.visitor += 5
  if (state.acc.visitor < CFG.visitor.intervalMin * 60) return
  state.acc.visitor = 0
  if (lampState(state) !== 'bright' || state.people.length >= housingCap(state)) return
  if (rand(state) >= CFG.visitor.p) return
  const n = Math.min(randInt(state, CFG.visitor.count[0], CFG.visitor.count[1]), housingCap(state) - state.people.length)
  let added = 0
  for (let i = 0; i < n; i++) if (addResident(state)) added++
  if (added > 0) pushLog(state, '灰原上又走来一个人。')
}

function processJobs(state) {
  if (lampState(state) === 'out') {
    state.acc.job = 0
    state.acc.ironFrac = 0
    state.acc.fuelFrac = 0
    state.acc.stoneFrac = 0
    return
  }
  state.acc.job += 5
  if (state.acc.job < 60) return
  state.acc.job -= 60
  // 饥饿居民按半速产出：整数部分入库，小数部分累积到下一次结算（与 ironFrac 同一做法）
  const fuel = workerOutput(state, 'fuel') * CFG.jobs.fuel + (state.acc.fuelFrac || 0)
  state.acc.fuelFrac = fuel - Math.floor(fuel)
  if (Math.floor(fuel) > 0) gainRes(state, 'fuel', Math.floor(fuel))
  const stone = workerOutput(state, 'stone') * CFG.jobs.stone + (state.acc.stoneFrac || 0)
  state.acc.stoneFrac = stone - Math.floor(stone)
  if (Math.floor(stone) > 0) gainRes(state, 'stone', Math.floor(stone))
  const iron = workerOutput(state, 'iron') * CFG.jobs.iron + state.acc.ironFrac
  state.acc.ironFrac = iron - Math.floor(iron)
  if (Math.floor(iron) > 0) gainRes(state, 'iron', Math.floor(iron))
}

function processEating(state) {
  state.acc.eat += 5
  if (state.acc.eat < 180) return
  state.acc.eat -= 180
  const need = state.people.length
  if (need === 0) return
  if (state.res.food >= need) {
    state.res.food -= need
    state.people.forEach((p) => { p.hungerS = 0 })
  } else {
    // 只喂饱一部分人：先喂最饿的（饥饿时间最长者），其余累加饥饿时间
    const fed = Math.max(0, Math.floor(state.res.food))
    state.res.food = 0
    const queue = [...state.people].sort((a, b) => b.hungerS - a.hungerS)
    queue.forEach((p, i) => {
      if (i < fed) p.hungerS = 0
      else p.hungerS += 180
    })
    pushLog(state, fed > 0 ? '干粮只够一部分人。' : '干粮见底了。')
  }
}

function processTraps(state) {
  state.acc.trap += 5
  if (state.acc.trap < CFG.trap.cycleS) return
  state.acc.trap -= CFG.trap.cycleS
  const n = state.buildings.trap
  if (n === 0) return
  const mult = state.t < state.event.rainUntil ? 2 : 1
  gainRes(state, 'raw', n * mult)
  // 雨期间纤维副产同步翻倍：每座按 mult 次判定
  for (let i = 0; i < n * mult; i++) if (rand(state) < CFG.trap.fiberP) gainRes(state, 'fiber', 1)
}

function processStoves(state) {
  state.acc.stove += 5
  if (state.acc.stove < CFG.stove.cycleS) return
  state.acc.stove -= CFG.stove.cycleS
  // 炊事产出同样按半速累计：每座灶每轮最多 1 次，饥饿炊事需攒够 1 个完整工位才开火
  const stoves = state.buildings.stove
  if (stoves <= 0) return
  state.acc.cookFrac = Math.min(stoves, (state.acc.cookFrac || 0) + workerOutput(state, 'cook'))
  const cycles = Math.floor(state.acc.cookFrac)
  state.acc.cookFrac -= cycles
  for (let i = 0; i < cycles; i++) {
    if (state.res.raw < CFG.stove.in.raw || state.res.fuel < CFG.stove.in.fuel) break
    state.res.raw -= CFG.stove.in.raw
    state.res.fuel -= CFG.stove.in.fuel
    gainRes(state, 'food', CFG.stove.out.food)
  }
}

/** 当前来袭强度：随时间增长，受前兆事件加成。 */
export function raidAttack(state) {
  return Math.min(CFG.raid.atkCap, CFG.raid.atkBase * (1 + Math.floor(state.t / 1800))) + state.event.omen
}

export function resolveRaid(state, outcome) {
  state.stats.raids++
  const atk = raidAttack(state)
  const def = defense(state)
  state.event.omen = 0
  const lines = ['阴影贴着格子线靠近了。']
  if (!outcome) {
    // 文字降级路径（小游戏不可用时）：沿用原判定
    if (def >= atk) {
      const lost = Math.floor(state.res.fuel * CFG.raid.winLossP)
      state.res.fuel -= lost
      lines.push(`守住了。柴薪少了 ${lost}。`)
    } else {
      const fuelLost = Math.floor(state.res.fuel * CFG.raid.loseP)
      const foodLost = Math.floor(state.res.food * CFG.raid.loseP)
      state.res.fuel -= fuelLost
      state.res.food -= foodLost
      if (state.people.length > 0) state.people[randInt(state, 0, state.people.length - 1)].injuryS = CFG.resident.injuryMin * 60
      lines.push(`柴薪少了 ${fuelLost}，干粮少了 ${foodLost}。`, '一个人在之后的日子里动作慢了下来。')
    }
    pushLog(state, ...lines)
    return
  }
  // 塔防结果：漏得越多，损失越重，但始终落在原 [winLossP, loseP] 区间内，不突破既有曲线
  const total = Math.max(1, outcome.totalWaves || RAID_WAVES)
  const cleared = Math.max(0, Math.min(total, outcome.waves || 0))
  const ratio = 1 - cleared / total
  const p = CFG.raid.winLossP + (CFG.raid.loseP - CFG.raid.winLossP) * ratio
  const fuelLost = Math.floor(state.res.fuel * p)
  state.res.fuel -= fuelLost
  if (ratio >= 0.5) {
    const foodLost = Math.floor(state.res.food * p)
    state.res.food -= foodLost
    if (state.people.length > 0) state.people[randInt(state, 0, state.people.length - 1)].injuryS = CFG.resident.injuryMin * 60
    lines.push(`柴薪少了 ${fuelLost}，干粮少了 ${foodLost}。`, '一个人在之后的日子里动作慢了下来。')
  } else if (ratio > 0) {
    lines.push(`漏进来一些。柴薪少了 ${fuelLost}。`)
  } else {
    lines.push(`一格都没让进来。柴薪少了 ${fuelLost}。`)
  }
  pushLog(state, ...lines)
}

function processRaid(state) {
  if (state.buildings.hut === 0 || state.t < state.raid.nextAtS) return
  state.raid.count++
  state.raid.nextAtS = state.t + randInt(state, CFG.raid.intervalS[0], CFG.raid.intervalS[1])
  if (state.mission) {
    // 手上还有别的任务：阴影退回去，稍后再来
    state.raid.nextAtS = state.t + 90
    return
  }
  // 没有守夜人就没有「塔」可守：按原数值结算，不强行拉玩家进塔防
  if (effectiveWorkers(state, 'guard') <= 0) {
    resolveRaid(state)
    return
  }
  state.mission = buildMission('raid', {
    atk: raidAttack(state),
    guards: effectiveWorkers(state, 'guard'),
    def: defense(state)
  })
  pushLog(state, '阴影贴着格子线靠近了。', '守夜的人抓起手边的石块。')
}

export function triggerEvent(state, size = null) {
  if (state.event.current) return
  const dark = lampState(state) === 'out'
  const pool = EVENTS.filter((e) => {
    if (!e.w || (e.once && state.event.done[e.id])) return false
    // 哑商驻留期间不再重复触发新哑商事件，改由「与哑商交易」入口 reopen
    if (e.id === 'merchant' && state.merchantStay) return false
    // size 指定时只从对应规模的事件池抽取；未指定（兼容旧调用）则全池
    if (size && e.size !== size) return false
    if (e.hidden || e.minPop && state.people.length < e.minPop) return false
    if (e.minT && state.t < e.minT) return false
    if (e.needStake && !state.flags.stake) return false
    return true
  })
  const weighted = pool.flatMap((e) => {
    let w = e.w
    if (dark && (e.id === 'whisper' || e.id === 'omen')) w *= 3
    return Array(w).fill(e)
  })
  if (weighted.length === 0) return
  const ev = weighted[randInt(state, 0, weighted.length - 1)]
  const text = ev.text || (ev.id === 'whisper' ? randomWhisper(state) :
    ev.id === 'notice' ? `第 ${CFG.rect.R0 - rectRadius(state) + 1} 次裁剪完成。` : ev.name)
  state.event.current = { id: ev.id, text }
  if (ev.id === 'merchant') {
    const P = CFG.merchant.promo
    // 先建驻留（含代金券），再生成货单，使「凭券半价」首访即生效
    state.merchantStay = {
      leaveAtS: state.t + CFG.merchant.stayDays * CALENDAR.daySeconds,
      refreshedAtS: state.t,
      coupon: Math.min(P.coupon.max, P.coupon.grant)
    }
    // 单一数据源：报价、过场价签、结算全部读 current.offers，避免三处漂移
    const bundle = merchantOffers(state)
    state.event.current.offers = bundle.offers
    state.event.current.leave = bundle.leave
    pushLog(state, merchantIntel(state))
    pushLog(state, `哑商丢给你 ${P.coupon.grant} 张代金券，买东西能抵半价。`)
  }
  // once 标记改到 eventOption 结算时写入：随手关掉弹窗不该永久丢失一次性事件
  pushLog(state, text)
}

/** 驻留期内再次找哑商交易：按日刷新货单，到期自动离开（U5-c / U5-d） */
export function openMerchant(state) {
  if (!state.merchantStay || state.event.current) return false
  const day = Math.floor(state.t / CALENDAR.daySeconds)
  const lastDay = Math.floor((state.merchantStay.refreshedAtS || 0) / CALENDAR.daySeconds)
  if (day > lastDay) {
    const P = CFG.merchant.promo
    state.merchantStay.refreshedAtS = state.t
    state.merchantStay.coupon = Math.min(P.coupon.max, (state.merchantStay.coupon || 0) + P.coupon.grant)
    const bundle = merchantOffers(state)
    state.merchantStay.offers = bundle.offers
    pushLog(state, '哑商换了一批货，又丢给你一张代金券。')
  }
  const offers = state.merchantStay.offers || merchantOffers(state).offers
  state.event.current = {
    id: 'merchant',
    text: '哑商还没收摊，又比划着让你挑。',
    offers,
    leave: CFG.merchant.leave
  }
  return true
}

/**
 * 摸彩头（哑商促销）：驻留期且无弹窗时可用，扣成本后按奖池加权发奖；
 * 只发既有资源/装备/代金券，不改产出曲线（奖池见 CFG.merchant.promo.lottery）。
 */
export function drawMerchantLottery(state) {
  if (!state.merchantStay || state.event.current || state.ending) return false
  const cfg = CFG.merchant.promo.lottery
  if (!canAfford(state, cfg.cost)) return false
  for (const [k, v] of Object.entries(cfg.cost)) state.res[k] -= v
  const prize = rollMerchantLottery(state)
  for (const [k, v] of Object.entries(prize.gain || {})) gainRes(state, k, v)
  for (const [k, v] of Object.entries(prize.gainInv || {})) {
    state.inventory[k] = (state.inventory[k] || 0) + v
  }
  if (prize.coupon) {
    state.merchantStay.coupon = Math.min(CFG.merchant.promo.coupon.max, (state.merchantStay.coupon || 0) + prize.coupon)
  }
  pushLog(state, '你摸了一次彩头。' + prize.text)
  return true
}

/** 哑商限时驻留到期：写日志并清空 */
function processMerchantStay(state) {
  const stay = state.merchantStay
  if (!stay || state.t < stay.leaveAtS) return
  state.merchantStay = null
  pushLog(state, '哑商收起摊子，往灰原深处走了。')
}

/**
 * 科技研究（U8）：按游戏秒推进「空间折跃」进度，与岗位产出同构，受灯态影响。
 * 条件满足且进度满时解锁 state.tech.warp 并写日志；老档默认未解锁，不改既有平衡。
 */
function processResearch(state) {
  const tech = state.tech || (state.tech = { warp: false, progress: 0 })
  if (tech.warp || !tech.started || state.ending) return
  const cfg = CFG.tech.warp
  const factor = lampState(state) === 'bright' ? 1 : lampState(state) === 'dim' ? 0.5 : 0
  tech.progress = Math.min(cfg.researchS, (tech.progress || 0) + 5 * factor)
  if (tech.progress >= cfg.researchS) {
    tech.warp = true
    pushLog(state, '空间折跃成了。灰原上的坐标，现在能一步跨过去。')
  }
}

/** 手动发起研究：校验前置条件并扣除材料，进度交给 settle 按秒推进 */
export function startResearch(state, key = 'warp') {
  if (key !== 'warp') return false
  const tech = state.tech || (state.tech = { warp: false, progress: 0 })
  if (tech.warp || tech.started || state.ending) return false
  const cfg = CFG.tech.warp
  if ((cfg.needSurvey && state.buildings.survey < 1) ||
      (cfg.needWorkshop && !state.flags.workshop) ||
      (state.travel.visited || []).length < cfg.visitedPOIs ||
      !canAfford(state, cfg.cost)) return false
  pay(state, cfg.cost)
  tech.started = true
  pushLog(state, '你在测绘台前摊开坐标，开始推演空间折跃。')
  return true
}

function randomWhisper(state) {
  const pool = WHISPERS.concat(state.flags.rainWhispers ? WHISPERS_EXTRA : [])
  return pool[randInt(state, 0, pool.length - 1)]
}

/**
 * 分级事件：小型每 4 游戏小时、中型每 6 游戏小时、大型每 12 游戏小时各触发一次。
 * 1 游戏小时 = 60 游戏秒（一天 1440 秒映射 24 小时）。
 * 三个计时器各自独立推进，到点就从对应规模的事件池抽一个；若当前有事件弹窗未处理，
 * 计时器停在原地等待，避免吞掉事件。仅改触发时机，事件结算数值保持原样。
 */
function processEvent(state) {
  if (state.event.current) return
  // 方所事件池只在玩家身处方室时判定，避免野外返程被选项打断
  const tr = state.travel
  if (tr.x !== 0 || tr.y !== 0 || tr.autoPath.length > 0) return
  const ev = state.event
  const bands = [
    { key: 'nextAtS', size: 'small', interval: CFG.event.small },
    { key: 'nextMediumAtS', size: 'medium', interval: CFG.event.medium },
    { key: 'nextLargeAtS', size: 'large', interval: CFG.event.large }
  ]
  for (const band of bands) {
    if (state.t < (ev[band.key] || 0)) continue
    // 到点：把该档计时器推进一个周期，再从对应规模池抽取
    ev[band.key] = state.t + band.interval
    triggerEvent(state, band.size)
    // 一次结算只弹一个事件，其余档位到点会在下一次 settle 依次处理
    return
  }
}

function processReward(state) {
  if (state.event.current || state.event.rewardGiven) return
  if (state.event.kindness < 3 || state.t < 5400) return
  state.event.rewardGiven = true
  const text = EVENTS.find((e) => e.id === 'reward').text
  state.event.current = { id: 'reward', text }
  pushLog(state, text)
}

function processAutoTravel(state) {
  const tr = state.travel
  if (!tr.autoPath.length || state.combat) return
  tr.autoTimer += 5
  while (tr.autoTimer >= CFG.travel.stepS && tr.autoPath.length) {
    tr.autoTimer -= CFG.travel.stepS
    const dir = tr.autoPath.shift()
    // 事件/冷却打断时把方向放回队列，避免吞步；成功时队列已空可正常卸货
    if (!move(state, dir, true)) {
      tr.autoPath.unshift(dir)
      break
    }
    if (state.combat) break
  }
}

/**
 * 自动化循环（在每次 settle 结算末尾调用）。
 * 勾选的动作在冷却归零后由引擎自动再次点击，等价于玩家亲手点同一个按钮，
 * 因此冷却、资源、日志全部走 performAction，数值框架零改动。
 *
 * 每次结算最多执行一个动作，优先级：添柴（紧急）> 倾听 > 拾掇 > 采集。
 * 这样"倾听进度条走完 → 自动再点 → 继续拾掇/采集"形成持续循环，同时不会
 * 在同一 tick 内连点导致日志刷屏。
 */
function processAuto(state) {
  const auto = state.auto
  if (!auto || !auto.enabled || !state.started || state.ending || state.mission || state.combat) return
  const acts = auto.actions || {}

  // 添柴：存在守夜人且灯膛余量降到阈值时自动补柴，沿用手动添柴的消耗与 2 秒冷却
  if (acts.feed !== false && effectiveWorkers(state, 'guard') > 0) {
    const threshold = Number.isFinite(auto.feedThreshold) ? auto.feedThreshold : CFG.auto.feedThreshold
    if (state.chamber <= threshold && (state.cd.feed || 0) <= 0 && state.res.fuel > 0) {
      if (performAction(state, 'feed')) return
    }
  }
  // 倾听 → 拾掇 → 采集：冷却一归零就自动再次点击，构成采集与倾听的无限循环
  const loop = ['listen', 'scavenge', 'gather']
  for (const key of loop) {
    if (acts[key] === false) continue
    if ((state.cd[key] || 0) > 0) continue
    if (performAction(state, key)) return
  }
}

/** 每 5 秒执行一次的确定性结算，数值框架不变。 */
function settle(state) {
  // 顺序有依赖：先结算饥饿，再结算进食（否则刚吃饱的居民会被上一步的饥饿判走）
  processResidents(state)
  processEating(state)
  processLamp(state)
  processVisitor(state)
  processJobs(state)
  processTraps(state)
  processStoves(state)
  processRaid(state)
  processEvent(state)
  processReward(state)
  processMerchantStay(state)
  processResearch(state)
  processAutoTravel(state)
  processAuto(state)
}

/** 每秒推进游戏时间与冷却；每满 5 秒触发一次结算。用于文字倒计时。 */
export function advanceSecond(state) {
  if (!state.started || state.ending) return
  // 自愈：战斗已结束但残留 combat 任务（如旧存档或异常退出）时清掉，避免主循环永久冻结
  if (state.mission && state.mission.kind === 'combat' && !state.combat && state.mission.ctx && state.mission.ctx.key) state.mission = null
  // 小游戏进行中冻结主游戏时间：玩家在打拳击时，灯不该在背后烧完
  if (state.mission) return
  state.t += 1
  for (const k of Object.keys(state.cd)) state.cd[k] = Math.max(0, state.cd[k] - 1)
  state.acc.settle = (state.acc.settle || 0) + 1
  if (state.acc.settle >= 5) {
    state.acc.settle -= 5
    settle(state)
  }
}

/** 兼容既有调用：一次 tick 推进 5 秒。 */
export function tick(state) {
  for (let i = 0; i < 5; i++) advanceSecond(state)
}

/**
 * 现实时间走过一秒：按倍速推进对应数量的游戏秒。
 * 2 倍速每秒推进 2 个游戏秒，所有依赖 t 的冷却/产出/事件按比例加速，
 * 但 CFG 里的数值规则一条不改。小游戏或结局期间 advanceSecond 自行返回。
 */
export function advanceRealSecond(state) {
  const steps = state.speed === 2 ? 2 : 1
  for (let i = 0; i < steps; i++) advanceSecond(state)
}

/** 切换倍速：仅接受 1 / 2，返回是否发生变化 */
export function setSpeed(state, speed) {
  if (speed !== 1 && speed !== 2) return false
  if (state.speed === speed) return false
  state.speed = speed
  return true
}

export function performAction(state, key) {
  if (!state.started || state.ending) return false
  if (key === 'feed') {
    if (state.cd.feed > 0) return false
    const n = Math.min(CFG.lamp.feedAmount, state.res.fuel, chamberCap(state) - state.chamber)
    if (n <= 0) {
      // 连续添柴时不重复刷同一句；末尾已是同一提示就跳过
      const msg = state.res.fuel <= 0 ? '柴薪不够。' : '灯膛满了。'
      if (state.log[state.log.length - 1] !== msg) pushLog(state, msg)
      return false
    }
    state.res.fuel -= n
    state.chamber += n
    state.cd.feed = CFG.lamp.feedCd
    pushLog(state, `你向灯膛添了 ${n} 根柴。`)
    return true
  }
  if (key === 'scavenge') {
    if (state.cd.scavenge > 0) return false
    const a = CFG.actions.scavenge
    state.cd.scavenge = a.cd
    const gained = []
    const fuel = gainRes(state, 'fuel', randInt(state, a.fuel[0], a.fuel[1]))
    if (fuel > 0) gained.push(`${RES_NAMES.fuel}+${fuel}`)
    if (rand(state) < a.woodP && gainRes(state, 'wood', 1) > 0) gained.push(`${RES_NAMES.wood}+1`)
    if (rand(state) < a.fiberP && gainRes(state, 'fiber', 1) > 0) gained.push(`${RES_NAMES.fiber}+1`)
    pushLog(state, `你拾掇了方室的一角。${gained.join(' ')}`)
    return true
  }
  if (key === 'listen') {
    if (state.cd.listen > 0) return false
    state.cd.listen = CFG.actions.listen.cd
    // U5-a：居民/哑商情报层，只读既有状态，点亮对应 POI 供指引图鉴标「已探明」
    if (state.people.length > 0 && shouldGiveIntel(state)) {
      const intel = residentIntel(state)
      if (intel.poiId) {
        if (!state.intel) state.intel = { explored: [] }
        if (!state.intel.explored.includes(intel.poiId)) state.intel.explored.push(intel.poiId)
      }
      pushLog(state, intel.text)
    } else {
      pushLog(state, randomWhisper(state))
    }
    return true
  }
  if (key === 'gather') {
    if (!state.flags.visitor || state.cd.gather > 0) return false
    const a = CFG.actions.gather
    state.cd.gather = a.cd
    const gained = []
    const fuel = gainRes(state, 'fuel', randInt(state, a.fuel[0], a.fuel[1]))
    if (fuel > 0) gained.push(`${RES_NAMES.fuel}+${fuel}`)
    if (rand(state) < a.woodP && gainRes(state, 'wood', 1) > 0) gained.push(`${RES_NAMES.wood}+1`)
    if (rand(state) < a.fiberP && gainRes(state, 'fiber', 1) > 0) gained.push(`${RES_NAMES.fiber}+1`)
    if (rand(state) < a.rawP && gainRes(state, 'raw', 1) > 0) gained.push(`${RES_NAMES.raw}+1`)
    pushLog(state, `你走到门外，捡回一些东西。${gained.join(' ')}`)
    return true
  }
  if (key === 'whittle') {
    if (!state.flags.visitor || state.cd.whittle > 0) return false
    if (!pay(state, CFG.actions.whittle.cost)) {
      pushLog(state, '方木不够。')
      return false
    }
    state.cd.whittle = CFG.actions.whittle.cd
    state.inventory.spear++
    pushLog(state, '你削好了一支木矛。')
    return true
  }
  return false
}

export function build(state, key) {
  if (!state.flags.visitor || !CFG.buildings[key]) return false
  if (state.buildings[key] >= CFG.buildings[key].max) return false
  const cost = buildingCost(state, key)
  if (!pay(state, cost)) {
    pushLog(state, `${CFG.buildings[key].name}的材料不够。`)
    return false
  }
  state.buildings[key]++
  if (key === 'workshop') {
    state.flags.workshop = true
    pushLog(state, '工坊建成了。可以掘铁，也可以制作。')
  } else if (key === 'stake') {
    state.flags.stake = true
    pushLog(state, '界桩立起来了。灰原上出现了方向。')
  } else if (key === 'survey') {
    state.flags.survey = true
    pushLog(state, '测绘台建好了。')
  } else if (key === 'hut' && state.buildings.hut === 1) {
    state.raid.nextAtS = state.t + randInt(state, CFG.raid.intervalS[0], CFG.raid.intervalS[1])
    pushLog(state, '第一座棚屋落成了。', '墙外的阴影注意到了这里。')
  } else {
    pushLog(state, `${CFG.buildings[key].name}建成了。`)
  }
  return true
}

export function craft(state, key) {
  if (!state.flags.workshop || state.cd.craft > 0 || !CFG.crafts[key]) return false
  if (key === 'pack' && state.inventory.pack >= CFG.crafts.pack.max) return false
  if (key === 'tank' && state.flags.tank) return false
  const cost = key === 'pack' ? { fiber: Math.floor(CFG.crafts.pack.cost.fiber * CFG.crafts.pack.mult ** state.inventory.pack) } : CFG.crafts[key].cost
  if (!pay(state, cost)) {
    pushLog(state, '材料不够。')
    return false
  }
  state.cd.craft = CFG.actions.craft.cd
  if (key === 'tank') {
    state.flags.tank = true
    pushLog(state, '履带车拼好了。它能压过格子线。')
    return true
  }
  state.inventory[key]++
  if (key === 'hideArmor' || key === 'ironArmor') {
    state.hp += CFG.combat.armors[key]
    state.hp = Math.min(state.hp, hpMax(state))
  }
  pushLog(state, `做成了一件${CFG.crafts[key].name}。`)
  // 剑解锁的瞬间接入火柴人射击玩法（仅首次，且当前无其他任务）
  if (key === 'sword' && !state.flags.sword) {
    state.flags.sword = true
    if (!state.mission && !state.combat && !state.ending) {
      state.mission = buildMission('shooter', { targets: 5, level: 4 })
      pushLog(state, '剑身出鞘的声音惊动了远处的东西。')
    }
  }
  return true
}

export function assignJob(state, id, job) {
  const p = state.people.find((x) => x.id === id)
  if (!p || !jobAvailable(state, job)) return false
  p.job = job
  return true
}

/** 惊喜事件中的居民伤亡：叙事强度关闭时只致伤，不致死 */
function harmResident(state, fatal, lines) {
  if (!state.people.length) return
  const idx = randInt(state, 0, state.people.length - 1)
  if (fatal && state.narrativeDanger) {
    state.people.splice(idx, 1)
    lines.push('一个居民没能挺过去。')
  } else {
    state.people[idx].injuryS = CFG.resident.injuryMin * 60
    lines.push('一个居民伤了，躺在自己的格子里。')
  }
}

export function eventOption(state, index) {
  const cur = state.event.current
  if (!cur) return false
  const ev = EVENTS.find((e) => e.id === cur.id)
  const choice = ev.options ? ev.options[index] : null
  const lines = []
  switch (cur.id) {
    case 'beggar':
      if (index === 0 && state.res.food >= 5) {
        state.res.food -= 5
        state.event.kindness++
        if (rand(state) < 0.6 && addResident(state)) lines.push('他跟了进来。')
        else lines.push('他接过干粮，走进灰原。')
      } else if (index === 0) lines.push('没有干粮可给。')
      break
    case 'stray':
      if (index === 0) lines.push(addResident(state) ? '他留了下来。' : '没有空位。他点点头，走了。')
      break
    case 'omen':
      state.event.omen++
      lines.push('下一次阴影会多带一个。')
      break
    case 'rain':
      state.event.rainUntil = state.t + 300
      lines.push('陷阱会多产一些。灯烧得也快了。')
      break
    case 'merchant': {
      // 报价从事件自带 offers 单一数据源读取（旧档/单测无 offers 时回落 CFG.merchant.offers）
      const offers = cur.offers || CFG.merchant.offers
      const offer = offers[index]
      if (offer && canAfford(state, offer.cost)) {
        // 与其它产出走同一条库存上限逻辑：达到上限后多出的部分不再入库
        for (const [k, v] of Object.entries(offer.cost)) state.res[k] -= v
        for (const [k, v] of Object.entries(offer.gain || {})) gainRes(state, k, v)
        for (const [k, v] of Object.entries(offer.gainInv || {})) {
          state.inventory[k] = (state.inventory[k] || 0) + v
        }
        // 代金券条目结算时消耗一张；赠券/刷新赠券见 triggerEvent 与 openMerchant
        if (offer.useCoupon && state.merchantStay) {
          state.merchantStay.coupon = Math.max(0, (state.merchantStay.coupon || 0) - 1)
        }
        lines.push(offer.reply)
        if (rand(state) < 0.5) lines.push(merchantIntel(state))
      } else if (offer) lines.push('他收回了手。')
      // 选「离开」只收起弹窗，不清 merchantStay：驻留期内仍可再次交易（U5-c）
      break
    }
    case 'whisper':
      lines.push(randomWhisper(state))
      break
    case 'drawing':
      state.flags.rainWhispers = true
      lines.push('你又想起两个圆的词。')
      break
    case 'sick':
      if (index === 0 && state.inventory.potion > 0) {
        state.inventory.potion--
        lines.push('喝下去以后，他不再咳嗽了。')
      } else if (index === 0) lines.push('没有汤药。')
      else if (state.people.length > 0) {
        state.people[0].sickS = CFG.resident.sickMin * 60
        lines.push('他躺在自己的格子里。')
      }
      break
    case 'wind':
      state.res.fuel = Math.max(0, state.res.fuel - 5)
      lines.push('柴薪少了五。')
      break
    case 'fire': {
      const burn = (k, p) => { state.res[k] = Math.max(0, Math.floor(state.res[k] * (1 - p))) }
      if (index === 0) {
        burn('fuel', 0.3)
        burn('wood', 0.3)
        if (rand(state) < 0.2) harmResident(state, true, lines)
        lines.push('你抢出一部分柴与方木。')
      } else {
        burn('fuel', 0.5)
        burn('wood', 0.3)
        lines.push('你带人撤到空地上，看着火自己烧完。')
      }
      break
    }
    case 'plague': {
      const potions = Math.min(2, state.inventory.potion || 0)
      if (index === 0 && potions > 0) {
        state.inventory.potion -= potions
        lines.push(`分出${potions}副汤药，咳声慢慢停了。`)
      } else {
        if (index === 0) lines.push('没有汤药可发。')
        harmResident(state, true, lines)
        lines.push('你把病倒的人隔在屋角。')
      }
      break
    }
    case 'war': {
      if (index === 0) {
        const power = playerAttack(state) + defense(state) + ((state.inventory.potion || 0) > 0 ? 4 : 0)
        if (power >= 12 || rand(state) < 0.4) {
          gainRes(state, 'iron', 6)
          gainRes(state, 'food', 8)
          lines.push('守夜的人顶住了整列阴影，还捡回铁与干粮。')
        } else {
          harmResident(state, true, lines)
          lines.push('阵线被压穿了一角。')
        }
      } else {
        state.res.fuel = Math.max(0, state.res.fuel - 8)
        harmResident(state, false, lines)
        lines.push('你退守方室，阴影带走了些柴。')
      }
      break
    }
    case 'knock':
      if (index === 0) { gainRes(state, 'iron', 8); lines.push('门外没有人。地上放着铁。') }
      break
    case 'notice':
      lines.push(`第 ${CFG.rect.R0 - rectRadius(state) + 1} 次裁剪完成。`)
      break
    case 'wick':
      state.chamberCapBase += 5
      state.chamber += 5
      lines.push('灯膛比先前深了一点。')
      break
    case 'reward':
      gainRes(state, 'food', 20)
      lines.push('干粮 +20。')
      break
    default:
      break
  }
  if (choice && cur.id !== 'merchant') lines.push(choice)
  // 只有真正做出选择才把 once 事件记为已完成；未选择（关闭弹窗）保留再次触发机会
  if (ev && ev.once) state.event.done[cur.id] = true
  state.event.current = null
  pushLog(state, ...lines)
  return true
}

/** 关掉事件弹窗：只收起，不领奖也不受罚，保持账本原样 */
export function dismissEvent(state) {
  if (!state.event.current) return false
  state.event.current = null
  pushLog(state, '你没有回答。对方走开了。')
  return true
}

/**
 * 小游戏结束：把结果回写进主游戏的资源账本。
 * 这是「有机结合」的唯一回写口——四个小游戏共用，按 kind 分派。
 */
export function finishMission(state, progress = {}) {
  const m = state.mission
  if (!m) return false
  if (m.kind === 'combat') {
    if (progress.forfeit) return forfeitCombat(state)
    return settleCombatMission(state, progress)
  }
  if (m.kind === 'expedition') return settleExpeditionMission(state, progress)
  if (m.kind === 'finale') return settleFinaleMission(state, progress)
  if (m.kind === 'tunnel') return settleTunnelMission(state, progress)
  if (m.kind === 'shooter') return settleShooterMission(state, progress)
  if (m.kind === 'planet') return settlePlanetMission(state, progress)
  if (m.kind === 'raid') {
    state.mission = null
    resolveRaid(state, {
      waves: progress.forfeit ? 0 : (progress.waves || 0),
      totalWaves: progress.totalWaves || m.params.waves || RAID_WAVES,
      lives: progress.lives
    })
    return true
  }
  state.mission = null
  return false
}

export function dispatch(state, action, payload) {
  if (action === 'start') {
    state.started = true
    return performAction(state, 'feed')
  }
  if (action === 'feed' || action === 'scavenge' || action === 'gather' || action === 'listen' || action === 'whittle') return performAction(state, action)
  if (action === 'build') return build(state, payload)
  if (action === 'craft') return craft(state, payload)
  if (action === 'job') return assignJob(state, payload.id, payload.job)
  if (action === 'event') return eventOption(state, payload)
  if (action === 'dismissEvent') return dismissEvent(state)
  if (action === 'openMerchant') return openMerchant(state)
  if (action === 'merchantLottery') return drawMerchantLottery(state)
  if (action === 'research') return startResearch(state, payload)
  if (action === 'move') return move(state, payload)
  if (action === 'return') return returnHome(state)
  if (action === 'goto') return travelTo(state, payload?.x, payload?.y)
  if (action === 'stop') return stopTravel(state)
  if (action === 'outpost') return buildOutpost(state)
  if (action === 'drop') return dropItem(state, payload)
  if (action === 'fast') return fastTravel(state, payload)
  if (action === 'unload') return unloadAtWall(state)
  if (action === 'gate') return buildGate(state)
  if (action === 'combat') return combatAction(state, payload)
  if (action === 'ending') return chooseEnding(state, payload)
  if (action === 'tank') return startTankExpedition(state)
  if (action === 'finale') return startFinaleMission(state)
  if (action === 'tunnel') return startTunnel(state)
  if (action === 'planet') return startPlanetMission(state)
  if (action === 'mission') return finishMission(state, payload)
  return false
}

export { DIRS }
