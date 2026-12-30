/**
 * 只读情报层（U5-a / U5-b / U5-d）：从既有状态推导居民线索、哑商情报与富余度报价。
 *
 * 边界：
 *   - 纯函数，不写状态、不改产出/消耗/成本曲线、不改胜负判定。
 *   - 「情报」只读取既有资源、岗位、POI 与半径，与辅助渐弱正交（仅影响出现率/精度）。
 *   - 所有交易报价与结算共用同一 offer 对象，杜绝文案与数值漂移。
 */
import { CFG, CALENDAR } from './config.js'
import { POIS, RES_NAMES } from './content.js'
import { resourceCap, rectRadius, dist, randInt, rand } from './state.js'

const RESOURCE_KEYS = Object.keys(CFG.caps)
const GAIN_NAMES = { ...RES_NAMES, potion: '汤药', boneFork: '骨叉', hideArmor: '皮甲', pack: '背架' }

/** 富余度：返回 0..3，越高越适合拿去交换 */
function surplusLevel(state, key) {
  const cap = resourceCap(state, key)
  const n = state.res[key] || 0
  if (n >= Math.max(15, Math.floor(cap * 0.6))) return 3
  if (n >= Math.max(12, Math.floor(cap * 0.4))) return 2
  if (n >= Math.max(8, Math.floor(cap * 0.25))) return 1
  return 0
}

/** 稀缺度：越低越值得换入 */
function scarcity(state, key) {
  const cap = resourceCap(state, key)
  return (state.res[key] || 0) / Math.max(1, cap)
}

function directionOf(x, y) {
  const ew = x > 0 ? '东' : x < 0 ? '西' : ''
  const ns = y > 0 ? '南' : y < 0 ? '北' : ''
  return `${ew}${ns}` || '此处'
}

/** 未取得且未探明的 POI */
function unknownPois(state) {
  const explored = state.intel?.explored || []
  return POIS.filter((p) => !state.travel.visited.includes(p.id) && !explored.includes(p.id))
}

/** 当天序号：促销按天确定性轮换，不消耗全局随机序列，同一天货单稳定 */
function promoDay(state) {
  return Math.floor((state.t || 0) / CALENDAR.daySeconds)
}

/** 从 n 个常驻报价中确定性挑 count 个互不相同的下标 */
function pickIndices(n, day, count) {
  const used = new Set()
  const out = []
  for (let salt = 0; salt < 32 && out.length < count; salt++) {
    const idx = (((day + 1) * 7 + salt * 3) % n + n) % n
    if (!used.has(idx)) { used.add(idx); out.push(idx) }
  }
  return out
}

/** 把 { 资源: 数量 } 格式化为「方石7 铁料4」文案，与结算数量同源 */
function bundleText(obj) {
  return Object.entries(obj || {}).map(([k, v]) => `${GAIN_NAMES[k] || RES_NAMES[k] || k}${v}`).join(' ')
}

/** 由实际 cost / gain 生成报价正文，杜绝「文案写方石10、实扣方石7」的错位 */
function offerLabel(cost, gain, gainInv) {
  const g = gain && Object.keys(gain).length ? gain : gainInv
  return `${bundleText(cost)}换${bundleText(g)}`
}

/** 折扣节省量：原价与折后价之差 */
function savingOf(orig, disc) {
  const diff = {}
  for (const [k, v] of Object.entries(orig || {})) {
    const saved = v - (disc[k] ?? v)
    if (saved > 0) diff[k] = saved
  }
  return diff
}

/**
 * 把四类促销附加到常驻报价（不新增按钮、不改兑换曲线）：
 * 买一送一、限时特惠、代金券（持券时）按天轮换落到不同常驻项；摸彩头为独立入口。
 * 所有 label / priceText / gainText / note / cost / gain / reply / promo 都写回同一 offer 对象，
 * 供选项、价签、结算共用，且 label 始终由折后实际数值生成。
 */
function applyPromos(base, state) {
  const day = promoDay(state)
  const P = CFG.merchant.promo
  const couponCount = state.merchantStay?.coupon || 0
  const slots = pickIndices(base.length, day, couponCount > 0 ? 3 : 2)
  const [bogoIdx, saleIdx, couponIdx] = slots

  // 买一送一：gain / gainInv 翻倍，label 显示实得数量，note 明示「实得…」
  if (bogoIdx !== undefined) {
    const o = base[bogoIdx]
    const gain = { ...(o.gain || {}) }
    const gainInv = { ...(o.gainInv || {}) }
    for (const k of Object.keys(gain)) gain[k] *= 2
    for (const k of Object.keys(gainInv)) gainInv[k] *= 2
    const priceText = bundleText(o.cost)
    const gainText = bundleText(Object.keys(gain).length ? gain : gainInv)
    base[bogoIdx] = {
      ...o, gain, gainInv, priceText, gainText,
      label: `【${P.bogo.tag}】${offerLabel(o.cost, gain, gainInv)}`,
      reply: (o.reply || '') + P.bogo.extra,
      note: `实得${gainText}`,
      promo: { type: 'bogo', tag: P.bogo.tag }
    }
  }
  // 限时特惠：只打折 cost，label 显示实付数量，note 明示「实付… · 省…」
  if (saleIdx !== undefined && saleIdx !== bogoIdx) {
    const o = base[saleIdx]
    const cost = {}
    for (const [k, v] of Object.entries(o.cost || {})) cost[k] = Math.max(1, Math.floor(v * P.sale.costMult))
    const priceText = bundleText(cost)
    const gainText = bundleText(Object.keys(o.gain || {}).length ? o.gain : o.gainInv)
    const saving = bundleText(savingOf(o.cost, cost))
    base[saleIdx] = {
      ...o, cost, priceText, gainText,
      label: `【${P.sale.tag}】${offerLabel(cost, o.gain, o.gainInv)}`,
      reply: (o.reply || '') + P.sale.extra,
      note: saving ? `实付${priceText} · 省${saving}` : `实付${priceText}`,
      promo: { type: 'sale', tag: P.sale.tag }
    }
  }
  // 代金券：持券时出现「凭券半价」条目，结算时消耗一张
  if (couponIdx !== undefined && couponIdx !== bogoIdx && couponIdx !== saleIdx) {
    const o = base[couponIdx]
    const cost = {}
    for (const [k, v] of Object.entries(o.cost || {})) cost[k] = Math.max(1, Math.floor(v * P.coupon.costMult))
    const priceText = bundleText(cost)
    const gainText = bundleText(Object.keys(o.gain || {}).length ? o.gain : o.gainInv)
    const saving = bundleText(savingOf(o.cost, cost))
    base[couponIdx] = {
      ...o, cost, priceText, gainText,
      label: `【${P.coupon.tag}】${offerLabel(cost, o.gain, o.gainInv)}`,
      reply: (o.reply || '') + P.coupon.extra,
      note: saving ? `实付${priceText} · 省${saving}` : `实付${priceText}`,
      useCoupon: true,
      promo: { type: 'coupon', tag: P.coupon.tag }
    }
  }
  return base
}

/**
 * 按库存富余度动态生成 2–3 条报价：
 * 只用富余资源作 cost，gain 优先取当前最稀缺的资源/装备，兑换比随富余度浮动。
 * 与 CFG.merchant.offers 合并后共 6–8 条可见交易项；「离开」固定在末位。
 */
export function merchantOffers(state) {
  const base = applyPromos(CFG.merchant.offers.map((o) => ({ ...o, kind: '常驻' })), state)
  const rich = RESOURCE_KEYS
    .map((k) => ({ key: k, level: surplusLevel(state, k) }))
    .filter((x) => x.level >= 2)
    .sort((a, b) => b.level - a.level)
  const wanted = RESOURCE_KEYS
    .map((k) => ({ key: k, score: scarcity(state, k) }))
    .sort((a, b) => a.score - b.score)

  const offers = []
  const seen = new Set(base.map((o) => `${JSON.stringify(o.cost)}->${JSON.stringify(o.gain || o.gainInv || {})}`))
  const count = Math.min(3, 2 + (rich.length > 0 && rich[0].level >= 3 ? 1 : 0))
  for (let i = 0; i < count && i < rich.length; i++) {
    const costKey = rich[i].key
    const gainKey = wanted[i % wanted.length].key
    if (gainKey === costKey) continue
    const costAmount = [10, 12, 15][rich[i].level - 2]
    const gainAmount = Math.max(2, Math.round((4 + rich[i].level) * (CFG.weights[gainKey] || 1)))
    const cost = { [costKey]: costAmount }
    const gain = { [gainKey]: gainAmount }
    const sig = `${JSON.stringify(cost)}->${JSON.stringify(gain)}`
    if (seen.has(sig)) continue
    seen.add(sig)
    const gainInv = i === 2 && (state.inventory.potion || 0) < 5 ? { potion: 1 } : null
    offers.push({
      label: `${RES_NAMES[costKey]}${costAmount}换${gainInv ? '汤药' : RES_NAMES[gainKey]}${gainInv ? 1 : gainAmount}`,
      cost,
      gain: gainInv ? {} : gain,
      gainInv,
      reply: gainInv ? '他递过一副汤药。' : `他递过${gainAmount}份${RES_NAMES[gainKey]}。`,
      note: '富余兑换'
    })
  }
  return { offers: [...base, ...offers], leave: CFG.merchant.leave }
}

/**
 * 摸彩头加权抽取（纯函数，仅推进既有随机序列；只在玩家实际抽奖时调用）：
 * 奖池集中在 CFG.merchant.promo.lottery.prizes，只发既有资源/装备/代金券。
 */
export function rollMerchantLottery(state) {
  const prizes = CFG.merchant.promo.lottery.prizes
  const total = prizes.reduce((sum, p) => sum + p.w, 0)
  let r = rand(state) * total
  for (const p of prizes) {
    r -= p.w
    if (r < 0) return p
  }
  return prizes[prizes.length - 1]
}

/** 哑商情报：剩余安全半径 + 最近未探明 POI 的方位 */
export function merchantIntel(state) {
  const r = rectRadius(state)
  const target = unknownPois(state)[0]
  const dir = target ? directionOf(target.x, target.y) : '四方'
  return `哑商比划着：灰原还留着半径 ${r} 的安全格，${dir}边似乎还有没动过的东西。`
}

/** 居民情报：按在岗岗位返回一条带坐标/方向的可操作线索与对应 POI */
export function residentIntel(state) {
  const jobs = {}
  for (const p of state.people) {
    if (p.job && p.job !== 'idle' && p.hungerS === 0 && p.sickS <= 0 && p.injuryS <= 0) {
      jobs[p.job] = (jobs[p.job] || 0) + 1
    }
  }
  const unknown = unknownPois(state)
  const allRemaining = POIS.filter((p) => !state.travel.visited.includes(p.id))
  if (jobs.guard && state.raid.nextAtS - state.t < 180) {
    return { text: '守夜的人压低声音：阴影快贴到格子线了，先添柴。', poiId: null }
  }
  if (jobs.survey && allRemaining.length) {
    const p = allRemaining[0]
    return { text: `测绘的人说，(${p.x},${p.y}) 的${p.name}还没去过。`, poiId: p.id }
  }
  if (jobs.stone) {
    const p = POIS.find((x) => x.id === 'stonepile')
    if (p && !state.travel.visited.includes('stonepile')) {
      return { text: `采石的人说，(${p.x},${p.y}) 石堆还没动过。`, poiId: p.id }
    }
  }
  if (jobs.iron) {
    const p = POIS.find((x) => x.id === 'rustwell')
    if (p && !state.travel.visited.includes('rustwell')) {
      return { text: `掘铁的人说，(${p.x},${p.y}) 锈井里还有铁。`, poiId: p.id }
    }
  }
  if (jobs.cook) {
    return {
      text: `炊事的人说，干粮还有 ${state.res.food || 0} 份，灶旁生料 ${state.res.raw || 0} 份。`,
      poiId: null
    }
  }
  if (unknown.length) {
    const p = unknown[randInt(state, 0, unknown.length - 1)]
    return { text: `有人提起${directionOf(p.x, p.y)}边，约 ${dist(p.x, p.y)} 步外有一处${p.name}。`, poiId: p.id }
  }
  return { text: '居民只是摇头：能去的地方，都去过了。', poiId: null }
}

/** 倾听时是否给出情报：与辅助渐弱联动，沉浸模式降低出现率 */
export function shouldGiveIntel(state) {
  const p = state.immersion ? 0.25 : (state.assist?.fade === false ? 0.7 : 0.45)
  return rand(state) < p
}

export { GAIN_NAMES }
