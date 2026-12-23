import { describe, it, expect, beforeEach } from 'vitest'
import {
  MUSIC_KEY, MUSIC_LEVELS, TRACKS, defaultMusicPrefs, normalizeMusicPrefs,
  musicVolume, loadMusicPrefs, saveMusicPrefs, MusicEngine, recommendTrack
} from '../src/game/music.js'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear()
}

function mockAudio() {
  return {
    paused: true, loop: false, volume: 1, preload: '',
    playCalls: 0, pauseCalls: 0,
    play() { this.paused = false; this.playCalls++; return Promise.resolve() },
    pause() { this.paused = true; this.pauseCalls++ }
  }
}

describe('背景音乐偏好：存储与容错', () => {
  beforeEach(() => store.clear())

  it('默认开启且音量中档', () => {
    expect(defaultMusicPrefs()).toEqual({ enabled: true, level: 'mid', auto: true, track: 'room' })
    expect(loadMusicPrefs()).toEqual({ enabled: true, level: 'mid', auto: true, track: 'room' })
  })

  it('非法数据回落默认值', () => {
    expect(normalizeMusicPrefs(null)).toEqual(defaultMusicPrefs())
    expect(normalizeMusicPrefs(42)).toEqual(defaultMusicPrefs())
    expect(normalizeMusicPrefs([])).toEqual(defaultMusicPrefs())
    expect(normalizeMusicPrefs({ enabled: 1, level: 'huge' })).toEqual(defaultMusicPrefs())
    expect(normalizeMusicPrefs({ enabled: false, level: 'low' })).toEqual({ enabled: false, level: 'low', auto: true, track: 'room' })
  })

  it('三档音量单调递增', () => {
    const vals = MUSIC_LEVELS.map((x) => musicVolume(x.key))
    expect(vals[0]).toBeGreaterThan(0)
    expect(vals[0]).toBeLessThan(vals[1])
    expect(vals[1]).toBeLessThan(vals[2])
    expect(musicVolume('bad')).toBe(musicVolume('mid'))
  })

  it('偏好写入独立键，不触碰游戏存档与音效键', () => {
    store.set('fang-world-save-v1', '{"started":true}')
    store.set('fang-world-sound-v1', '{"enabled":false}')
    expect(saveMusicPrefs({ enabled: false, level: 'high' })).toBe(true)
    expect(store.get('fang-world-save-v1')).toBe('{"started":true}')
    expect(store.get('fang-world-sound-v1')).toBe('{"enabled":false}')
    expect(loadMusicPrefs()).toEqual({ enabled: false, level: 'high', auto: true, track: 'room' })
  })

  it('损坏的偏好 JSON 回落默认', () => {
    store.set(MUSIC_KEY, '{oops')
    expect(loadMusicPrefs()).toEqual(defaultMusicPrefs())
  })
})

describe('MusicEngine：播放控制', () => {
  it('attach 设置循环与音量，但不自动播放', () => {
    const el = mockAudio()
    const engine = new MusicEngine({ enabled: true, level: 'high' })
    engine.attach(el)
    expect(el.loop).toBe(true)
    expect(el.volume).toBe(musicVolume('high'))
    expect(el.playCalls).toBe(0)
  })

  it('start 幂等，重复调用不会叠加播放', () => {
    const el = mockAudio()
    const engine = new MusicEngine({ enabled: true, level: 'mid' })
    engine.attach(el)
    expect(engine.start()).toBe(true)
    expect(engine.start()).toBe(true)
    expect(el.playCalls).toBe(1)
  })

  it('关闭时不启动播放', () => {
    const el = mockAudio()
    const engine = new MusicEngine({ enabled: false, level: 'mid' })
    engine.attach(el)
    expect(engine.start()).toBe(false)
    expect(el.playCalls).toBe(0)
  })

  it('setPrefs 关闭即暂停，重新开启后恢复', () => {
    const el = mockAudio()
    const engine = new MusicEngine({ enabled: true, level: 'mid' })
    engine.attach(el)
    engine.start()
    engine.setPrefs({ enabled: false, level: 'mid' })
    expect(el.paused).toBe(true)
    expect(el.pauseCalls).toBe(1)
    engine.setPrefs({ enabled: true, level: 'low' })
    expect(el.paused).toBe(false)
    expect(el.playCalls).toBe(2)
    expect(el.volume).toBe(musicVolume('low'))
  })

  it('页面隐藏暂停、回来恢复；无元素时安全降级', () => {
    const el = mockAudio()
    const engine = new MusicEngine({ enabled: true, level: 'mid' })
    engine.attach(el)
    engine.start()
    engine.pause()
    expect(el.paused).toBe(true)
    engine.resume()
    expect(el.paused).toBe(false)

    const empty = new MusicEngine()
    expect(() => { empty.start(); empty.pause(); empty.resume(); empty.dispose() }).not.toThrow()
  })
})

describe('场景配乐推荐', () => {
  it('默认与空值回落到春分', () => {
    expect(recommendTrack(null)).toBe('room')
    expect(recommendTrack({})).toBe('room')
  })

  it('结局 → 远征结局；无尽与终局 → 守灯人', () => {
    expect(recommendTrack({ ending: 'A' })).toBe('ending')
    expect(recommendTrack({ endless: true })).toBe('lamp')
    expect(recommendTrack({ endgame: true })).toBe('lamp')
  })

  it('夜晚危机 → 深夜危机；灰原 → 灰原探索', () => {
    expect(recommendTrack({ dusk: true })).toBe('night')
    expect(recommendTrack({ inField: true })).toBe('field')
  })

  it('优先级：结局 > 夜晚 > 灰原 > 终局', () => {
    expect(recommendTrack({ ending: 'A', dusk: true, inField: true })).toBe('ending')
    expect(recommendTrack({ dusk: true, inField: true })).toBe('night')
  })

  it('偏好含 auto 与 track 字段且能容错', () => {
    expect(defaultMusicPrefs()).toEqual({ enabled: true, level: 'mid', auto: true, track: 'room' })
    expect(normalizeMusicPrefs({ auto: 'x', track: 'bad' })).toEqual(defaultMusicPrefs())
    expect(normalizeMusicPrefs({ auto: false, track: 'field' })).toMatchObject({ auto: false, track: 'field' })
  })

  it('五首内置曲目齐全，旧版曲目 id 自动迁移到新曲目', () => {
    const ids = TRACKS.map((t) => t.id)
    for (const id of ['room', 'night', 'field', 'lamp', 'ending']) expect(ids).toContain(id)
    expect(normalizeMusicPrefs({ track: 'spring' }).track).toBe('room')
    expect(normalizeMusicPrefs({ track: 'drone' }).track).toBe('night')
    expect(normalizeMusicPrefs({ track: 'piano' }).track).toBe('field')
    expect(normalizeMusicPrefs({ track: 'beginning' }).track).toBe('lamp')
  })
})
