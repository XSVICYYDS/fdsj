import { describe, it, expect } from 'vitest'
import { CFG } from '../src/game/config.js'
import { EVENTS } from '../src/game/content.js'
import {
  createInitialState, tick, dispatch, triggerEvent, effectiveWorkers,
  normalizeSave, toggleAutoAction, setAutoFeedThreshold
} from '../src/game/index.js'

function started() {
  const s = createInitialState()
  s.started = true
  return s
}

describe('分级事件触发（4/6/12 游戏小时）', () => {
  it('三个档位的间隔常量正确：240/360/720 游戏秒', () => {
    expect(CFG.event.small).toBe(240)
    expect(CFG.event.medium).toBe(360)
    expect(CFG.event.large).toBe(720)
  })

  it('每个事件都标注了规模且取值合法', () => {
    for (const e of EVENTS) expect(['small', 'medium', 'large']).toContain(e.size)
  })

  it('按规模抽取事件时只返回对应档位', () => {
    const s = started()
    for (const size of ['small', 'medium', 'large']) {
      const pool = EVENTS.filter(e => e.size === size && e.w > 0 && !e.hidden)
      if (!pool.length) continue
      s.event.current = null
      triggerEvent(s, size)
      if (s.event.current) {
        const ev = EVENTS.find(e => e.id === s.event.current.id)
        expect(ev.size).toBe(size)
      }
    }
  })

  it('小型到点推进计时器，且早期不误触中/大型', () => {
    const s = started()
    s.event.nextAtS = 0
    s.event.nextMediumAtS = 10 * 60
    s.event.nextLargeAtS = 20 * 60
    tick(s)
    expect(s.event.nextAtS).toBeGreaterThan(0)
    expect(s.event.nextMediumAtS).toBe(10 * 60)
    expect(s.event.nextLargeAtS).toBe(20 * 60)
  })
})

describe('自动化循环与自动添柴', () => {
  it('勾选拾掇+倾听后自动循环，冷却归零即再次点击', () => {
    const s = started()
    s.auto.enabled = true
    s.auto.actions = { scavenge: true, listen: true, gather: false, feed: false }
    for (let i = 0; i < 120; i++) tick(s) // 600 秒
    const text = s.log.join('|')
    expect(text).toContain('拾掇了方室')
    expect(/墙的另一面|灰落在窗台|你数了数地砖|远处有东西|灯焰晃了晃|你想起一个词|风从四个方向|有人在很远/.test(text)).toBe(true)
  })

  it('有守夜人且灯膛低于阈值时自动添柴', () => {
    const s = started()
    s.people.push({ id: 1, job: 'guard', hungerS: 0, injuryS: 0, sickS: 0 })
    s.chamber = 2
    s.res.fuel = 20
    s.cd.feed = 0
    s.auto.enabled = true
    s.auto.actions = { scavenge: false, listen: false, gather: false, feed: true }
    s.auto.feedThreshold = 3
    tick(s)
    expect(effectiveWorkers(s, 'guard')).toBe(1)
    expect(s.chamber).toBeGreaterThan(2)
    expect(s.res.fuel).toBeLessThan(20)
  })

  it('无守夜人不自动添柴', () => {
    const s = started()
    s.chamber = 2
    s.res.fuel = 20
    s.cd.feed = 0
    s.auto.enabled = true
    s.auto.actions = { scavenge: false, listen: false, gather: false, feed: true }
    tick(s)
    expect(s.chamber).toBe(2)
    expect(s.res.fuel).toBe(20)
  })

  it('关闭全局开关后循环停止', () => {
    const s = started()
    s.auto.enabled = false
    s.auto.actions = { scavenge: true, listen: true, gather: false, feed: false }
    for (let i = 0; i < 40; i++) tick(s)
    const text = s.log.join('|')
    expect(text).not.toContain('拾掇了方室')
  })

  it('循环动作勾选与添柴阈值可切换', () => {
    const s = started()
    expect(toggleAutoAction(s, 'gather')).toBe(true)
    expect(s.auto.actions.gather).toBe(true)
    expect(toggleAutoAction(s, 'gather')).toBe(false)
    expect(setAutoFeedThreshold(s, 5)).toBe(true)
    expect(s.auto.feedThreshold).toBe(5)
  })
})

describe('自动存档间隔', () => {
  it('每 4 游戏小时存档一次（240 游戏秒）', () => {
    expect(CFG.save.intervalS).toBe(240)
  })
})

describe('新字段存档归一化', () => {
  it('旧档导入后补全分级计时器与自动循环配置', () => {
    const old = createInitialState()
    delete old.event.nextMediumAtS
    delete old.event.nextLargeAtS
    delete old.auto.actions
    delete old.auto.feedThreshold
    const loaded = normalizeSave(old)
    expect(Number.isFinite(loaded.event.nextMediumAtS)).toBe(true)
    expect(Number.isFinite(loaded.event.nextLargeAtS)).toBe(true)
    expect(loaded.auto.actions).toBeTruthy()
    expect(loaded.auto.actions.scavenge).toBe(true)
    expect(Number.isFinite(loaded.auto.feedThreshold)).toBe(true)
  })
})
