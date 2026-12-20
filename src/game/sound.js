/**
 * 音效系统：纯 Web Audio 程序化合成，零外部资源。
 *
 * 边界（重要）：
 *   - 只负责表现层。不读取游戏状态、不修改任何资源数值、不改动存档结构。
 *   - 偏好存独立 localStorage 键，与 game save / backup 完全隔离。
 *   - Node / 无音频设备环境下安全降级为空操作，不抛异常。
 */

export const SOUND_KEY = 'fang-world-sound-v1'

/** 音量档位：gain 为相对倍率，实际峰值由 BASE_GAIN 收敛 */
export const SOUND_LEVELS = [
  { key: 'low', label: '轻', gain: 0.45 },
  { key: 'mid', label: '中', gain: 0.75 },
  { key: 'high', label: '响', gain: 1.0 }
]
const LEVEL_GAIN = { low: 0.45, mid: 0.75, high: 1.0 }
const BASE_GAIN = 0.11

/** 可用音效名（供界面与测试引用） */
export const SOUND_NAMES = [
  'tap', 'wood', 'fire', 'gather', 'build', 'craft', 'trade',
  'event', 'discover', 'mission', 'win', 'lose', 'dusk', 'dawn', 'ending'
]

export function defaultSoundPrefs() {
  return { enabled: true, level: 'mid' }
}

/** 容错归一化：非法字段一律回落默认值，避免损坏的本地数据导致音频崩溃 */
export function normalizeSoundPrefs(raw) {
  const d = defaultSoundPrefs()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : d.enabled,
    level: Object.prototype.hasOwnProperty.call(LEVEL_GAIN, raw.level) ? raw.level : d.level
  }
}

export function loadSoundPrefs() {
  try {
    if (typeof localStorage === 'undefined') return defaultSoundPrefs()
    const raw = localStorage.getItem(SOUND_KEY)
    return raw ? normalizeSoundPrefs(JSON.parse(raw)) : defaultSoundPrefs()
  } catch (e) {
    return defaultSoundPrefs()
  }
}

export function saveSoundPrefs(prefs) {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(SOUND_KEY, JSON.stringify(normalizeSoundPrefs(prefs)))
    return true
  } catch (e) {
    return false
  }
}

export function volumeOf(level) {
  return BASE_GAIN * (LEVEL_GAIN[level] ?? LEVEL_GAIN.mid)
}

/**
 * 音效配方。
 * tones: { f 起始频率, to 终止频率, d 时长(秒), w 波形, t 延迟(秒) }
 * noise: { d 时长, lp 低通截止, t 延迟 } —— 用于火/木的质感
 * 音色统一克制：单音 45–400ms，避免打断观察式阅读节奏。
 */
const RECIPES = {
  tap: { tones: [{ f: 784, to: 620, d: 0.045, w: 'triangle' }] },
  wood: {
    tones: [{ f: 196, to: 110, d: 0.09, w: 'square' }],
    noise: { d: 0.045, lp: 1800 }
  },
  fire: {
    tones: [{ f: 110, to: 70, d: 0.16, w: 'sine' }],
    noise: { d: 0.13, lp: 900 }
  },
  gather: { tones: [{ f: 330, to: 220, d: 0.08, w: 'triangle' }] },
  build: {
    tones: [
      { f: 330, d: 0.07, w: 'triangle', t: 0 },
      { f: 494, d: 0.1, w: 'triangle', t: 0.07 }
    ]
  },
  craft: {
    tones: [
      { f: 440, d: 0.05, w: 'square', t: 0 },
      { f: 587, d: 0.09, w: 'square', t: 0.05 }
    ]
  },
  trade: {
    tones: [
      { f: 587, d: 0.06, w: 'sine', t: 0 },
      { f: 880, d: 0.1, w: 'sine', t: 0.055 }
    ]
  },
  event: {
    tones: [
      { f: 196, d: 0.14, w: 'sine', t: 0 },
      { f: 165, d: 0.2, w: 'sine', t: 0.13 }
    ]
  },
  discover: {
    tones: [
      { f: 392, d: 0.08, w: 'triangle', t: 0 },
      { f: 523, d: 0.08, w: 'triangle', t: 0.075 },
      { f: 659, d: 0.16, w: 'triangle', t: 0.15 }
    ]
  },
  mission: {
    tones: [
      { f: 330, d: 0.06, w: 'square', t: 0 },
      { f: 440, d: 0.06, w: 'square', t: 0.07 },
      { f: 330, d: 0.1, w: 'square', t: 0.14 }
    ]
  },
  win: {
    tones: [
      { f: 523, d: 0.1, w: 'sine', t: 0 },
      { f: 659, d: 0.1, w: 'sine', t: 0.09 },
      { f: 784, d: 0.22, w: 'sine', t: 0.18 }
    ]
  },
  lose: {
    tones: [
      { f: 330, d: 0.12, w: 'triangle', t: 0 },
      { f: 220, d: 0.25, w: 'triangle', t: 0.11 }
    ]
  },
  dusk: { tones: [{ f: 294, to: 220, d: 0.3, w: 'sine' }] },
  dawn: { tones: [{ f: 220, to: 294, d: 0.3, w: 'sine' }] },
  ending: {
    tones: [
      { f: 392, d: 0.16, w: 'sine', t: 0 },
      { f: 523, d: 0.16, w: 'sine', t: 0.14 },
      { f: 659, d: 0.16, w: 'sine', t: 0.28 },
      { f: 784, d: 0.4, w: 'sine', t: 0.42 }
    ]
  }
}

function playTone(ctx, dest, spec, peak) {
  const { f, to, d, w = 'sine', t = 0 } = spec
  const start = ctx.currentTime + t
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = w
  osc.frequency.setValueAtTime(f, start)
  if (to && to !== f) osc.frequency.exponentialRampToValueAtTime(to, start + d)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + Math.min(0.012, d * 0.25))
  gain.gain.exponentialRampToValueAtTime(0.0001, start + d)
  osc.connect(gain)
  gain.connect(dest)
  osc.start(start)
  osc.stop(start + d + 0.02)
}

function playNoise(ctx, dest, spec, peak) {
  const { d = 0.1, lp = 1200, t = 0 } = spec
  const len = Math.max(1, Math.ceil(ctx.sampleRate * d))
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
  const src = ctx.createBufferSource()
  src.buffer = buf
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = lp
  const gain = ctx.createGain()
  const start = ctx.currentTime + t
  gain.gain.setValueAtTime(Math.max(0.0002, peak * 0.5), start)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + d)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(dest)
  src.start(start)
}

export class SoundEngine {
  constructor(prefs = loadSoundPrefs()) {
    this.prefs = normalizeSoundPrefs(prefs)
    this.ctx = null
    this.master = null
    this.unavailable = false
  }

  /** 懒创建 AudioContext。浏览器自动播放策略下，首次用户手势调用 play 时解锁。 */
  ensure() {
    if (this.unavailable) return null
    try {
      if (!this.ctx) {
        const Ctor = typeof window !== 'undefined'
          ? (window.AudioContext || window.webkitAudioContext)
          : null
        if (!Ctor) { this.unavailable = true; return null }
        this.ctx = new Ctor()
        this.master = this.ctx.createGain()
        this.master.gain.value = volumeOf(this.prefs.level)
        this.master.connect(this.ctx.destination)
      }
      if (this.ctx.state === 'suspended' && this.ctx.resume) {
        const r = this.ctx.resume()
        if (r && typeof r.catch === 'function') r.catch(() => {})
      }
      return this.ctx
    } catch (e) {
      this.unavailable = true
      return null
    }
  }

  setPrefs(prefs) {
    this.prefs = normalizeSoundPrefs(prefs)
    if (this.master && this.ctx) {
      try {
        this.master.gain.setTargetAtTime(volumeOf(this.prefs.level), this.ctx.currentTime, 0.02)
      } catch (e) { /* ignore */ }
    }
  }

  /** 页面隐藏时挂起音频上下文，避免音频线程持续耗电（移动端尤其明显）。 */
  suspend() {
    if (this.ctx && this.ctx.state === 'running' && this.ctx.suspend) {
      try {
        const r = this.ctx.suspend()
        if (r && typeof r.catch === 'function') r.catch(() => {})
      } catch (e) { /* ignore */ }
    }
  }

  /** 回到前台时恢复；仅在用户曾启用音效时恢复，避免静音状态下空转音频线程。 */
  resume() {
    if (!this.prefs.enabled || !this.ctx) return
    if (this.ctx.state === 'suspended' && this.ctx.resume) {
      const r = this.ctx.resume()
      if (r && typeof r.catch === 'function') r.catch(() => {})
    }
  }

  /** 播放具名音效；返回是否实际发声（静音/未知音效/无设备均返回 false）。 */
  play(name) {
    if (!this.prefs.enabled) return false
    const recipe = RECIPES[name]
    if (!recipe) return false
    const ctx = this.ensure()
    if (!ctx || !this.master) return false
    try {
      const bus = ctx.createGain()
      bus.gain.value = 1
      bus.connect(this.master)
      for (const spec of recipe.tones || []) playTone(ctx, bus, spec, 1)
      if (recipe.noise) playNoise(ctx, bus, recipe.noise, 1)
      const last = Math.max(
        0,
        ...(recipe.tones || []).map((x) => (x.t || 0) + x.d),
        recipe.noise ? (recipe.noise.t || 0) + recipe.noise.d : 0
      )
      setTimeout(() => { try { bus.disconnect() } catch (e) { /* ignore */ } }, (last + 0.1) * 1000)
      return true
    } catch (e) {
      return false
    }
  }

  dispose() {
    if (this.ctx) {
      try { this.ctx.close() } catch (e) { /* ignore */ }
    }
    this.ctx = null
    this.master = null
  }
}

let shared = null
/** 单例：整个应用共用一条音频总线，避免多实例抢占设备。 */
export function getSound() {
  if (!shared) shared = new SoundEngine(loadSoundPrefs())
  return shared
}
