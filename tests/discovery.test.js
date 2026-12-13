import { describe, it, expect } from 'vitest'
import { CFG } from '../src/game/config.js'
import {
  createInitialState, dispatch, finishMission, buildMission,
  missionProgressText, missionOutcomeText, MISSION_STAGE
} from '../src/game/index.js'

function field() {
  const s = createInitialState()
  s.started = true
  s.flags.visitor = true
  s.flags.stake = true
  s.travel.bag.food = 20
  s.cd.move = 0
  return s
}

/** 把玩家放到 POI 相邻格，走一步触发 resolvePOI */
function walkTo(s, x, y, dir) {
  const delta = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] }[dir]
  s.travel.x = x - delta[0]
  s.travel.y = y - delta[1]
  s.cd.move = 0
  return dispatch(s, 'move', dir)
}

describe('彩色像素包', () => {
  it('初始没有像素，集满数量来自配置', () => {
    const s = createInitialState()
    expect(s.pixels).toEqual([])
    expect(s.flags.pixelColor).toBe(false)
    expect(CFG.discovery.pixelTotal).toBe(3)
  })

  it('走上一个像素包节点即收集一块，并写入观察句', () => {
    const s = field()
    expect(walkTo(s, 11, 11, 'E')).toBe(true)
    expect(s.pixels).toContain('pixel1')
    expect(s.flags.pixelColor).toBe(false)
    expect(s.log.some((l) => l.includes('颜色'))).toBe(true)
  })

  it('同一像素包不会重复计数', () => {
    const s = field()
    walkTo(s, 11, 11, 'E')
    s.pixels = ['pixel1'] // 再次经过时 visited 已记录，正常路径不会重复；这里直接验证幂等
    s.travel.visited = []
    walkTo(s, 11, 11, 'E')
    expect(s.pixels.filter((x) => x === 'pixel1')).toHaveLength(1)
  })

  it('集满三块后 pixelColor 置位，触发全局彩色', () => {
    const s = field()
    walkTo(s, 11, 11, 'E')    // pixel1
    walkTo(s, -12, -11, 'E')  // pixel2
    expect(s.flags.pixelColor).toBe(false)
    walkTo(s, 3, -19, 'E')    // pixel3
    expect(s.pixels).toHaveLength(3)
    expect(s.flags.pixelColor).toBe(true)
    expect(s.log).toContain('世界有了颜色。')
  })
})

describe('外星飞船与 3D 星球', () => {
  it('走上飞船节点展开剧情并置 alienShip', () => {
    const s = field()
    expect(walkTo(s, CFG.discovery.shipX, CFG.discovery.shipY, 'E')).toBe(true)
    expect(s.flags.alienShip).toBe(true)
    expect(s.log.some((l) => l.includes('船'))).toBe(true)
    expect(s.flags.planet3d).toBe(false)
  })

  it('未发现飞船时不能进入星球任务', () => {
    const s = field()
    expect(dispatch(s, 'planet')).toBe(false)
    expect(s.mission).toBe(null)
  })

  it('发现飞船后可进入 3D 星球任务，参数复用 stage4', () => {
    const s = field()
    s.flags.alienShip = true
    expect(dispatch(s, 'planet')).toBe(true)
    expect(s.mission.kind).toBe('planet')
    expect(MISSION_STAGE.planet).toBe(4)
    expect(s.mission.params.distance).toBe(CFG.discovery.planetDistance)
    expect(buildMission('planet', {}).title).toBe('星球逃离')
  })

  it('星球任务进度与结算文案正确', () => {
    const m = buildMission('planet', { distance: 60 })
    expect(missionProgressText(m, { distance: 25 }).text).toBe('25/60')
    expect(missionOutcomeText(m, { distance: 60 })).toContain('星球边缘')
    expect(missionOutcomeText(m, { distance: 10 })).toContain('还很远')
  })

  it('走到边缘后 planet3d 置位，回写只涉及视觉 flag', () => {
    const s = field()
    s.flags.alienShip = true
    dispatch(s, 'planet')
    const before = JSON.stringify(s.res)
    expect(finishMission(s, { distance: CFG.discovery.planetDistance })).toBe(true)
    expect(s.flags.planet3d).toBe(true)
    expect(s.mission).toBe(null)
    expect(JSON.stringify(s.res)).toBe(before)
  })

  it('中途放弃不改变资源与 planet3d', () => {
    const s = field()
    s.flags.alienShip = true
    dispatch(s, 'planet')
    const before = JSON.stringify(s.res)
    expect(finishMission(s, { distance: 12, forfeit: true })).toBe(true)
    expect(s.flags.planet3d).toBe(false)
    expect(JSON.stringify(s.res)).toBe(before)
  })
})
