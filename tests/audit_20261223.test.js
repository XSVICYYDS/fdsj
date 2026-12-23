import { describe, it, expect } from 'vitest'
import {
  createInitialState, dispatch, defense, newSeed, normalizeSave, resourceCap
} from '../src/game/index.js'

function started() {
  const s = createInitialState()
  s.started = true
  return s
}

describe('2026-12-23 复检修复', () => {
  it('灯「微」时防御为算出的防御减 2，仍保留守夜人与武器加成', () => {
    const s = started()
    s.people.push({ id: 1, job: 'guard', hungerS: 0, injuryS: 0, sickS: 0 })
    s.people.push({ id: 2, job: 'guard', hungerS: 0, injuryS: 0, sickS: 0 })
    s.inventory.spear = 2
    s.chamber = 10
    expect(defense(s)).toBe(6)
    s.chamber = 2 // 微
    expect(defense(s)).toBe(4)
    // 无守夜人无武器时最低归零，不出现负防御
    const bare = started()
    bare.chamber = 2
    expect(defense(bare)).toBe(0)
    // 灯熄仍为 0
    bare.chamber = 0
    expect(defense(bare)).toBe(0)
  })

  it('哑商交易的产出走库存上限截断', () => {
    const s = started()
    const cap = resourceCap(s, 'iron')
    s.res.stone = 10
    s.res.iron = cap - 1
    s.event.current = { id: 'merchant', text: '一个哑商站在门口。' }
    dispatch(s, 'event', 0)
    expect(s.res.stone).toBe(0)
    expect(s.res.iron).toBe(cap)
  })

  it('新档默认随机种子；固定种子开关与体验开关读档归一化', () => {
    const a = newSeed()
    const b = newSeed()
    expect(Number.isFinite(a)).toBe(true)
    expect(Number.isFinite(b)).toBe(true)
    expect(a).not.toBe(b)
    const base = createInitialState()
    expect(base.fixedSeed).toBe(false)
    expect(base.offlinePause).toBe(false)
    expect(base.immersion).toBe(false)
    const saved = normalizeSave({ v: 1, immersion: true, offlinePause: true, fixedSeed: true })
    expect(saved.immersion).toBe(true)
    expect(saved.offlinePause).toBe(true)
    expect(saved.fixedSeed).toBe(true)
    const legacy = normalizeSave({ v: 1 })
    expect(legacy.immersion).toBe(false)
    expect(legacy.offlinePause).toBe(false)
    expect(legacy.fixedSeed).toBe(false)
  })
})
