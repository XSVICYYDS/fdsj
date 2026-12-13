<script setup>
import { reactive, ref, computed, watch, onMounted, onUnmounted } from 'vue'
import MissionFrame from './components/MissionFrame.vue'
import { CFG } from './game/config.js'
import { ENDINGS, EVENTS, JOB_NAMES, RES_NAMES, POIS, FRAGMENTS, OPENING } from './game/content.js'
import {
  createInitialState, loadGame, saveGame, clearSave, RES_KEYS, BAG_KEYS, resourceCap, buildingCost,
  lampState, housingCap, jobAvailable, effectiveWorkers, rectRadius, carryCap, bagWeight,
  markLine, playerAttack, hpMax, defense, dispatch, advanceRealSecond, setSpeed, canAfford,
  missionOutcomeText, dayInfo, autoActionForCode, setAutoEnabled, AUTO_ACTION_NAMES,
  exportSave, importSave, dismissEvent, phase
} from './game/index.js'
import { MISSION_TITLE } from './game/mission.js'

// 记下首次读档结果：没有存档说明是新档，需要先播 A01 开场动画
const bootSave = loadGame()
const s = reactive(bootSave || createInitialState())
const tab = ref('room')
const travelOpen = ref(s.travel.x !== 0 || s.travel.y !== 0 || s.travel.autoPath.length > 0)
let timer = null
let lastSavedAt = 0
// 日志在状态里按时间正序存放，界面只取最近 4 行
const LOG_TAIL = 4

const zh = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']
function numZh(n) { return zh[n] ?? String(n) }

const lampText = computed(() => {
  const name = { bright: '明', dim: '微', out: '熄' }[lampState(s)]
  return `灯：${name}（${s.chamber}）`
})
const minuteText = computed(() => `第 ${Math.floor(s.t / 60) + 1} 分钟`)
const cal = computed(() => dayInfo(s.t, s.speed))
const dayText = computed(() => `第 ${cal.value.day}/${cal.value.totalDays} 天`)
const clockText = computed(() => `${cal.value.watch} ${cal.value.clock}`)
function toggleSpeed() {
  if (setSpeed(s, s.speed === 1 ? 2 : 1)) {
    saveGame(s)
    lastSavedAt = s.t
  }
}
const radiusText = computed(() => `裁剪半径 ${rectRadius(s)}`)
const CD_TOTAL = {
  feed: CFG.lamp.feedCd, scavenge: CFG.actions.scavenge.cd, listen: CFG.actions.listen.cd,
  gather: CFG.actions.gather.cd, whittle: CFG.actions.whittle.cd, craft: CFG.actions.craft.cd,
  move: CFG.travel.stepS, fast: 10
}
function cdPct(key) {
  const total = CD_TOTAL[key] || 1
  return Math.max(0, Math.min(100, Math.round((1 - (s.cd[key] || 0) / total) * 100)))
}
// 库存只显示真正拥有的资源（n>0），数量为 0 的项和空框都不渲染
const resRows = computed(() => RES_KEYS.map((k) => {
  const cap = resourceCap(s, k)
  return { key: k, name: RES_NAMES[k], n: s.res[k], cap }
}).filter((r) => r.n > 0))
const bagRows = computed(() => [...RES_KEYS, 'frag', 'core']
  .filter((k) => s.travel.bag[k] > 0)
  .map((k) => ({ key: k, name: RES_NAMES[k] || (k === 'frag' ? '残片' : '界桩核心'), n: s.travel.bag[k] })))
const markText = computed(() => markLine(s))
const cooldown = (key) => s.cd[key] > 0 ? `（${s.cd[key]}s）` : ''

const basicBuildings = ['woodpile', 'hut', 'stonehouse', 'trap', 'stove', 'rack', 'silo', 'jar']
const buildingKeys = computed(() => {
  if (!s.flags.visitor) return []
  const keys = [...basicBuildings]
  if (s.buildings.hut > 0) keys.push('workshop')
  if (s.flags.workshop) keys.push('survey', 'stake')
  return keys
})
function shortage(cost) {
  const lack = Object.entries(cost).filter(([k, v]) => s.res[k] < v).map(([k, v]) => `${RES_NAMES[k]}缺${v - s.res[k]}`)
  return lack.length ? ` · ${lack.join(' ')}` : ''
}
const buildings = computed(() => buildingKeys.value.map((key) => {
  const def = CFG.buildings[key]
  const cost = buildingCost(s, key)
  const costText = Object.entries(cost).map(([k, v]) => `${RES_NAMES[k]}${v}`).join(' + ')
  return { key, name: def.name, count: s.buildings[key], max: def.max, costText,
    full: s.buildings[key] >= def.max, afford: canAfford(s, cost), lack: shortage(cost) }
}))
const craftKeys = Object.keys(CFG.crafts)
const crafts = computed(() => craftKeys.map((key) => {
  const c = CFG.crafts[key]
  const cost = key === 'pack'
    ? { fiber: Math.floor(c.cost.fiber * c.mult ** s.inventory.pack) }
    : c.cost
  return {
    key, name: c.name,
    costText: Object.entries(cost).map(([k, v]) => `${RES_NAMES[k]}${v}`).join(' + '),
    full: (key === 'pack' && s.inventory.pack >= c.max) || (key === 'tank' && s.flags.tank),
    afford: canAfford(s, cost), lack: shortage(cost)
  }
}))
const availableJobs = computed(() =>
  ['idle', 'fuel', 'stone', 'iron', 'cook', 'guard', 'survey'].filter((j) => jobAvailable(s, j)))
const collectedFrags = computed(() => [...s.frags].sort((a, b) => a - b))
const surveyActive = computed(() => s.flags.survey && effectiveWorkers(s, 'survey') > 0)
const visitedPOIs = computed(() => s.travel.visited.map((id) => {
  const p = POIS.find((x) => x.id === id)
  return p ? `${p.name} (${p.x},${p.y})` : id
}))
const currentEvent = computed(() => {
  if (!s.event.current) return null
  const ev = EVENTS.find((e) => e.id === s.event.current.id)
  return { id: s.event.current.id, text: s.event.current.text, options: ev?.options || ['知道了'] }
})
const merchantEvent = computed(() => currentEvent.value?.id === 'merchant' ? currentEvent.value : null)
// 模态事件：哑商仍在第三栏购买区，其余事件走居中弹窗
const modalEvent = computed(() => {
  const ev = currentEvent.value
  return ev && ev.id !== 'merchant' ? ev : null
})
// 哑商报价：成本取自 CFG.merchant，与结算、文案同源；付不起的条目置灰
const merchantOptions = computed(() => {
  if (!merchantEvent.value) return []
  return merchantEvent.value.options.map((text, i) => {
    const offer = CFG.merchant.offers[i]
    return { text, ok: !offer || canAfford(s, offer.cost) }
  })
})
const enemyName = computed(() => s.combat ? CFG.combat.enemies[s.combat.key].name : '')
const atWall = computed(() => Math.abs(s.travel.x) + Math.abs(s.travel.y) === CFG.wallDistance)
const gateVisible = computed(() => atWall.value && s.frags.length >= CFG.gate.fragRequired && !s.flags.gate)
const inField = computed(() => s.travel.x !== 0 || s.travel.y !== 0)
const freeSpace = computed(() => Math.max(0, carryCap(s) - bagWeight(s.travel.bag)))

function formatDuration(sec) {
  const total = Math.max(0, Math.floor(sec))
  return `${Math.floor(total / 60)}分${String(total % 60).padStart(2, '0')}秒`
}
const burnRate = computed(() => (s.t < s.event.rainUntil ? CFG.lamp.burnTickRain : CFG.lamp.burnTickDry))
const lampRemainText = computed(() => formatDuration(s.chamber * burnRate.value - s.burnTicks))
const raidRemainText = computed(() => formatDuration(s.raid.nextAtS - s.t))
const rainRemainText = computed(() => formatDuration(s.event.rainUntil - s.t))
const returnRemainSec = computed(() => Math.max(0, s.travel.autoPath.length * CFG.travel.stepS - s.travel.autoTimer))
const currentPoi = computed(() => POIS.find((p) => p.x === s.travel.x && p.y === s.travel.y))
// 视觉发现：像素包集满或星球逃离完成，全局进入彩色（只加 body class，CSS 平滑过渡）
const pixelCount = computed(() => s.pixels.length)
const pixelTotal = CFG.discovery.pixelTotal
// 抵达飞船时展示剧情/3D 入口（未抵达时该节点完全不渲染）
const atShip = computed(() => s.flags.alienShip && (s.travel.x === CFG.discovery.shipX && s.travel.y === CFG.discovery.shipY))
const villageTier = computed(() => {
  if (s.people.length >= 10) return '大型村落'
  if (s.people.length >= 4) return '中型村落'
  if (s.people.length >= 1) return '小型聚落'
  return '方所'
})
const villageBuildings = computed(() => Object.keys(CFG.buildings)
  .filter((k) => s.buildings[k] > 0)
  .map((k) => ({ key: k, name: CFG.buildings[k].name, n: s.buildings[k] })))
const ITEM_NAMES = { spear: '木矛', ironSpear: '铁矛', cleaver: '裁刀', hideArmor: '皮甲', ironArmor: '铁甲', potion: '汤药' }
const equipmentRows = computed(() => Object.keys(ITEM_NAMES)
  .filter((k) => s.inventory[k] > 0)
  .map((k) => ({ key: k, name: ITEM_NAMES[k], n: s.inventory[k] })))
const armorName = computed(() => s.inventory.ironArmor > 0 ? '铁甲' : s.inventory.hideArmor > 0 ? '皮甲' : '空')
const BAG_NAMES = { ...RES_NAMES, frag: '残片', core: '核心' }
const supplyRows = computed(() => BAG_KEYS.map((k) => ({ key: k, name: BAG_NAMES[k] || k, n: s.travel.bag[k] || 0 })))
const carriedRows = computed(() => BAG_KEYS.filter((k) => (s.travel.bag[k] || 0) > 0)
  .map((k) => ({ key: k, name: BAG_NAMES[k] || k, n: s.travel.bag[k] })))
const jobRows = computed(() => availableJobs.value.map((key) => {
  const count = s.people.filter((p) => p.job === key).length
  return {
    key, name: JOB_NAMES[key], count,
    canAdd: key !== 'idle' && s.people.some((p) => p.job === 'idle'),
    canRemove: key !== 'idle' && count > 0
  }
}))

// 动态叙事：只读取状态，不改变任何资源或时间
const narrativeLines = computed(() => {
  if (s.combat) return ['有东西挡在面前。', '它的影子是方的。', '你没有退路。']
  if (atWall.value) return ['墙的另一面没有声音。', '墙上有一处未完成的轮廓。', '它缺一扇门。']
  if (inField.value) return ['灰原没有边。', '脚下是方格。', '你数了数，还是四块。']
  if (s.chamber === 0) return ['灯熄了。', '房间很冷。', '黑暗也是方的。']
  if (s.people.length === 1 && s.flags.visitor) return ['灯冒出火苗。', '房间很方。', '来访者把柴堆垒好。它没有说话。']
  if (s.people.length > 0) return ['灯冒出火苗。', '房间里有人走动。', '他们不说话。']
  return ['灯冒出火苗。', '房间很方。', '你不记得别的形状。']
})
const recentLog = computed(() => s.log.slice(-LOG_TAIL).reverse())

// 文本地图：1 格 = 5 方，21×17 视野，足以覆盖核心方与四面界墙
// 地图按世界坐标锚定（不随玩家重排），@ 由绝对定位覆盖层负责逐格移动（A14）
const MAP_W = 21
const MAP_H = 17
const MAP_SCALE = 5
// 与 .map 的 13px 字宽 / 15px 行高逐格对齐
const MAP_CELL_W = 13
const MAP_CELL_H = 15
/** 世界坐标 → 地图行列；行列为格子左上角，像素换算见 mapCursorStyle */
function mapCell(x, y) {
  return {
    col: Math.round(x / MAP_SCALE) + Math.floor(MAP_W / 2),
    row: Math.round(y / MAP_SCALE) + Math.floor(MAP_H / 2)
  }
}
const mapText = computed(() => {
  const grid = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(' '))
  const put = (x, y, ch) => {
    const { col, row } = mapCell(x, y)
    if (col >= 0 && col < MAP_W && row >= 0 && row < MAP_H) grid[row][col] = ch
  }
  for (let i = -45; i <= 45; i += MAP_SCALE) {
    put(i, -CFG.wallDistance, '═')
    put(i, CFG.wallDistance, '═')
    put(-CFG.wallDistance, i, '║')
    put(CFG.wallDistance, i, '║')
  }
  put(0, 0, '⌂')
  ;(s.travel.outposts || []).forEach((o) => put(o.x, o.y, '+'))
  ;(s.travel.visited || []).forEach((id) => {
    const p = POIS.find((x) => x.id === id)
    if (p) put(p.x, p.y, '*')
  })
  if (surveyActive.value) {
    POIS.filter((p) => !(s.travel.visited || []).includes(p.id)).forEach((p) => put(p.x, p.y, '?'))
  }
  return grid.map((row) => row.join('')).join('\n')
})
const mapCursor = computed(() => mapCell(s.travel.x, s.travel.y))
const mapCursorStyle = computed(() => ({
  transform: `translate(${mapCursor.value.col * MAP_CELL_W}px, ${mapCursor.value.row * MAP_CELL_H}px)`
}))
// 抵达 POI 时在对应格子上闪一下 1px 方框（只动 opacity）
const poiFlash = reactive({ on: false, left: 0, top: 0, seq: 0 })
let poiFlashTimer = null
watch(() => s.travel.visited.slice(), (cur, prev) => {
  if (!s.started || reducedMotion()) return
  const added = cur.filter((id) => !prev.includes(id))
  if (!added.length) return
  const poi = POIS.find((p) => p.id === added[added.length - 1])
  if (!poi) return
  const c = mapCell(poi.x, poi.y)
  poiFlash.left = c.col * MAP_CELL_W
  poiFlash.top = c.row * MAP_CELL_H
  poiFlash.seq += 1
  poiFlash.on = true
  if (poiFlashTimer) clearTimeout(poiFlashTimer)
  poiFlashTimer = setTimeout(() => { poiFlash.on = false; poiFlashTimer = null }, 350)
})

// 动态提示：按紧急程度给出下一步该做什么的文字引导
// 观察式短句：不写“请/需要/去……”，只描述状态，保持《小黑屋》的留白
const hintText = computed(() => {
  if (s.combat) return '它挡在面前。'
  if (currentEvent.value) return '有人在等一个回答。'
  if (s.travel.autoPath.length) return '你在往回走。'
  if (inField.value) return s.travel.bag.food === 0 ? '干粮空了。' : '灰原没有路标。'
  if (s.chamber === 0) return '灯熄了。房间很冷。'
  if (s.chamber < CFG.lamp.brightMin) return '灯焰很低。'
  if (s.res.fuel === 0) return '柴薪空了。'
  if (!s.flags.visitor) return '灯还亮着。'
  if (s.people.length > 0 && s.res.food === 0 && s.buildings.stove === 0) return '有人饿了。'
  if (!s.flags.stake) return '墙外还没有方向。'
  if (s.pixels.length > 0 && s.pixels.length < CFG.discovery.pixelTotal) return '颜色还差几块。'
  if (s.frags.length < 6) return '残片还在灰原上。'
  if (s.flags.alienShip && !s.flags.planet3d) return '飞船在等一个回答。'
  return '边缘在四十步之外。'
})
const savedText = computed(() => lastSavedAt ? `已存档 · 第 ${Math.floor(lastSavedAt / 60) + 1} 分钟` : '未存档')
// A17 存档刻痕：每次落盘自增，用 key 重挂 2px 短竖线重播 0.3s 动画
const saveTick = ref(0)

function act(action, payload) {
  dispatch(s, action, payload)
  saveGame(s)
  lastSavedAt = s.t
  saveTick.value += 1
}
function adjustJob(job, delta) {
  if (delta > 0) {
    const p = s.people.find((x) => x.job === 'idle')
    if (!p) return
    act('job', { id: p.id, job })
  } else {
    const p = s.people.find((x) => x.job === job)
    if (!p) return
    act('job', { id: p.id, job: 'idle' })
  }
}
function startTravel() {
  travelOpen.value = true
}
function restart() {
  clearSave()
  Object.assign(s, createInitialState())
  tab.value = 'room'
  travelOpen.value = false
  lastSavedAt = 0
  resetOverlays()
  // 重开等同新档，再播一次开场动画
  playIntro()
}
// 键盘操作：自动化按键（任意页签） + 方向键出行（仅出行页）。
// 两者与手动点击走同一条 dispatch 路径，冷却与灯态判定完全一致。
const autoFlash = ref('')
let autoFlashTimer = null
function onKeydown(e) {
  onSettingsKeydown(e)
  if (settingsOpen.value) return
  if (!s.started || s.ending || s.mission) return
  if (e.altKey || e.ctrlKey || e.metaKey) return
  const autoAction = autoActionForCode(s, e.code)
  if (autoAction) {
    e.preventDefault()
    const before = s.t
    act(autoAction)
    autoFlash.value = `${AUTO_ACTION_NAMES[autoAction]} · 自动`
    if (autoFlashTimer) clearTimeout(autoFlashTimer)
    autoFlashTimer = setTimeout(() => { autoFlash.value = '' }, 800)
    return
  }
  if (tab.value !== 'travel') return
  const dir = { ArrowUp: 'N', ArrowDown: 'S', ArrowLeft: 'W', ArrowRight: 'E' }[e.key]
  if (!dir) return
  e.preventDefault()
  act('move', dir)
}
function toggleAuto() {
  setAutoEnabled(s, !s.auto.enabled)
  saveGame(s)
  lastSavedAt = s.t
  if (s.auto.enabled) {
    autoFlash.value = '自动操作 · 开'
    if (autoFlashTimer) clearTimeout(autoFlashTimer)
    autoFlashTimer = setTimeout(() => { autoFlash.value = '' }, 1200)
  }
}

// ---- 设置面板与存档导入导出 ----
const settingsOpen = ref(false)
const settingsMsg = ref('')
const fileInput = ref(null)
function openSettings() {
  settingsMsg.value = ''
  settingsOpen.value = true
}
function closeSettings() {
  settingsOpen.value = false
}
function onSettingsKeydown(e) {
  if (e.key === 'Escape' && settingsOpen.value) closeSettings()
}
// 导出：把当前状态序列化为 JSON 文件下载
function exportJson() {
  try {
    const text = exportSave(s)
    const blob = new Blob([text], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const d = new Date()
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`
    a.href = url
    a.download = `方的世界-存档-${stamp}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    settingsMsg.value = '存档已导出为 JSON 文件。'
  } catch (e) {
    settingsMsg.value = '导出失败：浏览器不允许下载文件。'
  }
}
// 导入：读取 JSON 文件，校验后覆盖当前状态
function importJson(event) {
  const file = event.target.files && event.target.files[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    const loaded = importSave(String(reader.result || ''))
    if (!loaded) {
      settingsMsg.value = '导入失败：不是有效的《方的世界》存档 JSON。'
      return
    }
    Object.assign(s, loaded)
    saveGame(s)
    lastSavedAt = s.t
    saveTick.value += 1
    tab.value = 'room'
    travelOpen.value = s.travel.x !== 0 || s.travel.y !== 0 || s.travel.autoPath.length > 0
    resetOverlays()
    settingsMsg.value = `已导入存档：第 ${Math.floor(s.t / 60) + 1} 分钟。`
    if (typeof document !== 'undefined') document.body.classList.toggle('colorful', !!(s.flags.pixelColor || s.flags.planet3d))
  }
  reader.onerror = () => { settingsMsg.value = '导入失败：无法读取文件。' }
  reader.readAsText(file)
  // 允许重复导入同一文件
  event.target.value = ''
}
function confirmRestart() {
  restart()
  settingsMsg.value = '已清空存档，重新开始。'
}
// 彩色切换：像素包集满（flags.pixelColor）或星球逃离完成（flags.planet3d）。
// 只切 body class，颜色由 CSS 变量 + transition 平滑过渡，不触碰任何资源状态。
watch(() => [s.flags.pixelColor, s.flags.planet3d], ([pixel, planet]) => {
  if (typeof document !== 'undefined') document.body.classList.toggle('colorful', !!(pixel || planet))
}, { immediate: true })
// 战斗发生时强制切到出行页，否则战斗面板不可见
watch(() => s.combat, (c) => { if (c) { tab.value = 'travel'; travelOpen.value = true } })
watch(() => [s.travel.x, s.travel.y, s.travel.autoPath.length], () => {
  if (inField.value || s.travel.autoPath.length) travelOpen.value = true
})
onMounted(() => {
  // 支持 ?tab=travel 之类的深链，便于测试与独立查看某个页签
  const requested = new URLSearchParams(location.search).get('tab')
  if (['room', 'hall', 'travel', 'mark'].includes(requested)) tab.value = requested
  // 未解锁的页签不显示入口；深链命中未解锁页时回落到生火间
  if (tab.value === 'hall' && !s.flags.visitor) tab.value = 'room'
  if (tab.value === 'travel' && !s.flags.stake) tab.value = 'room'
  window.addEventListener('keydown', onKeydown)
  // 1 秒心跳驱动文字倒计时；数值结算仍由引擎每 5 秒执行一次。
  // 2 倍速时每秒推进 2 个游戏秒（见 advanceRealSecond），数值规则不变。
  // 自动存档按「游戏时间」计，不按墙钟——小游戏期间主游戏时间冻结，墙钟计数会让存档节奏失真。
  timer = setInterval(() => {
    const before = s.t
    advanceRealSecond(s)
    if (s.t !== before && s.t - lastSavedAt >= CFG.save.intervalS) { saveGame(s); lastSavedAt = s.t; saveTick.value += 1 }
  }, 1000)
})
onUnmounted(() => {
  clearInterval(timer)
  resetOverlays()
  if (autoFlashTimer) clearTimeout(autoFlashTimer)
  window.removeEventListener('keydown', onKeydown)
})

// ===== 动效层（只看状态，不改任何游戏数值）=====
// 统一遵守 prefers-reduced-motion：命中时所有过场直接跳到终态。
const motionQuery = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null
function reducedMotion() { return !!(motionQuery && motionQuery.matches) }

// ---- A02 压平式行动过场：四边黑块压成一条缝，缝里浮出标题，反白一帧后进入 ----
const CUT_KINDS = ['combat', 'raid', 'expedition', 'finale']
const cut = reactive({ on: false, mode: 'in', title: '' })
const cutTimers = []
function clearCutTimers() {
  while (cutTimers.length) clearTimeout(cutTimers.pop())
}
/** 点击跳过：立即撤掉黑块，让 iframe / 主界面露出来 */
function hideCut() {
  clearCutTimers()
  cut.on = false
}
function scheduleCut(fn, ms) {
  cutTimers.push(setTimeout(fn, ms))
}
/** 进入行动：黑块压平成缝 + 标题浮出，约 1 秒后自动收场 */
function playCutIn(kind) {
  if (reducedMotion()) return
  clearCutTimers()
  cut.title = MISSION_TITLE[kind] || ''
  cut.mode = 'in'
  cut.on = true
  scheduleCut(() => { cut.on = false }, 1000)
}
/** 退出行动：0.5 秒内缝重新合拢成黑幕，再淡出回主界面 */
function playCutOut() {
  if (reducedMotion() || !s.started) return
  clearCutTimers()
  cut.title = ''
  cut.mode = 'out'
  cut.on = true
  scheduleCut(() => { cut.on = false }, 520)
}
// s.mission / s.combat 任一出现四类行动时压平进入；结束后回收
watch(() => (s.mission ? s.mission.kind : (s.combat ? 'combat' : '')), (cur, prev) => {
  if (cur && cur !== prev && CUT_KINDS.includes(cur)) playCutIn(cur)
  else if (!cur && prev && CUT_KINDS.includes(prev)) playCutOut()
})

// ---- A05 昼夜过渡：只切 body class，纸底与分隔线用 CSS transition 慢慢换 ----
const WATCH_CLASS = { 深夜: 'watch-night', 清晨: 'watch-dawn', 正午: 'watch-noon', 黄昏: 'watch-dusk' }
watch(() => cal.value.watch, (w) => {
  if (typeof document === 'undefined') return
  document.body.classList.remove('watch-night', 'watch-dawn', 'watch-noon', 'watch-dusk')
  document.body.classList.add(WATCH_CLASS[w] || 'watch-noon')
}, { immediate: true })

// ---- 昼夜反转：一天 24 分钟，前 12 分钟白底黑字，后 12 分钟黑底白字 ----
// 只切 body.night，配色全部由 CSS 变量接管；同时同步移动端地址栏颜色
watch(() => cal.value.daylight, (day) => {
  if (typeof document === 'undefined') return
  document.body.classList.toggle('night', !day)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', day ? '#ffffff' : '#0d0d0d')
}, { immediate: true })

// 事件弹窗期间：给 body 加标记，CSS 虚化并锁定背景；关闭/哑商时恢复
watch(modalEvent, (ev) => {
  if (typeof document === 'undefined') return
  document.body.classList.toggle('event-open', !!ev)
}, { immediate: true })

// ---- A09 登船起飞：灰原方格拉远缩成小方块，船体剖面亮起，星点亮，再进 stage4 ----
const ship = reactive({ on: false })
// 星点位置固定写死，保证每次起飞构图一致（只动 opacity）
const SHIP_STARS = Array.from({ length: 14 }, (_, i) => ({
  left: 6 + (i * 37) % 88,
  top: 8 + (i * 53) % 72,
  delay: 3.5 + (i % 8) * 0.1
}))
let shipTimer = null
/** 点「登上飞船」：先放 5.8 秒起飞过场，再派发原有的 planet 行动 */
function boardShip() {
  if (ship.on || s.mission) return
  if (reducedMotion()) { act('planet'); return }
  ship.on = true
  if (shipTimer) clearTimeout(shipTimer)
  shipTimer = setTimeout(enterShipStage, 5800)
}
function enterShipStage() {
  if (shipTimer) { clearTimeout(shipTimer); shipTimer = null }
  if (!ship.on) return
  ship.on = false
  act('planet')
}

// ---- A11 章节标题页：phase() 变化时，全白页一行标题加一道细线 ----
const PHASE_TITLES = { newbie: '方室', growth: '方所', explore: '灰原', endgame: '界墙' }
const chapter = reactive({ on: false, title: '' })
let chapterTimer = null
watch(() => phase(s), (cur, prev) => {
  const title = PHASE_TITLES[cur]
  if (!prev || !title || reducedMotion()) return
  if (chapterTimer) clearTimeout(chapterTimer)
  chapter.title = title
  chapter.on = true
  chapterTimer = setTimeout(() => { chapter.on = false; chapterTimer = null }, 1600)
})
function skipChapter() {
  if (chapterTimer) { clearTimeout(chapterTimer); chapterTimer = null }
  chapter.on = false
}

// ---- A01 新档开场：白纸 → 方格 → 方室 → 火焰 → 三行字 → 淡出到原开场 ----
// 仅新档（无存档且未开始）播放；点击任意处或 8 秒后收场，不改变任何游戏状态
const intro = reactive({ on: false, seq: 0 })
let introTimer = null
/** 播放 A01 开场动画，重复调用会重置计时（repeat-safe） */
function playIntro() {
  if (reducedMotion()) return
  intro.seq += 1
  intro.on = true
  if (introTimer) clearTimeout(introTimer)
  introTimer = setTimeout(finishIntro, 8000)
}
/** 收起 A01：露出原有的 .opening 文本与「添柴」按钮 */
function finishIntro() {
  const wasOn = intro.on
  if (introTimer) { clearTimeout(introTimer); introTimer = null }
  intro.on = false
  // A19 字标：引子收场后停 1.5 秒再出，点击跳过引子也照常接上
  if (wasOn) scheduleTitleFx()
}
if (!bootSave && !s.started) playIntro()

// ---- A19 主标题字标：竖排「方 的 世 界」，「的」用真实 1px 方框框住，下方一道 1px 横线 ----
// 只出现在 A01 引子结束 1.5 秒后，或老档进入时一次；纯 #111/#fff
const titleFx = reactive({ on: false, seq: 0 })
let titleFxTimer = null
let titleDelayTimer = null
let titleScheduled = false
/** 收字标：点击任意处直接跳过 */
function hideTitleFx() {
  if (titleFxTimer) { clearTimeout(titleFxTimer); titleFxTimer = null }
  titleFx.on = false
}
/** 播放 1.5 秒字标；换 seq 重挂元素，连续触发不残留 */
function playTitleFx() {
  if (reducedMotion()) return
  titleFx.seq += 1
  titleFx.on = true
  if (titleFxTimer) clearTimeout(titleFxTimer)
  titleFxTimer = setTimeout(hideTitleFx, 1500)
}
/** 延迟 1.5 秒再出字标；同一次进入只排一次，避免 A01 与老档路径叠加 */
function scheduleTitleFx() {
  if (titleScheduled || reducedMotion()) return
  titleScheduled = true
  if (titleDelayTimer) clearTimeout(titleDelayTimer)
  titleDelayTimer = setTimeout(() => { titleDelayTimer = null; playTitleFx() }, 1500)
}
// 老档进入时播放一次；新档只走 A01 结束后的调度。恢复小游戏时先不盖字标，避免挡住战场
if (bootSave && s.started && !s.ending && !s.mission && !s.combat) scheduleTitleFx()

// ---- A06 结局过场：A 门缝白光 / B 格子退回灯点 / C 纸页合拢留歪圆 ----
const ENDING_FX_MS = { A: 10000, B: 6000, C: 8000 }
const endingFx = reactive({ on: false, key: '', seq: 0 })
let endingFxTimer = null
/** 播放指定结局的过场动画；点「跳过」直接露出结局文本 */
function playEndingFx(key) {
  if (reducedMotion() || !ENDING_FX_MS[key]) return
  endingFx.key = key
  endingFx.seq += 1
  endingFx.on = true
  if (endingFxTimer) clearTimeout(endingFxTimer)
  endingFxTimer = setTimeout(hideEndingFx, ENDING_FX_MS[key])
}
/** 收起结局过场；结局文本由原有 .ending 区块负责显示 */
function hideEndingFx() {
  if (endingFxTimer) { clearTimeout(endingFxTimer); endingFxTimer = null }
  endingFx.on = false
}
// A/C 会写入 s.ending；B 是无尽模式，只置 s.endless，因此两条路径都要接
watch(() => s.ending, (k, prev) => { if (k && !prev) playEndingFx(k) })
watch(() => s.endless, (v, prev) => { if (v && !prev) playEndingFx('B') })

// ---- A07 昏迷：全黑，两行白字相继浮现，背景格子急速收缩成一个点（1.5s） ----
const faintFx = reactive({ on: false, seq: 0 })
let faintTimer = null
/** 收昏迷过场 */
function hideFaintFx() {
  if (faintTimer) { clearTimeout(faintTimer); faintTimer = null }
  faintFx.on = false
}
// 以日志尾两行作为唯一可观测信号，避免改动 faint() 里的任何数值逻辑
watch(() => s.log.slice(-2).join('|'), (txt) => {
  if (!s.started || s.ending || reducedMotion()) return
  if (!txt.includes('你在灰原上醒来')) return
  faintFx.seq += 1
  faintFx.on = true
  if (faintTimer) clearTimeout(faintTimer)
  faintTimer = setTimeout(hideFaintFx, 1500)
})

// ---- A08 残片 / 核心入账：黑底竖痕落下，残片逐行打出，核心是 14px 双线方印 ----
const gainFx = reactive({ on: false, lines: [], core: false, seq: 0 })
let gainTimer = null
/** 收残片字条；点击继续或停留到时自动收起 */
function dismissGain() {
  if (gainTimer) { clearTimeout(gainTimer); gainTimer = null }
  gainFx.on = false
}
/** 开一页残片/核心字条；1.2s 入场后停留读字，停留时长随行数增加 */
function showGain(lines, core) {
  gainFx.lines = gainFx.on ? gainFx.lines.concat(lines) : lines.slice()
  gainFx.core = gainFx.core || core
  gainFx.seq += 1
  gainFx.on = true
  if (gainTimer) clearTimeout(gainTimer)
  const blocks = gainFx.lines.length + (gainFx.core ? 1 : 0)
  gainTimer = setTimeout(dismissGain, 1200 + Math.max(1800, blocks * 700))
}
// 残片以 id 差集判断新增，昏迷掉片后重新拾取同样会触发
watch(() => s.frags.slice(), (cur, prev) => {
  if (!s.started || s.ending || reducedMotion()) return
  const added = cur.filter((f) => !prev.includes(f)).sort((a, b) => a - b)
  if (!added.length) return
  showGain(added.flatMap((f) => FRAGMENTS[f] || []), false)
})
watch(() => s.cores, (n, prev) => {
  if (!s.started || s.ending || reducedMotion() || n <= prev) return
  showGain([], true)
})

// ---- A10 建造完成：门框逐层 scaleY 升起；界桩加四向十字线；门建成时黑影挤出门缝 ----
const BUILD_FX_MS = 2500
const buildFx = reactive({ on: false, mode: 'build', name: '', stake: false, seq: 0 })
let buildFxTimer = null
/** 收建造过场 */
function hideBuildFx() {
  if (buildFxTimer) { clearTimeout(buildFxTimer); buildFxTimer = null }
  buildFx.on = false
}
/** 播放一页建造过场：mode=build 普通建筑，mode=gate 门框与门缝黑影 */
function playBuildFx(mode, name, stake) {
  if (reducedMotion()) return
  buildFx.mode = mode
  buildFx.name = name
  buildFx.stake = !!stake
  buildFx.seq += 1
  buildFx.on = true
  if (buildFxTimer) clearTimeout(buildFxTimer)
  buildFxTimer = setTimeout(hideBuildFx, BUILD_FX_MS)
}
const BUILD_KEYS = Object.keys(CFG.buildings)
// 只比较各建筑数量，任何一处 +1 就播一页；不读也不写资源
watch(() => BUILD_KEYS.map((k) => s.buildings[k]), (cur, prev) => {
  if (!prev || !s.started || s.ending || reducedMotion()) return
  let key = ''
  cur.forEach((n, i) => { if (n > (prev[i] || 0)) key = BUILD_KEYS[i] })
  if (!key) return
  playBuildFx('build', CFG.buildings[key].name, key === 'stake')
})
// 门建成：flags.gate 置位的同时会进入界兽战斗，过场盖在 A02 黑幕之上，2.5s 后露出战斗界面
watch(() => s.flags.gate, (g, prev) => {
  if (!g || prev || !s.started || reducedMotion()) return
  playBuildFx('gate', '门', false)
})

// ---- A12 来访者：门框先空，6×12px 方块人形从底部升起、静止，随后才出文字（1.2s） ----
const visitorFx = reactive({ on: false, lines: [], seq: 0 })
let visitorFxTimer = null
/** 收来访者过场 */
function hideVisitorFx() {
  if (visitorFxTimer) { clearTimeout(visitorFxTimer); visitorFxTimer = null }
  visitorFx.on = false
}
/** 播放来访者过场；lines 为随后浮现的文字（沿用日志原句） */
function playVisitorFx(lines) {
  if (reducedMotion()) return
  visitorFx.lines = lines.slice()
  visitorFx.seq += 1
  visitorFx.on = true
  if (visitorFxTimer) clearTimeout(visitorFxTimer)
  visitorFxTimer = setTimeout(hideVisitorFx, 1200)
}
// 首次来访者：flags.visitor 置位；同时会触发阶段页，先收起章节页让来访者场景完整
watch(() => s.flags.visitor, (v, prev) => {
  if (!v || prev || reducedMotion()) return
  skipChapter()
  playVisitorFx(['一个来访者站在门外。', '他没有说话，把柴堆垒好。'])
})
// 后续来访者：日志尾句是唯一可观测信号
watch(() => s.log[s.log.length - 1], (txt) => {
  if (!s.started || s.ending || reducedMotion()) return
  if (txt === '灰原上又走来一个人。') playVisitorFx(['灰原上又走来一个人。'])
})

// ---- A13 哑商摆摊：三个小货框从左到右依次摆上桌，买不起的保持 #ccc 虚线（0.9s） ----
const merchantFx = reactive({ on: false, goods: [], seq: 0 })
let merchantFxTimer = null
/** 收摆摊过场；货框数据只是快照，不参与买卖结算 */
function hideMerchantFx() {
  if (merchantFxTimer) { clearTimeout(merchantFxTimer); merchantFxTimer = null }
  merchantFx.on = false
}
watch(merchantEvent, (ev) => {
  if (!ev || reducedMotion()) return
  // 价签取 CFG.merchant 的成本原文，与结算同源；第三框是「离开」
  const goods = merchantOptions.value.slice(0, CFG.merchant.offers.length).map((o, i) => {
    const offer = CFG.merchant.offers[i]
    const cost = Object.entries((offer && offer.cost) || {}).map(([k, v]) => `${RES_NAMES[k]}${v}`).join(' ')
    return { text: cost || o.text, ok: o.ok }
  })
  goods.push({ text: '离开', ok: true })
  merchantFx.goods = goods
  merchantFx.seq += 1
  merchantFx.on = true
  if (merchantFxTimer) clearTimeout(merchantFxTimer)
  merchantFxTimer = setTimeout(hideMerchantFx, 900)
})

// ---- A15 被裁剪阻挡：四周方格逐格变 #ddd、向内收一格，文字压在上方（1.5s） ----
const cropFx = reactive({ on: false, text: '', seq: 0 })
let cropFxTimer = null
/** 收裁剪过场 */
function hideCropFx() {
  if (cropFxTimer) { clearTimeout(cropFxTimer); cropFxTimer = null }
  cropFx.on = false
}
/** 播放裁剪过场：传入日志原句，不新造文案 */
function playCropFx(text) {
  if (reducedMotion()) return
  cropFx.text = text
  cropFx.seq += 1
  cropFx.on = true
  if (cropFxTimer) clearTimeout(cropFxTimer)
  cropFxTimer = setTimeout(hideCropFx, 1500)
}
watch(() => s.log[s.log.length - 1], (txt) => {
  if (!s.started || s.ending || reducedMotion() || !txt) return
  if (txt === '前方已被裁剪。' || /^第 \d+ 次裁剪完成。$/.test(txt)) playCropFx(txt)
})

// ---- A16 文字战斗受击：10px 伤害数字、受击行三帧抖动、胜利整行删除线后淡出 ----
const hitFx = reactive({ side: '', dmg: 0, seq: 0 })
let hitFxTimer = null
/** 在受击方数值旁浮一个伤害数字，并让该行抖三帧 */
function showHit(side, dmg) {
  hitFx.side = side
  hitFx.dmg = dmg
  hitFx.seq += 1
  if (hitFxTimer) clearTimeout(hitFxTimer)
  hitFxTimer = setTimeout(() => { hitFx.side = ''; hitFxTimer = null }, 700)
}
// 敌方掉血 = 玩家打出的伤害（数值直接取状态差，不重复计算规则）
watch(() => (s.combat ? s.combat.hp : null), (n, prev) => {
  if (n == null || prev == null || reducedMotion()) return
  if (prev - n > 0) showHit('enemy', prev - n)
})
// 玩家掉血 = 对方还击
watch(() => s.hp, (n, prev) => {
  if (!s.combat || reducedMotion() || prev - n <= 0) return
  showHit('player', prev - n)
})
const killFx = reactive({ on: false, name: '', seq: 0 })
let killFxTimer = null
/** 收胜利残行 */
function hideKillFx() {
  if (killFxTimer) { clearTimeout(killFxTimer); killFxTimer = null }
  killFx.on = false
}
// 战斗对象消失时判定：非昏迷、非退走才算胜利，残留敌方整行划删除线
watch(() => s.combat, (c, prev) => {
  if (c || !prev || reducedMotion()) return
  const tail = s.log.slice(-3).join('|')
  if (tail.includes('你在灰原上醒来') || tail.includes('你退走')) return
  killFx.name = (CFG.combat.enemies[prev.key] || {}).name || ''
  killFx.seq += 1
  killFx.on = true
  if (killFxTimer) clearTimeout(killFxTimer)
  killFxTimer = setTimeout(hideKillFx, 1100)
})

// ---- A18 彩色解锁：从三块像素方位向全屏扩散的暖色脉冲，只播一次（2s） ----
// 三块像素在世界坐标 (11,11) / (-12,-11) / (3,-19)，换算成画面上的相对方位
const COLOR_PULSES = [
  { left: '66%', top: '74%', delay: '0s' },
  { left: '32%', top: '26%', delay: '.12s' },
  { left: '55%', top: '12%', delay: '.24s' }
]
const colorFx = reactive({ on: false, seq: 0 })
let colorFxTimer = null
let colorFxPlayed = false
watch(() => s.flags.pixelColor, (v, prev) => {
  if (!v || prev || colorFxPlayed || reducedMotion()) return
  colorFxPlayed = true
  colorFx.seq += 1
  colorFx.on = true
  if (colorFxTimer) clearTimeout(colorFxTimer)
  colorFxTimer = setTimeout(() => { colorFx.on = false; colorFxTimer = null }, 2000)
})

// ---- A21 履带车远征入场：两条短横线履带印从左压到右盖住地图区，再进 stage3 ----
// 遮罩先铺在地图区域上，1.2 秒后才派发远征，避免 stage3 菜单一闪而过的脏画面
const mapWrapRef = ref(null)
const tankFx = reactive({ on: false, seq: 0, rect: null })
let tankFxTimer = null
/** 收起履带印并派发远征；点击遮罩等同跳过 */
function enterTankStage() {
  if (tankFxTimer) { clearTimeout(tankFxTimer); tankFxTimer = null }
  if (!tankFx.on) return
  tankFx.on = false
  act('tank')
}
/** 点「驾履带车远行」：先把地图区矩形快照成遮罩位置，1.2 秒后进远征小游戏 */
function startTankRun() {
  if (tankFx.on || s.mission || s.combat) return
  if (reducedMotion()) { act('tank'); return }
  const el = mapWrapRef.value
  const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null
  tankFx.rect = r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null
  tankFx.seq += 1
  tankFx.on = true
  if (tankFxTimer) clearTimeout(tankFxTimer)
  tankFxTimer = setTimeout(enterTankStage, 1200)
}

// ---- A03 结算回写条：2px 黑条先画，再逐字打出结算句，末尾印方块 ----
const outcome = ref('')
const outcomeTyped = ref('')
const outcomeMark = ref(false)
// 每次结算换 key，强制重挂元素，让黑条与逐字动画重新播放（连续行动不残留）
const outcomeSeq = ref(0)
let outcomeTimer = null
let outcomeTypeTimer = null
let outcomeStartTimer = null
function clearOutcome() {
  if (outcomeTimer) { clearTimeout(outcomeTimer); outcomeTimer = null }
  if (outcomeTypeTimer) { clearInterval(outcomeTypeTimer); outcomeTypeTimer = null }
  if (outcomeStartTimer) { clearTimeout(outcomeStartTimer); outcomeStartTimer = null }
  outcome.value = ''
  outcomeTyped.value = ''
  outcomeMark.value = false
}
/** 统一复位所有过场，避免连续行动时叠加残留 */
function resetOverlays() {
  clearCutTimers()
  cut.on = false
  clearOutcome()
  if (shipTimer) { clearTimeout(shipTimer); shipTimer = null }
  ship.on = false
  if (chapterTimer) { clearTimeout(chapterTimer); chapterTimer = null }
  chapter.on = false
  if (introTimer) { clearTimeout(introTimer); introTimer = null }
  intro.on = false
  if (endingFxTimer) { clearTimeout(endingFxTimer); endingFxTimer = null }
  endingFx.on = false
  if (faintTimer) { clearTimeout(faintTimer); faintTimer = null }
  faintFx.on = false
  if (gainTimer) { clearTimeout(gainTimer); gainTimer = null }
  gainFx.on = false
  if (buildFxTimer) { clearTimeout(buildFxTimer); buildFxTimer = null }
  buildFx.on = false
  if (visitorFxTimer) { clearTimeout(visitorFxTimer); visitorFxTimer = null }
  visitorFx.on = false
  if (merchantFxTimer) { clearTimeout(merchantFxTimer); merchantFxTimer = null }
  merchantFx.on = false
  if (cropFxTimer) { clearTimeout(cropFxTimer); cropFxTimer = null }
  cropFx.on = false
  if (hitFxTimer) { clearTimeout(hitFxTimer); hitFxTimer = null }
  hitFx.side = ''
  if (killFxTimer) { clearTimeout(killFxTimer); killFxTimer = null }
  killFx.on = false
  if (poiFlashTimer) { clearTimeout(poiFlashTimer); poiFlashTimer = null }
  poiFlash.on = false
  if (colorFxTimer) { clearTimeout(colorFxTimer); colorFxTimer = null }
  colorFx.on = false
  colorFxPlayed = false
  if (titleFxTimer) { clearTimeout(titleFxTimer); titleFxTimer = null }
  titleFx.on = false
  if (titleDelayTimer) { clearTimeout(titleDelayTimer); titleDelayTimer = null }
  titleScheduled = false
  if (tankFxTimer) { clearTimeout(tankFxTimer); tankFxTimer = null }
  tankFx.on = false
  tankFx.rect = null
}
function onMissionFinish(payload) {
  const p = payload || {}
  const m = s.mission
  // 结算会清空 s.mission，先据此生成一句可见反馈
  const text = missionOutcomeText(m, p)
  const mark = !!(p.win && m && m.ctx && m.ctx.reward && (m.ctx.reward.frag || m.ctx.reward.core))
  act('mission', p)
  clearOutcome()
  if (!text) return
  outcome.value = text
  outcomeSeq.value += 1
  if (reducedMotion()) {
    outcomeTyped.value = text
    outcomeMark.value = mark
  } else {
    // 先让左侧黑条画完（0.24s），再逐字打出，打完后印方块
    outcomeStartTimer = setTimeout(() => {
      outcomeStartTimer = null
      let i = 0
      outcomeTypeTimer = setInterval(() => {
        i += 1
        outcomeTyped.value = text.slice(0, i)
        if (i >= text.length) {
          clearInterval(outcomeTypeTimer)
          outcomeTypeTimer = null
          outcomeMark.value = mark
        }
      }, 42)
    }, 280)
  }
  // 观察式反馈不打断操作，保留原有 9 秒停留后自行淡去
  outcomeTimer = setTimeout(clearOutcome, 9000)
}
</script>

<template>
  <div id="app">
    <!-- 任务覆盖层：四个小游戏都从这里进入，结束后把结果回写给主游戏 -->
    <MissionFrame v-if="s.mission" :mission="s.mission" @finish="onMissionFinish" />

    <!-- A02 行动过场：四边黑块压平成一条缝，标题浮出，反白一帧后进入 -->
    <div v-if="cut.on" class="cut-layer" :class="'cut-' + cut.mode" @click="hideCut"
      :title="cut.mode === 'in' ? '点击跳过' : ''" :style="{ cursor: cut.mode === 'in' ? 'pointer' : 'default' }">
      <span class="cut-block cut-top"></span>
      <span class="cut-block cut-bottom"></span>
      <span class="cut-block cut-left"></span>
      <span class="cut-block cut-right"></span>
      <span v-if="cut.title" class="cut-title">{{ cut.title }}</span>
      <span class="cut-flash"></span>
    </div>

    <!-- A09 登船起飞：方格拉远缩成方块，船体剖面与星点亮起，5.8 秒后进 stage4 -->
    <div v-if="ship.on" class="ship-cut" @click="enterShipStage" title="点击跳过">
      <span class="ship-plane" aria-hidden="true"></span>
      <span class="ship-hull" aria-hidden="true"></span>
      <span class="ship-star" v-for="(st, i) in SHIP_STARS" :key="i"
        :style="{ left: st.left + '%', top: st.top + '%', animationDelay: st.delay + 's' }" aria-hidden="true"></span>
      <span class="cut-skip">点击跳过</span>
    </div>

    <!-- A11 章节标题页：阶段变化时全白页一行标题加一道 1px 横线 -->
    <div v-if="chapter.on" class="chapter-cut" @click="skipChapter" title="点击跳过">
      <p class="chapter-title">〈{{ chapter.title }}〉</p>
      <span class="chapter-line" aria-hidden="true"></span>
    </div>

    <!-- A01 新档开场：白纸铺开方格，方室与火苗立起，三行字逐行打出，8 秒后淡出 -->
    <div v-if="intro.on" :key="'intro-' + intro.seq" class="intro-cut" @click="finishIntro" title="点击跳过">
      <span class="intro-grid" aria-hidden="true"></span>
      <span class="intro-room" aria-hidden="true"><i class="intro-flame"></i></span>
      <div class="intro-lines">
        <p v-for="(line, i) in OPENING" :key="line" class="intro-line"
          :style="{ animationDelay: (3.1 + i * 0.95) + 's' }">{{ line }}</p>
      </div>
      <span class="cut-skip">点击跳过</span>
    </div>

    <!-- A19 主标题字标：竖排「方 的 世 界」，的 用 1px 方框框住，下方一道 1px 横线 -->
    <div v-if="titleFx.on" :key="'title-' + titleFx.seq" class="title-cut" @click="hideTitleFx" title="点击跳过">
      <p class="title-mark" aria-label="方的世界">
        <span class="title-char tc1">方</span>
        <span class="title-char title-box tc2">的</span>
        <span class="title-char tc3">世</span>
        <span class="title-char tc4">界</span>
      </p>
      <span class="title-rule" aria-hidden="true"></span>
      <span class="cut-skip title-skip">点击跳过</span>
    </div>

    <!-- A21 履带车远征入场：两条短横线履带印从左压到右盖住地图区，再进 stage3 -->
    <div v-if="tankFx.on" :key="'tank-' + tankFx.seq" class="tank-cut" @click="enterTankStage" title="点击跳过"
      :style="tankFx.rect ? { left: tankFx.rect.left + 'px', top: tankFx.rect.top + 'px', width: tankFx.rect.width + 'px', height: tankFx.rect.height + 'px' } : {}">
      <span class="tank-track tt1" aria-hidden="true"><i class="tank-print"></i></span>
      <span class="tank-track tt2" aria-hidden="true"><i class="tank-print"></i></span>
      <span class="cut-skip tank-skip">点击跳过</span>
    </div>

    <!-- A06 结局过场：A 门缝白光淹没画面 / B 格子退回灯点 / C 纸页合拢只剩歪圆 -->
    <div v-if="endingFx.on" :key="'end-' + endingFx.seq" class="end-cut"
      :class="'end-' + endingFx.key" @click="hideEndingFx" title="点击跳过">
      <template v-if="endingFx.key === 'A'">
        <span class="end-a-slit" aria-hidden="true"></span>
        <span class="end-a-frame" aria-hidden="true"></span>
      </template>
      <template v-else-if="endingFx.key === 'B'">
        <span class="end-b-grid" aria-hidden="true"></span>
        <span class="end-b-lamp" aria-hidden="true"><i></i></span>
      </template>
      <template v-else>
        <span class="end-c-flame" aria-hidden="true"></span>
        <span class="end-c-slit" aria-hidden="true"></span>
        <span class="end-c-circle" aria-hidden="true"></span>
      </template>
      <span class="cut-skip">点击跳过</span>
    </div>

    <!-- A07 昏迷：全黑底两行白字，格子急速收缩成一个点，1.5 秒后回到方室 -->
    <div v-if="faintFx.on" :key="'faint-' + faintFx.seq" class="faint-cut" @click="hideFaintFx" title="点击跳过">
      <span class="faint-grid" aria-hidden="true"></span>
      <p class="faint-line fl1">你在灰原上醒来。</p>
      <p class="faint-line fl2">携带的东西都不见了。</p>
    </div>

    <!-- A08 残片 / 核心：黑底一条竖痕落下，残片文字逐行打出，核心盖一枚 14px 双线方印 -->
    <div v-if="gainFx.on" :key="'gain-' + gainFx.seq" class="gain-cut" @click="dismissGain" title="点击继续">
      <span class="gain-scratch" aria-hidden="true"></span>
      <div class="gain-lines">
        <p v-for="(line, i) in gainFx.lines" :key="i" class="gain-line"
          :style="{ animationDelay: (1.2 + i * 0.32) + 's' }">{{ line }}</p>
      </div>
      <span v-if="gainFx.core" class="gain-stamp" aria-hidden="true"
        :style="{ animationDelay: (1.2 + gainFx.lines.length * 0.32 + 0.25) + 's' }"></span>
      <span class="cut-skip">点击继续</span>
    </div>

    <!-- A10 建造完成：门框逐层 scaleY 升起；界桩加四向十字线；门建成时黑影挤出门缝 -->
    <div v-if="buildFx.on" :key="'build-' + buildFx.seq" class="build-cut"
      :class="'build-' + buildFx.mode" @click="hideBuildFx" title="点击跳过">
      <span class="build-frame bf1" aria-hidden="true"></span>
      <span class="build-frame bf2" aria-hidden="true"></span>
      <span class="build-frame bf3" aria-hidden="true"></span>
      <template v-if="buildFx.mode === 'gate'">
        <span class="build-door-dark" aria-hidden="true"></span>
        <span class="build-beast" aria-hidden="true"></span>
      </template>
      <template v-else-if="buildFx.stake">
        <span class="build-cross bc-n" aria-hidden="true"></span>
        <span class="build-cross bc-s" aria-hidden="true"></span>
        <span class="build-cross bc-e" aria-hidden="true"></span>
        <span class="build-cross bc-w" aria-hidden="true"></span>
      </template>
      <span class="build-name">{{ buildFx.name }}</span>
      <span class="cut-skip">点击跳过</span>
    </div>

    <!-- A12 来访者：门框内先空，6×12 方块人形从底部升起、静止，随后才出文字 -->
    <div v-if="visitorFx.on" :key="'visitor-' + visitorFx.seq" class="visitor-cut" @click="hideVisitorFx" title="点击跳过">
      <div class="visitor-door" aria-hidden="true">
        <span class="visitor-body"></span>
      </div>
      <div class="visitor-lines">
        <p v-for="(line, i) in visitorFx.lines" :key="i" class="visitor-line"
          :style="{ animationDelay: (0.62 + i * 0.18) + 's' }">{{ line }}</p>
      </div>
      <span class="cut-skip">点击跳过</span>
    </div>

    <!-- A13 哑商摆摊：三个小货框从左到右依次摆上桌，买不起的保持 #ccc 虚线 -->
    <div v-if="merchantFx.on" :key="'merchant-' + merchantFx.seq" class="merchant-cut" @click="hideMerchantFx" title="点击跳过">
      <div class="merchant-frames">
        <div v-for="(g, i) in merchantFx.goods" :key="i" class="merchant-frame"
          :class="{ 'merchant-lack': !g.ok }" :style="{ animationDelay: (i * 0.14) + 's' }">
          <span class="merchant-price">{{ g.text }}</span>
        </div>
      </div>
      <span class="cut-skip">点击跳过</span>
    </div>

    <!-- A15 被裁剪阻挡：四周方格逐格变 #ddd、向内收一格，日志原句压在上方 -->
    <div v-if="cropFx.on" :key="'crop-' + cropFx.seq" class="crop-cut" @click="hideCropFx" title="点击跳过">
      <span class="crop-edge crop-top" aria-hidden="true"></span>
      <span class="crop-edge crop-bottom" aria-hidden="true"></span>
      <span class="crop-edge crop-left" aria-hidden="true"></span>
      <span class="crop-edge crop-right" aria-hidden="true"></span>
      <p class="crop-text">{{ cropFx.text }}</p>
    </div>

    <!-- A18 彩色解锁：从三块像素方位向全屏扩散的暖色脉冲，只播一次 -->
    <div v-if="colorFx.on" :key="'color-' + colorFx.seq" class="color-cut" aria-hidden="true">
      <span v-for="(p, i) in COLOR_PULSES" :key="i" class="color-pulse"
        :style="{ left: p.left, top: p.top, animationDelay: p.delay }"></span>
    </div>

    <!-- A04 熄灯暗角：只在灯熄时铺一层极淡的固定暗角，不挡点击 -->
    <div v-if="s.started && !s.ending && lampState(s) === 'out'" class="lamp-vignette" aria-hidden="true"></div>
    <template v-if="!s.started">
      <div class="opening">
        <p v-for="line in s.log" :key="line">{{ line }}</p>
        <button class="adr-btn primary" @click="act('start')">添柴</button>
      </div>
    </template>

    <template v-else-if="s.ending">
      <div class="ending">
        <h1>《{{ ENDINGS[s.ending].title }}》</h1>
        <p v-for="line in ENDINGS[s.ending].lines" :key="line">{{ line }}</p>
        <button class="adr-btn" @click="restart">重新开始</button>
      </div>
    </template>

    <template v-else>
      <div class="adr-layout">
        <aside class="adr-narrative">
          <p v-for="line in narrativeLines" :key="line">{{ line }}</p>
          <p class="hint">{{ hintText }}</p>
          <div class="journal">
            <p v-for="(line, i) in recentLog" :key="i">{{ line }}</p>
          </div>
        </aside>

        <main class="adr-center">
          <div class="adr-status">
            <span class="brand-small">{{ s.title }}</span>
            <span>{{ dayText }}</span>
            <span>{{ clockText }}</span>
            <span class="lamp-state">
              <span class="lamp-dot" :class="'lamp-' + lampState(s)" aria-hidden="true"><i></i></span>
              <span>{{ lampText }}</span>
            </span>
            <span>余 {{ lampRemainText }}</span>
            <span>{{ radiusText }}</span>
            <span v-if="s.raid.nextAtS > s.t">阴影约 {{ raidRemainText }}</span>
            <span v-if="s.t < s.event.rainUntil">雨 余 {{ rainRemainText }}</span>
            <span class="save-status"><span v-if="saveTick" :key="'tick-' + saveTick" class="save-tick" aria-hidden="true"></span>{{ savedText }}</span>
          </div>
          <div class="auto-hint" v-if="s.auto.enabled">L 倾听 · G 采集 · X 拾掇</div>
          <div class="auto-flash" v-if="autoFlash">{{ autoFlash }}</div>
          <div class="cal-bar" :title="'全程进度 ' + cal.pct + '% · 剩余 ' + cal.remain">
            <div class="cal-bar-fill" :style="{ width: cal.pct + '%' }"></div>
          </div>

          <div class="outcome-line" v-if="outcome" :key="outcomeSeq" @click="clearOutcome" title="点击收起">
            <span class="outcome-text">{{ outcomeTyped }}</span><span v-if="outcomeMark" class="outcome-mark" aria-hidden="true"></span>
          </div>

          <nav class="adr-tabs">
            <button :class="{ active: tab === 'room' }" @click="tab = 'room'">生火间</button>
            <template v-if="s.flags.visitor">
              <span class="sep">|</span>
              <button :class="{ active: tab === 'hall' }" @click="tab = 'hall'">{{ villageTier }}</button>
            </template>
            <template v-if="s.flags.stake">
              <span class="sep">|</span>
              <button :class="{ active: tab === 'travel' }" @click="tab = 'travel'">漫漫尘途</button>
            </template>
            <button class="mark-tab" :class="{ active: tab === 'mark' }" @click="tab = 'mark'">刻痕</button>
          </nav>

          <section v-if="tab === 'room'" class="adr-cols">
            <div class="col">
              <button class="adr-btn primary wide" @click="act('feed')" :disabled="s.cd.feed > 0" :class="{ cooling: s.cd.feed > 0 }" :style="{ '--cd-pct': cdPct('feed') + '%' }">
                添柴{{ cooldown('feed') }}
              </button>
              <p class="small">{{ lampText }} · 余 {{ lampRemainText }}</p>
              <template v-if="buildings.length">
                <h3 class="col-title">建筑物：</h3>
                <div class="btn-stack">
                  <button v-for="b in buildings" :key="b.key" class="adr-btn" :disabled="b.full || !b.afford" @click="act('build', b.key)">
                    <span>{{ b.name }}<template v-if="b.count"> {{ b.count }}</template></span>
                    <span class="btn-cost" :class="{ lack: !b.afford && !b.full }">{{ b.full ? '已满' : b.costText + b.lack }}</span>
                  </button>
                </div>
              </template>
            </div>

            <div class="col">
              <template v-if="s.flags.visitor || s.flags.workshop">
                <h3 class="col-title">制造：</h3>
                <div class="btn-stack">
                  <button v-if="s.flags.visitor" class="adr-btn" @click="act('whittle')" :disabled="s.cd.whittle > 0" :class="{ cooling: s.cd.whittle > 0 }" :style="{ '--cd-pct': cdPct('whittle') + '%' }">
                    <span>削制木矛{{ cooldown('whittle') }}</span>
                    <span class="btn-cost">方木5</span>
                  </button>
                  <template v-if="s.flags.workshop">
                    <button v-for="c in crafts" :key="c.key" class="adr-btn" :disabled="c.full || !c.afford || s.cd.craft > 0" @click="act('craft', c.key)" :class="{ cooling: s.cd.craft > 0 }" :style="{ '--cd-pct': cdPct('craft') + '%' }">
                      <span>{{ c.name }}{{ s.cd.craft > 0 ? cooldown('craft') : '' }}</span>
                      <span class="btn-cost" :class="{ lack: !c.afford && !c.full }">{{ c.full ? '已满' : c.costText + c.lack }}</span>
                    </button>
                  </template>
                </div>
              </template>
            </div>

            <div class="col">
              <template v-if="merchantEvent">
                <h3 class="col-title">购买：</h3>
                <div class="btn-stack">
                  <p class="small">{{ merchantEvent.text }}</p>
                  <button v-for="(opt, i) in merchantOptions" :key="i" class="adr-btn" :disabled="!opt.ok" @click="act('event', i)">{{ opt.text }}</button>
                </div>
              </template>
              <h3 class="col-title action-title">动作：</h3>
              <div class="btn-stack">
                <button class="adr-btn" @click="act('scavenge')" :disabled="s.cd.scavenge > 0" :class="{ cooling: s.cd.scavenge > 0 }" :style="{ '--cd-pct': cdPct('scavenge') + '%' }">拾掇{{ cooldown('scavenge') }}</button>
                <button class="adr-btn" @click="act('listen')" :disabled="s.cd.listen > 0" :class="{ cooling: s.cd.listen > 0 }" :style="{ '--cd-pct': cdPct('listen') + '%' }">倾听{{ cooldown('listen') }}</button>
                <button v-if="s.flags.visitor" class="adr-btn" @click="act('gather')" :disabled="s.cd.gather > 0" :class="{ cooling: s.cd.gather > 0 }" :style="{ '--cd-pct': cdPct('gather') + '%' }">采集{{ cooldown('gather') }}</button>
              </div>
            </div>
          </section>

          <section v-else-if="tab === 'hall'" class="adr-cols hall-cols">
            <div class="col wide-col">
              <h3 class="col-title">居民 {{ s.people.length }}/{{ housingCap(s) }}：</h3>
              <div class="job-table">
                <div class="job-row" v-for="j in jobRows" :key="j.key">
                  <span>{{ j.name }}</span>
                  <span class="count">{{ j.count }}</span>
                  <button class="arrow-btn" :disabled="!j.canAdd" @click="adjustJob(j.key, 1)" title="分配一名空闲居民">+</button>
                  <button class="arrow-btn" :disabled="!j.canRemove" @click="adjustJob(j.key, -1)" title="让一名居民空闲">−</button>
                </div>
              </div>
              <p class="small" v-if="!s.people.some((p) => p.job === 'idle')">没有空闲的居民。</p>
              <p class="small">居民会饿。干粮见底时，他们会走。</p>
            </div>
            <div class="col">
              <h3 class="col-title">村务：</h3>
              <p class="small">住房 {{ s.people.length }}/{{ housingCap(s) }}</p>
              <p class="small">{{ lampText }}</p>
              <p class="small">防御 {{ defense(s) }}</p>
              <p class="small">守夜的人会替你挡在格子线上。</p>
              <p class="small" v-if="s.raid.nextAtS > s.t">阴影约 {{ raidRemainText }} 后到来</p>
              <p class="small">库存上限决定你能囤多少。方木、方石、铁料，永远差一点。</p>
            </div>
          </section>

          <section v-else-if="tab === 'travel'" class="travel-section">
            <template v-if="s.combat">
              <div class="box combat-box">
                <div class="box-title" :class="{ 'hit-shake': hitFx.side === 'enemy' }" :key="'enemy-row-' + hitFx.seq">
                  <span>{{ enemyName }}</span>
                  <span class="hit-value">{{ s.combat.hp }}/{{ s.combat.maxHp }}<span v-if="hitFx.side === 'enemy'" :key="'ed-' + hitFx.seq" class="dmg-num">{{ hitFx.dmg }}</span></span>
                </div>
                <p class="small combat-player-row" :class="{ 'hit-shake': hitFx.side === 'player' }" :key="'player-row-' + hitFx.seq">敌方 攻击 {{ s.combat.atk }} · 防御 {{ s.combat.def }} · 你的攻击 {{ playerAttack(s) }} · HP {{ s.hp }}/{{ hpMax(s) }}<span v-if="hitFx.side === 'player'" :key="'pd-' + hitFx.seq" class="dmg-num">{{ hitFx.dmg }}</span></p>
                <div class="combat-actions">
                  <button class="adr-btn" @click="act('combat', 'stab')">刺击</button>
                  <button class="adr-btn" @click="act('combat', 'block')">格挡</button>
                  <button class="adr-btn" @click="act('combat', 'flee')">退走</button>
                  <button v-if="s.inventory.potion > 0" class="adr-btn" @click="act('combat', 'potion')">饮药</button>
                </div>
              </div>
            </template>
            <!-- A16 胜利残行：敌方整行划 1px 删除线后淡出 -->
            <div v-if="killFx.on" :key="'kill-' + killFx.seq" class="combat-ghost" aria-hidden="true">
              <span class="ghost-name">{{ killFx.name }}<span class="ghost-line"></span></span>
            </div>

            <template v-else>
              <div class="travel-top">
                <div class="box supply-box">
                  <div class="box-title"><span>供应</span><span>背包剩余空间 {{ freeSpace }}/{{ carryCap(s) }}</span></div>
                  <div class="supply-row armor-row"><span>护甲</span><span>{{ armorName }}</span></div>
                  <div class="supply-row" v-for="r in supplyRows" :key="r.key">
                    <span>{{ r.name }}</span>
                    <span>{{ r.n }}</span>
                    <span class="supply-arrows">
                      <button disabled title="出发时自动装载">⌃</button>
                      <button :disabled="!inField || r.n <= 0" @click="act('drop', r.key)" title="丢下一份">⌄</button>
                    </span>
                  </div>
                  <button v-if="!travelOpen && !inField" class="adr-btn primary wide" @click="startTravel">出发</button>
                </div>

                <div class="box backpack-box">
                  <div class="box-title"><span>双肩包 Lv.{{ s.inventory.pack }}</span><span>生命 {{ s.hp }}/{{ hpMax(s) }}</span><span>背包剩余空间 {{ freeSpace }}/{{ carryCap(s) }}</span></div>
                  <div class="chips" v-if="carriedRows.length">
                    <span class="chip" v-for="r in carriedRows" :key="r.key">{{ r.name }}:{{ r.n }}</span>
                  </div>
                  <p class="small">每走两方，耗一份干粮。粮尽时，每一步都会伤身。</p>
                </div>
              </div>

              <div class="travel-main" v-if="travelOpen || inField">
                <div class="box map-box">
                  <!-- A14 行走踩格：@ 是绝对定位覆盖层，按格位移；命中 POI 该格闪 1px 方框 -->
                  <div class="map-wrap" ref="mapWrapRef">
                    <pre class="map">{{ mapText }}</pre>
                    <span class="map-cursor" :style="mapCursorStyle" aria-hidden="true">@</span>
                    <span v-if="poiFlash.on" :key="'map-flash-' + poiFlash.seq" class="map-flash"
                      :style="{ left: poiFlash.left + 'px', top: poiFlash.top + 'px' }" aria-hidden="true"></span>
                  </div>
                  <div class="map-legend">@ 你　⌂ 方室　* 已访　+ 中继　? 未探（测绘）</div>
                  <p class="small" v-if="pixelCount > 0 && pixelCount < pixelTotal">口袋里有 {{ pixelCount }}/{{ pixelTotal }} 块颜色。</p>
                </div>
                <div class="travel-controls">
                  <p class="small">坐标 ({{ s.travel.x }},{{ s.travel.y }}) · {{ currentPoi ? currentPoi.name : '灰原' }}</p>
                  <div class="dpad">
                    <button class="adr-btn dpad-n" @click="act('move', 'N')" :disabled="s.cd.move > 0 || lampState(s) === 'out'" :class="{ cooling: s.cd.move > 0 }" :style="{ '--cd-pct': cdPct('move') + '%' }">北{{ cooldown('move') }}</button>
                    <button class="adr-btn dpad-w" @click="act('move', 'W')" :disabled="s.cd.move > 0 || lampState(s) === 'out'" :class="{ cooling: s.cd.move > 0 }" :style="{ '--cd-pct': cdPct('move') + '%' }">西</button>
                    <button class="adr-btn dpad-e" @click="act('move', 'E')" :disabled="s.cd.move > 0 || lampState(s) === 'out'" :class="{ cooling: s.cd.move > 0 }" :style="{ '--cd-pct': cdPct('move') + '%' }">东</button>
                    <button class="adr-btn dpad-s" @click="act('move', 'S')" :disabled="s.cd.move > 0 || lampState(s) === 'out'" :class="{ cooling: s.cd.move > 0 }" :style="{ '--cd-pct': cdPct('move') + '%' }">南</button>
                  </div>
                  <div class="travel-actions">
                    <button class="adr-btn" @click="act('return')" :disabled="s.travel.autoPath.length > 0 || !inField">返程</button>
                    <button v-if="s.travel.autoPath.length" class="adr-btn" @click="act('stop')">停驻</button>
                  </div>
                  <p class="small">方向键同样可以走一步。</p>
                  <div class="travel-actions" v-if="s.flags.tank">
                    <button class="adr-btn primary" @click="startTankRun">驾履带车远行</button>
                    <span class="small" v-if="s.travel.mileage > 0">里程 {{ s.travel.mileage }} 方</span>
                  </div>
                  <p class="small" v-if="lampState(s) === 'out'">灯熄了。你走不出去。</p>
                  <p class="small" v-else-if="s.travel.autoPath.length">正在返回（{{ s.travel.autoPath.length }} 方 · {{ returnRemainSec }}s）</p>
                  <div class="travel-actions">
                    <button class="adr-btn" @click="act('outpost')">建中继界桩</button>
                    <button v-for="(o, i) in s.travel.outposts" :key="i" class="adr-btn" @click="act('fast', i)"
                      :disabled="inField || s.cd.fast > 0" :class="{ cooling: s.cd.fast > 0 }" :style="{ '--cd-pct': cdPct('fast') + '%' }">快速旅行 ({{ o.x }},{{ o.y }})</button>
                  </div>
                </div>
              </div>

              <!-- Bug10 修复：飞船面板只在抵达飞船坐标时出现，不再全局常驻 -->
              <div class="box" v-if="atShip">
                <div class="box-title"><span>飞船</span><span>{{ s.flags.planet3d ? '星球已抵达' : '待启程' }}</span></div>
                <p v-if="!s.flags.planet3d">灰里埋着一艘不是方形的船。它朝着天。</p>
                <p v-else>脚下的星球是彩色的。灰原缩成一小块。</p>
                <div class="travel-actions">
                  <button v-if="!s.flags.planet3d" class="adr-btn primary" @click="boardShip">登上飞船</button>
                </div>
              </div>

              <div class="box" v-if="atWall">
                <div class="box-title"><span>界墙</span><span>核心 {{ s.wallStock.cores }} · 铁料 {{ s.wallStock.iron }} · 方石 {{ s.wallStock.stone }}</span></div>
                <p>墙上有一处未完成的轮廓。它缺一扇门。</p>
                <p class="small">残片 {{ s.frags.length }}/{{ CFG.gate.fragRequired }} · 门需 核心4 铁料60 方石100</p>
                <div class="travel-actions">
                  <button class="adr-btn" @click="act('unload')">卸料</button>
                  <button v-if="gateVisible" class="adr-btn primary" @click="act('gate')">建门</button>
                  <!-- Bug11 修复：隧道入口（墙根下），复用既有 dispatch('tunnel') 与 stage5 -->
                  <button class="adr-btn" @click="act('tunnel')">下隧道</button>
                </div>
              </div>

              <!-- Bug9 修复：正常流程星门点亮即自动进结局 A，面板不再回到这里；
                   单个按钮兼容导入/旧档（starGate 已亮但未结局），不再保留不可达的重复分支 -->
              <div class="box" v-if="s.flags.beast">
                <div class="box-title"><span>门</span><span></span></div>
                <p>门已经立起来。门外没有声音，门后没有灰原。</p>
                <div class="travel-actions">
                  <button class="adr-btn primary" @click="s.flags.starGate ? act('ending', 'A') : act('finale')">跨过门槛</button>
                  <button class="adr-btn" @click="act('ending', 'B')">转身回去</button>
                  <button v-if="s.frags.length === 12" class="adr-btn" @click="act('ending', 'C')">吹熄手中的灯</button>
                </div>
              </div>
            </template>
          </section>

          <section v-else-if="tab === 'mark'" class="adr-cols mark-cols">
            <div class="col">
              <div class="box">
                <div class="box-title"><span>刻痕</span><span>残片 {{ s.frags.length }}/12</span></div>
                <p>{{ markText }}</p>
              </div>
              <div class="box" v-if="surveyActive && visitedPOIs.length">
                <div class="box-title"><span>坐标</span><span></span></div>
                <p v-for="line in visitedPOIs" :key="line" class="small">{{ line }}</p>
              </div>
              <div class="box">
                <div class="box-title"><span>行迹</span><span></span></div>
                <p class="small">出门 {{ s.stats.trips }} 次 · 最远 {{ s.stats.maxDist }} 方 · 遇袭 {{ s.stats.raids }} 次 · 遭遇 {{ s.stats.combats }} 次</p>
                <p class="small" v-if="s.travel.mileage > 0">履带车带回的里程 {{ s.travel.mileage }} 方。</p>
              </div>
            </div>
            <div class="col wide-col">
              <div class="box" v-if="collectedFrags.length">
                <div class="box-title"><span>残片</span><span>{{ collectedFrags.length }}/12</span></div>
                <div class="frag" v-for="n in collectedFrags" :key="n">
                  <p class="muted">其{{ numZh(n) }}</p>
                  <p v-for="line in FRAGMENTS[n]" :key="line">{{ line }}</p>
                </div>
              </div>
            </div>
          </section>

        </main>

        <aside class="adr-side">
          <div class="box" v-if="tab === 'hall' && villageBuildings.length">
            <div class="box-title"><span>村落</span><span>人口 {{ s.people.length }}/{{ housingCap(s) }}</span></div>
            <div class="inv-row" v-for="b in villageBuildings" :key="b.key"><span>{{ b.name }}</span><span>{{ b.n }}</span></div>
          </div>
          <div class="box" v-if="resRows.length">
            <div class="box-title"><span>库存</span><span></span></div>
            <div class="inv-row" v-for="r in resRows" :key="r.key"><span>{{ r.name }}</span><span>{{ r.n }}</span></div>
          </div>
          <div class="box" v-if="equipmentRows.length">
            <div class="box-title"><span>武器</span><span></span></div>
            <div class="inv-row" v-for="e in equipmentRows" :key="e.key"><span>{{ e.name }}</span><span>{{ e.n }}</span></div>
          </div>
        </aside>
      </div>
    </template>

    <!-- 事件模态：居中弹窗，背景虚化，只能操作或关闭（自动接管快捷键仍生效） -->
    <div class="event-overlay" v-if="modalEvent && !s.combat">
      <div class="event-card" role="dialog" aria-modal="true">
        <div class="event-card-head">
          <span>有人来了</span>
          <button class="event-close" @click="act('dismissEvent')" title="关掉（不领奖也不受罚）">×</button>
        </div>
        <p class="event-card-text">{{ modalEvent.text }}</p>
        <div class="event-options">
          <button v-for="(opt, i) in modalEvent.options" :key="i" class="opt-btn" @click="act('event', i)">{{ opt }}</button>
        </div>
      </div>
    </div>

    <!-- 右下角常驻控件：任意状态可用（开局前也能导入存档） -->
    <div class="corner-dock">
      <button class="speed-btn" @click="toggleSpeed" :title="'切换倍速，当前 ' + s.speed + '×'">{{ s.speed }}×</button>
      <button class="auto-btn" :class="{ on: s.auto.enabled }" @click="toggleAuto"
        :title="'自动操作：L 倾听 · G 采集 · X 拾掇'">自动{{ s.auto.enabled ? '开' : '关' }}</button>
      <button class="settings-btn" @click="openSettings">设置</button>
    </div>

    <!-- 设置面板：覆盖层，任意状态可用（含开局前导入存档） -->
    <div class="settings-layer" v-if="settingsOpen">
      <div class="settings-panel">
        <div class="settings-head">
          <span>设置</span>
          <button class="settings-close" @click="closeSettings">×</button>
        </div>

        <div class="settings-row">
          <span>时间倍速</span>
          <button class="opt-btn" @click="toggleSpeed">{{ s.speed }}× （点击切换 1× / 2×）</button>
        </div>
        <div class="settings-row">
          <span>自动接管</span>
          <button class="opt-btn" :class="{ on: s.auto.enabled }" @click="toggleAuto">{{ s.auto.enabled ? '开' : '关' }}</button>
        </div>
        <p class="settings-note">自动键：L 倾听 · G 采集 · X 拾掇。开关随时可切，不影响手动操作。</p>

        <div class="settings-divider"></div>
        <div class="settings-row">
          <span>存档</span>
          <span class="settings-value">{{ savedText }}</span>
        </div>
        <div class="settings-actions">
          <button class="opt-btn" @click="exportJson">导出 JSON</button>
          <button class="opt-btn" @click="fileInput && fileInput.click()">导入 JSON</button>
          <input ref="fileInput" type="file" accept="application/json,.json" class="hidden-file" @change="importJson" />
        </div>
        <p class="settings-note">导出为 JSON 文件；导入会覆盖当前进度，请先备份。</p>
        <p class="settings-msg" v-if="settingsMsg">{{ settingsMsg }}</p>

        <div class="settings-divider"></div>
        <button class="opt-btn danger" @click="confirmRestart">清空存档，重新开始</button>
        <div class="settings-actions">
          <button class="opt-btn primary" @click="closeSettings">完成</button>
        </div>
      </div>
    </div>
  </div>
</template>
