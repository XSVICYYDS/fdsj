/**
 * biomes.js
 * 生物群系采样：主世界、下界、末地三套群系，全部基于「球面方向」的三维噪声，
 * 因此球形世界背面不会出现接缝。只负责判断某个方向属于哪个群系，
 * 具体地表方块与植被由 terrain.js 决定。
 *
 * 重要：这里同时保留了两套实现。
 *  - legacy（generationVersion = 1）：14 个旧群系与旧采样公式，逐位保留，
 *    旧存档按原规则继续生成地形，读档后已生成方块与玩家建筑不会变化。
 *  - modern（generationVersion = 2）：对齐 content_1_20_1.json 的 64 个群系，
 *    用温度 / 湿度 / 异常度 / 河流 / 山脊五层噪声分群系，并给每个群系附上
 *    高度塑形参数、地表方块组合、植被类型与雾色，供 terrain.js / main.js 使用。
 */
(function (Voxel) {
  'use strict';

  const Noise = Voxel.Noise;

  // ================================================================
  // 一、旧版（v1）群系：名称、编码与采样公式必须原样保留
  // ================================================================
  const OVERWORLD = {
    dimension: 'overworld',
    name: '主世界',
    CODES: { PLAINS: 0, FOREST: 1, DESERT: 2, SNOWY: 3, MOUNTAIN: 4 },
    NAMES: ['平原', '森林', '沙漠', '积雪平原', '风蚀山丘'],
    KEYS: ['plains', 'forest', 'desert', 'snowy_plains', 'windswept_hills']
  };

  const NETHER = {
    dimension: 'nether',
    name: '下界',
    CODES: { WASTES: 0, SOUL_VALLEY: 1, CRIMSON: 2, WARPED: 3, BASALT: 4 },
    NAMES: ['下界荒地', '灵魂沙峡谷', '绯红森林', '诡异森林', '玄武岩三角洲'],
    KEYS: ['nether_wastes', 'soul_sand_valley', 'crimson_forest', 'warped_forest', 'basalt_deltas']
  };

  const END = {
    dimension: 'end',
    name: '末地',
    CODES: { HIGHLANDS: 0, BARRENS: 1, PURPUR: 2, WASTES: 3 },
    NAMES: ['末地高地', '末地荒漠', '末地内陆', '小型末地岛'],
    KEYS: ['end_highlands', 'end_barrens', 'end_midlands', 'small_end_islands']
  };

  const TABLES = { overworld: OVERWORLD, nether: NETHER, end: END };

  /**
   * 旧版平面群系采样（供遗留代码调用）
   * @param {number} x 世界坐标 x（整数）
   * @param {number} z 世界坐标 z（整数）
   * @param {number} h 该列地表高度
   * @param {object} cfg 世界配置（至少包含 seed）
   * @returns {number} 群系编码
   */
  function sample(x, z, h, cfg) {
    if (h >= 32) return OVERWORLD.CODES.MOUNTAIN;

    const temperature = Noise.fbm2(x * 0.016, z * 0.016, cfg.seed + 6101, 3, 2, 0.5);
    const humidity = Noise.fbm2(x * 0.021, z * 0.021, cfg.seed + 6203, 3, 2, 0.5);

    if (temperature < 0.4) return OVERWORLD.CODES.SNOWY;
    if (temperature > 0.57 && humidity < 0.48) return OVERWORLD.CODES.DESERT;
    if (humidity > 0.55) return OVERWORLD.CODES.FOREST;
    return OVERWORLD.CODES.PLAINS;
  }

  /**
   * 旧版球面群系采样：公式保持与改造前完全一致，旧存档地形依赖它。
   * @param {string} dimension 维度键：overworld / nether / end
   * @param {number} nx 方向 x（单位向量）
   * @param {number} ny 方向 y（单位向量）
   * @param {number} nz 方向 z（单位向量）
   * @param {number} elevation 相对基准半径的起伏，约 -1~1
   * @param {object} cfg 世界配置（含 seed）
   * @returns {number} 群系编码
   */
  function legacySampleSphere(dimension, nx, ny, nz, elevation, cfg) {
    const seed = cfg.seed;
    const px = nx * 1.9;
    const py = ny * 1.9;
    const pz = nz * 1.9;

    if (dimension === 'nether') {
      const t = Noise.fbm3(px, py, pz, seed + 7101, 3, 2, 0.5);
      const h = Noise.fbm3(nx * 2.7, ny * 2.7, nz * 2.7, seed + 7203, 3, 2, 0.5);
      if (t < 0.41) return NETHER.CODES.SOUL_VALLEY;
      if (t > 0.6 && h < 0.47) return NETHER.CODES.BASALT;
      if (h > 0.57) return NETHER.CODES.CRIMSON;
      if (h < 0.43) return NETHER.CODES.WARPED;
      return NETHER.CODES.WASTES;
    }

    if (dimension === 'end') {
      if (elevation > 0.3) return END.CODES.HIGHLANDS;
      const h = Noise.fbm3(px * 1.15, py * 1.15, pz * 1.15, seed + 8101, 3, 2, 0.5);
      if (h > 0.57) return END.CODES.PURPUR;
      if (h < 0.43) return END.CODES.WASTES;
      return END.CODES.BARRENS;
    }

    // 主世界：高处优先判为山地，保证球面雪峰不会被森林覆盖
    if (elevation > 0.62) return OVERWORLD.CODES.MOUNTAIN;

    const temperature = Noise.fbm3(px * 0.9, py * 0.9, pz * 0.9, seed + 6101, 3, 2, 0.5);
    const humidity = Noise.fbm3(nx * 1.25, ny * 1.25, nz * 1.25, seed + 6203, 3, 2, 0.5);

    if (temperature < 0.4) return OVERWORLD.CODES.SNOWY;
    if (temperature > 0.57 && humidity < 0.48) return OVERWORLD.CODES.DESERT;
    if (humidity > 0.55) return OVERWORLD.CODES.FOREST;
    return OVERWORLD.CODES.PLAINS;
  }

  // ================================================================
  // 二、新版（v2）64 群系注册表
  // 字段说明：
  //   h        高度基准偏移（以 192³ 世界为基准的格数，运行时按世界尺寸缩放）
  //   relief   起伏倍率，越大越崎岖
  //   flat     是否压平（平原 / 海洋 / 沼泽）
  //   mesa     是否做台地量化（恶地）
  //   depth    相对海平面的固定下切深度（海洋 / 河流），保证真的有水
  //   top/fill 地表 / 地下 1~4 格方块候选（按坐标哈希加权挑选）
  //   under    水下地表方块候选
  //   tree     树木类型与密度
  //   plants   地表花草键与密度
  //   fog      该群系的雾色（0xRRGGBB）
  //   mobs     生物生成标签（下一阶段由 mobs.js 消费）
  //   frozen   水面是否结冰
  // ================================================================

  /**
   * 注册一个群系定义
   * @param {number} code 群系编码
   * @param {object} row 群系参数
   * @returns {object} 补全默认值后的定义
   */
  function make(code, row) {
    const def = {
      code: code,
      key: row.key,
      zh: row.zh,
      group: row.group,
      h: row.h || 0,
      relief: row.relief === undefined ? 1 : row.relief,
      flat: !!row.flat,
      mesa: !!row.mesa,
      depth: row.depth === undefined ? null : row.depth,
      top: row.top || ['草方块'],
      fill: row.fill || ['泥土'],
      under: row.under || ['沙子', '沙砾'],
      tree: row.tree || null,
      plants: row.plants || null,
      plantDensity: row.plantDensity === undefined ? 0.03 : row.plantDensity,
      fog: row.fog === undefined ? 0x2f7fd0 : row.fog,
      mobs: row.mobs || ['passive'],
      frozen: !!row.frozen,
      underground: !!row.underground
    };
    return def;
  }

  /** 主世界 54 个群系，顺序与 content_1_20_1.json 完全一致 */
  const OVERWORLD_ROWS = [
    { key: 'badlands', zh: '恶地', group: 'mesa', h: 4.5, relief: 0.9, mesa: true,
      top: ['红沙', '陶瓦', '橙色陶瓦', '红色陶瓦'], fill: ['陶瓦', '红沙'],
      plants: ['dead_bush'], plantDensity: 0.004, fog: 0xe0b684,
      mobs: ['rabbit', 'llama', 'hostile'] },
    { key: 'bamboo_jungle', zh: '竹林', group: 'jungle', h: 0.7, relief: 1.05,
      top: ['草方块', '泥巴'], fill: ['泥土'], tree: { kind: 'bamboo', density: 0.08 },
      plants: ['grass', 'fern'], plantDensity: 0.05, fog: 0xb9d6a8,
      mobs: ['panda', 'parrot', 'ocelot', 'hostile'] },
    { key: 'beach', zh: '沙滩', group: 'beach', h: 0.2, relief: 0.45, flat: true,
      top: ['沙子'], fill: ['沙子', '砂岩'], plants: ['sugar_cane'], plantDensity: 0.006,
      fog: 0xdce9f2, mobs: ['turtle', 'passive'] },
    { key: 'birch_forest', zh: '白桦森林', group: 'forest', h: 0.35,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'birch', density: 0.011 },
      plants: ['grass', 'fern'], plantDensity: 0.04, fog: 0xc8dcc4, mobs: ['passive', 'hostile'] },
    { key: 'cherry_grove', zh: '樱花树林', group: 'forest', h: 1.2, relief: 1.1,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'cherry', density: 0.018 },
      plants: ['grass', 'pink_petals'], plantDensity: 0.05, fog: 0xf3cfdd, mobs: ['passive', 'bee'] },
    { key: 'cold_ocean', zh: '冷水海洋', group: 'ocean', relief: 0.45, flat: true, depth: 5.5,
      top: ['沙砾', '沙子'], under: ['沙砾'], fog: 0xa9c6dd, mobs: ['dolphin', 'squid'] },
    { key: 'dark_forest', zh: '黑森林', group: 'forest', h: 0.3,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'dark_oak', density: 0.014 },
      plants: ['grass', 'brown_mushroom', 'red_mushroom'], plantDensity: 0.035,
      fog: 0x9fb397, mobs: ['passive', 'hostile'] },
    { key: 'deep_cold_ocean', zh: '深冷水海洋', group: 'ocean', relief: 0.4, flat: true, depth: 11,
      top: ['沙砾', '沙子'], under: ['沙砾'], fog: 0x8fb0c9, mobs: ['squid', 'guardian'] },
    { key: 'deep_dark', zh: '深暗之域', group: 'underground', underground: true,
      top: ['幽匿块'], fill: ['深板岩'], fog: 0x0d2a31, mobs: ['sculk'] },
    { key: 'deep_frozen_ocean', zh: '深冰冻海洋', group: 'ocean', relief: 0.4, flat: true, depth: 11,
      top: ['沙砾', '浮冰'], under: ['沙砾'], frozen: true, fog: 0xbcd6e8, mobs: ['squid'] },
    { key: 'deep_lukewarm_ocean', zh: '深温水海洋', group: 'ocean', relief: 0.45, flat: true, depth: 10,
      top: ['沙子', '泥巴'], under: ['沙子'], fog: 0x9fc7cc, mobs: ['squid', 'dolphin'] },
    { key: 'deep_ocean', zh: '深海', group: 'ocean', relief: 0.4, flat: true, depth: 11,
      top: ['沙砾'], under: ['沙砾'], fog: 0x8fb4cf, mobs: ['squid', 'guardian'] },
    { key: 'desert', zh: '沙漠', group: 'desert', h: 0.6, relief: 0.85,
      top: ['沙子', '砂岩'], fill: ['砂岩'], tree: { kind: 'cactus', density: 0.004 },
      plants: ['dead_bush'], plantDensity: 0.006, fog: 0xeed9a8,
      mobs: ['rabbit', 'hostile', 'husk'] },
    { key: 'dripstone_caves', zh: '滴水石洞穴', group: 'underground', underground: true,
      top: ['滴水石块'], fill: ['石头'], fog: 0x8a6b52, mobs: ['hostile'] },
    { key: 'eroded_badlands', zh: '风蚀恶地', group: 'mesa', h: 5.5, relief: 0.7, mesa: true,
      top: ['红沙', '陶瓦', '橙色陶瓦', '白色陶瓦'], fill: ['陶瓦', '红砂岩'],
      plants: ['dead_bush'], plantDensity: 0.004, fog: 0xe3b07c, mobs: ['rabbit', 'hostile'] },
    { key: 'flower_forest', zh: '繁花森林', group: 'forest', h: 0.3,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'oak', density: 0.007 },
      plants: ['grass', 'grass', 'poppy', 'dandelion', 'cornflower', 'allium', 'azure_bluet', 'oxeye_daisy', 'lily_of_the_valley'],
      plantDensity: 0.06, fog: 0xd9e4c0, mobs: ['passive', 'bee', 'rabbit'] },
    { key: 'forest', zh: '森林', group: 'forest', h: 0.35,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'oak', density: 0.013 },
      plants: ['grass', 'fern', 'poppy', 'dandelion'], plantDensity: 0.05,
      fog: 0xbcd6c8, mobs: ['passive', 'wolf', 'hostile'] },
    { key: 'frozen_ocean', zh: '冰冻海洋', group: 'ocean', relief: 0.45, flat: true, depth: 5.5,
      top: ['沙砾'], under: ['沙砾'], frozen: true, fog: 0xc3d8e8, mobs: ['squid'] },
    { key: 'frozen_peaks', zh: '冰封山峰', group: 'mountain', h: 8, relief: 1.25,
      top: ['雪块', '细雪块', '浮冰'], fill: ['石头', '雪块'], frozen: true, fog: 0xe6f2fb,
      mobs: ['goat', 'hostile'] },
    { key: 'frozen_river', zh: '冰冻河流', group: 'river', relief: 0.3, flat: true, depth: 1.6,
      top: ['冰', '沙子'], fill: ['沙子'], frozen: true, fog: 0xd6e7f4, mobs: ['squid'] },
    { key: 'grove', zh: '积雪山麓树林', group: 'mountain', h: 4, relief: 1.1,
      top: ['雪块', '草方块'], fill: ['泥土'], tree: { kind: 'spruce', density: 0.009 }, frozen: true,
      plants: ['fern'], plantDensity: 0.02, fog: 0xd7e5e3, mobs: ['wolf', 'rabbit', 'goat'] },
    { key: 'ice_spikes', zh: '冰刺平原', group: 'ice', h: 1.4, relief: 1.2,
      top: ['雪块', '浮冰'], fill: ['雪块', '泥土'], frozen: true, fog: 0xe8f4fd, mobs: ['polar_bear'] },
    { key: 'jagged_peaks', zh: '尖峭山峰', group: 'mountain', h: 10, relief: 1.3,
      top: ['雪块', '石头', '方解石'], fill: ['石头'], fog: 0xdde9f3,
      mobs: ['goat', 'hostile'] },
    { key: 'jungle', zh: '丛林', group: 'jungle', h: 1, relief: 1.1,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'jungle', density: 0.018 },
      plants: ['grass', 'fern', 'vine'], plantDensity: 0.05, fog: 0xa9cfa4,
      mobs: ['parrot', 'ocelot', 'panda', 'hostile'] },
    { key: 'lukewarm_ocean', zh: '温水海洋', group: 'ocean', relief: 0.45, flat: true, depth: 5,
      top: ['沙子'], under: ['沙子'], fog: 0xa9d3d2, mobs: ['dolphin', 'squid'] },
    { key: 'lush_caves', zh: '繁茂洞穴', group: 'underground', underground: true,
      top: ['苔藓块'], fill: ['石头'], fog: 0x4e7a45, mobs: ['glow_squid', 'axolotl'] },
    { key: 'mangrove_swamp', zh: '红树沼泽', group: 'swamp', h: 0.4, relief: 0.45, flat: true,
      top: ['泥巴', '草方块'], fill: ['泥巴'], tree: { kind: 'mangrove', density: 0.008 },
      plants: ['lily_pad', 'sugar_cane'], plantDensity: 0.05, fog: 0xa9b79a, mobs: ['frog', 'turtle'] },
    { key: 'meadow', zh: '草甸', group: 'mountain', h: 3.2, relief: 1.05,
      top: ['草方块', '雪块'], fill: ['泥土'], tree: { kind: 'oak', density: 0.002 },
      plants: ['dandelion', 'poppy', 'cornflower', 'azure_bluet', 'oxeye_daisy'],
      plantDensity: 0.06, fog: 0xd6e6d2, mobs: ['sheep', 'rabbit', 'bee'] },
    { key: 'mushroom_fields', zh: '蘑菇岛', group: 'mushroom', h: 2, relief: 0.9,
      top: ['菌丝体', '菌丝体', '菌丝体', '灰化土'], fill: ['泥土'], plants: ['brown_mushroom', 'red_mushroom'],
      plantDensity: 0.05, fog: 0xd8cfe6, mobs: ['mooshroom'] },
    { key: 'ocean', zh: '海洋', group: 'ocean', relief: 0.45, flat: true, depth: 5.5,
      top: ['沙砾', '沙子'], under: ['沙砾'], fog: 0xa8c8e8, mobs: ['squid', 'dolphin'] },
    { key: 'old_growth_birch_forest', zh: '原始白桦森林', group: 'forest', h: 0.4,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'birch', density: 0.014 },
      plants: ['grass', 'fern'], plantDensity: 0.045, fog: 0xc4dac0, mobs: ['passive', 'hostile'] },
    { key: 'old_growth_pine_taiga', zh: '原始松木针叶林', group: 'taiga', h: 0.6,
      top: ['草方块', '灰化土'], fill: ['泥土'], tree: { kind: 'spruce', density: 0.013 },
      plants: ['fern', 'grass'], plantDensity: 0.03, fog: 0xbfd5cf, mobs: ['wolf', 'fox'] },
    { key: 'old_growth_spruce_taiga', zh: '原始云杉针叶林', group: 'taiga', h: 0.7,
      top: ['草方块', '灰化土'], fill: ['泥土'], tree: { kind: 'spruce', density: 0.016 },
      plants: ['fern', 'brown_mushroom'], plantDensity: 0.03, fog: 0xb9d0cc, mobs: ['wolf', 'fox'] },
    { key: 'plains', zh: '平原', group: 'plains', h: 0, relief: 0.8,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'oak', density: 0.003 },
      plants: ['grass', 'dandelion', 'poppy', 'azure_bluet', 'oxeye_daisy'],
      plantDensity: 0.05, fog: 0xcfe7f7, mobs: ['passive', 'horse'] },
    { key: 'river', zh: '河流', group: 'river', relief: 0.3, flat: true, depth: 1.6,
      top: ['沙子', '草方块'], fill: ['沙子'], fog: 0xc4deee, mobs: ['squid', 'turtle'] },
    { key: 'savanna', zh: '热带草原', group: 'savanna', h: 0.8, relief: 0.9,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'acacia', density: 0.005 },
      plants: ['grass', 'dead_bush'], plantDensity: 0.05, fog: 0xe8d9a8,
      mobs: ['horse', 'llama', 'hostile'] },
    { key: 'savanna_plateau', zh: '热带高原', group: 'savanna', h: 3.6, relief: 1.15,
      top: ['草方块', '红沙'], fill: ['泥土', '陶瓦'], tree: { kind: 'acacia', density: 0.004 },
      plants: ['grass'], plantDensity: 0.06, fog: 0xe6d3a0, mobs: ['horse', 'llama'] },
    { key: 'snowy_beach', zh: '积雪沙滩', group: 'beach', h: 0.2, relief: 0.45, flat: true,
      top: ['雪块', '沙子'], fill: ['沙子'], frozen: true, fog: 0xe3eef8, mobs: ['polar_bear'] },
    { key: 'snowy_plains', zh: '积雪平原', group: 'snowy', h: 0, relief: 0.8,
      top: ['雪块'], fill: ['泥土'], tree: { kind: 'spruce', density: 0.002 },
      plants: ['fern'], plantDensity: 0.01, frozen: true, fog: 0xdfeefc, mobs: ['polar_bear', 'rabbit', 'hostile'] },
    { key: 'snowy_slopes', zh: '积雪坡地', group: 'mountain', h: 5, relief: 1.15,
      top: ['雪块', '细雪块'], fill: ['雪块', '石头'], tree: { kind: 'spruce', density: 0.004 },
      plants: ['fern'], plantDensity: 0.008, frozen: true, fog: 0xdceaf6, mobs: ['goat', 'rabbit'] },
    { key: 'snowy_taiga', zh: '积雪针叶林', group: 'taiga', h: 0.5, relief: 0.95,
      top: ['雪块', '草方块'], fill: ['泥土'], tree: { kind: 'spruce', density: 0.013 },
      plants: ['fern'], plantDensity: 0.02, frozen: true, fog: 0xd3e5ec, mobs: ['wolf', 'fox'] },
    { key: 'sparse_jungle', zh: '稀疏丛林', group: 'jungle', h: 0.5, relief: 1,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'jungle', density: 0.006 },
      plants: ['grass', 'fern'], plantDensity: 0.06, fog: 0xbbd6ad, mobs: ['parrot', 'ocelot'] },
    { key: 'stony_peaks', zh: '石峰', group: 'mountain', h: 8, relief: 1.2,
      top: ['石头', '安山岩', '方解石', '雪块'], fill: ['石头'], fog: 0xd7dee3,
      mobs: ['goat', 'hostile'] },
    { key: 'stony_shore', zh: '石质海岸', group: 'beach', h: 0.25, relief: 0.8, flat: true,
      top: ['石头', '安山岩', '沙砾'], fill: ['石头'], fog: 0xbfd3dd, mobs: ['turtle'] },
    { key: 'sunflower_plains', zh: '向日葵平原', group: 'plains', h: 0, relief: 0.8,
      top: ['草方块'], fill: ['泥土'], tree: { kind: 'oak', density: 0.002 },
      plants: ['sunflower', 'grass', 'dandelion'], plantDensity: 0.05, fog: 0xd8e8bf,
      mobs: ['passive', 'bee'] },
    { key: 'swamp', zh: '沼泽', group: 'swamp', h: 0.4, relief: 0.4, flat: true,
      top: ['草方块', '泥巴'], fill: ['泥土', '泥巴'], tree: { kind: 'oak', density: 0.004 },
      plants: ['lily_pad', 'sugar_cane', 'brown_mushroom'], plantDensity: 0.05,
      fog: 0xa8b79b, mobs: ['frog', 'slime', 'hostile'] },
    { key: 'taiga', zh: '针叶林', group: 'taiga', h: 0.55, relief: 0.95,
      top: ['草方块', '灰化土'], fill: ['泥土'], tree: { kind: 'spruce', density: 0.012 },
      plants: ['fern', 'grass'], plantDensity: 0.03, fog: 0xc2d8d4, mobs: ['wolf', 'fox'] },
    { key: 'the_void', zh: '虚空', group: 'none', underground: true,
      top: ['石头'], fill: ['石头'], fog: 0x05070c, mobs: [] },
    { key: 'warm_ocean', zh: '温暖海洋', group: 'ocean', relief: 0.45, flat: true, depth: 5,
      top: ['沙子'], under: ['沙子'], fog: 0xa9dcd0, mobs: ['dolphin', 'turtle'] },
    { key: 'windswept_forest', zh: '风蚀森林', group: 'extreme_hills', h: 2.6, relief: 1.15,
      top: ['草方块', '石头'], fill: ['泥土', '石头'], tree: { kind: 'oak', density: 0.009 },
      plants: ['grass'], plantDensity: 0.04, fog: 0xc7d9d3, mobs: ['passive', 'hostile'] },
    { key: 'windswept_gravelly_hills', zh: '风蚀砾石山丘', group: 'extreme_hills', h: 4, relief: 1.2,
      top: ['沙砾', '石头'], fill: ['沙砾', '石头'], fog: 0xcfd6d2, mobs: ['goat', 'hostile'] },
    { key: 'windswept_hills', zh: '风蚀山丘', group: 'extreme_hills', h: 3.5, relief: 1.2,
      top: ['草方块', '石头'], fill: ['泥土', '石头'], tree: { kind: 'oak', density: 0.003 },
      plants: ['grass'], plantDensity: 0.03, fog: 0xcddbdc, mobs: ['passive', 'goat'] },
    { key: 'windswept_savanna', zh: '风蚀热带高原', group: 'savanna', h: 3, relief: 1.15,
      top: ['草方块', '红沙'], fill: ['泥土'], tree: { kind: 'acacia', density: 0.005 },
      plants: ['grass', 'dead_bush'], plantDensity: 0.06, fog: 0xdfd2a2, mobs: ['horse', 'llama'] },
    { key: 'wooded_badlands', zh: '覆木恶地', group: 'mesa', h: 4.5, relief: 0.8, mesa: true,
      top: ['红沙', '陶瓦', '橙色陶瓦'], fill: ['陶瓦'], tree: { kind: 'oak', density: 0.006 },
      plants: ['dead_bush'], plantDensity: 0.006, fog: 0xdfb489, mobs: ['rabbit', 'hostile'] }
  ];

  /** 下界 5 个群系，顺序与清单一致 */
  const NETHER_ROWS = [
    { key: 'basalt_deltas', zh: '玄武岩三角洲', group: 'basalt', h: 2.2, relief: 1.25,
      top: ['玄武岩', '黑石', '平滑玄武岩'], fill: ['玄武岩'], fog: 0x5a5a66,
      mobs: ['magma_cube', 'ghast', 'strider', 'hostile'] },
    { key: 'crimson_forest', zh: '绯红森林', group: 'crimson', h: 0.4, relief: 1,
      top: ['绯红菌岩'], fill: ['下界岩'], tree: { kind: 'crimson', density: 0.012 },
      plants: ['crimson_fungus', 'crimson_roots'], plantDensity: 0.05, fog: 0x7a2a35,
      mobs: ['hoglin', 'piglin', 'hostile'] },
    { key: 'nether_wastes', zh: '下界荒地', group: 'wastes', h: 0, relief: 1,
      top: ['下界岩'], fill: ['下界岩'], plants: ['nether_sprouts'], plantDensity: 0.02,
      fog: 0x4a180f, mobs: ['piglin', 'ghast', 'magma_cube', 'hostile'] },
    { key: 'soul_sand_valley', zh: '灵魂沙峡谷', group: 'soul', h: -2, relief: 0.8,
      top: ['灵魂沙', '灵魂土'], fill: ['灵魂沙'], fog: 0x3f4a55,
      mobs: ['skeleton', 'ghast', 'strider'] },
    { key: 'warped_forest', zh: '诡异森林', group: 'warped', h: 0.35, relief: 1,
      top: ['诡异菌岩'], fill: ['下界岩'], tree: { kind: 'warped', density: 0.012 },
      plants: ['warped_fungus', 'warped_roots'], plantDensity: 0.05, fog: 0x1f4f4a,
      mobs: ['enderman', 'strider'] }
  ];

  /** 末地 5 个群系，顺序与清单一致 */
  const END_ROWS = [
    { key: 'end_barrens', zh: '末地荒漠', group: 'barrens', h: -1.5, relief: 1,
      top: ['末地石'], fill: ['末地石'], fog: 0x1a1024, mobs: ['enderman', 'endermite'] },
    { key: 'end_highlands', zh: '末地高地', group: 'highlands', h: 4, relief: 1.15,
      top: ['末地石', '末地石砖', '紫珀块'], fill: ['末地石'],
      tree: { kind: 'chorus', density: 0.006 }, fog: 0x241a33, mobs: ['enderman', 'shulker'] },
    { key: 'end_midlands', zh: '末地内陆', group: 'midlands', h: 0, relief: 1,
      top: ['末地石', '紫珀块'], fill: ['末地石'], fog: 0x201628, mobs: ['enderman'] },
    { key: 'small_end_islands', zh: '小型末地岛', group: 'islands', h: -6, relief: 1.6,
      top: ['末地石', '紫水晶块', '方解石'], fill: ['末地石'], fog: 0x1c1329,
      mobs: ['enderman', 'endermite'] },
    { key: 'the_end', zh: '末地中心岛', group: 'center', h: 1.2, relief: 0.6, flat: true,
      top: ['末地石砖', '紫珀块', '末地石'], fill: ['末地石'],
      tree: { kind: 'chorus', density: 0.01 }, fog: 0x2a1c38, mobs: ['enderman'] }
  ];

  /**
   * 把一张行表转成群系定义数组，并建立键名索引
   * @param {string} dimension 维度键
   * @param {object[]} rows 行表
   * @returns {{list: object[], map: object}} 定义列表与索引
   */
  function buildTable(dimension, rows) {
    const list = rows.map(function (row, index) {
      const def = make(index, row);
      def.dimension = dimension;
      return def;
    });
    const map = {};
    list.forEach(function (def) { map[def.key] = def; });
    return { list: list, map: map };
  }

  const MODERN = {
    overworld: buildTable('overworld', OVERWORLD_ROWS),
    nether: buildTable('nether', NETHER_ROWS),
    end: buildTable('end', END_ROWS)
  };

  /** 新版群系名称表（供 HUD / 统计使用） */
  const MODERN_NAMES = {
    overworld: MODERN.overworld.list.map(function (d) { return d.zh; }),
    nether: MODERN.nether.list.map(function (d) { return d.zh; }),
    end: MODERN.end.list.map(function (d) { return d.zh; })
  };

  // ================================================================
  // 三、新版分群系逻辑
  // ================================================================

  /**
   * 主世界分群系：温度 / 湿度 / 异常度 / 河流 / 山脊共同决定
   * 海洋与河流按「基准高度低于/接近海平面」判定，沙滩按贴近海平面判定，
   * 雪线由高度决定，因此不会出现随机撒点式的水面或沙滩。
   * @param {number} temp 温度 0~1
   * @param {number} humid 湿度 0~1
   * @param {number} weird 异常度 0~1（稀有群系）
   * @param {number} river 河流噪声 0~1
   * @param {number} elevation 基准相对高度
   * @param {number} ridge 山脊噪声 0~1
   * @returns {object} 群系定义
   */
  function pickOverworld(temp, humid, weird, river, elevation, ridge) {
    const O = MODERN.overworld.map;

    // 1. 海洋：基准高度低于海平面；再深一档为深海
    if (elevation < -0.1) {
      const deep = elevation < -0.26;
      if (temp < 0.4) return deep ? O.deep_frozen_ocean : O.frozen_ocean;
      if (temp < 0.47) return deep ? O.deep_cold_ocean : O.cold_ocean;
      if (temp < 0.55) return deep ? O.deep_ocean : O.ocean;
      if (temp < 0.63) return deep ? O.deep_lukewarm_ocean : O.lukewarm_ocean;
      return O.warm_ocean;
    }

    // 2. 沙滩：贴着海平面的窄带，寒冷地区为积雪沙滩，多岩石处为石质海岸
    if (elevation < -0.075) {
      if (temp < 0.4) return O.snowy_beach;
      if (weird > 0.64 && ridge > 0.56) return O.stony_shore;
      return O.beach;
    }

    // 3. 河流：低频噪声的窄带，且只出现在低海拔陆地上
    if (elevation < 0.25 && Math.abs(river - 0.5) < 0.02) {
      return temp < 0.4 ? O.frozen_river : O.river;
    }

    // 4. 山地：高度 + 山脊叠加。峰值带与山丘带各占约 5% / 8%，雪线以上终年积雪
    const mont = elevation + (ridge - 0.5) * 0.7;
    if (mont > 0.42) {
      if (temp < 0.4) return O.frozen_peaks;
      if (temp < 0.55) return O.jagged_peaks;
      return O.stony_peaks;
    }
    if (mont > 0.29) {
      if (temp < 0.4) return O.snowy_slopes;
      if (humid < 0.42) return weird > 0.55 ? O.windswept_gravelly_hills : O.windswept_hills;
      if (temp < 0.47) return O.grove;
      if (humid > 0.53) return O.meadow;
      return O.windswept_hills;
    }

    // 5. 稀有蘑菇岛
    if (weird > 0.66 && humid > 0.52 && elevation > 0.02) return O.mushroom_fields;

    // 6. 低地按温湿度分带；每条带内用异常度在 2~4 个群系之间分流，
    //    让 29 个低地群系各自拥有可辨识的成片区域，而不是只在极端值里偶尔出现。
    if (temp < 0.4) {
      // 寒冷带
      if (humid < 0.4) return weird > 0.62 ? O.ice_spikes : O.snowy_plains;
      if (humid < 0.53) return weird > 0.52 ? O.snowy_taiga : O.snowy_plains;
      return weird > 0.52 ? O.taiga : O.snowy_taiga;
    }
    if (temp < 0.47) {
      // 冷带
      if (humid < 0.4) return weird > 0.52 ? O.old_growth_pine_taiga : O.snowy_taiga;
      if (humid < 0.53) return weird > 0.52 ? O.old_growth_spruce_taiga : O.taiga;
      return weird > 0.52 ? O.grove : O.old_growth_pine_taiga;
    }
    if (temp < 0.55) {
      // 温和带
      if (humid < 0.4) return weird > 0.6 ? O.sunflower_plains : O.plains;
      if (humid < 0.53) return weird < 0.45 ? O.birch_forest : (weird < 0.6 ? O.forest : O.windswept_forest);
      return weird < 0.42 ? O.cherry_grove
        : (weird < 0.52 ? O.flower_forest : (weird < 0.62 ? O.dark_forest : O.swamp));
    }
    if (temp < 0.63) {
      // 温暖带
      if (humid < 0.4) return weird < 0.45 ? O.savanna : (weird < 0.6 ? O.savanna_plateau : O.windswept_savanna);
      if (humid < 0.53) return weird < 0.45 ? O.plains
        : (weird < 0.55 ? O.forest : (weird < 0.65 ? O.meadow : O.birch_forest));
      if (elevation < -0.03) return O.mangrove_swamp;
      return weird < 0.45 ? O.old_growth_birch_forest
        : (weird < 0.53 ? O.jungle : (weird < 0.63 ? O.bamboo_jungle : O.sparse_jungle));
    }
    // 7. 炎热带
    if (humid < 0.4) {
      return weird < 0.45 ? O.desert
        : (weird < 0.53 ? O.badlands : (weird < 0.63 ? O.eroded_badlands : O.wooded_badlands));
    }
    if (humid < 0.53) return weird < 0.5 ? O.savanna : (weird < 0.63 ? O.savanna_plateau : O.windswept_savanna);
    return weird < 0.5 ? O.jungle : (weird < 0.63 ? O.bamboo_jungle : O.sparse_jungle);
  }

  /**
   * 下界分群系
   * @param {number} temp 温度 0~1
   * @param {number} humid 湿度 0~1
   * @returns {object} 群系定义
   */
  function pickNether(temp, humid) {
    const N = MODERN.nether.map;
    if (temp < 0.32) return N.soul_sand_valley;
    if (temp > 0.68 && humid < 0.42) return N.basalt_deltas;
    if (humid > 0.62) return N.crimson_forest;
    if (humid < 0.38) return N.warped_forest;
    return N.nether_wastes;
  }

  /**
   * 末地分群系
   * @param {number} elevation 相对高度
   * @param {number} weird 异常度 0~1
   * @returns {object} 群系定义
   */
  function pickEnd(elevation, weird) {
    const E = MODERN.end.map;
    if (elevation > 0.3) return E.end_highlands;
    if (elevation < -0.2 && weird > 0.7) return E.small_end_islands;
    if (weird > 0.82) return E.small_end_islands;
    if (elevation > 0.06) return E.end_midlands;
    if (weird < 0.3) return E.the_end;
    return E.end_barrens;
  }

  /**
   * 新版群系分类：一次算完该方向的气候噪声并返回群系定义与山脊值。
   * 结果写入可复用的 out 对象，避免在区块生成内层循环反复分配内存。
   * @param {string} dimension 维度键
   * @param {number} nx 方向 x
   * @param {number} ny 方向 y
   * @param {number} nz 方向 z
   * @param {number} elevation 基准相对高度（可为负）
   * @param {object} cfg 世界配置（含 seed）
   * @param {object} [out] 复用的输出对象
   * @returns {object} {code, def, ridge}
   */
  function classify(dimension, nx, ny, nz, elevation, cfg, out) {
    out = out || {};
    const seed = cfg.seed;

    if (dimension === 'nether') {
      const temp = Noise.fbm3(nx * 3.2, ny * 3.2, nz * 3.2, seed + 7101, 3, 2, 0.5);
      const humid = Noise.fbm3(nx * 3.6, ny * 3.6, nz * 3.6, seed + 7203, 3, 2, 0.5);
      const def = pickNether(temp, humid);
      out.code = def.code;
      out.def = def;
      out.ridge = 0.5;
      return out;
    }

    if (dimension === 'end') {
      const weird = Noise.fbm3(nx * 3.0, ny * 3.0, nz * 3.0, seed + 8101, 3, 2, 0.5);
      const def = pickEnd(elevation, weird);
      out.code = def.code;
      out.def = def;
      out.ridge = 0.5;
      return out;
    }

    const temp = Noise.fbm3(nx * 2.6, ny * 2.6, nz * 2.6, seed + 6101, 2, 2, 0.5);
    const humid = Noise.fbm3(nx * 2.9, ny * 2.9, nz * 2.9, seed + 6203, 2, 2, 0.5);
    const weird = Noise.fbm3(nx * 2.2, ny * 2.2, nz * 2.2, seed + 6301, 2, 2, 0.5);
    const river = Noise.fbm3(nx * 3.0, ny * 3.0, nz * 3.0, seed + 6401, 2, 2, 0.5);
    const ridge = Noise.fbm3(nx * 2.4, ny * 2.4, nz * 2.4, seed + 3301, 2, 2, 0.5);
    const def = pickOverworld(temp, humid, weird, river, elevation, ridge);
    // 出生点位于球体顶部（+Y 方向），该区域若是海洋会让村庄平台孤悬水面，
    // 因此把顶部一小片方向强制归为陆地群系；其余区域完全由气候决定。
    let chosen = def;
    if (ny > 0.9 && (def.group === 'ocean' || def.group === 'river' || def.group === 'beach')) {
      chosen = MODERN.overworld.map.plains;
    }
    out.code = chosen.code;
    out.def = chosen;
    out.ridge = ridge;
    return out;
  }

  // ================================================================
  // 四、对外接口
  // ================================================================

  /**
   * 球面群系采样：按存档记录的世界生成版本自动选择旧版或新版
   * @param {string} dimension 维度键
   * @param {number} nx 方向 x
   * @param {number} ny 方向 y
   * @param {number} nz 方向 z
   * @param {number} elevation 相对基准半径的起伏
   * @param {object} cfg 世界配置（含 seed、genVersion）
   * @returns {number} 群系编码
   */
  function sampleSphere(dimension, nx, ny, nz, elevation, cfg) {
    if ((cfg.genVersion || 1) < 2) {
      return legacySampleSphere(dimension, nx, ny, nz, elevation, cfg);
    }
    return classify(dimension, nx, ny, nz, elevation, cfg).code;
  }

  /**
   * 取某个世界生成版本下的群系展示信息
   * @param {string} dimension 维度键
   * @param {number} code 群系编码
   * @param {number} [genVersion] 世界生成版本，缺省为新版
   * @returns {{code:number,name:string,key:string}} 展示信息
   */
  function info(dimension, code, genVersion) {
    if ((genVersion || 2) < 2) {
      const table = TABLES[dimension] || OVERWORLD;
      return {
        code: code,
        name: table.NAMES[code] || table.NAMES[0],
        key: table.KEYS[code] || table.KEYS[0]
      };
    }
    const table = MODERN[dimension] || MODERN.overworld;
    const def = table.list[code] || table.list[0];
    return { code: def.code, name: def.zh, key: def.key };
  }

  /**
   * 取某个世界生成版本下某维度的群系名称表
   * @param {string} dimension 维度键
   * @param {number} [genVersion] 世界生成版本
   * @returns {string[]} 名称表
   */
  function namesFor(dimension, genVersion) {
    if ((genVersion || 2) < 2) {
      return (TABLES[dimension] || OVERWORLD).NAMES.slice();
    }
    return (MODERN_NAMES[dimension] || MODERN_NAMES.overworld).slice();
  }

  /**
   * 取某个世界生成版本下某维度的群系数量（用于统计数组长度）
   * @param {string} dimension 维度键
   * @param {number} [genVersion] 世界生成版本
   * @returns {number} 群系数量
   */
  function countFor(dimension, genVersion) {
    if ((genVersion || 1) < 2) {
      return (TABLES[dimension] || OVERWORLD).NAMES.length;
    }
    return (MODERN[dimension] || MODERN.overworld).list.length;
  }

  /**
   * 取新版群系定义
   * @param {string} dimension 维度键
   * @param {number} code 群系编码
   * @returns {object} 群系定义
   */
  function get(dimension, code) {
    const table = MODERN[dimension] || MODERN.overworld;
    return table.list[code] || table.list[0];
  }

  /**
   * 按键名取新版群系定义
   * @param {string} dimension 维度键
   * @param {string} key 群系键名
   * @returns {object|null} 群系定义
   */
  function getByKey(dimension, key) {
    const table = MODERN[dimension] || MODERN.overworld;
    return table.map[key] || null;
  }

  /**
   * 该群系决定生物生成时使用的标签（下一阶段交给 mobs.js 消费）
   * @param {string} dimension 维度键
   * @param {number} code 群系编码
   * @returns {string[]} 生物标签
   */
  function mobTags(dimension, code) {
    return get(dimension, code).mobs.slice();
  }

  /**
   * 判断某群系水面是否结冰
   * @param {string} dimension 维度键
   * @param {number} code 群系编码
   * @returns {boolean} 是否结冰
   */
  function isFrozen(dimension, code) {
    return !!get(dimension, code).frozen;
  }

  /** 新版全部群系（按维度） */
  function all(dimension) {
    return (MODERN[dimension] || MODERN.overworld).list.slice();
  }

  Voxel.Biomes = {
    // 旧版表与编码（保留给兼容代码）
    OVERWORLD: OVERWORLD,
    NETHER: NETHER,
    END: END,
    TABLES: TABLES,
    CODES: OVERWORLD.CODES,
    NAMES: OVERWORLD.NAMES,
    KEYS: OVERWORLD.KEYS,
    // 旧版采样
    sample: sample,
    legacySampleSphere: legacySampleSphere,
    // 新版 64 群系
    MODERN: MODERN,
    modernNames: MODERN_NAMES,
    classify: classify,
    sampleSphere: sampleSphere,
    info: info,
    namesFor: namesFor,
    countFor: countFor,
    get: get,
    getByKey: getByKey,
    mobTags: mobTags,
    isFrozen: isFrozen,
    all: all,
    /** 新版群系总数（64） */
    TOTAL: OVERWORLD_ROWS.length + NETHER_ROWS.length + END_ROWS.length
  };
})(window.Voxel = window.Voxel || {});


