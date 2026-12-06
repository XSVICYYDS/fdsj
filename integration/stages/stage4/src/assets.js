/**
 * assets.js
 * 外部素材接入：把资源包里原创的 16×16 像素方块贴图写进程序化图集，
 * 加载完成后刷新方块物品图标。
 * 只替换图集瓦片像素，方块 ID、物品注册表键与存档格式都不变；
 * 素材加载失败时静默回退到原有程序化贴图，不影响游戏启动。
 */
(function (Voxel) {
  'use strict';

  const Blocks = Voxel.Blocks;
  if (!Blocks || typeof Blocks.applyTileTextures !== 'function') return;

  /** 素材根目录（相对入口页面） */
  const ROOT = 'assets/';

  /**
   * 是否通过 file:// 直接打开页面。
   * 此时浏览器把本地图片视为跨源资源，画进图集画布后会「污染」画布，
   * WebGL 无法上传被污染的贴图（Tainted canvases may not be loaded），
   * 结果是整个地形采样成纯黑。直接跳过素材接入，保留程序化贴图即可正常渲染。
   */
  const IS_LOCAL_FILE = typeof location !== 'undefined' && location.protocol === 'file:';

  /** 贴图文件名 → 需要覆盖的图集瓦片键（Blocks.T 中的稳定键名） */
  const TILE_MAP = {
    grass_top: ['GRASS_TOP'],
    grass_side: ['GRASS_SIDE'],
    dirt: ['GRASS_BOTTOM', 'DIRT'],
    stone: ['STONE'],
    log_side: ['WOOD_SIDE'],
    log_top: ['WOOD_TOP'],
    leaves: ['LEAVES'],
    sand: ['SAND'],
    snow: ['SNOW'],
    planks: ['PLANK'],
    brick: ['BRICK'],
    coal_ore: ['COAL_ORE'],
    iron_ore: ['IRON_ORE'],
    gold_ore: ['GOLD_ORE'],
    water: ['WATER'],
    glass: ['GLASS'],
    bedrock: ['BEDROCK']
  };

  /**
   * 加载单张图片；失败时返回 null，由调用方回退到程序化贴图
   * @param {string} src 图片相对路径
   * @returns {Promise<HTMLImageElement|null>} 图片或 null
   */
  function loadImage(src) {
    return new Promise(function (resolve) {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  /**
   * 把块贴图实际写入图集的对应瓦片，并刷新方块物品图标
   * @returns {Promise<number>} 成功覆盖的瓦片数量
   */
  function applyBlockTextures() {
    // 本地文件直开时不能把图片画进图集，否则画布被污染导致地形全黑
    if (IS_LOCAL_FILE) {
      return Promise.resolve(0);
    }
    const names = Object.keys(TILE_MAP);
    return Promise.all(names.map(function (name) {
      return loadImage(ROOT + 'blocks/' + name + '.png').then(function (img) {
        return { name: name, img: img };
      });
    })).then(function (loaded) {
      const tiles = {};
      let loadedCount = 0;
      loaded.forEach(function (item) {
        if (!item.img) return;
        loadedCount++;
        TILE_MAP[item.name].forEach(function (key) {
          const tile = Blocks.TILES[key];
          if (Number.isInteger(tile)) tiles[tile] = item.img;
        });
      });
      const applied = Blocks.applyTileTextures(tiles);
      // 贴图变化后重建方块物品图标；物品库此时已注册完成
      if (Voxel.ItemRegistry && typeof Voxel.ItemRegistry.refreshBlockIcons === 'function') {
        Voxel.ItemRegistry.refreshBlockIcons();
      }
      if (Voxel.Assets) {
        Voxel.Assets.loadedFiles = loadedCount;
        Voxel.Assets.appliedTiles = applied;
      }
      return applied;
    });
  }

  Voxel.Assets = {
    ROOT: ROOT,
    TILE_MAP: TILE_MAP,
    loadImage: loadImage,
    applyBlockTextures: applyBlockTextures,
    loadedFiles: 0,
    appliedTiles: 0
  };

  // 图片很小（单张 < 1KB），在后台解码后立即替换，不阻塞世界生成
  applyBlockTextures().catch(function () {
    // 任何异常都只记录，不阻断游戏
    if (window.console) console.warn('[assets] 方块贴图接入失败，使用程序化贴图');
  });
})(window.Voxel = window.Voxel || {});
