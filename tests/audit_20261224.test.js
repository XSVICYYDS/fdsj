import { describe, it, expect } from 'vitest'
import {
  createInitialState, dispatch, move, startCombat, combatAction, advanceSecond,
  triggerEvent, dismissEvent, eventOption, buildMission, normalizeSave, guidePlaces,
  playerAttack, hpMax
} from '../src/game/index.js'
import { guidePlaces } from '../src/game/guide.js'
import { CFG } from '../src/game/config.js'
import { POIS } from '../src/game/content.js'

function started() {
  const s = createInitialState()
  s.started = true
  s.flags.visitor = true
  s.flags.stake = true
  s.chamber = 10
  return s
}

describe('2026-12-24 深度体检修复', () => {
  it('P0-1 缩圈后身处半径之外仍能朝中心走回方室', () => {
    const s = started()
    const old = { ...CFG.travel }
    CFG.travel.encounterP = 0
    CFG.travel.lootP = 0
    CFG.travel.hintP = 0
    s.t = 765 * 60 // 收缩到底：R = 44
    s.travel.x = 0
    s.travel.y = 55
    s.travel.bag.food = 100
    // 预先标记途经的核心方为已访问，避免测试路径被 POI 战斗打断
    s.travel.visited = POIS.filter((p) => p.x === 0 && p.y === 28).map((p) => p.id)
    // 继续向外仍被裁剪挡住
    expect(move(s, 'S')).toBe(false)
    // 朝中心的方向必须放行
    s.cd.move = 0
    expect(move(s, 'N')).toBe(true)
    expect(s.travel.y).toBe(54)
    // 返程路径全程可走，最终回到方室
    s.travel.x = 0
    s.travel.y = 55
    s.cd.move = 0
    expect(dispatch(s, 'return')).toBe(true)
    expect(s.travel.autoPath.length).toBe(55)
    let guard = 0
    while ((s.travel.x !== 0 || s.travel.y !== 0) && guard++ < 200) {
      s.cd.move = 0
      move(s, 'N')
    }
    expect(s.travel.x).toBe(0)
    expect(s.travel.y).toBe(0)
    Object.assign(CFG.travel, old)
  })

  it('P0-1 一键前往的路径不会越出裁剪半径', () => {
    const s = started()
    const old = { ...CFG.travel }
    CFG.travel.encounterP = 0
    CFG.travel.lootP = 0
    CFG.travel.hintP = 0
    s.t = 765 * 60
    s.travel.x = 5
    s.travel.y = 50
    s.travel.bag.food = 200
    expect(dispatch(s, 'goto', { x: 10, y: 10 })).toBe(true)
    let guard = 0
    while (s.travel.autoPath.length && guard++ < 300) {
      s.cd.move = 0
      const dir = s.travel.autoPath[0]
      expect(move(s, dir)).toBe(true)
      s.travel.autoPath.shift()
    }
    expect(s.travel.x).toBe(10)
    expect(s.travel.y).toBe(10)
    Object.assign(CFG.travel, old)
  })

  it('P0-2 战斗任务携带主游戏的攻击、生命、护甲与汤药', () => {
    const s = started()
    s.inventory.ironSpear = 1
    s.inventory.hideArmor = 1
    s.inventory.potion = 2
    startCombat(s, 'shade')
    expect(playerAttack(s)).toBe(5)
    expect(hpMax(s)).toBe(25)
    expect(s.mission.params.atk).toBe(5)
    expect(s.mission.params.hp).toBe(25)
    expect(s.mission.params.armor).toBe(5)
    expect(s.mission.params.potions).toBe(2)
    const raid = buildMission('raid', { atk: 5, guards: 4, def: 9 })
    expect(raid.params.guards).toBe(4)
    expect(raid.params.def).toBe(9)
  })

  it('P1-1 文字战斗退走后清掉 mission，主循环不再冻结', () => {
    const s = started()
    s.travel.x = 5
    s.travel.y = 0
    s.travel.bag.food = 3
    startCombat(s, 'shade')
    expect(s.mission).toBeTruthy()
    expect(combatAction(s, 'flee')).toBe(true)
    expect(s.combat).toBe(null)
    expect(s.mission).toBe(null)
    const t0 = s.t
    advanceSecond(s)
    expect(s.t).toBe(t0 + 1)
  })

  it('P1-2 关闭一次性事件不写 done，做出选择才记为已完成', () => {
    const s = started()
    s.event.current = { id: 'wick', text: '灰里埋着一截旧灯芯。' }
    dismissEvent(s)
    expect(s.event.done.wick).not.toBe(true)
    s.event.current = { id: 'wick', text: '灰里埋着一截旧灯芯。' }
    eventOption(s, 0)
    expect(s.event.done.wick).toBe(true)
    // triggerEvent 弹出时不再提前写 done
    const s2 = started()
    s2.t = 20000
    for (let i = 0; i < 20; i++) {
      s2.event.current = null
      triggerEvent(s2, 'medium')
    }
    expect(Object.keys(s2.event.done).length).toBe(0)
  })

  it('P1-3 野外事件概率改读 CFG.travel 配置', () => {
    const s = started()
    const old = { ...CFG.travel }
    try {
      CFG.travel.lootP = 1
      CFG.travel.encounterP = 0
      CFG.travel.hintP = 0
      CFG.travel.safeRadius = 0
      s.travel.x = 5
      s.travel.y = 0
      s.cd.move = 0
      expect(move(s, 'E')).toBe(true)
      const last = s.log[s.log.length - 1]
      expect(/你捡到|背不动了/.test(last)).toBe(true)
    } finally {
      Object.assign(CFG.travel, old)
    }
  })

  it('P2-2 导入畸形存档时清洗数组、数值、任务与战斗字段', () => {
    const out = normalizeSave({
      v: 1,
      res: { fuel: -3, stone: 'x' },
      t: -50,
      travel: { autoPath: 'bad', outposts: 'x', visited: 3, bag: { fuel: -5 } },
      mission: { kind: 'evil' },
      combat: { key: 'dragon' },
      people: [null, { id: 'x' }, { id: 2, job: 'guard' }],
      inventory: { potion: -9 }
    })
    expect(out.res.fuel).toBe(0)
    expect(out.res.stone).toBe(0)
    expect(out.t).toBe(0)
    expect(out.travel.autoPath).toEqual([])
    expect(out.travel.outposts).toEqual([])
    expect(out.travel.visited).toEqual([])
    expect(out.travel.bag.fuel).toBe(0)
    expect(out.mission).toBe(null)
    expect(out.combat).toBe(null)
    expect(out.people.length).toBe(1)
    expect(out.people[0].job).toBe('guard')
    expect(out.inventory.potion).toBe(0)
    // 合法任务保留
    const ok = normalizeSave({ v: 1, mission: { kind: 'combat', stage: 1, params: {} } })
    expect(ok.mission.kind).toBe('combat')
  })

  it('P1-3 地点图鉴的像素包按单块判定', () => {
    const s = started()
    const pixelPois = POIS.filter((p) => p.pixel)
    expect(pixelPois.length).toBeGreaterThan(1)
    s.pixels = [pixelPois[0].id]
    const list = guidePlaces(s)
    const got = list.find((p) => p.id === pixelPois[0].id)
    const notGot = list.find((p) => p.id === pixelPois[1].id)
    expect(got.obtained).toBe(true)
    expect(notGot.obtained).toBe(false)
  })
})
