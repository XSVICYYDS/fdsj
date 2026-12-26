/**
 * 背景音乐：多曲目 + 场景自动推荐 + 自定义上传。
 * 边界：不读写游戏状态、不改任何数值；偏好独立存储，与游戏存档完全隔离。
 * 浏览器自动播放策略下，start() 只在用户手势路径中被调用。
 */

export const MUSIC_KEY = 'fang-world-music-v1'

export const MUSIC_LEVELS = [
  { key: 'low', label: '轻', value: 0.18 },
  { key: 'mid', label: '中', value: 0.35 },
  { key: 'high', label: '响', value: 0.6 }
]
const LEVEL_VALUE = { low: 0.18, mid: 0.35, high: 0.6 }

/** 内置曲目：id 对应 public/audio/<file>，scene 为自动推荐时匹配的场景 */
export const TRACKS = [
  { id: 'room', name: '方室日常', file: './audio/room.mp3', scene: 'room', mood: '温暖而孤独' },
  { id: 'night', name: '深夜危机', file: './audio/night.mp3', scene: 'night', mood: '压抑、紧张' },
  { id: 'field', name: '灰原探索', file: './audio/field.mp3', scene: 'field', mood: '空灵、辽阔' },
  { id: 'lamp', name: '守灯人', file: './audio/lamp.mp3', scene: 'endgame', mood: '克制、坚守' },
  { id: 'ending', name: '远征结局', file: './audio/ending.mp3', scene: 'ending', mood: '推进、释然' },
  { id: 'custom', name: '自定义音乐', file: '', scene: 'custom', mood: '上传你自己的音乐' }
]
const TRACK_IDS = TRACKS.map((t) => t.id)
/** 旧版曲目 id → 新曲目：保留老玩家已选的曲目偏好 */
const LEGACY_TRACKS = { spring: 'room', drone: 'night', piano: 'field', beginning: 'lamp' }

export function defaultMusicPrefs() {
  return { enabled: true, level: 'mid', auto: true, track: 'room' }
}

export function normalizeMusicPrefs(raw) {
  const d = defaultMusicPrefs()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d
  const track = TRACK_IDS.includes(raw.track) ? raw.track : (LEGACY_TRACKS[raw.track] || d.track)
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : d.enabled,
    level: Object.prototype.hasOwnProperty.call(LEVEL_VALUE, raw.level) ? raw.level : d.level,
    auto: typeof raw.auto === 'boolean' ? raw.auto : d.auto,
    track
  }
}

export function loadMusicPrefs() {
  try {
    if (typeof localStorage === 'undefined') return defaultMusicPrefs()
    const raw = localStorage.getItem(MUSIC_KEY)
    return raw ? normalizeMusicPrefs(JSON.parse(raw)) : defaultMusicPrefs()
  } catch (e) {
    return defaultMusicPrefs()
  }
}

export function saveMusicPrefs(prefs) {
  try {
    if (typeof localStorage === 'undefined') return false
    // 自定义音乐的 Blob URL 不持久化（刷新即失效），只存偏好字段。
    localStorage.setItem(MUSIC_KEY, JSON.stringify(normalizeMusicPrefs(prefs)))
    return true
  } catch (e) {
    return false
  }
}

export function musicVolume(level) {
  return LEVEL_VALUE[level] ?? LEVEL_VALUE.mid
}

/**
 * 场景自动推荐：根据游戏状态选出最合适的曲目 id。
 * 纯函数，不写状态、不改数值。判定顺序：结局 > 夜晚危机 > 灰原 > 终局 > 日常。
 */
export function recommendTrack(view) {
  if (!view) return 'room'
  if (view.ending) return 'ending'       // 结局 A / C：远征结局
  if (view.endless) return 'lamp'        // 结局 B 无尽：守灯人
  if (view.dusk) return 'night'          // 深夜：灯焰低 / 阴影靠近 / 夜晚
  if (view.inField) return 'field'       // 灰原探索
  if (view.endgame) return 'lamp'        // 建门 / 界墙 / 星球：守灯人
  return 'room'                          // 方室日常
}

export class MusicEngine {
  constructor(prefs = loadMusicPrefs()) {
    this.prefs = normalizeMusicPrefs(prefs)
    this.el = null
    this.userActed = false
    this.currentTrack = null
    this.customUrl = ''
    this.fading = null
    this.fadeIn = null
  }

  attach(el) {
    this.el = el || null
    if (!this.el) return
    try {
      this.el.loop = true
      this.el.volume = musicVolume(this.prefs.level)
      // 不预下载：BGM 受浏览器自动播放策略约束，必须等首次手势才加载与播放
      this.el.preload = 'none'
    } catch (e) { /* ignore */ }
  }

  /** 首次用户手势后调用；重复调用安全，不会叠加播放。 */
  start() {
    this.userActed = true
    if (!this.prefs.enabled || !this.el) return false
    try {
      // 首次手势才赋 src 并 load()，避免首屏即下载 1.2 MB 的 room.mp3
      if (!this.el.src) this.switchTo(this.currentTrack || 'room')
      if (!this.el.paused) return true
      const p = this.el.play()
      if (p && typeof p.catch === 'function') p.catch(() => {})
      return true
    } catch (e) {
      return false
    }
  }

  /** 解析曲目 id 到实际 src；自定义曲使用已上传的 Blob URL。 */
  srcOf(id) {
    if (id === 'custom') return this.customUrl || ''
    // 单文件版：HTML 里预置了隐藏 <audio id="bgm-<id>">，其内部 src 已内联为 data URI，
    // 直接复用可避免 JS 里重复内联同一份音频（体积从 ~9MB 降到 ~6MB）。
    if (typeof document !== 'undefined') {
      const el = document.getElementById('bgm-' + id)
      if (el && el.src) return el.src
    }
    const t = TRACKS.find((x) => x.id === id)
    return t ? t.file : ''
  }

  /** 清除所有淡入淡出定时器，避免切换竞态。 */
  clearFades() {
    if (this.fading) { clearInterval(this.fading); this.fading = null }
    if (this.fadeIn) { clearInterval(this.fadeIn); this.fadeIn = null }
  }

  /**
   * 切换曲目：先淡出到 0，换 src 后淡入到目标音量。
   * 同一曲目不重复切换，避免打断播放。
   */
  switchTo(id) {
    const src = this.srcOf(id)
    if (!src || !this.el) return false
    if (this.currentTrack === id && !this.el.paused) return false
    this.currentTrack = id
    const target = musicVolume(this.prefs.level)
    this.clearFades()
    try {
      if (this.el.paused) {
        // 尚未播放：直接换源，等 start() 触发
        this.el.src = src
        this.el.load()
        return true
      }
      // 已在播放：淡出 → 换源 → 淡入
      const step = 0.05
      let v = this.el.volume
      this.fading = setInterval(() => {
        v = Math.max(0, v - step)
        this.el.volume = v
        if (v <= 0) {
          clearInterval(this.fading)
          this.fading = null
          this.el.src = src
          this.el.load()
          const p = this.el.play()
          if (p && typeof p.catch === 'function') p.catch(() => {})
          let v2 = 0
          this.fadeIn = setInterval(() => {
            v2 = Math.min(target, v2 + step)
            this.el.volume = v2
            if (v2 >= target) { clearInterval(this.fadeIn); this.fadeIn = null }
          }, 40)
        }
      }, 40)
      return true
    } catch (e) {
      return false
    }
  }

  /** 上传自定义音乐：接收本地 File，创建 Blob URL（仅当前会话有效）。 */
  setCustomFile(file) {
    if (!file) return false
    try {
      if (this.customUrl) URL.revokeObjectURL(this.customUrl)
      this.customUrl = URL.createObjectURL(file)
      return true
    } catch (e) {
      return false
    }
  }

  setPrefs(prefs) {
    this.prefs = normalizeMusicPrefs(prefs)
    if (!this.el) return
    try {
      this.el.volume = musicVolume(this.prefs.level)
      if (!this.prefs.enabled) this.el.pause()
      else if (this.userActed) this.start()
    } catch (e) { /* ignore */ }
  }

  /** 页面切到后台时暂停，回来后恢复；不写入偏好。 */
  pause() {
    try { if (this.el) this.el.pause() } catch (e) { /* ignore */ }
  }

  resume() {
    if (this.el && this.prefs.enabled && this.userActed) this.start()
  }

  dispose() {
    this.pause()
    this.clearFades()
    if (this.customUrl) {
      try { URL.revokeObjectURL(this.customUrl) } catch (e) { /* ignore */ }
      this.customUrl = ''
    }
    this.el = null
  }
}

let shared = null
export function getMusic() {
  if (!shared) shared = new MusicEngine(loadMusicPrefs())
  return shared
}
