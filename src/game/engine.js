import { CFG } from './config.js'
import { EVENTS, WHISPERS, WHISPERS_EXTRA, MARK_LINES, RES_NAMES } from './content.js'
import { buildMission, RAID_WAVES } from './mission.js'
import {
  rand, randInt, pushLog, gainRes, canAfford, pay, buildingCost, lampState, housingCap,
  effectiveWorkers, jobAvailable, defense, rectRadius, phase, hpMax
} from './state.js'
import {
  move, returnHome, stopTravel, buildOutpost, fastTravel, unloadAtWall, buildGate, combatAction,
  chooseEnding, dropItem, settleCombatMission, settleExpeditionMission, settleFinaleMission,
  startTankExpedition, startFinaleMission, forfeitCombat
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
  state.people.push({ id: state.nextResidentId++, job: 'idle', hungerS: 0, injuryS: 0, sickS: 0 })
  return true
}

function processResidents(state) {
  for (const p of state.people) {
    p.injuryS = Math.max(0, p.injuryS - 5)
    p.sickS = Math.max(0, p.sickS - 5)
    if (state.res.food > 0) p.hungerS = Math.max(0, p.hungerS - 5)
  }
  const before = state.people.length
  state.people = state.people.filter((p) => p.hungerS < CFG.resident.starveLeaveMin * 60)
  if (state.people.length < before) {
    pushLog(state, '一个居民不见了。他的格子空着。')
  }
}

function processLamp(state) {
  // 雨：灯耗 ×1.5（40 秒/柴，常态 60 秒/柴）
  const raining = state.t < state.event.rainUntil
  if (state.event.rainActive !== raining) {
    // 切换燃烧速率时按比例换算已烧 tick，保证灯剩余时间连续、不突刺
    const oldRate = state.event.rainActive ? 40 : 60
    const newRate = raining ? 40 : 60
    state.burnTicks = Math.round(state.burnTicks * newRate / oldRate)
    state.event.rainActive = raining
  }
  if (state.chamber > 0) {
    const burnThreshold = raining ? 40 : 60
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
    return
  }
  state.acc.job += 5
  if (state.acc.job < 60) return
  state.acc.job -= 60
  const fuel = effectiveWorkers(state, 'fuel') * CFG.jobs.fuel
  const stone = effectiveWorkers(state, 'stone') * CFG.jobs.stone
  if (fuel > 0) gainRes(state, 'fuel', fuel)
  if (stone > 0) gainRes(state, 'stone', stone)
  const iron = effectiveWorkers(state, 'iron') * CFG.jobs.iron + state.acc.ironFrac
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
    state.res.food = 0
    state.people.forEach((p) => { p.hungerS += 180 })
    pushLog(state, '干粮见底了。')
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
  const cycles = Math.min(state.buildings.stove, effectiveWorkers(state, 'cook'))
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
  state.mission = buildMission('raid', { atk: raidAttack(state) })
  pushLog(state, '阴影贴着格子线靠近了。', '守夜的人抓起手边的石块。')
}

export function triggerEvent(state) {
  if (state.event.current) return
  const dark = lampState(state) === 'out'
  const pool = EVENTS.filter((e) => {
    if (!e.w || (e.once && state.event.done[e.id])) return false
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
  if (ev.once) state.event.done[ev.id] = true
  pushLog(state, text)
}

function randomWhisper(state) {
  const pool = WHISPERS.concat(state.flags.rainWhispers ? WHISPERS_EXTRA : [])
  return pool[randInt(state, 0, pool.length - 1)]
}

function processEvent(state) {
  if (state.event.current || state.t < state.event.nextAtS) return
  // 方所事件池只在玩家身处方室时判定，避免野外返程被选项打断
  const tr = state.travel
  if (tr.x !== 0 || tr.y !== 0 || tr.autoPath.length > 0) return
  state.event.nextAtS = state.t + randInt(state, CFG.event.intervalS[0], CFG.event.intervalS[1])
  if (rand(state) < CFG.event.p) triggerEvent(state)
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

/** 每 5 秒执行一次的确定性结算，数值框架不变。 */
function settle(state) {
  processResidents(state)
  processLamp(state)
  processVisitor(state)
  processJobs(state)
  processEating(state)
  processTraps(state)
  processStoves(state)
  processRaid(state)
  processEvent(state)
  processReward(state)
  processAutoTravel(state)
}

/** 每秒推进游戏时间与冷却；每满 5 秒触发一次结算。用于文字倒计时。 */
export function advanceSecond(state) {
  if (!state.started || state.ending) return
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

export function performAction(state, key) {
  if (!state.started || state.ending) return false
  if (key === 'feed') {
    if (state.cd.feed > 0) return false
    const n = Math.min(CFG.lamp.feedAmount, state.res.fuel, chamberCap(state) - state.chamber)
    if (n <= 0) {
      pushLog(state, state.res.fuel <= 0 ? '柴薪不够。' : '灯膛满了。')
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
    pushLog(state, randomWhisper(state))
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
  return true
}

export function assignJob(state, id, job) {
  const p = state.people.find((x) => x.id === id)
  if (!p || !jobAvailable(state, job)) return false
  p.job = job
  return true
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
    case 'merchant':
      if (index === 0 && canAfford(state, { stone: 10 })) { state.res.stone -= 10; gainRes(state, 'iron', 4); lines.push('他递过四块铁料。') }
      else if (index === 1 && canAfford(state, { food: 10 })) { state.res.food -= 10; gainRes(state, 'fiber', 6); lines.push('他递过六束纤维。') }
      else lines.push('他收回了手。')
      break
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
  if (choice) lines.push(choice)
  state.event.current = null
  pushLog(state, ...lines)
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
  if (action === 'move') return move(state, payload)
  if (action === 'return') return returnHome(state)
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
  if (action === 'mission') return finishMission(state, payload)
  return false
}

export { DIRS }
