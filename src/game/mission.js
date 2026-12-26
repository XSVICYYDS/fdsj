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
  combat: 1,    // 遭遇：灰原上撞见阴影/界兽 → 火柴人拳击（徒手阶段）
  raid: 2,      // 守夜：阴影贴着格子线靠近 → 塔防（房屋/村落/小镇场景）
  expedition: 3, // 远行：驾履带车穿越灰原 → 坦克
  finale: 4,    // 门后：跨过门槛之后的世界 → 3D 体素
  tunnel: 5,    // 隧道：独立 Tunnel 场景 → 12 关坑人陷阱跑酷
  shooter: 1,   // 剑类武器解锁瞬间 → 火柴人射击（复用 stage1 引擎，mode=shooter）
  planet: 4     // 外星飞船剧情完成后 → 3D 星球逃离（复用 stage4 体素场景）
}

export const MISSION_TITLE = {
  combat: '它挡在面前',
  raid: '阴影贴着格子线靠近',
  expedition: '履带碾过灰原',
  finale: '门后',
  tunnel: '隧道',
  shooter: '剑出鞘',
  planet: '星球逃离'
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
    // 主游戏的攻击/生命/护甲/汤药随任务下发给拳击小游戏，装备投资在战斗中真实生效
    mission.params = {
      level: combatLevel(ctx.key),
      enemy: ctx.key,
      atk: Number.isFinite(ctx.atk) ? ctx.atk : CFG.combat.playerBaseAtk,
      hp: Number.isFinite(ctx.hp) ? ctx.hp : CFG.combat.playerHp,
      armor: Number.isFinite(ctx.armor) ? ctx.armor : 0,
      potions: Number.isFinite(ctx.potions) ? ctx.potions : 0
    }
    mission.goal = `击倒${CFG.combat.enemies[ctx.key]?.name || '它'}`
  } else if (kind === 'raid') {
    // 守夜人数与防御值决定塔防开局资源：招的人越多，开局越宽裕
    mission.params = {
      waves: RAID_WAVES,
      difficulty: raidDifficulty(ctx.atk || 0),
      guards: Number.isFinite(ctx.guards) ? ctx.guards : 0,
      def: Number.isFinite(ctx.def) ? ctx.def : 0
    }
    mission.goal = `守住 ${RAID_WAVES} 波`
  } else if (kind === 'expedition') {
    mission.params = { targets: ctx.targets || 3 }
    mission.goal = `击毁 ${mission.params.targets} 辆靶车`
  } else if (kind === 'finale') {
    mission.params = { distance: FINALE_DISTANCE }
    mission.goal = `走到星门（${FINALE_DISTANCE} 格）`
  } else if (kind === 'tunnel') {
    // 隧道 12 关坑人陷阱：一次跑 3 关，够短，失败也能拿到已过关数
    const levels = Math.max(1, Math.min(12, ctx.levels || 3))
    mission.params = { levels, mode: '12levels' }
    mission.goal = `通过 ${levels} 关`
  } else if (kind === 'shooter') {
    // 剑类武器解锁：火柴人射击，击倒 5 个目标
    const targets = Math.max(3, Math.min(12, ctx.targets || 5))
    mission.params = { mode: 'shooter', targets, level: ctx.level || 4 }
    mission.goal = `击倒 ${targets} 个目标`
  } else if (kind === 'planet') {
    // 3D 星球逃离：复用体素场景，目标距离比门后短，作为 2D→3D 的体验节点
    const distance = Math.max(20, Math.min(FINALE_DISTANCE, ctx.distance || CFG.discovery?.planetDistance || 60))
    mission.params = { distance }
    mission.goal = `走到星球边缘（${distance} 格）`
  }
  return mission
}

/** 子游戏入口地址。base 用相对路径，dev 与 dist 都能命中；nonce 供沙箱化 iframe 做消息同源校验。 */
export function missionUrl(mission, nonce = '') {
  const q = new URLSearchParams({ host: '1', stage: String(mission.stage), ...mapParams(mission.params) })
  if (nonce) q.set('nonce', nonce)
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
    // 未收到小游戏上报时，用主游戏里这只敌人的真实血量兜底，避免开局闪出假的 100
    const realHp = CFG.combat.enemies[mission.ctx?.key]?.hp || 6
    const hp = Math.max(0, Math.round(progress.enemyHp ?? realHp))
    const max = Math.max(1, Math.round(progress.enemyHpMax ?? realHp))
    return { label: '它还剩', value: hp, max, text: `${hp}/${max}` }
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
  if (mission.kind === 'tunnel') {
    const cleared = Math.max(0, Math.round(progress.cleared || 0))
    const max = Math.max(1, mission.params.levels)
    return { label: '隧道', value: Math.min(cleared, max), max, text: `${Math.min(cleared, max)}/${max} 关` }
  }
  if (mission.kind === 'shooter') {
    const kills = Math.max(0, Math.round(progress.kills || 0))
    const max = Math.max(1, mission.params.targets)
    return { label: '击倒', value: Math.min(kills, max), max, text: `${Math.min(kills, max)}/${max}` }
  }
  if (mission.kind === 'planet') {
    const d = Math.max(0, Math.round(progress.distance || 0))
    const max = Math.max(1, mission.params.distance)
    return { label: '星球', value: Math.min(d, max), max, text: `${Math.min(d, max)}/${max}` }
  }
  return null
}

/**
 * 结算回主界面后的可见反馈：一句话说清「这一局给账本带来了什么」。
 * 只读取结算数据，不改变任何状态；文案沿用《小黑屋》式观察句。
 */
export function missionOutcomeText(mission, progress) {
  if (!mission) return ''
  const p = progress || {}
  if (mission.kind === 'combat') {
    if (p.forfeit) return '你退走了。灰原还在原处。'
    if (p.win) {
      const reward = mission.ctx && mission.ctx.reward
      if (reward && reward.frag) return '它散开了。手里多了一块残片。'
      if (reward && reward.core) return '它散开了。你取下了一枚核心。'
      if (mission.ctx && mission.ctx.key === 'beast') return '界兽不动了。门等着一个回答。'
      return '它散开了。'
    }
    return '你在灰原上醒来。'
  }
  if (mission.kind === 'raid') {
    const waves = Math.max(0, Math.round(p.waves || 0))
    const total = Math.max(1, Math.round(p.totalWaves || mission.params.waves || RAID_WAVES))
    if (p.forfeit) return '你从墙边退开。阴影散进格子线里。'
    if (waves >= total) return `一格都没让进来。守住了 ${waves} 波。`
    if (waves === 0) return '阴影越过了格子线。柴薪少了。'
    return `守住了 ${waves}/${total} 波。柴薪少了。`
  }
  if (mission.kind === 'expedition') {
    const kills = Math.max(0, Math.round(p.kills || 0))
    return kills > 0 ? `履带车带回 ${kills} 方里程。` : '履带车空着回来了。'
  }
  if (mission.kind === 'finale') {
    const d = Math.max(0, Math.round(p.distance || 0))
    if (p.reached || d >= FINALE_DISTANCE) return '门后走到尽头。星门亮着。'
    return `门后走了 ${d} 格。星门还很远。`
  }
  if (mission.kind === 'tunnel') {
    const cleared = Math.max(0, Math.round(p.cleared || 0))
    if (p.forfeit) return '你从隧道里退出来。坑还在原处。'
    return cleared > 0 ? `隧道里过了 ${cleared} 关。墙皮上多了几道印子。` : '隧道太深，你没有走过去。'
  }
  if (mission.kind === 'shooter') {
    const kills = Math.max(0, Math.round(p.kills || 0))
    if (p.forfeit) return '你收起剑。远处的靶子还在。'
    return kills > 0 ? `剑出鞘，倒下 ${kills} 个。` : '剑出鞘，风声而已。'
  }
  if (mission.kind === 'planet') {
    const d = Math.max(0, Math.round(p.distance || 0))
    const max = Math.max(1, mission.params.distance)
    if (p.forfeit) return '你从星球上退回来。灰原还在原处。'
    if (d >= max) return '你走到了星球边缘。天是彩色的。'
    return `在星球上走了 ${d} 格。边缘还很远。`
  }
  return ''
}
