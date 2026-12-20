import { describe, it, expect, beforeEach } from 'vitest'
import {
  SOUND_KEY, SOUND_LEVELS, SOUND_NAMES,
  defaultSoundPrefs, normalizeSoundPrefs, volumeOf,
  loadSoundPrefs, saveSoundPrefs, SoundEngine
} from '../src/game/sound.js'

// 与游戏存档键隔离：这里只模拟浏览器 localStorage，不触碰 state.js
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear()
}

describe('音效偏好：存储与容错', () => {
  beforeEach(() => store.clear())

  it('默认开启且音量中档', () => {
    expect(defaultSoundPrefs()).toEqual({ enabled: true, level: 'mid' })
    expect(loadSoundPrefs()).toEqual({ enabled: true, level: 'mid' })
  })

  it('非法数据一律回落默认值，不抛异常', () => {
    expect(normalizeSoundPrefs(null)).toEqual(defaultSoundPrefs())
    expect(normalizeSoundPrefs('bad')).toEqual(defaultSoundPrefs())
    expect(normalizeSoundPrefs([])).toEqual(defaultSoundPrefs())
    expect(normalizeSoundPrefs({ enabled: 'yes', level: 'loud' })).toEqual(defaultSoundPrefs())
    expect(normalizeSoundPrefs({ enabled: false, level: 'high' })).toEqual({ enabled: false, level: 'high' })
  })

  it('三档音量单调递增且不为零', () => {
    const vals = SOUND_LEVELS.map((x) => volumeOf(x.key))
    expect(vals).toHaveLength(3)
    expect(vals[0]).toBeGreaterThan(0)
    expect(vals[0]).toBeLessThan(vals[1])
    expect(vals[1]).toBeLessThan(vals[2])
    expect(volumeOf('unknown')).toBe(volumeOf('mid'))
  })

  it('偏好写入独立键，不覆盖游戏存档或备份', () => {
    store.set('fang-world-save-v1', '{"started":true}')
    store.set('fang-world-save-backup-v1', '{"started":true}')
    expect(saveSoundPrefs({ enabled: false, level: 'low' })).toBe(true)
    expect(store.has(SOUND_KEY)).toBe(true)
    expect(store.get('fang-world-save-v1')).toBe('{"started":true}')
    expect(store.get('fang-world-save-backup-v1')).toBe('{"started":true}')
    expect(loadSoundPrefs()).toEqual({ enabled: false, level: 'low' })
  })

  it('损坏的偏好 JSON 回落默认，不污染存档', () => {
    store.set(SOUND_KEY, '{broken')
    expect(loadSoundPrefs()).toEqual(defaultSoundPrefs())
    expect(store.has(SOUND_KEY)).toBe(true)
  })

  it('全部触发点都有对应音效名', () => {
    for (const name of ['tap', 'wood', 'fire', 'gather', 'build', 'craft', 'trade',
      'event', 'discover', 'mission', 'win', 'lose', 'dusk', 'dawn', 'ending']) {
      expect(SOUND_NAMES).toContain(name)
    }
  })
})

describe('SoundEngine：无音频设备时安全降级', () => {
  it('Node 环境下 play 返回 false 且不抛异常', () => {
    const engine = new SoundEngine({ enabled: true, level: 'mid' })
    expect(() => engine.play('tap')).not.toThrow()
    expect(engine.play('tap')).toBe(false)
  })

  it('静音时不尝试创建音频上下文', () => {
    const engine = new SoundEngine({ enabled: false, level: 'high' })
    expect(engine.play('win')).toBe(false)
    expect(engine.ctx).toBe(null)
  })

  it('未知音效名不发声', () => {
    const engine = new SoundEngine({ enabled: true, level: 'mid' })
    expect(engine.play('not-exist')).toBe(false)
  })

  it('setPrefs 立即改变开关状态', () => {
    const engine = new SoundEngine({ enabled: true, level: 'mid' })
    engine.setPrefs({ enabled: false, level: 'low' })
    expect(engine.prefs).toEqual({ enabled: false, level: 'low' })
    expect(engine.play('win')).toBe(false)
  })

  it('dispose 可重复调用', () => {
    const engine = new SoundEngine()
    expect(() => { engine.dispose(); engine.dispose() }).not.toThrow()
  })
})

describe('SoundEngine：页面隐藏时挂起音频线程', () => {
  it('无上下文时 suspend/resume 不抛异常（Node 环境）', () => {
    const engine = new SoundEngine({ enabled: true, level: 'mid' })
    expect(() => { engine.suspend(); engine.resume() }).not.toThrow()
    expect(engine.ctx).toBe(null)
  })

  it('挂起/恢复只作用于真实上下文，静音时不恢复', () => {
    const engine = new SoundEngine({ enabled: true, level: 'mid' })
    // 模拟一个已创建的 running 上下文
    let suspendCalls = 0
    let resumeCalls = 0
    engine.ctx = {
      state: 'running',
      suspend: () => { suspendCalls++; engine.ctx.state = 'suspended'; return Promise.resolve() },
      resume: () => { resumeCalls++; engine.ctx.state = 'running'; return Promise.resolve() }
    }
    engine.suspend()
    expect(suspendCalls).toBe(1)
    expect(engine.ctx.state).toBe('suspended')

    engine.resume()
    expect(resumeCalls).toBe(1)
    expect(engine.ctx.state).toBe('running')

    // 静音状态下不恢复，避免空转音频线程
    engine.setPrefs({ enabled: false, level: 'mid' })
    engine.ctx.state = 'suspended'
    engine.resume()
    expect(resumeCalls).toBe(1)
  })

  it('dispose 后 suspend/resume 安全', () => {
    const engine = new SoundEngine()
    engine.dispose()
    expect(() => { engine.suspend(); engine.resume() }).not.toThrow()
  })
})
