import { describe, it, expect, beforeEach } from 'vitest'
import { CALENDAR, CFG } from '../src/game/config.js'
import {
  createInitialState, advanceSecond, advanceRealSecond, setSpeed,
  dayOf, secondOfDay, watchOf, clockOf, progressPct, daysLeft, remainRealText, dayInfo, isDaylight,
  loadGame, saveGame, SAVE_KEY
} from '../src/game/index.js'

function started() {
  const s = createInitialState()
  s.started = true
  return s
}

describe('日历基准：24 分钟/天 × 360 天 = 144 小时', () => {
  it('常量换算自洽', () => {
    expect(CALENDAR.daySeconds).toBe(1440)
    expect(CALENDAR.totalDays).toBe(360)
    expect(CALENDAR.totalSeconds).toBe(518400)
    expect(CALENDAR.totalSeconds / 3600).toBe(144)
    expect(CALENDAR.hoursTotal1x).toBe(144)
    expect(CALENDAR.hoursTotal2x).toBe(72)
  })

  it('第 1 秒是第 1 天 06:00（天亮），第 1440 秒进入第 2 天', () => {
    expect(dayOf(0)).toBe(1)
    expect(clockOf(0)).toBe('06:00')
    expect(dayOf(1439)).toBe(1)
    expect(dayOf(1440)).toBe(2)
    expect(secondOfDay(1440)).toBe(0)
  })

  it('360 天封顶，不会显示第 361 天', () => {
    expect(dayOf(CALENDAR.totalSeconds)).toBe(360)
    expect(dayOf(CALENDAR.totalSeconds + 10000)).toBe(360)
    expect(daysLeft(CALENDAR.totalSeconds)).toBe(0)
  })

  it('时段按 360 秒（6 游戏小时）四等分轮转', () => {
    expect(watchOf(0)).toBe('清晨')
    expect(watchOf(360)).toBe('正午')
    expect(watchOf(720)).toBe('黄昏')
    expect(watchOf(1080)).toBe('深夜')
  })

  it('时钟与全程进度：06:00 起算，每游戏秒 = 游戏内 1 分钟', () => {
    expect(clockOf(7 * 60 + 32)).toBe('13:32')
    expect(progressPct(0)).toBe(0)
    expect(progressPct(CALENDAR.totalSeconds / 2)).toBe(50)
    expect(progressPct(CALENDAR.totalSeconds)).toBe(100)
  })

  it('剩余时长按倍速折算：1× 144 小时，2× 72 小时', () => {
    expect(remainRealText(0, 1)).toBe('144时00分')
    expect(remainRealText(0, 2)).toBe('72时00分')
  })

  it('dayInfo 一次性给出全部字段', () => {
    const info = dayInfo(1440, 2)
    expect(info.day).toBe(2)
    expect(info.totalDays).toBe(360)
    expect(info.clock).toBe('06:00')
    expect(info.watch).toBe('清晨')
    expect(info.pct).toBe(0)
    expect(info.daylight).toBe(true)
  })

  it('昼夜对半：前 12 分钟白天，后 12 分钟黑夜', () => {
    const half = CALENDAR.daySeconds / 2
    expect(isDaylight(0)).toBe(true)
    expect(isDaylight(half - 1)).toBe(true)
    expect(isDaylight(half)).toBe(false)      // 12:00 起入夜
    expect(isDaylight(half + 1)).toBe(false)
    expect(isDaylight(CALENDAR.daySeconds - 1)).toBe(false)
    expect(isDaylight(CALENDAR.daySeconds)).toBe(true) // 次日零点回白天
  })
})

describe('倍速推进：只加速时间，不改数值规则', () => {
  it('默认 1 倍速，现实一秒推进一个游戏秒', () => {
    const s = started()
    expect(s.speed).toBe(1)
    advanceRealSecond(s)
    expect(s.t).toBe(1)
  })

  it('2 倍速现实一秒推进两个游戏秒', () => {
    const s = started()
    s.speed = 2
    advanceRealSecond(s)
    expect(s.t).toBe(2)
  })

  it('倍速按比例触发结算：2× 走 5 现实秒 = 10 游戏秒', () => {
    const s = started()
    s.speed = 2
    for (let i = 0; i < 5; i++) advanceRealSecond(s)
    expect(s.t).toBe(10)
    // 每 5 游戏秒一次 settle，累计余数应与逐秒推进一致
    const plain = started()
    for (let i = 0; i < 10; i++) advanceSecond(plain)
    expect(s.acc.settle).toBe(plain.acc.settle)
    expect(s.res.fuel).toBe(plain.res.fuel)
  })

  it('小游戏进行中倍速同样冻结时间', () => {
    const s = started()
    s.speed = 2
    s.mission = { kind: 'combat', stage: 1 }
    advanceRealSecond(s)
    expect(s.t).toBe(0)
  })

  it('setSpeed 只接受 1 / 2，相同值不重复设置', () => {
    const s = started()
    expect(setSpeed(s, 2)).toBe(true)
    expect(s.speed).toBe(2)
    expect(setSpeed(s, 2)).toBe(false)
    expect(setSpeed(s, 3)).toBe(false)
    expect(s.speed).toBe(2)
  })
})

describe('倍速存档：持久化与旧档迁移', () => {
  let store
  beforeEach(() => {
    store = {}
    globalThis.localStorage = {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = v },
      removeItem: (k) => { delete store[k] }
    }
  })

  it('倍速写入存档后可读回', () => {
    const s = started()
    setSpeed(s, 2)
    saveGame(s)
    expect(loadGame().speed).toBe(2)
  })

  it('旧档缺少 speed 字段时回落到 1', () => {
    const s = started()
    saveGame(s)
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY))
    delete raw.speed
    localStorage.setItem(SAVE_KEY, JSON.stringify(raw))
    expect(loadGame().speed).toBe(1)
  })

  it('非法倍速值回落到 1', () => {
    const s = started()
    saveGame(s)
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY))
    raw.speed = 99
    localStorage.setItem(SAVE_KEY, JSON.stringify(raw))
    expect(loadGame().speed).toBe(1)
  })
})
