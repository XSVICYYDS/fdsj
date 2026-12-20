import { describe, it, expect, beforeEach } from 'vitest'
import {
  createInitialState, exportSave, importSave, normalizeSave, CFG,
  SAVE_KEY, BACKUP_KEY, saveGame, loadGame, clearSave,
  backupSave, loadBackup, hasBackup, clearBackup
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

describe('从头开始：独立备份槽', () => {
  // Node 环境没有 localStorage，用内存实现隔离测试
  const store = new Map()
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  }

  beforeEach(() => store.clear())

  it('备份写入独立槽位，不覆盖主存档', () => {
    const s = createInitialState()
    s.started = true
    s.t = 7200
    s.res.wood = 88
    saveGame(s)

    expect(backupSave(s)).toBe(true)
    expect(store.has(BACKUP_KEY)).toBe(true)
    expect(store.has(SAVE_KEY)).toBe(true)
    expect(loadGame().t).toBe(7200)
    expect(loadBackup().t).toBe(7200)
    expect(loadBackup().res.wood).toBe(88)
    // 删备份不应影响主存档（两个槽位彼此独立）
    clearBackup()
    expect(hasBackup()).toBe(false)
    expect(loadGame().t).toBe(7200)
  })

  it('未开局状态不写备份，避免空档覆盖旧备份', () => {
    store.set(BACKUP_KEY, JSON.stringify({ ...createInitialState(), started: true, t: 999 }))
    const fresh = createInitialState()   // started = false
    expect(backupSave(fresh)).toBe(false)
    expect(loadBackup().t).toBe(999)
  })

  it('clearSave 清主存档但保留备份（从头开始可恢复）', () => {
    const s = createInitialState()
    s.started = true
    s.t = 3600
    backupSave(s)
    saveGame(s)

    clearSave()
    expect(loadGame()).toBe(null)
    expect(hasBackup()).toBe(true)
    expect(loadBackup().t).toBe(3600)
  })

  it('恢复后再存档：备份仍可重复恢复，删除后不可再恢复', () => {
    const s = createInitialState()
    s.started = true
    s.t = 5000
    s.flags.pixelColor = true
    backupSave(s)

    expect(loadBackup().flags.pixelColor).toBe(true)
    expect(loadBackup().t).toBe(5000)
    clearBackup()
    expect(hasBackup()).toBe(false)
    expect(loadBackup()).toBe(null)
  })

  it('备份损坏时 loadBackup 返回 null，不抛异常', () => {
    store.set(BACKUP_KEY, '{broken')
    expect(loadBackup()).toBe(null)
  })
})
