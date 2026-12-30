import { describe, it, expect } from 'vitest'
import { CFG, CALENDAR } from '../src/game/config.js'
import { RES_NAMES } from '../src/game/content.js'
import { createInitialState, normalizeSave, dispatch, eventOption } from '../src/game/index.js'
import { merchantOffers, rollMerchantLottery, GAIN_NAMES } from '../src/game/intel.js'
import { drawMerchantLottery, tick } from '../src/game/engine.js'

function started(extra = {}) {
  const s = createInitialState()
  s.started = true
  s.t = 1000
  s.chamber = CFG.lamp.chamberCap
  s.res = { ...s.res, wood: 45, fuel: 40, stone: 5, iron: 2, food: 20, fiber: 20, raw: 10 }
  return Object.assign(s, extra)
}

/** 让哑商到访并进入货单弹窗 */
function visitMerchant(s) {
  s.merchantStay = {
    leaveAtS: s.t + CFG.merchant.stayDays * CALENDAR.daySeconds,
    refreshedAtS: s.t,
    coupon: CFG.merchant.promo.coupon.grant
  }
  const bundle = merchantOffers(s)
  s.event.current = { id: 'merchant', text: '哑商摆开他的货。', offers: bundle.offers, leave: bundle.leave }
  return bundle.offers
}

describe('哑商促销玩法', () => {
  it('四类促销齐全，货单仍保持 6–8 项且「离开」在末位', () => {
    const s = started()
    s.merchantStay = { leaveAtS: s.t + 2 * CALENDAR.daySeconds, refreshedAtS: s.t, coupon: 1 }
    const { offers, leave } = merchantOffers(s)
    expect(offers.length).toBeGreaterThanOrEqual(6)
    expect(offers.length).toBeLessThanOrEqual(8)
    expect(leave).toBe('离开')
    const types = offers.map((o) => o.promo?.type).filter(Boolean)
    expect(types).toContain('bogo')
    expect(types).toContain('sale')
    expect(types).toContain('coupon')
    // 促销标签与 note、label 同源；label 由折后实际数值生成，note 明示实付/实得
    for (const o of offers.filter((x) => x.promo)) {
      expect(o.label).toContain(o.promo.tag)
      expect(o.note).toMatch(/^(实付|实得)/)
      expect(o.priceText).toBeTruthy()
      expect(o.gainText).toBeTruthy()
      expect(o.reply).toContain('他')
    }
  })

  it('促销 label / priceText / gainText 与折后 cost / gain 严格一致（P1 回归）', () => {
    const s = started()
    s.merchantStay = { leaveAtS: s.t + 2 * CALENDAR.daySeconds, refreshedAtS: s.t, coupon: 1 }
    const txt = (obj) => Object.entries(obj || {}).map(([k, v]) => `${GAIN_NAMES[k] || RES_NAMES[k] || k}${v}`).join(' ')
    for (const o of merchantOffers(s).offers.filter((x) => x.promo)) {
      const gain = Object.keys(o.gain || {}).length ? o.gain : o.gainInv
      expect(o.priceText).toBe(txt(o.cost))
      expect(o.gainText).toBe(txt(gain))
      expect(o.label.replace(/^【[^】]+】/, '')).toBe(`${o.priceText}换${o.gainText}`)
    }
  })

  it('买一送一：gain/gainInv 翻倍，结算实际入账翻倍', () => {
    const s = started()
    const offers = visitMerchant(s)
    const idx = offers.findIndex((o) => o.promo?.type === 'bogo')
    const o = offers[idx]
    const base = CFG.merchant.offers.find((b) => JSON.stringify(b.cost) === JSON.stringify(o.cost))
    for (const [k, v] of Object.entries(base.gain || {})) expect(o.gain[k]).toBe(v * 2)
    for (const [k, v] of Object.entries(base.gainInv || {})) expect(o.gainInv[k]).toBe(v * 2)
    const costKey = Object.keys(o.cost)[0]
    const isRes = Object.keys(o.gain || {}).length > 0
    const gainObj = isRes ? o.gain : o.gainInv
    const gainKey = Object.keys(gainObj)[0]
    const before = isRes ? (s.res[gainKey] || 0) : (s.inventory[gainKey] || 0)
    const paid = s.res[costKey]
    eventOption(s, idx)
    const after = isRes ? s.res[gainKey] : (s.inventory[gainKey] || 0)
    expect(s.res[costKey]).toBe(paid - o.cost[costKey])
    expect(after).toBe(before + gainObj[gainKey])
  })

  it('限时特惠：仅打折 cost，gain 与 reply 数量语义不变', () => {
    const s = started()
    const offers = visitMerchant(s)
    const o = offers.find((x) => x.promo?.type === 'sale')
    const base = CFG.merchant.offers.find((b) => JSON.stringify(b.gain || {}) === JSON.stringify(o.gain || {}) && JSON.stringify(b.gainInv || {}) === JSON.stringify(o.gainInv || {}))
    expect(base).toBeTruthy()
    expect(o.gain).toEqual(base.gain)
    expect(o.gainInv).toEqual(base.gainInv)
    expect(o.reply.startsWith(base.reply)).toBe(true)
    const costKey = Object.keys(base.cost)[0]
    expect(o.cost[costKey]).toBeLessThan(base.cost[costKey])
  })

  it('代金券：持券时有「凭券半价」条目，结算消耗一张', () => {
    const s = started()
    const offers = visitMerchant(s)
    const idx = offers.findIndex((o) => o.promo?.type === 'coupon')
    const o = offers[idx]
    expect(o.useCoupon).toBe(true)
    const base = CFG.merchant.offers.find((b) => JSON.stringify(b.gain || {}) === JSON.stringify(o.gain || {}) && JSON.stringify(b.gainInv || {}) === JSON.stringify(o.gainInv || {}))
    const costKey = Object.keys(base.cost)[0]
    expect(o.cost[costKey]).toBe(Math.floor(base.cost[costKey] * CFG.merchant.promo.coupon.costMult))
    const before = s.merchantStay.coupon
    eventOption(s, idx)
    expect(s.merchantStay.coupon).toBe(before - 1)
    // 券用完后货单不再出现凭券条目
    s.merchantStay.coupon = 0
    expect(merchantOffers(s).offers.some((x) => x.promo?.type === 'coupon')).toBe(false)
  })

  it('摸彩头：扣成本、按加权奖池发奖，奖池只含既有品类', () => {
    const s = started()
    const cfg = CFG.merchant.promo.lottery
    const allowedRes = new Set(Object.keys(CFG.caps))
    const allowedInv = new Set(Object.keys(createInitialState().inventory))
    for (const p of cfg.prizes) {
      expect(p.w).toBeGreaterThan(0)
      for (const k of Object.keys(p.gain || {})) expect(allowedRes.has(k)).toBe(true)
      for (const k of Object.keys(p.gainInv || {})) expect(allowedInv.has(k)).toBe(true)
    }
    // 驻留期且无弹窗时才可抽
    expect(dispatch(s, 'merchantLottery')).toBe(false)
    visitMerchant(s)
    s.event.current = null
    const fuelBefore = s.res.fuel
    expect(dispatch(s, 'merchantLottery')).toBe(true)
    expect(s.res.fuel).toBe(fuelBefore - cfg.cost.fuel)
    expect(s.log.some((l) => l.includes('摸了一次彩头'))).toBe(true)
    // 奖池权重覆盖：多次抽取均落在合法奖品内
    for (let i = 0; i < 40; i++) {
      const p = rollMerchantLottery(s)
      expect(cfg.prizes).toContain(p)
    }
  })

  it('促销按天确定性轮换：同一天货单稳定，跨天变化', () => {
    const s = started({ t: 1000 })
    const a = merchantOffers(s).offers.map((o) => o.label)
    const b = merchantOffers(s).offers.map((o) => o.label)
    expect(a).toEqual(b)
    s.t += CALENDAR.daySeconds
    const c = merchantOffers(s).offers.map((o) => o.label)
    expect(c).not.toEqual(a)
  })

  it('到访赠券与每日刷新赠券，且受上限约束；到期清空', () => {
    const s = started()
    s.event.current = { id: 'merchant', text: '哑商', offers: merchantOffers(s).offers }
    s.merchantStay = { leaveAtS: s.t + 3 * CALENDAR.daySeconds, refreshedAtS: s.t, coupon: CFG.merchant.promo.coupon.grant }
    const max = CFG.merchant.promo.coupon.max
    for (let d = 1; d <= 4; d++) {
      s.t += CALENDAR.daySeconds
      eventOption(s, s.event.current.offers.length) // 离开只收起弹窗
      dispatch(s, 'openMerchant')
      expect(s.merchantStay.coupon).toBeLessThanOrEqual(max)
    }
    s.t = s.merchantStay.leaveAtS + 5
    tick(s)
    expect(s.merchantStay).toBeNull()
  })

  it('旧档归一化：保留合法券数并裁剪越界值', () => {
    const s = started()
    s.merchantStay = { leaveAtS: 99999, refreshedAtS: 1000, coupon: 999 }
    const norm = normalizeSave(JSON.parse(JSON.stringify(s)))
    expect(norm.merchantStay.coupon).toBe(CFG.merchant.promo.coupon.max)
    s.merchantStay.coupon = -5
    expect(normalizeSave(JSON.parse(JSON.stringify(s))).merchantStay.coupon).toBe(0)
  })
})
