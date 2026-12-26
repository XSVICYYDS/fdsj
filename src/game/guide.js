/**
 * 通关指引：纯只读计算，按当前状态推导阶段目标、进度、下一步建议与地点图鉴。
 *
 * 边界（重要）：
 *   - 不写任何状态，不触发 dispatch，不改产出/消耗/成本曲线。
 *   - 不替代玩家决策：只提供信息与导航目标，胜负仍由原有规则判定。
 *   - 一键前往的寻路在 travel.js 中实现，走同样的格子、耗同样的干粮、遇同样的事件。
 */
import { CFG } from './config.js'
import { POIS, ENDINGS, RES_NAMES } from './content.js'
import { dist, lampState, buildingCost, canAfford } from './state.js'

/** 与建造层同源的成本缺口描述：避免指引说「材料够了」而建造区却不渲染 */
function shortageText(state, cost) {
  const lack = Object.entries(cost)
    .filter(([k, v]) => (state.res[k] || 0) < v)
    .map(([k, v]) => `${RES_NAMES[k] || k}${v - (state.res[k] || 0)}`)
  return lack.length ? `还缺${lack.join('、')}` : ''
}

/** 结局条件说明：与 travel.js chooseEnding 的判定条件一一对应 */
export function endingInfo(state) {
  return [
    {
      key: 'A',
      title: ENDINGS.A.title,
      need: '击退界兽，点亮星门后跨过门槛',
      ok: !!(state.flags.beast && state.flags.starGate)
    },
    {
      key: 'B',
      title: ENDINGS.B.title,
      need: '击退界兽后转身回去，进入无尽模式',
      ok: !!state.flags.beast
    },
    {
      key: 'C',
      title: ENDINGS.C.title,
      need: '集齐 12 枚残片，吹熄手中的灯',
      ok: !!(state.flags.beast && state.frags.length === CFG.fragTotal)
    }
  ]
}

/**
 * 主线清单：把通关拆成可勾选的步骤。
 * done 只读取既有的状态字段，与引擎判定同源，不引入新的胜利条件。
 */
export function guidePlan(state) {
  const w = state.wallStock || { cores: 0, iron: 0, stone: 0 }
  const frags = state.frags.length
  const clamp = (cur, max) => ({ cur: Math.min(cur, max), max })
  const step = (id, title, done, detail, progress = null) =>
    ({ id, title, done: !!done, detail, progress })

  return [
    step('lamp', '守住灯火', state.flags.visitor,
      '点「添柴」让灯膛不低于 1。灯连续亮满 10 分钟后，墙外会来人。',
      clamp(Math.floor((state.lampBurnS || 0) / 60), 10)),
    step('visitor', '接纳第一位访客', state.people.length > 0 || state.flags.workshop,
      '有人来后才解锁棚屋、工坊等建筑；在「中型村落」分配居民干活。'),
    step('stake', '立起界桩', state.flags.stake,
      '先建工坊，再在生火间建「界桩」（方木 20 + 方石 10），之后才能出发去灰原。'),
    step('frag', '带回 8 枚残片', frags >= CFG.gate.fragRequired,
      '灰原上散布着 12 枚残片，坐标见「地点」。带回来即入账，无需卸料。',
      clamp(frags, CFG.gate.fragRequired)),
    step('core', '运回 4 枚核心', w.cores >= CFG.gate.cores,
      '东/西/南/北四座核心方在 (±28,0) 与 (0,±28)。带回背包后到界墙点「卸料」。',
      clamp(w.cores, CFG.gate.cores)),
    step('iron', '备齐 60 铁料', w.iron >= CFG.gate.iron,
      '铁料来自锈井、锈轨尽头或哑商交易；在界墙「卸料」后才计入墙下库存。',
      clamp(w.iron, CFG.gate.iron)),
    step('stone', '备齐 100 方石', w.stone >= CFG.gate.stone,
      '方石由采石居民产出，石堆也可拾取；同样需要在界墙卸料。',
      clamp(w.stone, CFG.gate.stone)),
    step('gate', '走到界墙建门', state.flags.gate,
      '残片 8 + 核心 4 + 铁料 60 + 方石 100 齐备后，到距方室 40 步的界墙点「建门」。'),
    step('beast', '击退界兽', state.flags.beast,
      '建门后立刻进入界兽战。胜率取决于护甲、武器与汤药，可在村落的武器栏备好。'),
    step('ending', '选择结局', !!state.ending,
      'A / B / C 三种结局，条件见下方「结局」。')
  ]
}

/** 地点图鉴：把 POI 按用途分类并标注获取状态，供玩家规划出行 */
export function guidePlaces(state) {
  const visited = state.travel.visited || []
  const ownedFrags = state.frags || []
  const pixels = state.pixels || []
  return POIS.map((p) => {
    let kind = '物资'
    let detail = ''
    let obtained = false
    if (p.core) {
      // 核心方同时带残片，按更稀缺的「核心」归类
      kind = '核心'
      detail = `界桩核心 ×1 · 残片其${p.frag}`
      obtained = ownedFrags.includes(p.frag)
    } else if (p.frag) {
      kind = '残片'
      detail = `残片其${p.frag}`
      obtained = ownedFrags.includes(p.frag)
    } else if (p.pixel) {
      kind = '颜色'
      detail = '彩色像素包（纯视觉）'
      obtained = pixels.includes(p.id)
    } else if (p.ship) {
      kind = '剧情'
      detail = '外星飞船 → 3D 星球'
      obtained = !!state.flags.planet3d
    } else if (p.loot) {
      kind = '物资'
      detail = Object.entries(p.loot).map(([k, n]) => `${RES_NAMES[k] || k} ×${n}`).join('、')
      obtained = visited.includes(p.id)
    }
    return {
      id: p.id, name: p.name, x: p.x, y: p.y,
      kind, detail, obtained,
      visited: visited.includes(p.id),
      explored: (state.intel?.explored || []).includes(p.id),
      distance: dist(p.x, p.y)
    }
  })
}

/**
 * 下一步建议：按紧急程度排序，只给一条最该做的事。
 * 判定顺序与引擎依赖链一致（灯 → 访客 → 界桩 → 残片 → 材料 → 建门 → 战斗 → 结局）。
 */
export function nextHint(state) {
  if (!state.started) return '点击「添柴」，点亮第一盏灯。'
  if (state.ending) return `已抵达结局「${state.title}」。可从设置里从头开始。`
  if (state.flags.beast) {
    return state.flags.starGate
      ? '星门已亮。走到门边点「跨过门槛」进入结局 A，或选 B / C。'
      : '界兽已退。跨过门槛可开启星门（结局 A），也可转身回去（B）或吹熄灯（C）。'
  }
  if (state.flags.gate) return '界兽挡在门前。先在村落备好武器与汤药，再迎战。'
  const lamp = lampState(state)
  if (lamp === 'out') return '灯已经熄了。立刻「添柴」，否则居民会离开。'
  if (!state.flags.visitor) {
    const mins = Math.floor((state.lampBurnS || 0) / 60)
    return `让灯一直亮着，等墙外的人来（已连续亮 ${mins}/10 分钟）。`
  }
  if (lamp === 'dim') return '灯焰很弱。先添柴，出门前务必让灯亮着。'
  if (!state.flags.stake) {
    const b = state.buildings
    if (!b.hut) return '先建「棚屋」容纳居民，再安排人拾柴、采石。'
    // 与 App.vue buildingKeys + state.js buildingVisible 同源判定：
    // 界桩需工坊前置 + 方木20/方石10；缺料或工坊未建时绝不说「材料够了」。
    const cost = buildingCost(state, 'stake')
    const lack = shortageText(state, cost)
    if (lack) return `${lack}，才够在生火间立「界桩」。`
    if (!state.flags.workshop) return '先建「工坊」，再回生火间点「界桩」。'
    return '材料够了，在生火间点「界桩」，打开通往灰原的路。'
  }
  const w = state.wallStock || { cores: 0, iron: 0, stone: 0 }
  if (state.frags.length < CFG.gate.fragRequired) {
    return `还差 ${CFG.gate.fragRequired - state.frags.length} 枚残片。打开「指引 → 地点」，一键前往标注「残片」的坐标。`
  }
  if (w.cores < CFG.gate.cores) {
    return `还差 ${CFG.gate.cores - w.cores} 枚核心。去四座核心方（±28,0 与 0,±28），带回后到界墙「卸料」。`
  }
  if (w.iron < CFG.gate.iron) {
    return `墙下铁料 ${w.iron}/${CFG.gate.iron}。去锈井 (12,-6) 或锈轨尽头 (-22,8)，回来在界墙卸料。`
  }
  if (w.stone < CFG.gate.stone) {
    return `墙下方石 ${w.stone}/${CFG.gate.stone}。安排居民采石或去石堆 (16,4)，回来在界墙卸料。`
  }
  if (dist(state.travel.x, state.travel.y) !== CFG.wallDistance) {
    return '材料已齐。前往界墙（距方室 40 步），可用「指引 → 地点 → 界墙」一键前往。'
  }
  return '材料与位置都满足了。点「建门」，准备迎战界兽。'
}

/** 指引面板的一句话状态摘要 */
export function guideSummary(state, plan) {
  // 可选传入已算好的 plan，避免调用方重复执行 guidePlan（面板打开时每秒心跳都会触发）。
  const steps = plan || guidePlan(state)
  const done = steps.filter((x) => x.done).length
  return `通关进度 ${done}/10 · ${state.frags.length}/12 残片`
}
