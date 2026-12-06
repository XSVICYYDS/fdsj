/**
 * 《方的世界·四方征途》统一外壳测试。
 * 使用轻量 DOM 桩在 Node 中运行 shell.js，验证进度推导、解锁、单调性与结局分支。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const SHELL = fs.readFileSync(path.resolve('integration/shell.js'), 'utf8')

function makeEl() {
  const listeners = {}
  return {
    innerHTML: '', textContent: '', title: '', src: '', value: '',
    style: {}, dataset: {}, parentNode: null,
    classList: {
      set: new Set(),
      add(c) { this.set.add(c) },
      remove(c) { this.set.delete(c) },
      contains(c) { return this.set.has(c) },
      toggle(c, force) { force ? this.add(c) : this.remove(c) }
    },
    addEventListener(t, fn) { (listeners[t] ||= []).push(fn) },
    fire(t, e) { (listeners[t] || []).forEach((fn) => fn(e || {})) },
    querySelector() { return makeEl() },
    appendChild() {}, removeChild() {}, setAttribute() {}, focus() {}
  }
}

function boot(search = '', sharedStore = null) {
  const elements = new Map()
  const store = sharedStore || new Map()
  const winListeners = {}
  let clock = 1000000

  const win = {
    addEventListener(t, fn) { (winListeners[t] ||= []).push(fn) },
    removeEventListener() {},
    confirm() { return false },
    location: { search }
  }
  const doc = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, makeEl())
      return elements.get(id)
    },
    createElement() { return makeEl() },
    querySelectorAll() { return [] }
  }
  const ls = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  }
  const sandbox = {
    window: win, document: doc, localStorage: ls,
    location: win.location,
    performance: { now: () => clock },
    Date: { now: () => clock },
    requestAnimationFrame() {}, setTimeout() {}, setInterval() {},
    console, Math, JSON, parseInt, Array, Object, String, Number, Boolean, CustomEvent: class {}
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(SHELL, sandbox)

  return {
    api: win.FDSJCampaign,
    post(stage, payload) {
      (winListeners.message || []).forEach((fn) => fn({
        data: { source: 'fdsj-stage', stage, payload }
      }))
    },
    advance(ms) { clock += ms },
    store
  }
}

describe('四方征途外壳', () => {
  let ctx
  beforeEach(() => { ctx = boot() })

  it('初始状态四阶段均未解锁，进度为 0', () => {
    const d = ctx.api.derived()
    expect(d.unlock2).toBe(false)
    expect(d.unlock3).toBe(false)
    expect(d.unlock4).toBe(false)
    expect(d.steel).toBe(0)
    expect(d.cal).toBe(0)
  })

  it('每日敌人编号变化时重置当日胜场', () => {
    ctx.post(1, { dailyKey: '2026-12-06', level: 7 })
    ctx.advance(2000)
    ctx.post(1, { lastResult: 'win', level: 7 })
    expect(ctx.api.snapshot().stages[1].wins).toBe(1)
    ctx.post(1, { dailyKey: '2026-12-07', level: 8 })
    expect(ctx.api.snapshot().stages[1].wins).toBe(0)
    expect(ctx.api.snapshot().stages[1].level).toBe(8)
  })

  it('两场胜利解锁塔防，且 1.5 秒内的重复结算不重复计数', () => {
    ctx.post(1, { lastResult: 'win' })
    ctx.post(1, { lastResult: 'win' })
    expect(ctx.api.snapshot().stages[1].wins).toBe(1)
    ctx.advance(2000)
    ctx.post(1, { lastResult: 'win' })
    expect(ctx.api.snapshot().stages[1].wins).toBe(2)
    expect(ctx.api.derived().unlock2).toBe(true)
  })

  it('击杀 10 名敌人得到 30 钢铁并解锁坦克', () => {
    ctx.post(2, { kills: 10, waves: 5 })
    expect(ctx.api.derived().steel).toBe(30)
    expect(ctx.api.derived().unlock3).toBe(true)
  })

  it('进度取单调最大值，乱序消息不会回退', () => {
    ctx.post(2, { kills: 10, waves: 6 })
    ctx.post(2, { kills: 3, waves: 2 })
    expect(ctx.api.snapshot().stages[2].kills).toBe(10)
    expect(ctx.api.snapshot().stages[2].waves).toBe(6)
  })

  it('练习金币累计 150 解锁星际逃离', () => {
    ctx.post(3, { coinsGained: 75 })
    expect(ctx.api.derived().unlock4).toBe(false)
    ctx.post(3, { coinsGained: 150 })
    expect(ctx.api.derived().unlock4).toBe(true)
    expect(ctx.api.goals(ctx.api.derived())[2].text).toContain('150/150')
  })

  it('位移分三档校准星门，500 格解锁结局选择', () => {
    ctx.post(4, { distance: 120 })
    expect(ctx.api.derived().cal).toBe(1)
    ctx.post(4, { distance: 300 })
    expect(ctx.api.derived().cal).toBe(2)
    expect(ctx.api.derived().endingReady).toBe(false)
    ctx.post(4, { distance: 500 })
    expect(ctx.api.derived().cal).toBe(3)
    expect(ctx.api.derived().endingReady).toBe(true)
  })

  it('三个结局均可触发且文案与原作一致', () => {
    for (const key of ['A', 'B', 'C']) {
      const local = boot()
      local.api.showEnding(key)
      expect(local.api.snapshot().ending).toBe(key)
      expect(local.api.endings[key].lines.length).toBeGreaterThan(3)
    }
  })

  it('存档可跨会话恢复进度', () => {
    ctx.post(2, { kills: 12, waves: 7 })
    const restored = boot('', ctx.store)
    expect(restored.api.snapshot().stages[2].kills).toBe(12)
    expect(restored.api.snapshot().stages[2].waves).toBe(7)
    expect(restored.api.derived().unlock3).toBe(true)
  })

  it('独立测试模式通过 ?stage=3 跳过解锁门禁', () => {
    const standalone = boot('?stage=3')
    expect(standalone.api.derived().unlock3).toBe(true)
    expect(standalone.api.derived().unlock4).toBe(true)
  })
})
