<script setup>
import { reactive, ref, computed, watch, onMounted, onUnmounted } from 'vue'
import MissionFrame from './components/MissionFrame.vue'
import { CFG } from './game/config.js'
import { ENDINGS, EVENTS, JOB_NAMES, RES_NAMES, POIS, FRAGMENTS } from './game/content.js'
import {
  createInitialState, loadGame, saveGame, clearSave, RES_KEYS, BAG_KEYS, resourceCap, buildingCost,
  lampState, housingCap, jobAvailable, effectiveWorkers, rectRadius, carryCap, bagWeight,
  markLine, playerAttack, hpMax, defense, dispatch, advanceSecond, canAfford
} from './game/index.js'

const s = reactive(loadGame() || createInitialState())
const tab = ref('room')
const travelOpen = ref(s.travel.x !== 0 || s.travel.y !== 0 || s.travel.autoPath.length > 0)
let timer = null
let ticks = 0
let lastSavedAt = 0

const zh = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']
function numZh(n) { return zh[n] ?? String(n) }

const lampText = computed(() => {
  const name = { bright: '明', dim: '微', out: '熄' }[lampState(s)]
  return `灯：${name}（${s.chamber}）`
})
const minuteText = computed(() => `第 ${Math.floor(s.t / 60) + 1} 分钟`)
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
const resRows = computed(() => RES_KEYS.map((k) => {
  const cap = resourceCap(s, k)
  return { key: k, name: RES_NAMES[k], n: s.res[k], cap }
}))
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
// 哑商报价：付不起的条目置灰，避免点了只得到「他收回了手」
const MERCHANT_COST = [{ stone: 10 }, { food: 10 }, null]
const merchantOptions = computed(() => {
  if (!merchantEvent.value) return []
  return merchantEvent.value.options.map((text, i) => {
    const cost = MERCHANT_COST[i]
    return { text, ok: !cost || canAfford(s, cost) }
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
const burnRate = computed(() => (s.t < s.event.rainUntil ? 40 : 60))
const lampRemainText = computed(() => formatDuration(s.chamber * burnRate.value - s.burnTicks))
const raidRemainText = computed(() => formatDuration(s.raid.nextAtS - s.t))
const rainRemainText = computed(() => formatDuration(s.event.rainUntil - s.t))
const returnRemainSec = computed(() => Math.max(0, s.travel.autoPath.length * CFG.travel.stepS - s.travel.autoTimer))
const currentPoi = computed(() => POIS.find((p) => p.x === s.travel.x && p.y === s.travel.y))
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
const recentLog = computed(() => s.log.slice(0, 4))

// 文本地图：1 格 = 5 方，21×17 视野，足以覆盖核心方与四面界墙
const MAP_W = 21
const MAP_H = 17
const MAP_SCALE = 5
const mapText = computed(() => {
  const cx = s.travel.x
  const cy = s.travel.y
  const grid = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(' '))
  const put = (x, y, ch) => {
    const col = Math.round((x - cx) / MAP_SCALE) + Math.floor(MAP_W / 2)
    const row = Math.round((y - cy) / MAP_SCALE) + Math.floor(MAP_H / 2)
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
  put(cx, cy, '@')
  return grid.map((row) => row.join('')).join('\n')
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
  if (s.frags.length < 6) return '残片还在灰原上。'
  return '边缘在四十步之外。'
})
const savedText = computed(() => lastSavedAt ? `已存档 · 第 ${Math.floor(lastSavedAt / 60) + 1} 分钟` : '未存档')

function act(action, payload) {
  dispatch(s, action, payload)
  saveGame(s)
  lastSavedAt = s.t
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
}
// 战斗发生时强制切到出行页，否则战斗面板不可见
watch(() => s.combat, (c) => { if (c) { tab.value = 'travel'; travelOpen.value = true } })
watch(() => [s.travel.x, s.travel.y, s.travel.autoPath.length], () => {
  if (inField.value || s.travel.autoPath.length) travelOpen.value = true
})
onMounted(() => {
  // 支持 ?tab=travel 之类的深链，便于测试与独立查看某个页签
  const requested = new URLSearchParams(location.search).get('tab')
  if (['room', 'hall', 'travel', 'mark'].includes(requested)) tab.value = requested
  // 1 秒心跳驱动文字倒计时；数值结算仍由引擎每 5 秒执行一次
  timer = setInterval(() => {
    advanceSecond(s)
    if (++ticks % 30 === 0) { saveGame(s); lastSavedAt = s.t }
  }, 1000)
})
onUnmounted(() => clearInterval(timer))
function onMissionFinish(payload) {
  act('mission', payload || {})
}
</script>

<template>
  <div id="app">
    <!-- 任务覆盖层：四个小游戏都从这里进入，结束后把结果回写给主游戏 -->
    <MissionFrame v-if="s.mission" :mission="s.mission" @finish="onMissionFinish" />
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
            <span class="brand-small">方的世界</span>
            <span>{{ minuteText }}</span>
            <span>{{ lampText }}</span>
            <span>余 {{ lampRemainText }}</span>
            <span>{{ radiusText }}</span>
            <span v-if="s.raid.nextAtS > s.t">阴影约 {{ raidRemainText }}</span>
            <span v-if="s.t < s.event.rainUntil">雨 余 {{ rainRemainText }}</span>
            <span class="save-status">{{ savedText }}</span>
          </div>

          <nav class="adr-tabs">
            <button :class="{ active: tab === 'room' }" @click="tab = 'room'">生火间</button>
            <span class="sep">|</span>
            <button :class="{ active: tab === 'hall' }" :disabled="!s.flags.visitor" @click="tab = 'hall'">{{ villageTier }}</button>
            <span class="sep">|</span>
            <button :class="{ active: tab === 'travel' }" :disabled="!s.flags.stake" @click="tab = 'travel'">漫漫尘途</button>
            <button class="mark-tab" :class="{ active: tab === 'mark' }" @click="tab = 'mark'">刻痕</button>
          </nav>

          <section v-if="tab === 'room'" class="adr-cols">
            <div class="col">
              <button class="adr-btn primary wide" @click="act('feed')" :disabled="s.cd.feed > 0" :class="{ cooling: s.cd.feed > 0 }" :style="{ '--cd-pct': cdPct('feed') + '%' }">
                添柴{{ cooldown('feed') }}
              </button>
              <p class="small">{{ lampText }} · 余 {{ lampRemainText }}</p>
              <h3 class="col-title">建筑物：</h3>
              <div class="btn-stack" v-if="buildings.length">
                <button v-for="b in buildings" :key="b.key" class="adr-btn" :disabled="b.full || !b.afford" @click="act('build', b.key)">
                  <span>{{ b.name }}<template v-if="b.count"> {{ b.count }}</template></span>
                  <span class="btn-cost" :class="{ lack: !b.afford && !b.full }">{{ b.full ? '已满' : b.costText + b.lack }}</span>
                </button>
              </div>
              <p v-else class="empty">还没有人来。</p>
            </div>

            <div class="col">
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
                <p v-else class="empty">工坊建成后，才能制造。</p>
              </div>
            </div>

            <div class="col">
              <h3 class="col-title">购买：</h3>
              <div class="btn-stack" v-if="merchantEvent">
                <p class="small">{{ merchantEvent.text }}</p>
                <button v-for="(opt, i) in merchantOptions" :key="i" class="adr-btn" :disabled="!opt.ok" @click="act('event', i)">{{ opt.text }}</button>
              </div>
              <p v-else class="empty">哑商不在。</p>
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
                <div class="box-title"><span>{{ enemyName }}</span><span>{{ s.combat.hp }}/{{ s.combat.maxHp }}</span></div>
                <p class="small">敌方 攻击 {{ s.combat.atk }} · 防御 {{ s.combat.def }} · 你的攻击 {{ playerAttack(s) }} · HP {{ s.hp }}/{{ hpMax(s) }}</p>
                <div class="combat-actions">
                  <button class="adr-btn" @click="act('combat', 'stab')">刺击</button>
                  <button class="adr-btn" @click="act('combat', 'block')">格挡</button>
                  <button class="adr-btn" @click="act('combat', 'flee')">退走</button>
                  <button v-if="s.inventory.potion > 0" class="adr-btn" @click="act('combat', 'potion')">饮药</button>
                </div>
              </div>
            </template>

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
                  <p v-else class="empty">空</p>
                  <p class="small">每走两方，耗一份干粮。粮尽时，每一步都会伤身。</p>
                </div>
              </div>

              <div class="travel-main" v-if="travelOpen || inField">
                <div class="box map-box">
                  <pre class="map">{{ mapText }}</pre>
                  <div class="map-legend">@ 你　⌂ 方室　* 已访　+ 中继　? 未探（测绘）</div>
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
                  <div class="travel-actions" v-if="s.flags.tank">
                    <button class="adr-btn primary" @click="act('tank')">驾履带车远行</button>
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

              <div class="box" v-if="atWall">
                <div class="box-title"><span>界墙</span><span>核心 {{ s.wallStock.cores }} · 铁料 {{ s.wallStock.iron }} · 方石 {{ s.wallStock.stone }}</span></div>
                <p>墙上有一处未完成的轮廓。它缺一扇门。</p>
                <p class="small">残片 {{ s.frags.length }}/{{ CFG.gate.fragRequired }} · 门需 核心4 铁料60 方石100</p>
                <div class="travel-actions">
                  <button class="adr-btn" @click="act('unload')">卸料</button>
                  <button v-if="gateVisible" class="adr-btn primary" @click="act('gate')">建门</button>
                </div>
              </div>

              <div class="box" v-if="s.flags.beast">
                <div class="box-title"><span>门</span><span></span></div>
                <p v-if="!s.flags.starGate">门已经立起来。门外没有声音，门后没有灰原。</p>
                <p v-else>门已经立起来。门后的尽头，星门亮着。</p>
                <div class="travel-actions">
                  <button v-if="!s.flags.starGate" class="adr-btn primary" @click="act('finale')">跨过门槛</button>
                  <button v-else class="adr-btn primary" @click="act('ending', 'A')">跨过门槛</button>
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
              <div class="box" v-if="surveyActive">
                <div class="box-title"><span>坐标</span><span></span></div>
                <p v-if="visitedPOIs.length === 0" class="empty">还没有记录。</p>
                <p v-for="line in visitedPOIs" :key="line" class="small">{{ line }}</p>
              </div>
              <div class="box">
                <div class="box-title"><span>行迹</span><span></span></div>
                <p class="small">出门 {{ s.stats.trips }} 次 · 最远 {{ s.stats.maxDist }} 方 · 遇袭 {{ s.stats.raids }} 次 · 遭遇 {{ s.stats.combats }} 次</p>
                <p class="small" v-if="s.travel.mileage > 0">履带车带回的里程 {{ s.travel.mileage }} 方。</p>
              </div>
            </div>
            <div class="col wide-col">
              <div class="box">
                <div class="box-title"><span>残片</span><span>{{ collectedFrags.length }}/12</span></div>
                <p v-if="collectedFrags.length === 0" class="empty">还没有残片。</p>
                <div class="frag" v-for="n in collectedFrags" :key="n">
                  <p class="muted">其{{ numZh(n) }}</p>
                  <p v-for="line in FRAGMENTS[n]" :key="line">{{ line }}</p>
                </div>
              </div>
            </div>
          </section>

          <div class="box event-box" v-if="currentEvent && !s.combat && currentEvent.id !== 'merchant'">
            <div class="box-title"><span>有人来了</span><span></span></div>
            <p>{{ currentEvent.text }}</p>
            <div class="event-options">
              <button v-for="(opt, i) in currentEvent.options" :key="i" class="adr-btn" @click="act('event', i)">{{ opt }}</button>
            </div>
          </div>
        </main>

        <aside class="adr-side">
          <div class="box" v-if="tab === 'hall'">
            <div class="box-title"><span>村落</span><span>人口 {{ s.people.length }}/{{ housingCap(s) }}</span></div>
            <div class="inv-row" v-for="b in villageBuildings" :key="b.key"><span>{{ b.name }}</span><span>{{ b.n }}</span></div>
            <p v-if="!villageBuildings.length" class="empty">空</p>
          </div>
          <div class="box">
            <div class="box-title"><span>库存</span><span></span></div>
            <div class="inv-row" v-for="r in resRows" :key="r.key"><span>{{ r.name }}</span><span>{{ r.n }}</span></div>
          </div>
          <div class="box">
            <div class="box-title"><span>武器</span><span></span></div>
            <div class="inv-row" v-for="e in equipmentRows" :key="e.key"><span>{{ e.name }}</span><span>{{ e.n }}</span></div>
            <p v-if="!equipmentRows.length" class="empty">空</p>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
