import { CFG } from './config.js'

/**
 * 任务桥接层（纯函数，不 import 任何有状态的模块，避免循环依赖）。
 *
 * 设计要点：主游戏（《小黑屋》式经营）是唯一主界面，四个小游戏是它的四种「行动」。
 * 玩家在主界面触发某个节点 → 该节点变成一个 mission → iframe 里玩小游戏 →
 * 结果回写主游戏的资源账本。小游戏不是外挂关卡，而是主游戏的一部分。
 */

/** 四类任务与四阶段的固定映射 */
export const MISSION_STAGE = {
  combat: 1,    // 遭遇：灰原上撞见阴影/界兽 → 火柴人拳击
  raid: 2,      // 守夜：阴影贴着格子线靠近 → 塔防
  expedition: 3, // 远行：驾履带车穿越灰原 → 坦克
  finale: 4     // 门后：跨过门槛之后的世界 → 3D 体素
}

export const MISSION_TITLE = {
  combat: '它挡在面前',
  raid: '阴影贴着格子线靠近',
  expedition: '履带碾过灰原',
  finale: '门后'
}

/** 敌人强度 → 拳击对手等级（1–12）。原作数值不动，这里只做展示层换算。 */
const ENEMY_LEVEL = { shade: 3, warden: 6, beast: 10 }
export function combatLevel(key) {
  return ENEMY_LEVEL[key] || 3
}

/** 来袭强度 → 塔防难度档位。atk 越高，难度越高。 */
export function raidDifficulty(atk) {
  if (atk >= 10) return 'hard'
  if (atk >= 5) return 'normal'
  return 'easy'
}

/** 塔防波数：固定 3 波，够短，不打断经营节奏 */
export const RAID_WAVES = 3

/** 远征靶车数：每次 3–6 辆，一辆 = 一方 */
export function expeditionTargets(state) {
  return Math.max(3, Math.min(6, 3 + Math.floor(state.t / 3600)))
}

/** 门后星门校准：沿用整合文档的 500 格 */
export const FINALE_DISTANCE = 500

/**
 * 生成一个任务对象。ctx 里放结算所需的上下文（敌种、奖励、来袭强度等）。
 * params 会序列化进 iframe 的 query，子游戏据此调整难度。
 */
export function buildMission(kind, ctx = {}) {
  const stage = MISSION_STAGE[kind]
  if (!stage) return null
  const mission = {
    kind,
    stage,
    title: MISSION_TITLE[kind],
    startedAt: 0,
    ctx: { ...ctx },
    params: {}
  }
  if (kind === 'combat') {
    mission.params = { level: combatLevel(ctx.key), enemy: ctx.key }
    mission.goal = `击倒${CFG.combat.enemies[ctx.key]?.name || '它'}`
  } else if (kind === 'raid') {
    mission.params = { waves: RAID_WAVES, difficulty: raidDifficulty(ctx.atk || 0) }
    mission.goal = `守住 ${RAID_WAVES} 波`
  } else if (kind === 'expedition') {
    mission.params = { targets: ctx.targets || 3 }
    mission.goal = `击毁 ${mission.params.targets} 辆靶车`
  } else if (kind === 'finale') {
    mission.params = { distance: FINALE_DISTANCE }
    mission.goal = `走到星门（${FINALE_DISTANCE} 格）`
  }
  return mission
}

/** 子游戏入口地址。base 用相对路径，dev 与 dist 都能命中。 */
export function missionUrl(mission) {
  const q = new URLSearchParams({ host: '1', stage: String(mission.stage), ...mapParams(mission.params) })
  return `./integration/stages/stage${mission.stage}/index.html?${q.toString()}`
}

function mapParams(params) {
  const out = {}
  for (const [k, v] of Object.entries(params)) out[k] = String(v)
  return out
}

/**
 * 任务进度的人话描述，用于覆盖层顶部的实时目标条。
 * 返回 { label, value, max } 或 null（无进度概念时）。
 */
export function missionProgressText(mission, progress) {
  if (!mission) return null
  if (mission.kind === 'combat') {
    const hp = Math.max(0, Math.round(progress.enemyHp ?? 100))
    const max = Math.max(1, Math.round(progress.enemyHpMax ?? 100))
    return { label: '它还剩', value: hp, max, text: `${hp}` }
  }
  if (mission.kind === 'raid') {
    const waves = Math.min(RAID_WAVES, progress.waves || 0)
    const lives = Math.max(0, progress.lives ?? 0)
    return { label: '波次', value: waves, max: RAID_WAVES, text: `${waves}/${RAID_WAVES} · 命 ${lives}` }
  }
  if (mission.kind === 'expedition') {
    const kills = Math.max(0, progress.kills || 0)
    const max = mission.params.targets
    return { label: '里程', value: Math.min(kills, max), max, text: `${Math.min(kills, max)}/${max} 方` }
  }
  if (mission.kind === 'finale') {
    const d = Math.max(0, Math.round(progress.distance || 0))
    return { label: '星门', value: Math.min(d, FINALE_DISTANCE), max: FINALE_DISTANCE, text: `${Math.min(d, FINALE_DISTANCE)}/${FINALE_DISTANCE}` }
  }
  return null
}
