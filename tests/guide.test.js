import { describe, it, expect } from 'vitest'
import { createInitialState, rectRadius, travelTo, dist } from '../src/game/index.js'
import { CFG } from '../src/game/config.js'
import { guidePlan, guidePlaces, nextHint, endingInfo, guideSummary } from '../src/game/guide.js'

function seeded(extra = {}) {
  const s = createInitialState()
  s.started = true
  s.flags = { ...s.flags, ...(extra.flags || {}) }
  s.frags = extra.frags || []
  s.res = { ...s.res, ...(extra.res || {}) }
  s.wallStock = { ...s.wallStock, ...(extra.wallStock || {}) }
  s.travel = { ...s.travel, ...(extra.travel || {}) }
  const { flags, frags, res, wallStock, travel, ...rest } = extra
  return Object.assign(s, rest)
}

describe('通关指引：主线清单', () => {
  it('新档十步全未完成，摘要为 0/10', () => {
    const s = seeded()
    const plan = guidePlan(s)
    expect(plan).toHaveLength(10)
    expect(plan.every((x) => !x.done)).toBe(true)
    expect(guideSummary(s)).toContain('0/10')
  })

  it('步骤完成度读取既有状态字段', () => {
    const s = seeded({
      flags: { visitor: true, stake: true },
      people: [{ id: 1, job: 'fuel' }],
      frags: [1, 2, 3, 4, 5, 6, 7, 8],
      wallStock: { cores: 4, iron: 60, stone: 100 }
    })
    const done = guidePlan(s).filter((x) => x.done).map((x) => x.id)
    expect(done).toContain('visitor')
    expect(done).toContain('stake')
    expect(done).toContain('frag')
    expect(done).toContain('core')
    expect(done).toContain('iron')
    expect(done).toContain('stone')
    expect(guideSummary(s)).toContain('7/10')
  })

  it('进度条不超过上限', () => {
    const s = seeded({ frags: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] })
    const frag = guidePlan(s).find((x) => x.id === 'frag')
    expect(frag.progress.cur).toBe(CFG.gate.fragRequired)
    expect(frag.progress.max).toBe(CFG.gate.fragRequired)
  })
})

describe('通关指引：下一步建议', () => {
  it('未开局先点灯', () => {
    expect(nextHint(createInitialState())).toContain('添柴')
  })

  it('灯灭优先提示，且早于访客/界桩', () => {
    const s = seeded({})
    s.chamber = 0
    expect(nextHint(s)).toContain('灯已经熄了')
  })

  it('访客前提示守灯，访客后提示建屋/界桩', () => {
    const s = seeded({})
    expect(nextHint(s)).toContain('等墙外的人来')
    s.flags.visitor = true
    expect(nextHint(s)).toContain('棚屋')
    s.buildings.hut = 1
    expect(nextHint(s)).toContain('还缺方木')
    s.res.wood = 25
    s.res.stone = 15
    expect(nextHint(s)).toContain('界桩')
  })

  it('U1-b：界桩提示与建造层同源，材料不足或未建工坊时不说「材料够了」', () => {
    const s = seeded({ flags: { visitor: true } })
    s.buildings.hut = 1
    s.res.wood = 25
    s.res.stone = 0
    expect(nextHint(s)).toContain('还缺方石10')
    expect(nextHint(s)).not.toContain('材料够了')
    s.res.stone = 15
    expect(nextHint(s)).toContain('先建「工坊」')
    expect(nextHint(s)).not.toContain('材料够了')
    s.flags.workshop = true
    expect(nextHint(s)).toContain('材料够了')
  })

  it('残片、核心、铁料、方石、界墙依次推进', () => {
    const s = seeded({ flags: { stake: true, visitor: true } })
    expect(nextHint(s)).toContain('残片')
    s.frags = [1, 2, 3, 4, 5, 6, 7, 8]
    expect(nextHint(s)).toContain('核心')
    s.wallStock.cores = 4
    expect(nextHint(s)).toContain('铁料')
    s.wallStock.iron = 60
    expect(nextHint(s)).toContain('方石')
    s.wallStock.stone = 100
    expect(nextHint(s)).toContain('界墙')
    s.travel.x = CFG.wallDistance
    expect(nextHint(s)).toContain('建门')
  })

  it('战斗与结局阶段给出对应提示', () => {
    const s = seeded({ flags: { stake: true, gate: true } })
    expect(nextHint(s)).toContain('界兽')
    s.flags.beast = true
    expect(nextHint(s)).toContain('门槛')
    s.ending = 'A'
    expect(nextHint(s)).toContain('结局')
  })

  it('建议绝不改变状态', () => {
    const s = seeded({ flags: { stake: true } })
    const before = JSON.stringify(s)
    nextHint(s)
    guidePlan(s)
    guidePlaces(s)
    endingInfo(s)
    expect(JSON.stringify(s)).toBe(before)
  })
})

describe('通关指引：地点图鉴与结局', () => {
  it('地点按用途分类并标注获取状态', () => {
    const s = seeded({ frags: [1], pixels: ['a', 'b', 'c'], flags: { planet3d: true } })
    const places = guidePlaces(s)
    expect(places.length).toBeGreaterThan(15)
    expect(places.find((p) => p.id === 'well').kind).toBe('残片')
    expect(places.find((p) => p.id === 'well').obtained).toBe(true)
    expect(places.find((p) => p.id === 'coreE').kind).toBe('核心')
    expect(places.find((p) => p.id === 'alienShip').kind).toBe('剧情')
    expect(places.find((p) => p.id === 'alienShip').obtained).toBe(true)
    expect(places.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
  })

  it('物资地点详情用中文资源名，距离 dist 可用（防 P0 回归）', () => {
    const s = seeded()
    const places = guidePlaces(s)
    const rustwell = places.find((p) => p.id === 'rustwell')
    expect(rustwell.detail).toContain('铁料')
    expect(rustwell.detail).not.toContain('iron')
    expect(rustwell.detail).toContain('×10')
    expect(rustwell.distance).toBe(dist(rustwell.x, rustwell.y))
    // 地点详情整体不出现英文资源 key
    const allDetail = places.map((p) => p.detail).join('、')
    for (const key of ['iron', 'wood', 'food', 'fiber', 'stone', 'raw']) {
      expect(allDetail).not.toContain(key)
    }
  })

  it('结局条件与引擎判定一致', () => {
    const s = seeded()
    let ends = endingInfo(s)
    expect(ends.map((x) => x.key)).toEqual(['A', 'B', 'C'])
    expect(ends.every((x) => !x.ok)).toBe(true)
    s.flags.beast = true
    s.flags.starGate = true
    s.frags = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    ends = endingInfo(s)
    expect(ends.every((x) => x.ok)).toBe(true)
  })
})

describe('一键前往：复用原寻路规则', () => {
  it('生成曼哈顿路径且不改任何资源', () => {
    const s = seeded({ flags: { stake: true } })
    const before = JSON.stringify(s.res)
    expect(travelTo(s, 3, 2)).toBe(true)
    expect(s.travel.autoPath).toEqual(['E', 'E', 'E', 'S', 'S'])
    expect(JSON.stringify(s.res)).toBe(before)
  })

  it('已到达、超半径、非法坐标均拒绝', () => {
    const s = seeded({ flags: { stake: true } })
    expect(travelTo(s, 0, 0)).toBe(false)
    expect(travelTo(s, 999, 0)).toBe(false)
    expect(travelTo(s, NaN, 2)).toBe(false)
    expect(s.travel.autoPath).toEqual([])
  })

  it('未解锁/战斗中/事件中不写入路径', () => {
    const s = seeded()
    expect(travelTo(s, 3, 2)).toBe(false)
    s.flags.stake = true
    s.combat = { hp: 6 }
    expect(travelTo(s, 3, 2)).toBe(false)
    s.combat = null
    s.event.current = { id: 'beggar' }
    expect(travelTo(s, 3, 2)).toBe(false)
    expect(s.travel.autoPath).toEqual([])
  })

  it('重复前往会覆盖旧路径；目标仍在裁剪半径内', () => {
    const s = seeded({ flags: { stake: true } })
    travelTo(s, 28, 0)
    expect(s.travel.autoPath).toHaveLength(28)
    expect(rectRadius(s)).toBeGreaterThanOrEqual(28)
    travelTo(s, 4, 0)
    expect(s.travel.autoPath).toHaveLength(4)
  })
})

describe('guideSummary 复用外部 plan', () => {
  it('传入 plan 与内部计算结果一致', () => {
    const s = seeded({ flags: { stake: true, visitor: true } })
    const plan = guidePlan(s)
    expect(guideSummary(s, plan)).toBe(guideSummary(s))
  })
})
