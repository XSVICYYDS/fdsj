/**
 * structures.js
 * 世界结构生成：按 content_1_20_1.json 的结构清单实现 21 种结构。
 *
 * 设计要点：
 *  - 只在新世界（cfg.structureVersion >= 1）生成；旧存档不塞入任何新结构。
 *  - 位置完全由「网格节点 + 哈希」决定，同种子同结果，读档重建一致。
 *  - 站点先用廉价网格扫描规划，再逐个分帧建造，避免拖慢区块加载。
 *  - 全部在球面局部坐标系里写入（球心 -> 站点法线），所以在星球任意位置都不会歪。
 *  - 地面结构自动削平/填平基座并做外圈台阶；地下结构挖出空间并挖一条斜坡通道；
 *    水下结构要求海底足够深，内部排水并封闭外壳。
 *  - 每个结构都含箱子（打开后可搜刮），并提供 chests / spawns 供上层消费。
 */
(function (Voxel) {
  'use strict';

  const Noise = Voxel.Noise;
  const Biomes = Voxel.Biomes;
  const CELL = 8;

  /** 方块名 -> ID 缓存（首次使用时建立） */
  let NAME = null;

  /**
   * 取得方块名到 ID 的映射表
   * @returns {object} 名称 -> ID
   */
  function names() {
    if (NAME) return NAME;
    NAME = {};
    const defs = Voxel.Blocks.DEF;
    Object.keys(defs).forEach(function (k) {
      NAME[defs[k].name] = +k;
    });
    return NAME;
  }

  /**
   * 按中文名取方块 ID（找不到返回 0，调用方需容错）
   * @param {string} name 方块中文名
   * @returns {number} 方块 ID
   */
  function id(name) {
    const v = names()[name];
    return typeof v === 'number' ? v : 0;
  }

  /** 常用方块 ID 缓存 */
  let B = null;

  /**
   * 结构用到的方块 ID 表
   * @returns {object} 方块 ID 表
   */
  function ids() {
    if (B) return B;
    const AIR = Voxel.Blocks.ID.AIR;
    B = {
      air: AIR,
      stone: id('石头'),
      cobble: id('圆石'),
      mossy: id('苔石'),
      brick: id('石砖'),
      mossyBrick: id('苔石砖'),
      crackedBrick: id('裂纹石砖'),
      chiseled: id('錾制石砖'),
      sandstone: id('砂岩'),
      smoothSandstone: id('平滑砂岩'),
      redSand: id('红沙'),
      sand: id('沙子'),
      gravel: id('沙砾'),
      dirt: id('泥土'),
      grass: id('草方块'),
      snow: id('雪块'),
      ice: id('冰'),
      mud: id('泥巴'),
      terracotta: id('陶瓦'),
      orangeTerracotta: id('橙色陶瓦'),
      whiteTerracotta: id('白色陶瓦'),
      redTerracotta: id('红色陶瓦'),
      oakLog: id('橡木原木'),
      oakPlank: id('橡木板'),
      oakFence: id('橡木栅栏'),
      oakDoor: id('橡木门'),
      darkOakLog: id('深色橡木原木'),
      darkOakPlank: id('深色橡木板'),
      darkOakLeaves: id('深色橡树树叶'),
      spruceLog: id('云杉原木'),
      sprucePlank: id('云杉木板'),
      jungleLog: id('丛林原木'),
      junglePlank: id('丛林木板'),
      acaciaLog: id('金合欢原木'),
      acaciaPlank: id('金合欢木板'),
      birchLog: id('白桦原木'),
      glass: id('玻璃'),
      chest: id('箱子'),
      barrel: id('木桶'),
      crafting: id('工作台'),
      furnace: id('熔炉'),
      blastFurnace: id('高炉'),
      smoker: id('烟熏炉'),
      bookshelf: id('书架'),
      enchanting: id('附魔台'),
      brewing: id('酿造台'),
      cauldron: id('炼药锅'),
      lantern: id('灯笼'),
      campfire: id('营火'),
      torch: id('火把'),
      ladder: id('梯子'),
      rail: id('铁轨'),
      web: id('蜘蛛网'),
      spawner: id('刷怪笼'),
      tnt: id('TNT'),
      dispenser: id('发射器'),
      ironBars: id('铁栏杆'),
      ironBlock: id('铁块'),
      goldBlock: id('金块'),
      diamondBlock: id('钻石块'),
      emeraldBlock: id('绿宝石块'),
      netheriteBlock: id('下界合金块'),
      amethyst: id('紫水晶块'),
      calcite: id('方解石'),
      obsidian: id('黑曜石'),
      cryingObsidian: id('哭泣的黑曜石'),
      magma: id('岩浆块'),
      lava: id('岩浆'),
      water: id('水'),
      netherrack: id('下界岩'),
      netherBrick: id('下界砖块'),
      soulSand: id('灵魂沙'),
      soulSoil: id('灵魂土'),
      glowstone: id('荧石'),
      crimsonNylium: id('绯红菌岩'),
      warpedNylium: id('诡异菌岩'),
      crimsonStem: id('绯红菌柄'),
      warpedStem: id('诡异菌柄'),
      shroomlight: id('菌光体'),
      basalt: id('玄武岩'),
      smoothBasalt: id('平滑玄武岩'),
      blackstone: id('黑石'),
      polishedBlackstone: id('磨制黑石'),
      gildedBlackstone: id('镶金黑石'),
      endStone: id('末地石'),
      endStoneBrick: id('末地石砖'),
      purpur: id('紫珀块'),
      purpurPillar: id('紫珀柱'),
      chorus: id('紫颂植株'),
      chorusFlower: id('紫颂花'),
      bone: id('骨块'),
      coalOre: id('煤矿石'),
      deepslate: id('深板岩'),
      sculk: id('幽匿块'),
      sculkCatalyst: id('幽匿催发体'),
      sculkShrieker: id('幽匿尖啸体'),
      woolWhite: id('白色羊毛'),
      woolBlack: id('黑色羊毛'),
      woolRed: id('红色羊毛'),
      woolBlue: id('蓝色羊毛'),
      woolCyan: id('青色羊毛'),
      hay: id('干草捆'),
      pumpkin: id('南瓜'),
      melon: id('西瓜'),
      seaLantern: id('海晶灯'),
      prismarine: id('海晶石'),
      prismarineBrick: id('海晶石砖'),
      darkPrismarine: id('暗海晶石'),
      sponge: id('海绵'),
      wetSponge: id('湿海绵'),
      farmland: id('耕地'),
      wheat: id('小麦'),
      carrot: id('胡萝卜'),
      potato: id('土豆'),
      netherWart: id('下界疣块'),
      cryingStone: id('哭泣的黑曜石')
    };
    return B;
  }

  /**
   * 在世界数组里写方块（越界忽略，air 也允许）
   * @param {Uint16Array} data 世界数据
   * @param {object} cfg 世界配置
   * @param {number} x 坐标
   * @param {number} y 坐标
   * @param {number} z 坐标
   * @param {number} blockId 方块 ID
   */
  function setAt(data, cfg, x, y, z, blockId) {
    if (x < 0 || x >= cfg.worldWidth || y < 0 || y >= cfg.worldHeight ||
      z < 0 || z >= cfg.worldDepth) return;
    data[(y * cfg.worldDepth + z) * cfg.worldWidth + x] = blockId;
  }

  /**
   * 读取世界数组里的方块
   * @param {Uint16Array} data 世界数据
   * @param {object} cfg 世界配置
   * @param {number} x 坐标
   * @param {number} y 坐标
   * @param {number} z 坐标
   * @returns {number} 方块 ID
   */
  function getAt(data, cfg, x, y, z) {
    if (x < 0 || x >= cfg.worldWidth || y < 0 || y >= cfg.worldHeight ||
      z < 0 || z >= cfg.worldDepth) return Voxel.Blocks.ID.AIR;
    return data[(y * cfg.worldDepth + z) * cfg.worldWidth + x];
  }

  /**
   * 由球面法线构造局部切平面基（东 / 北）
   * @param {{x:number,y:number,z:number}} n 单位法线
   * @returns {{ex:number,ey:number,ez:number,ux:number,uy:number,uz:number}} 局部基
   */
  function basis(n) {
    const useZ = Math.abs(n.y) > 0.9;
    const rx = 0;
    const ry = useZ ? 0 : 1;
    const rz = useZ ? 1 : 0;
    let ex = n.y * rz - n.z * ry;
    let ey = n.z * rx - n.x * rz;
    let ez = n.x * ry - n.y * rx;
    const el = Math.hypot(ex, ey, ez) || 1;
    ex /= el; ey /= el; ez /= el;
    return {
      ex: ex, ey: ey, ez: ez,
      ux: ey * n.z - ez * n.y,
      uy: ez * n.x - ex * n.z,
      uz: ex * n.y - ey * n.x
    };
  }

  // ================================================================
  // 一、位置规划：廉价网格扫描，完全确定性
  // ================================================================

  /**
   * 判断群系是否匹配结构要求
   * @param {object} def 群系定义
   * @param {string[]} allow 允许的群系键 / 组名，'*' 表示任意陆地群系
   * @returns {boolean} 是否匹配
   */
  function biomeMatch(def, allow) {
    if (!allow || !allow.length) return true;
    for (let i = 0; i < allow.length; i++) {
      const a = allow[i];
      if (a === '*') return def.group !== 'ocean' && def.group !== 'river';
      if (a === 'ocean*') return def.group === 'ocean';
      if (a === 'snowy*') return def.group === 'snowy' || def.group === 'ice' || def.frozen;
      if (a === 'forest*') return def.group === 'forest' || def.group === 'taiga' ||
        def.group === 'jungle' || def.group === 'dark_forest';
      if (def.key === a || def.group === a) return true;
    }
    return false;
  }

  /**
   * 结构目录：按维度分组。count 为实例上限，gap 为同类型最小间距（格）。
   * placement：surface 地表 / underground 地下 / underwater 水下 / buried 沙下
   */
  const CATALOG = {
    overworld: [
      { key: 'desert_pyramid', zh: '沙漠神殿', placement: 'surface', count: 2, size: 11, gap: 70,
        biomes: ['desert', 'badlands', 'eroded_badlands'], build: buildDesertPyramid },
      { key: 'jungle_temple', zh: '丛林神庙', placement: 'surface', count: 2, size: 9, gap: 66,
        biomes: ['jungle', 'bamboo_jungle', 'sparse_jungle'], build: buildJungleTemple },
      { key: 'igloo', zh: '雪屋', placement: 'surface', count: 2, size: 7, gap: 60,
        biomes: ['snowy*'], build: buildIgloo },
      { key: 'woodland_mansion', zh: '林地府邸', placement: 'surface', count: 1, size: 14, gap: 90,
        biomes: ['dark_forest', 'forest'], build: buildMansion },
      { key: 'ocean_monument', zh: '海底神殿', placement: 'underwater', count: 1, size: 13, gap: 80,
        biomes: ['deep_ocean', 'deep_cold_ocean', 'deep_lukewarm_ocean', 'ocean'],
        build: buildMonument },
      { key: 'shipwreck', zh: '沉船', placement: 'underwater', count: 2, size: 8, gap: 60,
        biomes: ['ocean*', 'beach'], build: buildShipwreck },
      { key: 'ocean_ruins', zh: '海底废墟', placement: 'underwater', count: 2, size: 7, gap: 50,
        biomes: ['ocean*'], build: buildOceanRuins },
      { key: 'pillager_outpost', zh: '掠夺者前哨站', placement: 'surface', count: 2, size: 8, gap: 70,
        biomes: ['plains', 'savanna', 'desert', 'taiga', 'meadow'], build: buildOutpost },
      { key: 'swamp_hut', zh: '沼泽小屋', placement: 'surface', count: 1, size: 7, gap: 60,
        biomes: ['swamp', 'mangrove_swamp', 'forest'], build: buildSwampHut },
      { key: 'ruined_portal', zh: '废弃传送门', placement: 'surface', count: 3, size: 6, gap: 56,
        biomes: ['*'], build: buildRuinedPortal },
      { key: 'mineshaft', zh: '废弃矿井', placement: 'underground', count: 3, size: 14, gap: 60,
        biomes: ['*'], build: buildMineshaft },
      { key: 'stronghold', zh: '要塞', placement: 'underground', count: 1, size: 15, gap: 100,
        biomes: ['*'], build: buildStronghold },
      { key: 'ancient_city', zh: '远古城市', placement: 'underground', count: 1, size: 16, gap: 110,
        biomes: ['*'], build: buildAncientCity },
      { key: 'trail_ruins', zh: '古迹废墟', placement: 'buried', count: 2, size: 8, gap: 60,
        biomes: ['desert', 'badlands', 'savanna', 'plains'], build: buildTrailRuins },
      { key: 'fossil', zh: '化石', placement: 'underground', count: 2, size: 8, gap: 64,
        biomes: ['desert', 'swamp', 'mangrove_swamp'], build: buildFossil },
      { key: 'buried_treasure', zh: '埋藏宝藏', placement: 'buried', count: 2, size: 4, gap: 44,
        biomes: ['beach', 'ocean*'], build: buildBuriedTreasure },
      { key: 'village', zh: '野外村庄', placement: 'surface', count: 2, size: 12, gap: 80,
        biomes: ['plains', 'savanna', 'desert', 'taiga', 'snowy*'], build: buildFieldVillage,
        spawn: 'villager' }
    ],
    nether: [
      { key: 'nether_fortress', zh: '下界要塞', placement: 'surface', count: 2, size: 13, gap: 70,
        biomes: ['*'], build: buildNetherFortress },
      { key: 'bastion', zh: '堡垒遗迹', placement: 'surface', count: 2, size: 12, gap: 70,
        biomes: ['*'], build: buildBastion },
      { key: 'ruined_portal', zh: '废弃传送门', placement: 'surface', count: 2, size: 6, gap: 56,
        biomes: ['*'], build: buildRuinedPortal }
    ],
    end: [
      { key: 'end_city', zh: '末地城', placement: 'surface', count: 2, size: 11, gap: 80,
        biomes: ['end_highlands', 'end_midlands', 'small_end_islands'], build: buildEndCity },
      { key: 'end_ship', zh: '末地船', placement: 'surface', count: 1, size: 10, gap: 90,
        biomes: ['end_highlands', 'end_midlands'], build: buildEndShip }
    ]
  };

  /**
   * 规划某维度的结构站点（廉价：只查群系网格与哈希，不写方块）
   * @param {string} dimension 维度键
   * @param {object} cfg 世界配置
   * @param {object} field 半径场（含 codes）
   * @param {object} opts 维度参数
   * @param {object} avoid 需要避让的区域 {x,y,z,r}（出生平台）
   * @returns {object[]} 站点列表
   */
  function planSites(dimension, cfg, field, opts, avoid) {
    const out = [];
    const cat = CATALOG[dimension];
    if (!cat || !field || !field.codes) return out;
    const c = {
      x: cfg.worldWidth * 0.5,
      y: cfg.worldHeight * 0.5,
      z: cfg.worldDepth * 0.5
    };
    const seaR = opts.seaOffset === null ? null : opts.radius + opts.seaOffset;
    // 每类结构的候选点：{ key: [site...] }，最后按哈希排序取前 count 个
    const pending = {};
    const placed = [];
    const STEP = 3; // 每 24 格一个候选网格，天然限制密度

    for (let iz = 2; iz < field.gz - 2; iz += STEP) {
      for (let iy = 2; iy < field.gy - 2; iy += STEP) {
        for (let ix = 2; ix < field.gx - 2; ix += STEP) {
          const idx = (iz * field.gy + iy) * field.gx + ix;
          const code = field.codes[idx];
          if (code === undefined) continue;
          const def = Biomes.get(dimension, code);
          const px = ix * CELL + CELL * 0.5;
          const py = iy * CELL + CELL * 0.5;
          const pz = iz * CELL + CELL * 0.5;
          const dx = px - c.x, dy = py - c.y, dz = pz - c.z;
          const rr = Math.hypot(dx, dy, dz) || 1;
          if (Math.abs(rr - opts.radius) > opts.amp + 6) continue;
          const nx = dx / rr, ny = dy / rr, nz = dz / rr;

          for (let ci = 0; ci < cat.length; ci++) {
            const spec = cat[ci];
            if (!biomeMatch(def, spec.biomes)) continue;
            const salt = 9001 + ci * 733;
            const h = Noise.hash3i(ix, iy, iz, cfg.seed + salt);
            // 先收集候选（按哈希值随机排序），最后每类取前 count 个，
            // 这样结构在整颗星球上分布均匀，而不是集中在扫描起点附近
            if (h > 0.35) continue;

            // 出生平台避让
            if (avoid) {
              const d2 = (px - avoid.x) * (px - avoid.x) + (py - avoid.y) * (py - avoid.y) +
                (pz - avoid.z) * (pz - avoid.z);
              if (d2 < (avoid.r + spec.size + 10) * (avoid.r + spec.size + 10)) continue;
            }

            // 高度条件：地表/地下用节点半径近似（误差 <2 格），避免每个候选都做插值查询
            if (spec.placement === 'underwater') {
              if (seaR === null) continue;
              const rSurf = field.at(px, py, pz);
              if (rSurf > seaR - 3.5) continue;
            } else if (spec.placement === 'buried') {
              if (seaR === null) continue;
              const rSurf = field.at(px, py, pz);
              if (rSurf < seaR - 5 || rSurf > seaR + 6) continue;
            } else if (spec.placement === 'underground') {
              if (rr - spec.size - 10 < 8) continue;
            } else {
              if (seaR !== null && rr < seaR + 1) continue;
            }

            if (!pending[spec.key]) pending[spec.key] = [];
            pending[spec.key].push({
              key: spec.key, zh: spec.zh, spec: spec, dimension: dimension,
              size: spec.size, code: code, def: def,
              x: px, y: py, z: pz, nx: nx, ny: ny, nz: nz, r0: rr, h: h
            });
          }
        }
      }
    }

    // 每类按哈希值排序后依次落位，做尺寸间距检查，避免大结构互相穿插
    for (let ci = 0; ci < cat.length; ci++) {
      const spec = cat[ci];
      const list = pending[spec.key];
      if (!list || !list.length) continue;
      list.sort(function (a, b) { return a.h - b.h; });
      let taken = 0;
      for (let li = 0; li < list.length && taken < spec.count; li++) {
        const site = list[li];
        let ok = true;
        for (let pi = 0; pi < placed.length; pi++) {
          const q = placed[pi];
          const need = q.size + site.size + 6;
          const dd = (site.x - q.x) * (site.x - q.x) + (site.y - q.y) * (site.y - q.y) +
            (site.z - q.z) * (site.z - q.z);
          if (dd < need * need) { ok = false; break; }
        }
        if (!ok) continue;
        out.push(site);
        placed.push(site);
        taken++;
      }
    }
    return out;
  }

  // ================================================================
  // 二、地形贴合：削平 / 填平 / 挖空 / 排水
  // ================================================================

  /**
   * 计算局部坐标对应的世界坐标
   * @param {object} site 站点
   * @param {number} lx 切向 x（格）
   * @param {number} lz 切向 z（格）
   * @param {number} r 距球心的半径
   * @returns {{x:number,y:number,z:number}} 世界坐标
   */
  function worldAtR(site, lx, lz, r) {
    const s = site;
    // 曲率补偿：局部切向偏移 lx/lz 会拉长到球心的距离，
    // 这里反解出沿法线应有的分量，保证该点到球心的距离精确等于 r。
    const rr = Math.sqrt(Math.max(1, r * r - lx * lx - lz * lz));
    return {
      x: Math.round(s.cx + s.nx * rr + s.ex * lx + s.ux * lz),
      y: Math.round(s.cy + s.ny * rr + s.ey * lx + s.uy * lz),
      z: Math.round(s.cz + s.nz * rr + s.ez * lx + s.uz * lz)
    };
  }

  /**
   * 把站点周围削平并填平基座，外圈做 3 格台阶过渡。
   * @param {object} site 站点
   * @param {number} radius 平台半径
   * @param {number} height 结构最大高度（用于清空）
   * @param {number} baseR 平台半径（沿法线）
   * @param {number} baseBlock 基座方块
   */
  function flattenSite(site, radius, height, baseR, baseBlock, upBlock) {
    const data = site.data;
    const cfg = site.cfg;
    const field = site.field;
    const outer = radius + 3;
    const fillAbove = upBlock === undefined ? 0 : upBlock;
    for (let lz = -outer; lz <= outer; lz++) {
      for (let lx = -outer; lx <= outer; lx++) {
        const dist = Math.hypot(lx, lz);
        if (dist > outer) continue;
        let target = baseR;
        if (dist > radius) target = baseR - (dist - radius);
        target = Math.round(target);
        // 每列只查一次地表半径（同一列的插值高度与 ly 无关），避免逐层调用拖慢生成
        const colBase = worldAtR(site, lx, lz, target);
        const surf = field.at(colBase.x, colBase.y, colBase.z);
        for (let ly = height + 4; ly >= -6; ly--) {
          const rr = target + ly;
          if (rr <= surf - 3) break;
          const w = worldAtR(site, lx, lz, rr);
          if (w.x < 0 || w.x >= cfg.worldWidth || w.y < 0 || w.y >= cfg.worldHeight ||
            w.z < 0 || w.z >= cfg.worldDepth) continue;
          if (rr > surf) {
            // 平台上方：平台内填到基座，平台以上清空（水下则补回水，避免抽干海水）
            if (rr <= target) setAt(data, cfg, w.x, w.y, w.z, baseBlock);
            else setAt(data, cfg, w.x, w.y, w.z, fillAbove);
          } else if (rr > surf - 3) {
            // 地表以下 3 格内替换为基座，形成干净的落脚面
            setAt(data, cfg, w.x, w.y, w.z, baseBlock);
          }
        }
      }
    }
  }

  /**
   * 计算站点周围的地表半径中位数（作为平台高度）
   * @param {object} site 站点
   * @param {number} radius 采样半径
   * @returns {number} 平台半径
   */
  function medianSurface(site, radius) {
    const vals = [];
    for (let lz = -radius; lz <= radius; lz += 2) {
      for (let lx = -radius; lx <= radius; lx += 2) {
        if (Math.hypot(lx, lz) > radius) continue;
        const w = worldAtR(site, lx, lz, site.r0);
        vals.push(site.field.at(w.x, w.y, w.z));
      }
    }
    if (!vals.length) return site.r0;
    vals.sort(function (a, b) { return a - b; });
    return vals[Math.floor(vals.length * 0.5)];
  }

  /**
   * 挖一条从地表通到结构入口的斜坡通道（地下结构）。通道内清空并铺地板。
   * 出口位置按真实地表高度对齐，保证通道口一定露天、不会被山体堵住。
   * @param {object} site 站点
   * @param {number} bottomR 结构内部通道起点半径
   * @param {number} lx 通道方向（局部 x）
   * @param {number} lz 通道方向（局部 z）
   * @returns {{lx:number,lz:number}} 出口的局部水平位置
   */
  function carveRamp(site, bottomR, lx, lz) {
    const data = site.data;
    const cfg = site.cfg;
    const b = ids();
    const dirx = lx >= 0 ? 1 : -1;
    const dirz = lz >= 0 ? 1 : -1;
    const horiz = Math.max(6, Math.round((site.surfaceR - bottomR) * 0.9));
    const endLx = lx + dirx * horiz;
    const endLz = lz + dirz * Math.round(horiz * 0.45);
    // 出口取真实地表半径
    const ew = worldAtR(site, endLx, endLz, site.surfaceR);
    const exitR = site.field.at(ew.x, ew.y, ew.z);
    const steps = Math.max(5, Math.round(exitR - bottomR) + 2);

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const rr = Math.round(bottomR + (exitR - bottomR) * t);
      const ox = Math.round(lx + dirx * horiz * t);
      const oz = Math.round(lz + dirz * Math.round(horiz * 0.45) * t);
      for (let sy = -1; sy <= 2; sy++) {
        for (let sx = -1; sx <= 1; sx++) {
          for (let sz = -1; sz <= 1; sz++) {
            const w = worldAtR(site, ox + sx, oz + sz, rr + sy);
            const isFloor = sy === -1;
            if (isFloor) setAt(data, cfg, w.x, w.y, w.z, b.brick || b.stone);
            else setAt(data, cfg, w.x, w.y, w.z, 0);
          }
        }
      }
    }
    return { lx: endLx, lz: endLz, r: exitR };
  }

  /**
   * 在地下挖出一个矩形空腔（结构内部空间）
   * @param {object} site 站点
   * @param {number} radius 半径
   * @param {number} bottomR 底部半径
   * @param {number} topR 顶部半径
   */
  function carveRoom(site, radius, bottomR, topR) {
    const data = site.data;
    const cfg = site.cfg;
    for (let lz = -radius; lz <= radius; lz++) {
      for (let lx = -radius; lx <= radius; lx++) {
        if (Math.hypot(lx, lz) > radius) continue;
        for (let r = bottomR; r <= topR; r++) {
          const w = worldAtR(site, lx, lz, r);
          setAt(data, cfg, w.x, w.y, w.z, 0);
        }
      }
    }
  }

  // ================================================================
  // 三、结构建造（局部坐标：lx/lz 为切向，ly 为沿法线向上）
  // ================================================================

  /**
   * 在当前站点写一个方块
   * @param {object} site 站点
   * @param {number} lx 切向 x
   * @param {number} ly 沿法线向上
   * @param {number} lz 切向 z
   * @param {number} blockId 方块 ID（0 表示空气）
   */
  function put(site, lx, ly, lz, blockId) {
    if (blockId === undefined || blockId === null) return;
    const w = worldAtR(site, lx, lz, site.baseR + ly);
    setAt(site.data, site.cfg, w.x, w.y, w.z, blockId);
  }

  /**
   * 读当前站点某个局部位置的方块
   * @param {object} site 站点
   * @param {number} lx 切向 x
   * @param {number} ly 沿法线向上
   * @param {number} lz 切向 z
   * @returns {number} 方块 ID
   */
  function peek(site, lx, ly, lz) {
    const w = worldAtR(site, lx, lz, site.baseR + ly);
    return getAt(site.data, site.cfg, w.x, w.y, w.z);
  }

  /**
   * 记录一只箱子（结构内部箱子清单）
   * @param {object} site 站点
   * @param {number} lx 切向 x
   * @param {number} ly 沿法线向上
   * @param {number} lz 切向 z
   * @param {number} [blockId] 容器方块（默认箱子）
   */
  function chest(site, lx, ly, lz, blockId) {
    const b = ids();
    put(site, lx, ly, lz, blockId || b.chest);
    site.chests.push({ lx: lx, ly: ly, lz: lz });
  }

  /**
   * 写一个实心长方体
   * @param {object} site 站点
   * @param {number[]} a 起点 [x,y,z]
   * @param {number[]} z2 终点 [x,y,z]
   * @param {number} blockId 方块 ID
   */
  function box(site, a, z2, blockId) {
    for (let y = a[1]; y <= z2[1]; y++) {
      for (let z = a[2]; z <= z2[2]; z++) {
        for (let x = a[0]; x <= z2[0]; x++) put(site, x, y, z, blockId);
      }
    }
  }

  /**
   * 只写长方体的外壳（房间墙体）
   * @param {object} site 站点
   * @param {number[]} a 起点
   * @param {number[]} z2 终点
   * @param {number} blockId 方块 ID
   */
  function shell(site, a, z2, blockId) {
    for (let y = a[1]; y <= z2[1]; y++) {
      for (let z = a[2]; z <= z2[2]; z++) {
        for (let x = a[0]; x <= z2[0]; x++) {
          const edge = x === a[0] || x === z2[0] || z === a[2] || z === z2[2] ||
            y === a[1] || y === z2[1];
          if (edge) put(site, x, y, z, blockId);
        }
      }
    }
  }

  /**
   * 写一层地板
   * @param {object} site 站点
   * @param {number} y 层高
   * @param {number} x0 最小 x
   * @param {number} z0 最小 z
   * @param {number} x1 最大 x
   * @param {number} z1 最大 z
   * @param {number} blockId 方块 ID
   */
  function floor(site, y, x0, z0, x1, z1, blockId) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) put(site, x, y, z, blockId);
    }
  }

  /**
   * 写一根柱子
   * @param {object} site 站点
   * @param {number} x 切向 x
   * @param {number} z 切向 z
   * @param {number} y0 起始层
   * @param {number} y1 结束层
   * @param {number} blockId 方块 ID
   */
  function pillar(site, x, z, y0, y1, blockId) {
    for (let y = y0; y <= y1; y++) put(site, x, y, z, blockId);
  }

  // ---------------------------------------------------------------- 主世界：沙漠神殿
  /**
   * 沙漠神殿：阶梯金字塔外壳 + 地下密室 + TNT 陷阱 + 4 只箱子
   * @param {object} site 站点
   */
  function buildDesertPyramid(site) {
    const b = ids();
    const R = 9;
    const H = 9;
    // 逐层收小的金字塔外壳
    for (let y = 1; y <= H; y++) {
      const r = R - Math.floor((y - 1) * (R - 2) / H);
      for (let z = -r; z <= r; z++) {
        for (let x = -r; x <= r; x++) {
          const edge = Math.abs(x) === r || Math.abs(z) === r;
          if (edge) put(site, x, y, z, y <= 2 ? b.sandstone : b.smoothSandstone);
        }
      }
    }
    // 内部空腔（走廊 + 主厅）
    box(site, [-5, 1, -3], [5, 4, 3], 0);
    floor(site, 0, -5, -3, 5, 3, b.sandstone);
    // 入口：正面台阶开口
    box(site, [-1, 1, 3], [1, 3, 9], 0);
    for (let z = 3; z <= 9; z++) floor(site, 0, -1, z, 1, z, b.sandstone);
    // 中央压力板与 TNT 陷阱
    box(site, [-2, 0, -2], [2, 0, 2], b.tnt);
    put(site, 0, 1, 0, b.stone);
    // 四角宝藏室（挖到基座下方）
    const corners = [[-4, -2], [4, -2], [-4, 2], [4, 2]];
    for (let i = 0; i < corners.length; i++) {
      const cx = corners[i][0], cz = corners[i][1];
      box(site, [cx - 1, -3, cz - 1], [cx + 1, 0, cz + 1], 0);
      shell(site, [cx - 1, -4, cz - 1], [cx + 1, -4, cz + 1], b.sandstone);
      chest(site, cx, -3, cz);
      // 注意：这里不能再在箱子位置写柱子，否则会把箱子覆盖掉
    }
    // 顶层小塔
    box(site, [-1, H, -1], [1, H + 2, 1], b.smoothSandstone);
    put(site, 0, H + 1, 0, b.goldBlock);
    site.spawns.push({ lx: 0, ly: 1, lz: 5 });
  }

  // ---------------------------------------------------------------- 主世界：丛林神庙
  /**
   * 丛林神庙：三层苔石砖塔 + 发射器陷阱 + 宝箱
   * @param {object} site 站点
   */
  function buildJungleTemple(site) {
    const b = ids();
    // 基座
    floor(site, 0, -6, -6, 6, 6, b.mossyBrick);
    for (let y = 1; y <= 4; y++) {
      shell(site, [-6, y, -6], [6, y, 6], y % 2 ? b.mossyBrick : b.brick);
    }
    // 二层与三层
    shell(site, [-5, 5, -5], [5, 8, 5], b.brick);
    shell(site, [-4, 9, -4], [4, 12, 4], b.mossyBrick);
    floor(site, 5, -5, -5, 5, 5, b.cobble);
    floor(site, 9, -4, -4, 4, 4, b.cobble);
    // 入口与内部楼梯
    box(site, [-1, 1, 4], [1, 3, 6], 0);
    for (let y = 1; y <= 4; y++) {
      box(site, [-1, y, 3 - y], [1, y, 3 - y], 0);
      floor(site, y, -1, 3 - y, 1, 3 - y, b.mossyBrick);
    }
    // 天花板洞（通向二层）
    box(site, [-1, 4, -1], [1, 4, 1], 0);
    // 机关：发射器藏在墙角
    put(site, -5, 2, -5, b.dispenser);
    put(site, 5, 2, 5, b.dispenser);
    put(site, 0, 7, -4, b.dispenser);
    // 宝箱
    chest(site, -4, 1, -4);
    chest(site, 4, 1, 4);
    chest(site, 0, 10, 0);
    // 顶部装饰
    pillar(site, 0, 0, 13, 15, b.mossyBrick);
    put(site, 0, 16, 0, b.goldBlock);
    site.spawns.push({ lx: 0, ly: 1, lz: 5 });
  }

  // ---------------------------------------------------------------- 主世界：雪屋
  /**
   * 雪屋：雪块圆顶 + 地下室（僵尸村民笼与酿造台）+ 箱子
   * @param {object} site 站点
   */
  function buildIgloo(site) {
    const b = ids();
    const R = 4;
    // 圆顶
    for (let y = 1; y <= 5; y++) {
      const r = Math.round(Math.sqrt(Math.max(0, R * R - (y - 1) * (y - 1))));
      for (let z = -r; z <= r; z++) {
        for (let x = -r; x <= r; x++) {
          if (Math.hypot(x, z) > r) continue;
          const shellRing = Math.hypot(x, z) > r - 1.1 || y === 5;
          if (shellRing) put(site, x, y, z, b.snow);
        }
      }
    }
    floor(site, 0, -3, -3, 3, 3, b.snow);
    // 门洞
    box(site, [-1, 1, 3], [1, 2, 4], 0);
    // 室内：床（羊毛）、工作台、熔炉
    box(site, [-3, 1, -3], [-1, 1, -2], b.woolRed);
    put(site, 2, 1, -3, b.crafting);
    put(site, 3, 1, -2, b.furnace);
    chest(site, -2, 1, 2);
    // 地下室：从室内地面挖竖井 + 梯子
    box(site, [2, -8, 2], [3, 0, 3], 0);
    for (let y = -7; y <= 0; y++) put(site, 2, y, 3, b.ladder);
    // 地下房间
    box(site, [-4, -8, -3], [4, -5, 4], 0);
    shell(site, [-5, -9, -4], [5, -4, 5], b.stone);
    floor(site, -9, -4, -3, 4, 4, b.stone);
    put(site, -2, -8, 0, b.brewing);
    put(site, -2, -8, 1, b.cauldron);
    box(site, [2, -8, -2], [3, -8, -1], b.ironBars);
    put(site, 2, -8, -2, b.spawner);
    chest(site, 4, -8, 3);
    // 竖井与地下房间连通
    box(site, [2, -8, 2], [3, -6, 3], 0);
    site.spawns.push({ lx: 0, ly: -8, lz: 0, type: 'zombie_villager' });
  }

  // ---------------------------------------------------------------- 主世界：林地府邸
  /**
   * 林地府邸：深色橡木三层宅邸，多个房间与楼梯，箱子分房放置
   * @param {object} site 站点
   */
  function buildMansion(site) {
    const b = ids();
    const W = 12, D = 9, H = 9;
    floor(site, 0, -W, -D, W, D, b.darkOakPlank);
    // 三层外壳
    for (let y = 1; y <= H; y++) {
      shell(site, [-W, y, -D], [W, y, D], y % 3 === 0 ? b.darkOakLog : b.darkOakPlank);
    }
    // 分层地板
    floor(site, 3, -W, -D, W, D, b.darkOakPlank);
    floor(site, 6, -W, -D, W, D, b.darkOakPlank);
    // 内部隔墙（分出 4 个房间）
    for (let y = 1; y <= 3; y++) {
      pillar(site, 0, -D, y, y, b.darkOakLog);
      pillar(site, 0, D, y, y, b.darkOakLog);
      for (let x = -W; x <= W; x++) if (x % 4 !== 0) put(site, x, y, 0, b.darkOakPlank);
    }
    // 窗户
    for (let z = -D + 2; z <= D - 2; z += 4) {
      for (let y = 2; y <= 2; y++) {
        put(site, -W, y, z, b.glass);
        put(site, W, y, z, b.glass);
      }
    }
    // 入口与门廊
    box(site, [-2, 1, D - 1], [2, 3, D + 2], 0);
    for (let x = -3; x <= 3; x++) put(site, x, 4, D + 2, b.darkOakPlank);
    pillar(site, -3, D + 2, 1, 3, b.darkOakLog);
    pillar(site, 3, D + 2, 1, 3, b.darkOakLog);
    // 楼梯（简化为斜向台阶）
    for (let i = 0; i < 3; i++) {
      box(site, [-1, 1 + i, 4 - i], [1, 1 + i, 4 - i], b.darkOakPlank);
    }
    for (let i = 0; i < 3; i++) {
      box(site, [-1, 4 + i, 4 - i], [1, 4 + i, 4 - i], b.darkOakPlank);
    }
    // 房间陈设
    box(site, [-W + 1, 1, -D + 1], [-W + 3, 1, -D + 3], b.woolRed);
    put(site, -W + 4, 2, -D + 2, b.enchanting);
    for (let x = -2; x <= 2; x++) put(site, x, 2, -D + 1, b.bookshelf);
    chest(site, W - 2, 1, -D + 2);
    chest(site, -W + 2, 4, D - 2);
    chest(site, W - 2, 7, D - 2);
    put(site, 0, 8, 0, b.lantern);
    put(site, -6, 8, 0, b.lantern);
    put(site, 6, 8, 0, b.lantern);
    put(site, 0, 3, -D + 1, b.campfire);
    // 林地府邸驻守：唤魔者、卫道士与幻术师分守三层
    site.spawns.push({ lx: -4, ly: 1, lz: 4, type: 'evoker' });
    site.spawns.push({ lx: 4, ly: 1, lz: 4, type: 'vindicator' });
    site.spawns.push({ lx: 0, ly: 7, lz: -4, type: 'illusioner' });
  }

  // ---------------------------------------------------------------- 主世界：海底神殿
  /**
   * 海底神殿：海晶石巨型结构，中空走廊 + 金块房间 + 湿海绵 + 箱子
   * @param {object} site 站点
   */
  function buildMonument(site) {
    const b = ids();
    const R = 11;
    const H = 10;
    // 外壳
    for (let y = 0; y <= H; y++) {
      const r = y <= 1 || y >= H - 1 ? R : R - 1;
      for (let z = -r; z <= r; z++) {
        for (let x = -r; x <= r; x++) {
          if (Math.abs(x) !== r && Math.abs(z) !== r) continue;
          put(site, x, y, z, (x + y + z) % 7 === 0 ? b.prismarineBrick : b.prismarine);
        }
      }
    }
    floor(site, 0, -R, -R, R, R, b.darkPrismarine);
    floor(site, H, -R, -R, R, R, b.prismarine);
    // 内部房间（十字走廊）
    box(site, [-2, 1, -R + 1], [2, 3, R - 1], 0);
    box(site, [-R + 1, 1, -2], [R - 1, 3, 2], 0);
    // 中央大厅
    box(site, [-4, 1, -4], [4, 4, 4], 0);
    floor(site, 1, -4, -4, 4, 4, b.prismarineBrick);
    // 灯与金块
    const lights = [[-6, 4, -6], [6, 4, -6], [-6, 4, 6], [6, 4, 6], [0, 5, 0]];
    for (let i = 0; i < lights.length; i++) put(site, lights[i][0], lights[i][1], lights[i][2], b.seaLantern);
    put(site, 0, 1, 0, b.goldBlock);
    put(site, 0, 2, 0, b.goldBlock);
    // 湿海绵房
    box(site, [-9, 1, -9], [-5, 3, -5], 0);
    box(site, [-9, 1, -9], [-5, 1, -5], b.wetSponge);
    // 宝箱
    chest(site, -3, 1, -3);
    chest(site, 3, 1, 3);
    chest(site, -7, 1, -7);
    // 顶部塔
    box(site, [-2, H + 1, -2], [2, H + 4, 2], b.prismarine);
    put(site, 0, H + 5, 0, b.seaLantern);
    // 海底神殿：远古守卫者镇守中央，普通守卫者巡逻走廊
    site.spawns.push({ lx: 0, ly: 1, lz: 0, type: 'elder_guardian' });
    site.spawns.push({ lx: -6, ly: 1, lz: 0, type: 'guardian' });
    site.spawns.push({ lx: 6, ly: 1, lz: 0, type: 'guardian' });
  }

  // ---------------------------------------------------------------- 主世界：沉船
  /**
   * 沉船：木质船体 + 甲板 + 船舱（斜躺在海底）+ 宝箱
   * @param {object} site 站点
   */
  function buildShipwreck(site) {
    const b = ids();
    const L = 9, Wd = 4, H = 4;
    // 船体：逐层收窄的壳体
    for (let y = 0; y <= H; y++) {
      const r = Math.max(1, Wd - Math.floor(y / 2));
      for (let z = -L; z <= L; z++) {
        for (let x = -r; x <= r; x++) {
          if (Math.abs(x) !== r) continue;
          if (Math.abs(z) === L && x !== 0) continue;
          put(site, x, y, z, y <= 1 ? b.sprucePlank : b.oakLog);
        }
      }
    }
    // 甲板与船底
    floor(site, 2, -Wd, -L + 1, Wd, L - 1, b.sprucePlank);
    floor(site, 0, -Wd, -L + 1, Wd, L - 1, b.oakLog);
    // 船舱：甲板下挖空
    box(site, [-Wd + 1, 1, -L + 2], [Wd - 1, 1, L - 2], 0);
    // 桅杆与船帆
    pillar(site, 0, 0, 2, 8, b.oakLog);
    box(site, [-1, 5, -3], [1, 7, 3], b.woolWhite);
    // 宝箱与陈设
    chest(site, -2, 1, -5);
    chest(site, 2, 1, 3);
    box(site, [-2, 3, -6], [-2, 3, -5], b.barrel);
    put(site, 0, 3, -L + 2, b.lantern);
    site.spawns.push({ lx: 0, ly: 3, lz: 4 });
  }

  // ---------------------------------------------------------------- 主世界：海底废墟
  /**
   * 海底废墟：残破石砖墙与柱基 + 箱子
   * @param {object} site 站点
   */
  function buildOceanRuins(site) {
    const b = ids();
    // 残墙（高低不一）
    const walls = [
      { x: -5, z: -4, w: 6, h: 3 }, { x: 2, z: -5, w: 4, h: 2 },
      { x: -2, z: 4, w: 5, h: 3 }, { x: 4, z: 1, w: 3, h: 2 }
    ];
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      for (let dx = 0; dx < w.w; dx++) {
        for (let y = 0; y < w.h; y++) {
          const idb = (dx + y + i) % 3 === 0 ? b.mossyBrick : b.brick;
          put(site, w.x + dx, y, w.z, idb);
        }
      }
    }
    // 柱子
    pillar(site, -4, 0, 0, 2, b.brick);
    pillar(site, 4, -2, 0, 1, b.mossyBrick);
    pillar(site, 0, -4, 0, 2, b.brick);
    // 地面碎石
    floor(site, 0, -5, -4, 5, 4, b.gravel);
    chest(site, 0, 0, 0);
    chest(site, -3, 0, 2);
  }

  // ---------------------------------------------------------------- 主世界：掠夺者前哨站
  /**
   * 掠夺者前哨站：木塔 + 瞭望台 + 笼子 + 箱子
   * @param {object} site 站点
   */
  function buildOutpost(site) {
    const b = ids();
    // 高塔（4 层）
    for (let y = 1; y <= 16; y++) {
      for (let z = -2; z <= 2; z++) {
        for (let x = -2; x <= 2; x++) {
          const corner = Math.abs(x) === 2 && Math.abs(z) === 2;
          const edge = Math.abs(x) === 2 || Math.abs(z) === 2;
          if (corner) put(site, x, y, z, b.oakLog);
          else if (edge && y % 4 !== 0) put(site, x, y, z, b.oakPlank);
        }
      }
      if (y % 4 === 0) floor(site, y, -3, -3, 3, 3, b.oakPlank);
    }
    // 瞭望台顶
    floor(site, 17, -3, -3, 3, 3, b.oakPlank);
    for (let x = -3; x <= 3; x++) {
      put(site, x, 18, -3, b.oakFence);
      put(site, x, 18, 3, b.oakFence);
    }
    put(site, 0, 18, 0, b.lantern);
    // 笼子（关押铁傀儡的笼）
    box(site, [-8, 1, 4], [-5, 3, 7], 0);
    for (let y = 1; y <= 3; y++) {
      for (let x = -8; x <= -5; x++) {
        put(site, x, y, 4, b.darkOakLog);
        put(site, x, y, 7, b.darkOakLog);
      }
    }
    put(site, -7, 1, 5, b.ironBlock);
    // 棚屋与箱子
    floor(site, 0, 4, -7, 8, -3, b.oakPlank);
    shell(site, [4, 1, -7], [8, 3, -3], b.oakPlank);
    box(site, [6, 1, -7], [6, 2, -7], 0);
    chest(site, 5, 1, -6);
    put(site, 7, 1, -4, b.crafting);
    put(site, 0, 17, -2, b.chest);
    site.spawns.push({ lx: 0, ly: 17, lz: 0, type: 'pillager' });
    site.spawns.push({ lx: -6, ly: 1, lz: 5, type: 'pillager' });
    // 前哨站外的劫掠兽
    site.spawns.push({ lx: 0, ly: 1, lz: -6, type: 'ravager' });
  }

  // ---------------------------------------------------------------- 主世界：沼泽小屋
  /**
   * 沼泽小屋：架在水面上的云杉小屋，炼药锅与酿造台 + 箱子
   * @param {object} site 站点
   */
  function buildSwampHut(site) {
    const b = ids();
    // 高脚柱
    for (let x = -4; x <= 4; x += 4) {
      for (let z = -4; z <= 4; z += 4) {
        pillar(site, x, z, -3, 1, b.spruceLog);
      }
    }
    floor(site, 1, -4, -4, 4, 4, b.sprucePlank);
    shell(site, [-4, 2, -4], [4, 5, 4], b.sprucePlank);
    // 屋顶
    for (let y = 6; y <= 7; y++) {
      const r = 8 - y;
      for (let z = -r; z <= r; z++) {
        for (let x = -r; x <= r; x++) {
          put(site, x, y, z, b.sprucePlank);
        }
      }
    }
    // 门与窗
    box(site, [0, 2, 4], [0, 3, 4], 0);
    put(site, -4, 4, 0, b.glass);
    put(site, 4, 4, 0, b.glass);
    // 陈设
    put(site, -2, 2, -2, b.cauldron);
    put(site, 2, 2, -2, b.brewing);
    put(site, -2, 2, 2, b.crafting);
    chest(site, 2, 2, 2);
    put(site, 0, 5, 0, b.lantern);
    site.spawns.push({ lx: 0, ly: 2, lz: 2, type: 'witch' });
  }

  // ---------------------------------------------------------------- 主世界/下界：废弃传送门
  /**
   * 废弃传送门：破损黑曜石框 + 岩浆池 + 金块战利品箱
   * @param {object} site 站点
   */
  function buildRuinedPortal(site) {
    const b = ids();
    const isNether = site.dimension === 'nether';
    const frame = isNether ? b.cryingObsidian : b.obsidian;
    const ground = isNether ? b.netherrack : (site.def.group === 'desert' ? b.sand : b.stone);
    // 不规则残框（缺角）
    for (let y = 0; y <= 5; y++) {
      for (let x = 0; x <= 4; x++) {
        const edge = x === 0 || x === 4 || y === 0 || y === 5;
        if (!edge) continue;
        if ((x === 0 && y === 3) || (x === 4 && y === 1) || (x === 2 && y === 5)) continue;
        put(site, x - 2, y, 0, frame);
      }
    }
    // 内部少量传送门残块
    put(site, -1, 2, 0, b.cryingObsidian);
    put(site, 0, 3, 0, b.obsidian);
    // 岩浆池
    box(site, [-4, -1, -2], [4, -1, 3], isNether ? b.lava : b.magma);
    floor(site, 0, -4, -2, 4, 3, ground);
    // 金块与箱子
    put(site, -3, 1, 2, b.goldBlock);
    chest(site, 3, 1, 2);
    put(site, 3, 1, 1, b.goldBlock);
  }

  // ---------------------------------------------------------------- 主世界：废弃矿井
  /**
   * 废弃矿井：十字木架巷道 + 铁轨 + 蜘蛛网 + 刷怪笼 + 箱子（地下）
   * @param {object} site 站点
   */
  function buildMineshaft(site) {
    const b = ids();
    const L = 14;
    // 主巷道（沿 x）
    for (let x = -L; x <= L; x++) {
      for (let dz = -1; dz <= 1; dz++) {
        put(site, x, 0, dz, b.oakPlank);
        put(site, x, 1, dz, 0);
        put(site, x, 2, dz, 0);
        if (Math.abs(dz) === 1) put(site, x, 3, dz, b.oakPlank);
      }
      if (x % 4 === 0) {
        put(site, x, 1, -1, b.oakFence);
        put(site, x, 2, -1, b.oakFence);
        put(site, x, 1, 1, b.oakFence);
        put(site, x, 2, 1, b.oakFence);
      }
      if (x % 3 === 0) put(site, x, 1, 0, b.rail);
    }
    // 支巷（沿 z）
    for (let z = -L; z <= L; z++) {
      for (let dx = -1; dx <= 1; dx++) {
        put(site, dx, 0, z, b.oakPlank);
        put(site, dx, 1, z, 0);
        put(site, dx, 2, z, 0);
        if (Math.abs(dx) === 1) put(site, dx, 3, z, b.oakPlank);
      }
      if (z % 4 === 0) {
        put(site, -1, 1, z, b.oakFence);
        put(site, -1, 2, z, b.oakFence);
        put(site, 1, 1, z, b.oakFence);
        put(site, 1, 2, z, b.oakFence);
      }
    }
    // 蜘蛛网与刷怪笼
    const webs = [[-6, 1, 1], [-6, 2, 1], [7, 1, -1], [0, 1, 6], [0, 2, 6]];
    for (let i = 0; i < webs.length; i++) put(site, webs[i][0], webs[i][1], webs[i][2], b.web);
    put(site, -10, 1, 0, b.spawner);
    put(site, 10, 1, 1, b.spawner);
    // 矿车箱与箱子
    chest(site, 4, 1, 0);
    chest(site, -3, 1, 0);
    chest(site, 0, 1, -8);
    chest(site, 0, 1, 8);
    // 散落矿石
    for (let i = 0; i < 8; i++) {
      put(site, -12 + i * 3, -1, (i % 2) * 2 - 1, i % 3 === 0 ? b.coalOre : b.stone);
    }
    // 从地表挖斜坡通道进矿道
    const ramp = carveRamp(site, site.baseR + 3, L - 2, 0);
    site.ramp = ramp;
    site.spawns.push({ lx: -10, ly: 1, lz: 0, type: 'cave_spider' });
    site.spawns.push({ lx: 10, ly: 1, lz: 1, type: 'cave_spider' });
  }

  // ---------------------------------------------------------------- 主世界：要塞
  /**
   * 要塞：石砖房间群 + 走廊 + 末地传送门房间（地下）
   * @param {object} site 站点
   */
  function buildStronghold(site) {
    const b = ids();
    // 主厅
    carveRoom(site, 12, site.baseR - 6, site.baseR + 4);
    shell(site, [-12, -6, -8], [12, 4, 8], b.brick);
    floor(site, -6, -12, -8, 12, 8, b.brick);
    // 四条走廊
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < dirs.length; i++) {
      const dx = dirs[i][0], dz = dirs[i][1];
      for (let t = 4; t <= 13; t++) {
        const x = dx * t, z = dz * t;
        box(site, [x - 1, -5, z - 1], [x + 1, -2, z + 1], 0);
        floor(site, -6, x - 1, z - 1, x + 1, z + 1, b.brick);
        for (let y = -5; y <= -2; y++) {
          put(site, x - 2, y, z - 2, b.mossyBrick);
          put(site, x + 2, y, z + 2, b.mossyBrick);
        }
      }
    }
    // 末地传送门房间（中央）
    for (let z = -3; z <= 3; z++) {
      for (let x = -3; x <= 3; x++) {
        if (Math.abs(x) === 3 || Math.abs(z) === 3) put(site, x, -6, z, b.brick);
      }
    }
    // 传送门框架（4×4 圆环状简化为方框）
    for (let z = -2; z <= 2; z++) {
      for (let x = -2; x <= 2; x++) {
        const ring = Math.abs(x) === 2 || Math.abs(z) === 2;
        if (ring && !(Math.abs(x) === 2 && Math.abs(z) === 2)) {
          put(site, x, -5, z, b.endStoneBrick);
        }
      }
    }
    put(site, 0, -5, 0, b.purpur);
    put(site, 0, -4, 0, b.purpurPillar);
    // 楼梯与宝箱
    for (let i = 0; i < 6; i++) {
      box(site, [-1, -6 + i, 6 - i], [1, -6 + i, 6 - i], b.brick);
    }
    chest(site, -9, -5, -6);
    chest(site, 9, -5, 6);
    chest(site, 0, -5, -7, b.barrel);
    // 通道
    const ramp = carveRamp(site, site.baseR + 2, 0, -10);
    site.ramp = ramp;
    site.spawns.push({ lx: 0, ly: -5, lz: 0, type: 'silverfish' });
  }

  // ---------------------------------------------------------------- 主世界：远古城市
  /**
   * 远古城市：深板岩大厅 + 幽匿群落 + 羊毛柱 + 隐藏房间（地下深处）
   * @param {object} site 站点
   */
  function buildAncientCity(site) {
    const b = ids();
    const R = 16;
    // 挖出大厅
    carveRoom(site, R, site.baseR - 10, site.baseR + 8);
    // 深板岩外壳
    for (let y = -10; y <= 8; y++) {
      const r = R;
      for (let z = -r; z <= r; z++) {
        for (let x = -r; x <= r; x++) {
          if (Math.abs(x) !== r && Math.abs(z) !== r) continue;
          if (Math.hypot(x, z) > r + 1) continue;
          put(site, x, y, z, b.deepslate);
        }
      }
    }
    floor(site, -10, -R, -R, R, R, b.deepslate);
    // 中央结构：幽匿催发体 + 尖啸体
    put(site, 0, -9, 0, b.sculkCatalyst);
    box(site, [-2, -9, -2], [2, -9, 2], b.sculk);
    const shriekers = [[-6, -8, -6], [6, -8, 6], [-6, -8, 6], [6, -8, -6]];
    for (let i = 0; i < shriekers.length; i++) put(site, shriekers[i][0], shriekers[i][1], shriekers[i][2], b.sculkShrieker);
    // 羊毛柱与房屋遗迹
    const wool = [b.woolCyan, b.woolBlue, b.woolBlack, b.woolWhite];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.round(Math.cos(a) * 11), z = Math.round(Math.sin(a) * 11);
      pillar(site, x, z, -9, -2, wool[i % 4]);
      put(site, x, -1, z, b.sculk);
    }
    // 隐藏房间（北侧）
    carveRoom(site, 5, site.baseR - 10, site.baseR - 4);
    // 用局部坐标再挖一个小室（相对中心偏移）
    for (let z = -18; z <= -13; z++) {
      for (let x = -4; x <= 4; x++) {
        for (let y = -10; y <= -6; y++) put(site, x, y, z, 0);
      }
    }
    shell(site, [-4, -10, -18], [4, -6, -13], b.deepslate);
    chest(site, 0, -9, -15);
    chest(site, 0, -9, -16, b.barrel);
    // 主厅箱子
    chest(site, -10, -9, 0);
    chest(site, 10, -9, 0);
    const ramp = carveRamp(site, site.baseR - 8, 0, 14);
    site.ramp = ramp;
    // 监守者站在大厅地板上（避开中央幽匿催发体方块）
    site.spawns.push({ lx: 4, ly: -9, lz: 4, type: 'warden' });
  }

  // ---------------------------------------------------------------- 主世界：古迹废墟
  /**
   * 古迹废墟：沙砾/泥巴残塔 + 陶瓦装饰 + 埋藏箱子（沙下）
   * @param {object} site 站点
   */
  function buildTrailRuins(site) {
    const b = ids();
    floor(site, 0, -6, -6, 6, 6, b.gravel);
    // 残塔三段
    const towers = [[-4, -4, 4], [3, -3, 3], [0, 4, 5]];
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i];
      const h = t[2];
      for (let y = 0; y < h; y++) {
        const r = Math.max(1, 2 - Math.floor(y / 3));
        for (let z = -r; z <= r; z++) {
          for (let x = -r; x <= r; x++) {
            if (Math.abs(x) !== r && Math.abs(z) !== r) continue;
            put(site, t[0] + x, y, t[1] + z, y % 2 ? b.mud : b.gravel);
          }
        }
      }
      put(site, t[0], h, t[1], b.terracotta);
    }
    // 陶瓦残片地面
    for (let i = 0; i < 14; i++) {
      const x = (i * 7) % 13 - 6, z = (i * 5) % 13 - 6;
      put(site, x, 1, z, i % 3 === 0 ? b.whiteTerracotta : b.orangeTerracotta);
    }
    chest(site, -4, -2, -4);
    chest(site, 3, -2, -3);
    chest(site, 0, 0, 4);
  }

  // ---------------------------------------------------------------- 主世界：化石
  /**
   * 化石：骨块脊椎 + 肋骨 + 煤块（地下）
   * @param {object} site 站点
   */
  function buildFossil(site) {
    const b = ids();
    // 先挖出包住骨架的空腔，避免骨块埋在石头里看不见
    carveRoom(site, 9, site.baseR - 5, site.baseR + 4);
    // 脊椎（沿 x 弯曲）
    for (let x = -6; x <= 6; x++) {
      const y = Math.round(Math.sin(x * 0.4) * 2);
      put(site, x, y, 0, b.bone);
      if (x % 2 === 0) put(site, x, y + 1, 1, b.bone);
    }
    // 肋骨（从脊椎向两侧下垂）
    for (let x = -5; x <= 5; x += 2) {
      for (let k = 1; k <= 3; k++) {
        put(site, x, -k, 0, b.bone);
        put(site, x, -k, k, b.bone);
        put(site, x, -k, -k, b.bone);
      }
    }
    // 头骨
    box(site, [7, -1, -1], [8, 1, 1], b.bone);
    put(site, 8, 0, 0, b.coalOre);
    // 煤块点缀
    put(site, -7, 0, 0, b.coalOre);
    put(site, 2, -2, 0, b.coalOre);
    chest(site, -6, -3, 0);
    // 化石同样挖一条斜坡，便于从地表进入（地下结构有通路）
    const ramp = carveRamp(site, site.baseR + 2, 8, 0);
    site.ramp = ramp;
  }

  // ---------------------------------------------------------------- 主世界：埋藏宝藏
  /**
   * 埋藏宝藏：沙滩沙层下的宝箱与几块石头
   * @param {object} site 站点
   */
  function buildBuriedTreasure(site) {
    const b = ids();
    // 先铺好沙层，再把箱子埋进去，最后不再覆盖箱子所在格
    box(site, [-2, -4, -2], [2, -2, 2], b.sand);
    chest(site, 0, -3, 0);
    put(site, 2, -2, 1, b.stone);
    put(site, -2, -3, -1, b.stone);
  }

  // ---------------------------------------------------------------- 主世界：野外村庄
  /**
   * 野外村庄：水井 + 两栋木屋 + 农田 + 路灯 + 箱子
   * @param {object} site 站点
   */
  function buildFieldVillage(site) {
    const b = ids();
    const plank = site.def.group === 'desert' ? b.sandstone : b.oakPlank;
    const wall = site.def.group === 'desert' ? b.sandstone : b.oakLog;
    // 道路
    for (let x = -8; x <= 8; x++) put(site, x, 0, 0, b.cobble);
    for (let z = -6; z <= 6; z++) put(site, 0, 0, z, b.cobble);
    // 水井
    for (let z = -1; z <= 1; z++) {
      for (let x = -1; x <= 1; x++) {
        if (x === 0 && z === 0) put(site, 0, 0, 0, b.water);
        else put(site, x, 0, z, b.cobble);
      }
    }
    for (let x = -1; x <= 1; x += 2) {
      pillar(site, x, -1, 1, 2, b.oakFence);
      pillar(site, x, 1, 1, 2, b.oakFence);
    }
    floor(site, 3, -1, -1, 1, 1, plank);
    // 两栋房屋
    const houses = [[-7, -6, 5, 5], [3, 1, 5, 5]];
    for (let i = 0; i < houses.length; i++) {
      const h = houses[i];
      floor(site, 1, h[0], h[1], h[0] + h[2], h[1] + h[3], plank);
      shell(site, [h[0], 1, h[1]], [h[0] + h[2], 4, h[1] + h[3]], plank);
      // 角柱
      pillar(site, h[0], h[1], 1, 4, wall);
      pillar(site, h[0] + h[2], h[1], 1, 4, wall);
      pillar(site, h[0], h[1] + h[3], 1, 4, wall);
      pillar(site, h[0] + h[2], h[1] + h[3], 1, 4, wall);
      // 门
      const dx = h[0] + Math.floor(h[2] / 2);
      put(site, dx, 2, h[1], 0);
      put(site, dx, 3, h[1], 0);
      put(site, h[0] + h[2], 2, h[1] + 2, b.glass);
      // 屋顶
      floor(site, 5, h[0] - 1, h[1] - 1, h[0] + h[2] + 1, h[1] + h[3] + 1, plank);
      chest(site, h[0] + 1, 2, h[1] + 1);
      put(site, h[0] + 2, 2, h[1] + 1, b.crafting);
      put(site, h[0] + 1, 2, h[1] + 3, b.furnace);
      put(site, dx, 4, h[1] + 2, b.lantern);
    }
    // 农田
    for (let z = 4; z <= 7; z++) {
      for (let x = -6; x <= -1; x++) {
        put(site, x, 0, z, b.farmland || b.dirt);
        put(site, x, 1, z, (x + z) % 2 ? b.wheat : b.carrot);
      }
    }
    put(site, 6, 1, -4, b.hay);
    put(site, 6, 2, -4, b.hay);
    put(site, 7, 1, -4, b.composter);
    site.spawns.push({ lx: 0, ly: 1, lz: 3, type: 'villager' });
    site.spawns.push({ lx: -4, ly: 2, lz: -3, type: 'villager' });
    // 村庄护卫：铁傀儡守护村民
    site.spawns.push({ lx: 3, ly: 1, lz: 4, type: 'iron_golem' });
  }

  // ---------------------------------------------------------------- 下界：下界要塞
  /**
   * 下界要塞：下界砖桥与走廊 + 烈焰人刷怪笼 + 疣块 + 箱子
   * @param {object} site 站点
   */
  function buildNetherFortress(site) {
    const b = ids();
    const L = 13;
    // 主桥（沿 x），下方有支撑柱
    for (let x = -L; x <= L; x++) {
      for (let dz = -2; dz <= 2; dz++) {
        put(site, x, 0, dz, b.netherBrick);
        if (Math.abs(dz) === 2) {
          put(site, x, 1, dz, b.netherBrick);
          put(site, x, 2, dz, b.netherBrick);
          put(site, x, 3, dz, b.netherBrick);
        }
      }
      if (x % 6 === 0) {
        for (let y = -1; y >= -6; y--) put(site, x, y, 0, b.netherBrick);
      }
      if (x % 4 === 0) put(site, x, 4, 0, b.netherBrick);
    }
    // 横桥（沿 z）
    for (let z = -L; z <= L; z++) {
      for (let dx = -1; dx <= 1; dx++) {
        put(site, dx, 0, z, b.netherBrick);
        if (Math.abs(dx) === 1) {
          put(site, dx, 1, z, b.netherBrick);
          put(site, dx, 2, z, b.netherBrick);
        }
      }
    }
    // 塔楼
    for (let y = 1; y <= 7; y++) {
      for (let z = -3; z <= 3; z++) {
        for (let x = -3; x <= 3; x++) {
          if (Math.abs(x) === 3 || Math.abs(z) === 3) put(site, x + 9, y, z, b.netherBrick);
        }
      }
    }
    floor(site, 1, 6, -3, 12, 3, b.netherBrick);
    // 烈焰人刷怪笼与疣块
    put(site, 9, 1, 0, b.spawner);
    put(site, -6, 1, 0, b.netherWart);
    put(site, -6, 2, 0, b.netherWart);
    put(site, 6, 1, 1, b.glowstone);
    // 箱子
    chest(site, 9, 5, 2);
    chest(site, -9, 1, 0);
    chest(site, 0, 1, -9);
    site.spawns.push({ lx: 9, ly: 1, lz: 0, type: 'blaze' });
    site.spawns.push({ lx: -5, ly: 1, lz: 0, type: 'wither_skeleton' });
  }

  // ---------------------------------------------------------------- 下界：堡垒遗迹
  /**
   * 堡垒遗迹：黑石堡垒 + 金块堆 + 岩浆池 + 箱子
   * @param {object} site 站点
   */
  function buildBastion(site) {
    const b = ids();
    const R = 10;
    // 外墙
    for (let y = 0; y <= 9; y++) {
      for (let z = -R; z <= R; z++) {
        for (let x = -R; x <= R; x++) {
          if (Math.abs(x) !== R && Math.abs(z) !== R) continue;
          if (y < 3 && (x + z) % 5 === 0) continue;
          put(site, x, y, z, y % 2 ? b.blackstone : b.polishedBlackstone);
        }
      }
    }
    floor(site, 0, -R, -R, R, R, b.blackstone);
    // 中央塔
    for (let y = 1; y <= 12; y++) {
      for (let z = -3; z <= 3; z++) {
        for (let x = -3; x <= 3; x++) {
          if (Math.abs(x) === 3 || Math.abs(z) === 3) put(site, x, y, z, b.polishedBlackstone);
        }
      }
    }
    floor(site, 1, -2, -2, 2, 2, b.gildedBlackstone);
    put(site, 0, 1, 0, b.lava);
    // 金块堆
    const golds = [[-7, 1, -7], [-6, 1, -7], [-7, 2, -7], [7, 1, 7], [6, 1, 7], [7, 1, 6]];
    for (let i = 0; i < golds.length; i++) put(site, golds[i][0], golds[i][1], golds[i][2], b.goldBlock);
    // 岩浆池
    for (let z = 5; z <= 8; z++) {
      for (let x = -8; x <= -4; x++) put(site, x, 0, z, b.lava);
    }
    // 箱子
    chest(site, 0, 1, 4, b.barrel);
    chest(site, 0, 1, -4);
    chest(site, 8, 1, 0);
    site.spawns.push({ lx: 0, ly: 1, lz: 3, type: 'piglin_brute' });
    site.spawns.push({ lx: -6, ly: 1, lz: 6, type: 'piglin' });
  }

  // ---------------------------------------------------------------- 末地：末地城
  /**
   * 末地城：紫珀塔楼群 + 房间 + 潜影贝 + 箱子
   * @param {object} site 站点
   */
  function buildEndCity(site) {
    const b = ids();
    // 底座
    floor(site, 0, -8, -8, 8, 8, b.endStoneBrick);
    // 主塔（三层）
    const heights = [6, 6, 5];
    let base = 1;
    for (let t = 0; t < 3; t++) {
      const R = 5 - t;
      for (let y = base; y < base + heights[t]; y++) {
        for (let z = -R; z <= R; z++) {
          for (let x = -R; x <= R; x++) {
            if (Math.abs(x) !== R && Math.abs(z) !== R) continue;
            put(site, x, y, z, y % 3 === 0 ? b.purpurPillar : b.purpur);
          }
        }
      }
      floor(site, base, -R, -R, R, R, b.purpur);
      floor(site, base + heights[t] - 1, -R, -R, R, R, b.purpur);
      // 房间门洞
      put(site, 0, base + 1, R, 0);
      put(site, 0, base + 2, R, 0);
      // 箱子与紫颂
      chest(site, -R + 2, base + 1, -R + 2);
      base += heights[t];
    }
    // 侧塔
    for (let y = 1; y <= 5; y++) {
      for (let z = -2; z <= 2; z++) {
        for (let x = -2; x <= 2; x++) {
          if (Math.abs(x) === 2 || Math.abs(z) === 2) put(site, x + 8, y, z, b.purpur);
        }
      }
    }
    floor(site, 1, 6, -2, 10, 2, b.purpur);
    chest(site, 8, 1, 0);
    // 紫颂植株（避开侧塔宝箱所在位置，避免覆盖箱子）
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.round(Math.cos(a) * 9), z = Math.round(Math.sin(a) * 9);
      if (Math.abs(x - 8) < 2 && Math.abs(z) < 2) continue;
      pillar(site, x, z, 1, 3, b.chorus);
      put(site, x, 4, z, b.chorusFlower);
    }
    site.spawns.push({ lx: 0, ly: 1, lz: 3, type: 'shulker' });
    site.spawns.push({ lx: 8, ly: 1, lz: 0, type: 'shulker' });
  }

  // ---------------------------------------------------------------- 末地：末地船
  /**
   * 末地船：漂浮的紫珀船体 + 甲板 + 船舱宝箱 + 龙首（骨块近似）
   * @param {object} site 站点
   */
  function buildEndShip(site) {
    const b = ids();
    const L = 9, Wd = 4, H = 5;
    // 抬高 4 格，形成漂浮感
    const lift = 4;
    for (let y = 0; y <= H; y++) {
      const r = Math.max(1, Wd - Math.floor(y / 3));
      for (let z = -L; z <= L; z++) {
        for (let x = -r; x <= r; x++) {
          if (Math.abs(x) !== r) continue;
          if (Math.abs(z) === L && x !== 0) continue;
          put(site, x, y + lift, z, b.purpurPillar);
        }
      }
    }
    floor(site, 2 + lift, -Wd, -L + 1, Wd, L - 1, b.purpur);
    floor(site, 0 + lift, -Wd, -L + 1, Wd, L - 1, b.purpur);
    // 船舱
    box(site, [-Wd + 1, 1 + lift, -L + 2], [Wd - 1, 1 + lift, L - 2], 0);
    // 桅杆与帆
    pillar(site, 0, 0, 2 + lift, 9 + lift, b.purpurPillar);
    box(site, [-1, 6 + lift, -3], [1, 8 + lift, 3], b.woolWhite);
    // 宝箱与龙首
    chest(site, -2, 1 + lift, -5);
    chest(site, 2, 1 + lift, 3);
    box(site, [-1, 2 + lift, L], [1, 3 + lift, L], b.bone);
    put(site, 0, 2 + lift, L + 1, b.bone);
    put(site, 0, 3 + lift, L + 1, b.obsidian);
    site.spawns.push({ lx: 0, ly: 2 + lift, lz: 0, type: 'shulker' });
  }

  // ================================================================
  // 四、建造入口：地形贴合 + 模板写入
  // ================================================================

  /**
   * 建造一个结构站点
   * @param {object} site 站点（planSites 返回，需补 data/cfg/field）
   * @returns {object} 建造结果 {key,zh,chests,spawns,bounds}
   */
  function buildSite(site) {
    const cfg = site.cfg;
    const field = site.field;
    const b = ids();
    const dim = site.dimension;

    site.cx = cfg.worldWidth * 0.5;
    site.cy = cfg.worldHeight * 0.5;
    site.cz = cfg.worldDepth * 0.5;
    const bs = basis({ x: site.nx, y: site.ny, z: site.nz });
    site.ex = bs.ex; site.ey = bs.ey; site.ez = bs.ez;
    site.ux = bs.ux; site.uy = bs.uy; site.uz = bs.uz;
    site.chests = site.chests || [];
    site.spawns = site.spawns || [];
    site.surfaceR = field.at(site.x, site.y, site.z);
    site.baseR = site.surfaceR;

    const spec = site.spec;
    const R = spec.size;

    if (spec.placement === 'underground') {
      // 地下：平台基准放在地表下 12~18 格
      const depth = 12 + Math.floor(Noise.hash3i(
        Math.round(site.x), Math.round(site.y), Math.round(site.z), cfg.seed + 77) * 6);
      site.baseR = Math.round(site.surfaceR) - depth;
      // 先挖空腔，再由各结构自己写墙体
    } else if (spec.placement === 'surface') {
      // 地表：取中位数并削平（高度留 20 格余量，覆盖末地城等高层结构）
      site.baseR = Math.round(medianSurface(site, R));
      const baseBlock = dim === 'nether' ? b.netherrack :
        dim === 'end' ? b.endStone :
          (site.def.group === 'desert' ? b.sandstone : b.stone);
      flattenSite(site, R, 20, site.baseR, baseBlock);
    } else if (spec.placement === 'underwater') {
      // 水下：取海床中位数整平（高于平台的削掉、低于平台的补海床），
      // 平台以上补回水而不是抽空，避免在海底挖出一个干坑。
      site.baseR = Math.round(medianSurface(site, R));
      flattenSite(site, R, 20, site.baseR, b.gravel, b.water);
    } else if (spec.placement === 'buried') {
      // 沙下结构：整体下沉 2 格，露出顶部残迹
      site.baseR = Math.round(site.surfaceR) - 2;
    }

    const chestsBefore = site.chests.length;
    spec.build(site);

    // 把局部箱子坐标换算成世界坐标
    const chests = [];
    for (let i = chestsBefore; i < site.chests.length; i++) {
      const c = site.chests[i];
      const w = worldAtR(site, c.lx, c.lz, site.baseR + c.ly);
      chests.push({ x: w.x, y: w.y, z: w.z });
      site.cfg.__chestLog = site.cfg.__chestLog || [];
      site.cfg.__chestLog.push(w);
    }
    const spawns = (site.spawns || []).map(function (s) {
      const w = worldAtR(site, s.lx, s.lz, site.baseR + s.ly);
      return { x: w.x + 0.5, y: w.y, z: w.z + 0.5, type: s.type || 'hostile' };
    });

    return {
      key: site.key, zh: site.zh, dimension: dim,
      x: site.x, y: site.y, z: site.z,
      radius: R + 3, chests: chests, spawns: spawns,
      baseR: site.baseR,
      // 地下结构的斜坡入口同样不种树，避免通道口被树木堵住
      ramp: (function () {
        if (!site.ramp) return null;
        // 斜坡出口的真实地表半径由 carveRamp 返回，用它定位出口（略高 2 格）
        const exitR = typeof site.ramp.r === 'number' ? site.ramp.r : site.surfaceR;
        const w = worldAtR(site, site.ramp.lx, site.ramp.lz, exitR + 2);
        return { x: w.x, y: w.y, z: w.z, radius: 5, isRamp: true };
      })()
    };
  }

  Voxel.Structures = {
    CATALOG: CATALOG,
    planSites: planSites,
    buildSite: buildSite,
    /** 已实装的结构键（用于统计与回报） */
    keys: function (dimension) {
      return (CATALOG[dimension] || []).map(function (s) { return s.key; });
    }
  };
})(window.Voxel = window.Voxel || {});
