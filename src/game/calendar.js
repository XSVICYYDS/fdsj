import { CALENDAR } from './config.js'

/**
 * 日历换算（纯函数，无副作用）。
 *
 * 时间基准：1 游戏秒 = 1 现实秒（1 倍速）。
 * 一天 = 24 分钟 = 1440 秒；共 360 天 = 518400 秒 = 144 小时。
 * 2 倍速时每秒推进 2 游戏秒，全程压缩到 72 小时。
 *
 * 这里只推导「第几天 / 第几时段 / 还剩多久」，不参与任何资源结算，
 * 因此原有产出、消耗、成本曲线零改动。
 */

/** 第几天（从 1 起），封顶在总天数 */
export function dayOf(t) {
  return Math.min(CALENDAR.totalDays, Math.floor(Math.max(0, t) / CALENDAR.daySeconds) + 1)
}

/** 天内已过秒数（0..1439） */
export function secondOfDay(t) {
  const s = Math.max(0, t) % CALENDAR.daySeconds
  return s
}

/**
 * 时段：一天 1440 游戏秒四等分，与昼夜对半严格对齐。
 * 一天从 06:00 天亮开始，因此前两段（0-720 秒）全亮、后两段（720-1440 秒）全暗，
 * 时段名与画面明暗始终一致：清晨/正午为白，黄昏/深夜为黑。
 */
const WATCHES = ['清晨', '正午', '黄昏', '深夜']
export function watchOf(t) {
  const seg = Math.floor(secondOfDay(t) / (CALENDAR.daySeconds / 4))
  return WATCHES[seg % WATCHES.length]
}

/**
 * 天内时钟文本（映射为 24 小时制）：1440 游戏秒 = 一天 24 小时，
 * 即每 60 游戏秒 = 1 小时。一天从 06:00 天亮起算，
 * 所以 0 秒 = 06:00，360 秒 = 12:00，720 秒 = 18:00（入夜），1080 秒 = 00:00。
 */
export function clockOf(t) {
  const s = secondOfDay(t)
  const totalMin = 6 * 60 + s        // 06:00 起算
  const h = Math.floor(totalMin / 60) % 24
  const m = totalMin % 60            // 每 1 游戏秒 = 1 分钟
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** 全程进度百分比（0..100），封顶 100 */
export function progressPct(t) {
  const p = Math.max(0, t) / CALENDAR.totalSeconds
  return Math.max(0, Math.min(100, Math.round(p * 100)))
}

/** 剩余天数（含当前天），走满 360 天时为 0 */
export function daysLeft(t) {
  if (Math.max(0, t) >= CALENDAR.totalSeconds) return 0
  return Math.max(1, CALENDAR.totalDays - dayOf(t) + 1)
}

/** 剩余现实时长文本，按当前倍速折算；formatDuration 与界面共用 */
export function remainRealText(t, speed = 1) {
  const left = Math.max(0, CALENDAR.totalSeconds - Math.max(0, t))
  const sec = Math.floor(left / Math.max(1, speed))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  return h > 0 ? `${h}时${String(m).padStart(2, '0')}分` : `${m}分`
}

/**
 * 是否白天：一天 24 分钟，前 12 分钟白天，后 12 分钟黑夜。
 * 纯推导，不参与任何数值结算。
 */
export function isDaylight(t) {
  return secondOfDay(t) < CALENDAR.daySeconds / 2
}

/** 一次性给出界面所需的全部日历字段 */
export function dayInfo(t, speed = 1) {
  return {
    day: dayOf(t),
    totalDays: CALENDAR.totalDays,
    clock: clockOf(t),
    watch: watchOf(t),
    daylight: isDaylight(t),
    pct: progressPct(t),
    daysLeft: daysLeft(t),
    remain: remainRealText(t, speed)
  }
}
