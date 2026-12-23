import { describe, it, expect } from 'vitest'
import { createInitialState, advanceSecond, workerOutput, effectiveWorkers } from '../src/game/index.js'

function base() {
  const s = createInitialState()
  s.started = true
  s.flags.visitor = true
  s.buildings.hut = 1
  s.chamber = 10
  s.res.fuel = 20
  s.raid.nextAtS = 1e9 // 关闭劫掠干扰，只验证岗位产出
  return s
}
function run(s, seconds) {
  for (let i = 0; i < seconds; i++) advanceSecond(s)
}

describe('饥饿半速产出：方石与干粮的启动闭环', () => {
  it('饥饿居民产出系数为 0.5，吃饱为 1，伤病为 0；effectiveWorkers 口径不变', () => {
    const s = base()
    s.people.push({ id: 1, job: 'stone', hungerS: 0, injuryS: 0, sickS: 0 })
    s.people.push({ id: 2, job: 'stone', hungerS: 180, injuryS: 0, sickS: 0 })
    s.people.push({ id: 3, job: 'stone', hungerS: 0, injuryS: 0, sickS: 0 })
    s.people[2].sickS = 60
    expect(workerOutput(s, 'stone')).toBe(1.5)
    expect(effectiveWorkers(s, 'stone')).toBe(1)
  })

  it('断粮时采石居民仍以半速产出方石，8 分钟内可攒够建灶的 10 方石', () => {
    const s = base()
    s.res.food = 0
    // 三名饥饿的采石居民：每 60 秒 1.5 方石，8 分钟 12 方石（离场前）
    for (let i = 1; i <= 3; i++) s.people.push({ id: i, job: 'stone', hungerS: 180, injuryS: 0, sickS: 0 })
    run(s, 480)
    expect(s.res.stone).toBeGreaterThanOrEqual(10)
  })

  it('饥饿炊事以半速开火：两轮灶周期产出一次干粮', () => {
    const s = base()
    s.buildings.stove = 1
    s.res.raw = 10
    s.res.food = 0
    s.people.push({ id: 1, job: 'cook', hungerS: 180, injuryS: 0, sickS: 0 })
    run(s, 120)
    expect(s.res.food).toBe(0) // 第一轮只攒到 0.5 工位
    run(s, 120)
    expect(s.res.food).toBe(4) // 第二轮凑满 1 工位，产 4 干粮
  })

  it('无初始干粮也能从零启动：采石 → 建灶 → 炊事产粮', () => {
    const s = base()
    s.buildings.trap = 1
    s.res.food = 0
    s.res.wood = 50
    s.res.stone = 0
    for (let i = 1; i <= 3; i++) s.people.push({ id: i, job: 'stone', hungerS: 0, injuryS: 0, sickS: 0 })
    run(s, 480)
    expect(s.res.stone).toBeGreaterThanOrEqual(10)
    // 建灶（方木 20 + 方石 10），并把一人转为炊事
    s.buildings.stove = 1
    s.res.wood -= 20
    s.res.stone -= 10
    s.people[0].job = 'cook'
    s.res.raw = 4
    run(s, 240)
    expect(s.res.food).toBeGreaterThan(0)
  })
})
