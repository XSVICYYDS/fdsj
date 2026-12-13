import { describe, it, expect } from 'vitest'
import { CFG } from '../src/game/config.js'
import {
  createInitialState, tick, dispatch, buildingCost, rectRadius, lampState,
  housingCap, defense, playerAttack, hpMax, bagWeight, putInBag, carryCap,
  resolveRaid, markLine, startCombat, combatAction, chooseEnding,
  depositBag, phase, RES_KEYS, SAVE_KEY, loadGame, saveGame, advanceSecond, effectiveWorkers
} from '../src/game/index.js'

function started() {
  const s = createInitialState()
  s.started = true
  return s
}
function run(s, seconds) {
  for (let i = 0; i < seconds / 5; i++) tick(s)
}

describe('初始状态与开局', () => {
  it('开局只有三行文本与添柴动作', () => {
    const s = createInitialState()
    expect(s.log).toEqual(['灯芯是冷的。', '房间是方的。', '你不记得别的形状。'])
    expect(s.res.fuel).toBe(10)
    expect(s.chamber).toBe(10)
    expect(phase(s)).toBe('newbie')
    expect(markLine(s)).toBe('灯要亮着。')
  })

  it('添柴受灯膛上限与冷却约束', () => {
    const s = started()
    s.chamber = 7
    dispatch(s, 'start')
    expect(s.chamber).toBe(10)
    expect(s.cd.feed).toBe(2)
    s.chamber = 7
    s.cd.feed = 0
    dispatch(s, 'feed')
    expect(s.chamber).toBe(10)
    expect(s.res.fuel).toBe(4)
  })
})

describe('tick 系统', () => {
  it('灯每 12 tick 消耗一柴，10 分钟后触发来访者', () => {
    const s = started()
    run(s, 60)
    expect(s.chamber).toBe(9)
    expect(s.lampBurnS).toBe(60)
    run(s, 540)
    expect(s.flags.visitor).toBe(true)
    expect(s.buildings.woodpile).toBe(1)
    expect(s.people.length).toBe(1)
    expect(phase(s)).toBe('growth')
  })

  it('拾柴岗每分钟产出 3 柴，灯焰每分钟消耗灯膛 1 柴', () => {
    const s = started()
    s.flags.visitor = true
    s.people.push({ id: 1, job: 'fuel', hungerS: 0, injuryS: 0, sickS: 0 })
    s.res.fuel = 0
    run(s, 60)
    expect(s.res.fuel).toBe(3)
    expect(s.chamber).toBe(9)
  })

  it('灯熄后岗位产出停止并每 5 分钟流失一人', () => {
    const s = started()
    s.flags.visitor = true
    s.chamber = 0
    s.people.push({ id: 1, job: 'fuel', hungerS: 0, injuryS: 0, sickS: 0 })
    s.res.fuel = 0
    run(s, 60)
    expect(s.res.fuel).toBe(0)
    expect(lampState(s)).toBe('out')
    run(s, 300)
    expect(s.people.length).toBe(0)
  })

  it('进食每 3 分钟每人消耗 1 干粮', () => {
    const s = started()
    s.res.food = 10
    for (let i = 0; i < 3; i++) s.people.push({ id: i + 1, job: 'idle', hungerS: 0, injuryS: 0, sickS: 0 })
    run(s, 180)
    expect(s.res.food).toBe(7)
  })

  it('日志最多保留 8 行', () => {
    const s = started()
    run(s, 600)
    expect(s.log.length).toBeLessThanOrEqual(8)
  })
})

describe('资源与建筑', () => {
  it('建筑成本按 1.5~1.6 指数向下取整', () => {
    const s = createInitialState()
    expect(buildingCost(s, 'hut')).toEqual({ wood: 20 })
    s.buildings.hut = 1
    expect(buildingCost(s, 'hut')).toEqual({ wood: 32 })
    s.buildings.woodpile = 1
    expect(buildingCost(s, 'woodpile')).toEqual({ wood: 15 })
  })

  it('人口上限由棚屋与石屋决定，硬顶 24', () => {
    const s = createInitialState()
    expect(housingCap(s)).toBe(2)
    s.buildings.hut = 2
    s.buildings.stonehouse = 3
    expect(housingCap(s)).toBe(18)
    s.buildings.hut = 6
    expect(housingCap(s)).toBe(24)
  })

  it('柴薪上限随柴堆提升', () => {
    const s = createInitialState()
    s.buildings.woodpile = 1
    s.res.fuel = 60
    dispatch(s, 'scavenge')
    expect(s.res.fuel).toBeLessThanOrEqual(100)
  })

  it('负重按重量计算，背包按剩余空间装货', () => {
    const bag = { fuel: 0, wood: 0, stone: 0, iron: 0, fiber: 0, raw: 0, food: 0, frag: 0, core: 0 }
    expect(bagWeight(bag)).toBe(0)
    expect(putInBag(bag, 'stone', 25, 20)).toBe(20)
    expect(bagWeight(bag)).toBe(20)
    expect(putInBag(bag, 'frag', 1, 20)).toBe(0)
  })
})

describe('裁剪、劫掠与战斗', () => {
  it('R(t) 每 45 分钟减 1，最低 44', () => {
    const s = started()
    expect(rectRadius(s)).toBe(60)
    s.t = 45 * 60
    expect(rectRadius(s)).toBe(59)
    s.t = 100 * 60
    expect(rectRadius(s)).toBe(58)
    s.t = 720 * 60
    expect(rectRadius(s)).toBe(44)
  })

  it('劫掠强度 2×(1+t/30) 封顶 16，防御可由守夜与武器抵消', () => {
    const s = started()
    s.res.fuel = 100
    s.people.push({ id: 1, job: 'guard', hungerS: 0, injuryS: 0, sickS: 0 })
    s.people.push({ id: 2, job: 'guard', hungerS: 0, injuryS: 0, sickS: 0 })
    s.inventory.spear = 2
    expect(defense(s)).toBe(6)
    expect(2 * (1 + Math.floor(0 / 30))).toBe(2)
    s.t = 60 * 60
    expect(Math.min(CFG.raid.atkCap, 2 * (1 + Math.floor(s.t / 60 / 30)))).toBe(6)
    resolveRaid(s)
    expect(s.res.fuel).toBe(95)
  })

  it('战斗使用 max(1, 攻击-防御)，胜利给出核心与残片', () => {
    const s = started()
    s.flags.stake = true
    s.inventory.cleaver = 1
    expect(playerAttack(s)).toBe(8)
    startCombat(s, 'warden', { frag: 9, core: 1 })
    combatAction(s, 'stab')
    expect(s.combat.hp).toBe(14 - (8 - 1))
    combatAction(s, 'stab')
    expect(s.combat).toBe(null)
    expect(s.cores).toBe(1)
    expect(s.frags).toContain(9)
  })

  it('格挡减半，倒下后强制返程并丢失背包', () => {
    const s = started()
    s.hp = 2
    s.travel.bag.food = 10
    s.travel.x = 10
    startCombat(s, 'shade')
    combatAction(s, 'block')
    expect(s.hp).toBe(1)
    combatAction(s, 'stab')
    expect(s.travel.x).toBe(0)
    expect(s.travel.bag.food).toBe(0)
    expect(s.hp).toBe(hpMax(s))
    expect(s.combat).toBe(null)
  })

  it('护甲提升 HP 上限', () => {
    const s = started()
    expect(hpMax(s)).toBe(20)
    s.inventory.hideArmor = 1
    expect(hpMax(s)).toBe(25)
    s.inventory.ironArmor = 1
    expect(hpMax(s)).toBe(30)
  })
})

describe('出行与终局', () => {
  it('每步 20s 冷却，裁剪格不可进入', () => {
    const s = started()
    s.flags.stake = true
    s.res.food = 10
    expect(dispatch(s, 'move', 'E')).toBe(true)
    expect(s.travel.x).toBe(1)
    expect(s.cd.move).toBe(20)
    expect(dispatch(s, 'move', 'E')).toBe(false)
    s.cd.move = 0
    s.travel.x = 60
    expect(dispatch(s, 'move', 'E')).toBe(false)
  })

  it('首次抵达 POI 自动结算，残片与资源进入背包', () => {
    const s = started()
    s.flags.stake = true
    s.res.food = 20
    s.travel.x = 5
    s.travel.y = 2
    dispatch(s, 'move', 'E')
    expect(s.travel.visited).toContain('well')
    expect(s.frags).toContain(1)
    expect(s.log.slice(-3)).toContain('水记得圆。')
  })

  it('返程自动逐格回到方室并卸下背包', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 2
    s.travel.y = 0
    s.travel.bag.food = 5
    s.travel.bag.wood = 5
    s.res.food = 0
    dispatch(s, 'return')
    expect(s.travel.autoPath.length).toBe(2)
    run(s, 40)
    expect(s.travel.x).toBe(0)
    expect(s.res.wood).toBe(5)
    expect(s.travel.bag.wood).toBe(0)
  })

  it('门需要 8 残片与墙下材料，结局 C 需全 12 残片', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 40
    s.frags = Array.from({ length: 8 }, (_, i) => i + 1)
    expect(chooseEnding(s, 'A')).toBe(false)
    s.wallStock = { cores: 4, iron: 60, stone: 100 }
    expect(dispatch(s, 'gate')).toBe(true)
    expect(s.flags.gate).toBe(true)
    s.flags.beast = true
    s.combat = null
    expect(chooseEnding(s, 'C')).toBe(false)
    s.frags = Array.from({ length: 12 }, ( _, i) => i + 1)
    expect(chooseEnding(s, 'C')).toBe(true)
    expect(s.title).toBe('保存完成')
  })

  it('事件选项生效，乞者增加善意计数', () => {
    const s = started()
    s.res.food = 20
    s.event.current = { id: 'beggar', text: '一个乞者站在界桩外。' }
    dispatch(s, 'event', 0)
    expect(s.event.kindness).toBe(1)
    expect(s.event.current).toBe(null)
    expect(RES_KEYS.every((k) => s.res[k] >= 0)).toBe(true)
  })
})

describe('完善项：停驻、事件范围、灯耗与反馈', () => {
  it('停驻中止返程队列并停在当前格', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 2
    s.travel.y = 0
    s.travel.bag.food = 5
    dispatch(s, 'return')
    expect(s.travel.autoPath.length).toBe(2)
    dispatch(s, 'stop')
    expect(s.travel.autoPath.length).toBe(0)
    run(s, 40)
    expect(s.travel.x).toBe(2)
  })

  it('方所事件池在野外不判定，回到方室才恢复', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 10
    s.event.nextAtS = 0
    tick(s)
    expect(s.event.nextAtS).toBe(0)
    s.travel.x = 0
    tick(s)
    expect(s.event.nextAtS).toBeGreaterThan(0)
  })

  it('雨期间灯耗 ×1.5：40 秒消耗 1 柴，常态 60 秒', () => {
    const normal = started()
    run(normal, 40)
    expect(normal.chamber).toBe(10)
    const rainy = started()
    rainy.event.rainUntil = 300
    run(rainy, 40)
    expect(rainy.chamber).toBe(9)
  })

  it('灯熄时不能手动出行，但自动返程仍可继续', () => {
    const s = started()
    s.flags.stake = true
    s.chamber = 0
    s.res.food = 10
    expect(dispatch(s, 'move', 'E')).toBe(false)
    s.travel.x = 2
    s.travel.bag.food = 5
    dispatch(s, 'return')
    run(s, 20)
    expect(s.travel.x).toBe(1)
  })

  it('采集日志给出实际资源反馈', () => {
    const s = started()
    s.flags.visitor = true
    dispatch(s, 'gather')
    expect(s.log[s.log.length - 1]).toMatch(/柴薪\+\d/)
  })

  it('逐秒递减冷却，每满 5 秒才结算一次', () => {
    const s = started()
    s.cd.feed = 20
    advanceSecond(s)
    expect(s.t).toBe(1)
    expect(s.cd.feed).toBe(19)
    expect(s.acc.settle).toBe(1)
    for (let i = 0; i < 3; i++) advanceSecond(s)
    expect(s.cd.feed).toBe(16)
    expect(s.acc.settle).toBe(4)
    advanceSecond(s)
    expect(s.cd.feed).toBe(15)
    expect(s.lampBurnS).toBe(5)
    for (let i = 0; i < 55; i++) advanceSecond(s)
    expect(s.chamber).toBe(9)
  })

  it('一次 tick 等价于五次逐秒推进', () => {
    const a = started()
    const b = started()
    a.seed = b.seed = 12345
    tick(a)
    for (let i = 0; i < 5; i++) advanceSecond(b)
    expect(a.t).toBe(b.t)
    expect(a.chamber).toBe(b.chamber)
    expect(a.acc.settle).toBe(b.acc.settle)
    expect(a.cd).toEqual(b.cd)
  })

  it('返程倒计时按 20 秒一格推进', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 2
    s.travel.bag.food = 5
    dispatch(s, 'return')
    expect(s.travel.autoPath.length).toBe(2)
    for (let i = 0; i < 19; i++) advanceSecond(s)
    expect(s.travel.x).toBe(2)
    advanceSecond(s)
    expect(s.travel.x).toBe(1)
  })

  it('粮尽的自动返程每步扣 HP，背包干粮不再变成负数', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 2
    s.travel.bag.food = 0
    s.res.food = 0
    dispatch(s, 'return')
    expect(s.travel.autoPath.length).toBe(2)
    run(s, 20)
    expect(s.travel.x).toBe(1)
    // 第一步 halfFood 由 0 → 0.5，尚未跨过「每 2 方 1 份」的阈值，不扣 HP
    expect(s.hp).toBe(20)
    expect(s.travel.bag.food).toBeGreaterThanOrEqual(0)
    run(s, 20)
    // 回到方室即卸货补粮，最后一步不扣 HP
    expect(s.travel.x).toBe(0)
    expect(s.hp).toBe(20)
  })

  it('野外粮尽不会把玩家困在灰原：手动与自动都能继续走，按步扣 HP', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 3
    s.travel.bag.food = 0
    s.res.food = 0
    // 手动走一步：不再被「走不动了」拦住
    s.cd.move = 0
    expect(dispatch(s, 'move', 'W')).toBe(true)
    expect(s.travel.x).toBe(2)
    expect(s.hp).toBe(20)
    // 继续走，跨过 2 方阈值后开始扣 HP
    s.cd.move = 0
    expect(dispatch(s, 'move', 'W')).toBe(true)
    expect(s.hp).toBe(19)
  })

  it('雨切换时按比例换算 burnTicks，灯剩余时间不突刺', () => {
    const s = started()
    // 常态烧了 30/60 秒（半根柴）
    run(s, 30)
    expect(s.burnTicks).toBe(30)
    s.event.rainUntil = 300
    tick(s) // 雨开始，30 * 40/60 = 20
    expect(s.event.rainActive).toBe(true)
    expect(s.burnTicks).toBe(25) // 20 + 本 tick 的 5
    // 雨结束后换算回 60 秒制
    s.event.rainUntil = 0
    tick(s)
    expect(s.event.rainActive).toBe(false)
    expect(s.burnTicks).toBeGreaterThanOrEqual(0)
    expect(s.chamber).toBeGreaterThan(0)
  })

  it('结局 B 进入无尽模式：标题变更、R(t) 冻结、刻痕切换且不终止', () => {
    const s = started()
    s.flags.beast = true
    s.frags = Array.from({ length: 6 }, (_, i) => i + 1)
    s.t = 100 * 60
    expect(chooseEnding(s, 'B')).toBe(true)
    expect(s.ending).toBe(null)
    expect(s.endless).toBe(true)
    expect(s.title).toBe('灯还亮着')
    expect(s.flags.beast).toBe(false)
    expect(rectRadius(s)).toBe(44)
    expect(markLine(s)).toBe('灯还亮着。方还在。')
    advanceSecond(s)
    expect(s.t).toBeGreaterThan(100 * 60)
  })

  it('日志按时间正序追加，同一次结算的多行保持原序', () => {
    const s = started()
    s.flags.stake = true
    s.res.food = 20
    s.travel.x = 5
    s.travel.y = 2
    dispatch(s, 'move', 'E')
    // 残片文本 '井是方的。' 必须先于 '水记得圆。'
    const a = s.log.indexOf('井是方的。')
    const b = s.log.indexOf('水记得圆。')
    expect(a).toBeGreaterThanOrEqual(0)
    expect(b).toBeGreaterThan(a)
    expect(s.log[s.log.length - 1]).toBe('水记得圆。')
  })

  it('粮食重新充足后，饥饿居民能恢复工作', () => {
    const s = started()
    s.flags.visitor = true
    s.buildings.hut = 1
    s.res.food = 0
    s.people.push({ id: 1, job: 'fuel', hungerS: 0, injuryS: 0, sickS: 0 })
    run(s, 180) // 第一个进食刻：无粮，饥饿 +180
    expect(s.people[0].hungerS).toBe(180)
    expect(effectiveWorkers(s, 'fuel')).toBe(0)
    s.res.food = 10
    run(s, 180) // 第二个进食刻：足额进食，饥饿清零
    expect(s.people[0].hungerS).toBe(0)
    expect(effectiveWorkers(s, 'fuel')).toBe(1)
  })

  it('连续饥饿达到 10 分钟后离场，而不是永不触发', () => {
    const s = started()
    s.flags.visitor = true
    s.buildings.hut = 1
    s.res.food = 0
    s.people.push({ id: 1, job: 'idle', hungerS: 0, injuryS: 0, sickS: 0 })
    // 来访者每 5 分钟可能再送人来，故只断言「初始那位」被清走
    const firstId = s.people[0].id
    run(s, 900)
    expect(s.people.some((p) => p.id === firstId)).toBe(false)
  })

  it('灯耗速率单一来源：雨天与常态的阈值取自 CFG', () => {
    expect(CFG.lamp.burnTickDry).toBe(60)
    expect(CFG.lamp.burnTickRain).toBe(40)
    const s = started()
    s.event.rainUntil = 600
    run(s, 40)
    expect(s.chamber).toBe(9)
    expect(s.burnTicks).toBe(0)
  })

  it('新居民 id 不与已有居民重号（旧存档缺 nextResidentId 时也不重号）', () => {
    const s = started()
    s.flags.visitor = true
    s.buildings.hut = 3
    s.people.push({ id: 1, job: 'idle', hungerS: 0, injuryS: 0, sickS: 0 })
    s.nextResidentId = 1 // 模拟旧存档：计数器与现有 id 冲突
    dispatch(s, 'event', 0) // 迷途者收留 → 走 addResident
    const ids = s.people.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('石屋可建造并提升人口上限', () => {    const s = started()
    s.flags.visitor = true
    s.res.wood = 100
    s.res.stone = 100
    expect(dispatch(s, 'build', 'stonehouse')).toBe(true)
    expect(s.buildings.stonehouse).toBe(1)
    expect(housingCap(s)).toBe(6)
  })

  it('野外弃置背包资源以解除负重卡死', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 3
    s.travel.bag.wood = 5
    s.travel.bag.frag = 1
    expect(dispatch(s, 'drop', 'wood')).toBe(true)
    expect(s.travel.bag.wood).toBe(4)
    expect(dispatch(s, 'drop', 'frag')).toBe(true)
    expect(s.travel.bag.frag).toBe(0)
    // 方室内不允许弃置
    s.travel.x = 0
    expect(dispatch(s, 'drop', 'wood')).toBe(false)
  })

  it('战斗退走在快速旅行后仍朝方室方向退一步', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 10
    s.travel.bag.food = 5
    s.travel.lastDir = null
    startCombat(s, 'shade')
    expect(dispatch(s, 'combat', 'flee')).toBe(true)
    expect(s.travel.x).toBe(9)
    expect(s.combat).toBe(null)
  })

  it('快速旅行后 halfFood 与步数奇偶对齐', () => {
    const s = started()
    s.flags.stake = true
    s.res.food = 10
    s.travel.outposts.push({ x: 5, y: 0, rested: false })
    expect(dispatch(s, 'fast', 0)).toBe(true)
    expect(s.travel.x).toBe(5)
    expect(s.travel.steps).toBe(5)
    expect(s.travel.halfFood).toBe(0.5)
  })

  it('返程遇事件不吞步：事件阻塞时不消费路径点', () => {
    const s = started()
    s.flags.stake = true
    s.travel.x = 2
    s.travel.bag.food = 5
    dispatch(s, 'return')
    expect(s.travel.autoPath.length).toBe(2)
    // 模拟事件在返程途中出现
    s.event.current = { id: 'omen', text: '阴影在边缘排成一行。' }
    run(s, 20)
    expect(s.travel.x).toBe(2)
    expect(s.travel.autoPath.length).toBe(2)
    // 事件解决后继续返程
    dispatch(s, 'event', 0)
    run(s, 20)
    expect(s.travel.x).toBe(1)
  })

  it('旧存档缺少的新字段由默认值补齐', () => {
    const store = {}
    globalThis.localStorage = {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = v },
      removeItem: (k) => { delete store[k] }
    }
    store[SAVE_KEY] = JSON.stringify({ v: 1, t: 120, res: { fuel: 5 }, flags: { visitor: true } })
    const loaded = loadGame()
    expect(loaded.res.wood).toBe(0)
    expect(loaded.flags.stake).toBe(false)
    expect(loaded.event.kindness).toBe(0)
    expect(loaded.travel.bag.food).toBe(0)
    expect(loaded.wallStock.iron).toBe(0)
    expect(loaded.inventory.pack).toBe(0)
    expect(loaded.people).toEqual([])
    saveGame(loaded)
    expect(JSON.parse(store[SAVE_KEY]).t).toBe(120)
  })
})

describe('事件弹窗：关闭不结算', () => {
  it('dismissEvent 只收起事件，不改资源', () => {
    const s = createInitialState()
    s.started = true
    s.event.current = { id: 'beggar', text: '一个乞者站在界桩外。' }
    const before = JSON.stringify(s.res)
    expect(dispatch(s, 'dismissEvent')).toBe(true)
    expect(s.event.current).toBe(null)
    expect(JSON.stringify(s.res)).toBe(before)
  })

  it('没有事件时关闭返回 false', () => {
    const s = createInitialState()
    expect(dispatch(s, 'dismissEvent')).toBe(false)
  })
})
