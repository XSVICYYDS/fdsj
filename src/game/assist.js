/**
 * 辅助模式渐弱：三重机制叠加，让辅助随使用与时间自然衰减，避免玩家全程依赖而失去体验。
 *   1) 用得越多越弱：每次使用一键前往，assist.uses +1，强度随之下降。
 *   2) 随进度渐弱：随天数与已得残片增加，强度自然下降。
 *   3) 需要付出：每次使用消耗少量纤维（fiber），资源不足则不可用。
 *
 * 边界：
 *   - 只改 assist 计数与 fiber 扣除，不碰产出/消耗/成本曲线，不改胜负判定。
 *   - 全部为纯计算或最小状态写入，提示精度由 UI 层按 strength 渲染。
 */
import { CALENDAR } from './config.js'

/** 三档强度：2=精确（坐标+一键前往），1=模糊（区域提示），0=极简（方向） */
export const ASSIST_MAX = 2

/** 单次一键前往的纤维成本：随使用次数递增，形成"越用越贵" */
export function assistCost(state) {
  const uses = state.assist?.uses || 0
  return 1 + Math.floor(uses / 5)      // 每 5 次 +1 纤维
}

/**
 * 计算当前辅助强度（0..2）。
 * - 基础 2 档
 * - 使用次数：每 8 次 -1
 * - 游戏进度：过了 90 天 -1，过了 180 天再 -1
 * 下限 0，上限 2。玩家可设置关闭渐弱（state.assist.fade=false 时恒为 2）。
 */
export function assistStrength(state) {
  if (state.assist && state.assist.fade === false) return ASSIST_MAX
  let strength = ASSIST_MAX
  const uses = state.assist?.uses || 0
  strength -= Math.floor(uses / 8)
  const day = Math.floor((state.t || 0) / CALENDAR.daySeconds) + 1
  if (day > 180) strength -= 2
  else if (day > 90) strength -= 1
  // 残片过半也削弱（说明玩家已熟悉探索）
  if ((state.frags?.length || 0) >= 6) strength -= 1
  return Math.max(0, Math.min(ASSIST_MAX, strength))
}

/** 强度对应的中文档位名 */
export function assistLevelName(strength) {
  return ['极简', '模糊', '精确'][Math.max(0, Math.min(ASSIST_MAX, strength))] || '极简'
}

/**
 * 按强度把精确坐标提示改写为模糊提示。
 * strength=2 原样返回；1 只给大致距离；0 只给方向。
 */
export function softenHint(text, x, y, strength) {
  if (strength >= ASSIST_MAX || !text) return text
  if (strength === 1) {
    const d = Math.abs(x) + Math.abs(y)
    const band = d < 15 ? '近处' : d < 30 ? '中段' : '远处'
    return `${band}有一处（约 ${d} 步），具体位置需要自己找。`
  }
  const ew = x > 0 ? '东' : x < 0 ? '西' : ''
  const ns = y > 0 ? '南' : y < 0 ? '北' : ''
  return `往${ew || ns}${ns ? '偏' + ns : ''}走走看。`
}

/** 是否允许一键前往：强度>0 且纤维足够 */
export function canUseAssist(state) {
  return assistStrength(state) > 0 && (state.res?.fiber || 0) >= assistCost(state)
}

/**
 * 消耗一次辅助：+uses、-fiber。返回是否成功。
 * 只写这两个字段，不改任何资源产出逻辑。
 */
export function consumeAssist(state) {
  if (!canUseAssist(state)) return false
  const cost = assistCost(state)
  if (!state.assist) state.assist = { uses: 0, fade: true }
  state.assist.uses = (state.assist.uses || 0) + 1
  state.res.fiber -= cost
  return true
}
