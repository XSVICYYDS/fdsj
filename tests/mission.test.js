import { describe, it, expect } from 'vitest'
import { CFG } from '../src/game/config.js'
import {
  createInitialState, dispatch, tick, advanceSecond, startCombat, buildGate,
  finishMission, resolveRaid, hpMax, rectRadius,
  buildMission, missionUrl, missionProgressText, combatLevel, raidDifficulty,
  MISSION_STAGE, RAID_WAVES, FINALE_DISTANCE
} from '../src/game/index.js'

function started() {
  const s = createInitialState()
  s.started = true
  return s
}
/** 一个可以直接打拳/远行的中局：有界桩、在野外、背包里有粮 */
function inField() {
  const s = started()
  s.flags.visitor = true
  s.flags.stake = true
  s.travel.x = 5
  s.travel.y = 0
  s.travel.bag.food = 6
  s.travel.steps = 5
  s.res.food = 10
  return s
}

describe('任务参数：四个小游戏与四类节点的固定映射', () => {
  it('遭遇 → 阶段一，守夜 → 阶段二，远行 → 阶段三，门后 → 阶段四', () => {
    expect(MISSION_STAGE.combat).toBe(1)
    expect(MISSION_STAGE.raid).toBe(2)
    expect(MISSION_STAGE.expedition).toBe(3)
    expect(MISSION_STAGE.finale).toBe(4)
  })

  it('遭遇任务按敌人强度给出拳击等级，并写明目标', () => {
    const m = buildMission('combat', { key: 'warden' })
    expect(m.stage).toBe(1)
    expect(m.params.level).toBe(combatLevel('warden'))
    expect(m.params.level).toBe(6)
    expect(m.goal).toContain('巡方者')
  })

  it('守夜任务按来袭强度给出塔防难度，波数固定', () => {
    expect(raidDifficulty(2)).toBe('easy')
    expect(raidDifficulty(6)).toBe('normal')
    expect(raidDifficulty(12)).toBe('hard')
    const m = buildMission('raid', { atk: 12 })
    expect(m.stage).toBe(2)
    expect(m.params.waves).toBe(RAID_WAVES)
    expect(m.params.difficulty).toBe('hard')
  })

  it('门后任务沿用 500 格校准', () => {
    const m = buildMission('finale', {})
    expect(m.stage).toBe(4)
    expect(m.params.distance).toBe(FINALE_DISTANCE)
  })

  it('子游戏地址带 host=1 与阶段号，dev 与 dist 都能命中', () => {
    const url = missionUrl(buildMission('combat', { key: 'shade' }))
    expect(url).toContain('integration/stages/stage1/index.html')
    expect(url).toContain('host=1')
    expect(url).toContain('stage=1')
    expect(url).toContain('level=3')
  })

  it('进度文案：敌人剩余血量 / 波次 / 里程 / 星门', () => {
    const c = buildMission('combat', { key: 'shade' })
    expect(missionProgressText(c, { enemyHp: 4, enemyHpMax: 6 })).toMatchObject({ value: 4, max: 6 })
    const r = buildMission('raid', { atk: 3 })
    expect(missionProgressText(r, { waves: 2, lives: 9 }).text).toContain('2/3')
    const e = buildMission('expedition', { targets: 4 })
    expect(missionProgressText(e, { kills: 9 }).value).toBe(4)
    const f = buildMission('finale', {})
    expect(missionProgressText(f, { distance: 120 }).value).toBe(120)
  })
})

describe('任务期间主游戏时间冻结', () => {
  it('有小游戏在进行时，灯不烧、人不饿', () => {
    const s = started()
    s.mission = buildMission('raid', { atk: 3 })
    const chamber = s.chamber
    for (let i = 0; i < 120; i++) advanceSecond(s)
    expect(s.chamber).toBe(chamber)
    expect(s.t).toBe(0)
  })
})

describe('遭遇：拳击结果回写战斗', () => {
  it('打赢等于原战斗胜利，掉落残片与核心', () => {
    const s = inField()
    startCombat(s, 'warden', { frag: 3, core: 1 })
    expect(s.mission.kind).toBe('combat')
    const ok = finishMission(s, { win: true })
    expect(ok).toBe(true)
    expect(s.combat).toBe(null)
    expect(s.mission).toBe(null)
    expect(s.frags).toContain(3)
    expect(s.cores).toBe(1)
  })

  it('打输等于原战斗昏迷：背包清空、回到方室、灯膛变浅', () => {
    const s = inField()
    const chamber = s.chamber
    startCombat(s, 'shade')
    finishMission(s, { win: false })
    expect(s.travel.x).toBe(0)
    expect(s.travel.y).toBe(0)
    expect(s.travel.bag.food).toBe(0)
    expect(s.chamber).toBe(chamber - CFG.travel.faintChamberLoss)
  })

  it('放弃按原「退走」规则扣两份干粮，不昏迷', () => {
    const s = inField()
    startCombat(s, 'shade')
    const food = s.travel.bag.food
    const hp = s.hp
    finishMission(s, { forfeit: true })
    expect(s.travel.bag.food).toBe(food - CFG.travel.fleeFood)
    expect(s.hp).toBe(hp)
    expect(s.travel.x).toBe(5)
    expect(s.mission).toBe(null)
  })

  it('建门会拉起界兽的拳击任务', () => {
    const s = started()
    s.flags.stake = true
    s.frags = [1, 2, 3, 4, 5, 6, 7, 8]
    s.travel.x = CFG.wallDistance
    s.travel.y = 0
    s.wallStock = { cores: 4, iron: 60, stone: 100 }
    expect(buildGate(s)).toBe(true)
    expect(s.combat.key).toBe('beast')
    expect(s.mission.stage).toBe(1)
    expect(s.mission.params.level).toBe(10)
  })
})

describe('守夜：塔防漏怪比例决定损失，且不突破原曲线', () => {
  it('三波全守住，损失等于原「守住」比例', () => {
    const s = started()
    s.res.fuel = 100
    s.mission = buildMission('raid', { atk: 3 })
    finishMission(s, { waves: 3, totalWaves: 3, lives: 20 })
    expect(s.res.fuel).toBe(100 - Math.floor(100 * CFG.raid.winLossP))
  })

  it('一波没守住，损失逼近原「失守」比例但不超出', () => {
    const s = started()
    s.res.fuel = 100
    s.res.food = 100
    s.mission = buildMission('raid', { atk: 3 })
    finishMission(s, { waves: 0, totalWaves: 3, lives: 0 })
    expect(s.res.fuel).toBe(100 - Math.floor(100 * CFG.raid.loseP))
    expect(s.res.food).toBeLessThan(100)
  })

  it('漏一半时损失落在上下限之间', () => {
    const s = started()
    s.res.fuel = 100
    s.mission = buildMission('raid', { atk: 3 })
    finishMission(s, { waves: 1, totalWaves: 2, lives: 5 })
    const lost = 100 - s.res.fuel
    expect(lost).toBeGreaterThanOrEqual(Math.floor(100 * CFG.raid.winLossP))
    expect(lost).toBeLessThanOrEqual(Math.floor(100 * CFG.raid.loseP))
  })

  it('文字降级路径仍按原防御力判定', () => {
    const s = started()
    s.res.fuel = 100
    s.res.food = 100
    s.people.push({ id: 1, job: 'guard', hungerS: 0, injuryS: 0, sickS: 0 })
    resolveRaid(s)
    expect(s.stats.raids).toBe(1)
  })
})

describe('远行：坦克击毁数变成里程，里程换免费脚步', () => {
  it('击毁 3 辆靶车换 3 方里程', () => {
    const s = inField()
    s.flags.tank = true
    s.travel.x = 0
    s.travel.y = 0
    expect(dispatch(s, 'tank')).toBe(true)
    expect(s.mission.stage).toBe(3)
    finishMission(s, { kills: 3 })
    expect(s.travel.mileage).toBe(3)
    expect(s.mission).toBe(null)
  })

  it('有里程时前进不耗干粮', () => {
    const s = inField()
    s.travel.mileage = 2
    const food = s.travel.bag.food
    s.cd.move = 0
    expect(dispatch(s, 'move', 'E')).toBe(true)
    expect(s.travel.mileage).toBe(1)
    expect(s.travel.bag.food).toBe(food)
    expect(s.travel.x).toBe(6)
  })

  it('没有履带车时不能远行', () => {
    const s = inField()
    s.flags.tank = false
    expect(dispatch(s, 'tank')).toBe(false)
    expect(s.mission).toBe(null)
  })

  it('履带车只能造一辆', () => {
    const s = started()
    s.flags.workshop = true
    s.res.iron = 200
    s.res.wood = 200
    s.cd.craft = 0
    expect(dispatch(s, 'craft', 'tank')).toBe(true)
    expect(s.flags.tank).toBe(true)
    s.cd.craft = 0
    expect(dispatch(s, 'craft', 'tank')).toBe(false)
  })
})

describe('门后：星门开启才允许跨过门槛', () => {
  it('走够 500 格点亮星门', () => {
    const s = started()
    s.flags.beast = true
    expect(dispatch(s, 'finale')).toBe(true)
    expect(s.mission.stage).toBe(4)
    finishMission(s, { distance: FINALE_DISTANCE })
    expect(s.flags.starGate).toBe(true)
  })

  it('没走够不算开启', () => {
    const s = started()
    s.flags.beast = true
    dispatch(s, 'finale')
    finishMission(s, { distance: 120 })
    expect(s.flags.starGate).toBe(false)
  })

  it('星门未开时结局 A 不可选，B/C 不受影响', () => {
    const s = started()
    s.flags.beast = true
    expect(dispatch(s, 'ending', 'A')).toBe(false)
    expect(dispatch(s, 'ending', 'B')).toBe(true)
  })
})
