import { describe, it, expect } from 'vitest'
import {
  createInitialState, exportSave, importSave, normalizeSave, CFG
} from '../src/game/index.js'

describe('存档 JSON 导入导出', () => {
  it('导出为可解析的 JSON 文本', () => {
    const s = createInitialState()
    s.t = 600
    s.res.fuel = 7
    const text = exportSave(s)
    expect(typeof text).toBe('string')
    expect(JSON.parse(text).res.fuel).toBe(7)
    expect(JSON.parse(text).t).toBe(600)
  })

  it('导出后再导入，关键状态round-trip一致', () => {
    const s = createInitialState()
    s.started = true
    s.t = 3600
    s.speed = 2
    s.res.stone = 42
    s.flags.pixelColor = true
    s.pixels = ['pixel1', 'pixel2']
    s.auto.enabled = true
    const loaded = importSave(exportSave(s))
    expect(loaded).not.toBe(null)
    expect(loaded.t).toBe(3600)
    expect(loaded.speed).toBe(2)
    expect(loaded.res.stone).toBe(42)
    expect(loaded.flags.pixelColor).toBe(true)
    expect(loaded.pixels).toEqual(['pixel1', 'pixel2'])
    expect(loaded.auto.enabled).toBe(true)
  })

  it('导入缺失字段的旧 JSON 时自动补全默认值', () => {
    const loaded = importSave(JSON.stringify({ v: 1, t: 120, res: { fuel: 5 }, flags: { visitor: true } }))
    expect(loaded).not.toBe(null)
    expect(loaded.t).toBe(120)
    expect(loaded.res.fuel).toBe(5)
    expect(loaded.res.wood).toBe(createInitialState().res.wood)
    expect(loaded.flags.pixelColor).toBe(false)
    expect(loaded.pixels).toEqual([])
    expect(loaded.auto.keys.listen).toBe('KeyL')
  })

  it('非法 JSON 与错误版本返回 null 而不抛异常', () => {
    expect(importSave('not json')).toBe(null)
    expect(importSave('')).toBe(null)
    expect(importSave('[]')).toBe(null)
    expect(importSave('null')).toBe(null)
    expect(importSave(JSON.stringify({ v: 99, t: 1 }))).toBe(null)
    expect(normalizeSave(null)).toBe(null)
  })

  it('导入不会篡改原始 JSON 文本（无副作用）', () => {
    const s = createInitialState()
    const text = exportSave(s)
    const snapshot = text
    importSave(text)
    expect(text).toBe(snapshot)
  })
})
