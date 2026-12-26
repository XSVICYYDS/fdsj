import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CFG, CALENDAR } from '../src/game/config.js'
import { EVENTS } from '../src/game/content.js'
import {
  createInitialState, normalizeSave, dispatch, eventOption, performAction,
  playerAttack, hpMax, canAfford
} from '../src/game/index.js'
import { merchantOffers, merchantIntel, residentIntel } from '../src/game/intel.js'
import { startResearch, tick, finishMission } from '../src/game/engine.js'
import { buildMission, missionUrl } from '../src/game/mission.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')

function started(extra = {}) {
  const s = createInitialState()
  s.started = true
  s.t = 1000
  s.chamber = CFG.lamp.chamberCap
  return Object.assign(s, extra)
}

describe('2026-12-26 体检修复回归', () => {
  it('F-01：index.html（及已构建 dist）不再无条件 preload 媒体', () => {
    const rels = ['index.html']
    if (fs.existsSync(path.join(root, 'dist/index.html'))) rels.push('dist/index.html')
    for (const rel of rels) {
      const html = fs.readFileSync(path.join(root, rel), 'utf8')
      expect(html).not.toMatch(/preload="auto"/)
      expect(html).toContain('preload="none"')
    }
  })

  it('U2/U3：建筑与造物均具备用途描述，与指引口径一致', () => {
    for (const b of Object.values(CFG.buildings)) expect(b.desc).toBeTruthy()
    for (const c of Object.values(CFG.crafts)) expect(c.desc).toBeTruthy()
  })

  it('U4：过渡武器与护甲填入既有数值梯度', () => {
    const s = started()
    expect(CFG.combat.weapons.boneFork).toBeGreaterThan(CFG.combat.weapons.spear)
    expect(CFG.combat.weapons.boneFork).toBeLessThan(CFG.combat.weapons.ironSpear)
    s.inventory.boneFork = 1
    expect(playerAttack(s)).toBe(CFG.combat.playerBaseAtk + CFG.combat.weapons.boneFork)
    s.inventory.boneArmor = 1
    expect(hpMax(s)).toBe(CFG.combat.playerHp + CFG.combat.armors.boneArmor)
  })

  it('U5-a：居民情报只读状态并点亮 POI，哑商情报含安全半径', () => {
    const s = started()
    s.people = [{ id: 1, job: 'stone', hungerS: 0, injuryS: 0, sickS: 0 }]
    s.intel = { explored: [] }
    const intel = residentIntel(s)
    expect(intel.text).toBeTruthy()
    dispatch(s, 'listen')
    expect(s.cd.listen).toBe(CFG.actions.listen.cd)
    expect(merchantIntel(s)).toContain('半径')
  })

  it('U5-b/d：哑商货单 6–8 项且富余度报价仅用富余资源', () => {
    const s = started()
    s.res = { ...s.res, wood: 45, fuel: 40, stone: 5, iron: 2, food: 2, fiber: 3, raw: 1 }
    const { offers, leave } = merchantOffers(s)
    expect(offers.length).toBeGreaterThanOrEqual(6)
    expect(offers.length).toBeLessThanOrEqual(8)
    expect(leave).toBe('离开')
    const dynamic = offers.filter((o) => o.note === '富余兑换')
    expect(dynamic.length).toBeGreaterThanOrEqual(2)
    for (const o of dynamic) {
      const [k, amount] = Object.entries(o.cost)[0]
      expect(s.res[k]).toBeGreaterThanOrEqual(amount)
    }
  })

  it('U5-c：哑商限时驻留，到期自行离开', () => {
    const s = started()
    s.event.current = { id: 'merchant', text: '哑商', offers: merchantOffers(s).offers }
    s.merchantStay = { leaveAtS: s.t + 2 * CALENDAR.daySeconds, refreshedAtS: s.t }
    // 选最后一项「离开」只收起弹窗，不清驻留
    eventOption(s, s.event.current.offers.length)
    expect(s.event.current).toBeNull()
    expect(s.merchantStay).not.toBeNull()
    expect(dispatch(s, 'openMerchant')).toBe(true)
    expect(s.event.current.id).toBe('merchant')
    // 推进到驻留结束
    s.t += 2 * CALENDAR.daySeconds + 5
    tick(s)
    expect(s.merchantStay).toBeNull()
  })

  it('U6：新增火灾/瘟疫/守夜战事件，致命分支默认关闭', () => {
    const ids = EVENTS.map((e) => e.id)
    expect(ids).toEqual(expect.arrayContaining(['fire', 'plague', 'war']))
    const s = started()
    s.people = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, job: 'idle', hungerS: 0, injuryS: 0, sickS: 0 }))
    s.event.current = { id: 'plague', text: '瘟疫' }
    eventOption(s, 1)   // 隔离：默认非致命，只致伤
    expect(s.people.length).toBe(6)
    s.event.current = { id: 'plague', text: '瘟疫' }
    s.narrativeDanger = true
    eventOption(s, 1)
    expect(s.people.length).toBe(5)
  })

  it('U8：空间折跃研究条件、进度推进与存档兼容', () => {
    const s = started()
    s.flags.workshop = true
    s.buildings.survey = 1
    s.travel.visited = ['well', 'ruin', 'stele', 'ash']
    s.res.iron = 10
    s.res.fiber = 12
    expect(startResearch(s, 'warp')).toBe(true)
    expect(s.tech.started).toBe(true)
    expect(s.res.iron).toBe(2)
    // 推进 600 秒游戏时间（保持灯亮，与研究需亮灯的规则一致）
    for (let i = 0; i < 120; i++) {
      s.chamber = CFG.lamp.chamberCap
      tick(s)
    }
    expect(s.tech.warp).toBe(true)
    const loaded = normalizeSave(JSON.parse(JSON.stringify(s)))
    expect(loaded.tech.warp).toBe(true)
    expect(loaded.intel.explored).toEqual([])
  })

  it('F-03：iframe 沙箱与 nonce 通信', () => {
    const frame = fs.readFileSync(path.join(root, 'src/components/MissionFrame.vue'), 'utf8')
    expect(frame).toContain('sandbox="allow-scripts allow-pointer-lock allow-fullscreen"')
    expect(frame).not.toContain('allow-same-origin')
    expect(frame).toContain('d.nonce !== nonce')
    const host = fs.readFileSync(path.join(root, 'integration/host/host.js'), 'utf8')
    expect(host).toContain("params.get('nonce')")
    expect(missionUrl(buildMission('combat', { key: 'shade' }), 'abc123')).toContain('nonce=abc123')
  })

  it('F-05：远征「收兵并结算」与「放弃」结算语义分离', () => {
    const a = started()
    a.mission = buildMission('expedition', { targets: 3 })
    finishMission(a, { kills: 2, forfeit: false, settled: true })
    expect(a.travel.mileage).toBe(2)
    const b = started()
    b.mission = buildMission('expedition', { targets: 3 })
    finishMission(b, { kills: 2, forfeit: true })
    expect(b.travel.mileage).toBe(0)
  })

  it('旧档归一化补齐新字段', () => {
    const s = normalizeSave({ v: 1 })
    expect(s.intel).toEqual({ explored: [] })
    expect(s.tech).toEqual({ warp: false, started: false, progress: 0 })
    expect(s.merchantStay).toBeNull()
    expect(s.narrativeDanger).toBe(false)
    expect(s.inventory.boneFork).toBe(0)
    expect(s.inventory.boneArmor).toBe(0)
  })
})
