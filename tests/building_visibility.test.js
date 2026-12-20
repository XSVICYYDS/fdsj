import { describe, it, expect } from 'vitest'
import { createInitialState, normalizeSave, buildingVisible, assistStrength } from '../src/game/index.js'
import { CFG } from '../src/game/config.js'

describe('建筑列表可见性', () => {
  it('买不起且从未拥有 → 隐藏', () => {
    const s = createInitialState()
    s.res.wood = 0
    s.flags.visitor = true
    expect(buildingVisible(s, 'woodpile', CFG.buildings.woodpile.base)).toBe(false)
    expect(buildingVisible(s, 'hut', CFG.buildings.hut.base)).toBe(false)
  })

  it('买得起 → 显示', () => {
    const s = createInitialState()
    s.res.wood = 20
    expect(buildingVisible(s, 'woodpile', CFG.buildings.woodpile.base)).toBe(true)
  })

  it('拥有过一次后又买不起 → 仍然显示', () => {
    const s = createInitialState()
    s.res.wood = 0
    s.buildings.woodpile = 1
    expect(buildingVisible(s, 'woodpile', CFG.buildings.woodpile.base)).toBe(true)
  })

  it('已建满 → 显示', () => {
    const s = createInitialState()
    s.res.wood = 0
    s.buildings.woodpile = CFG.buildings.woodpile.max
    expect(buildingVisible(s, 'woodpile', CFG.buildings.woodpile.base)).toBe(true)
  })

  it('判定只读，不改资源与建筑', () => {
    const s = createInitialState()
    const before = JSON.stringify({ res: s.res, buildings: s.buildings })
    buildingVisible(s, 'hut', CFG.buildings.hut.base)
    expect(JSON.stringify({ res: s.res, buildings: s.buildings })).toBe(before)
  })
})

describe('辅助渐弱默认开', () => {
  it('新档默认开启', () => {
    const s = createInitialState()
    expect(s.assist.fade).toBe(true)
    expect(assistStrength(s)).toBeLessThanOrEqual(2)
  })

  it('旧档缺省或 null 也按开启处理', () => {
    for (const saved of [{ v: 1 }, { v: 1, assist: {} }, { v: 1, assist: { fade: null } }]) {
      const s = normalizeSave(saved)
      expect(s.assist.fade).toBe(true)
    }
  })

  it('显式关闭才保留关闭', () => {
    const s = normalizeSave({ v: 1, assist: { fade: false } })
    expect(s.assist.fade).toBe(false)
  })
})
