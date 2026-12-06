/**
 * itemregistry.js
 * 通用物品注册表：把 1001 种可放置方块与工具、武器、盔甲、食物、材料、杂项统一成物品条目。
 * 说明：content_1_20_1.json 只提供 9 组共 50 条分组描述，没有 1255 条逐项数据；
 * 本表以方块注册表为基底，按原版规则程序化展开工具/盔甲/食物/材料等条目，约 1255 条。
 * 图标按材质族程序化绘制，同类之间用形状、材质色与描边区分；方块直接复用现有方块贴图。
 */
(function (Voxel) {
  'use strict';

  const Blocks = Voxel.Blocks;

  /** 材质档位：颜色、挖掘速度、耐久与基础攻击力 */
  const TIERS = [
    { key: 'wooden', zh: '木', color: '#9a7248', edge: '#c9a86f', speed: 2, durability: 59, damage: 0 },
    { key: 'stone', zh: '石', color: '#8b8b8b', edge: '#bdbdbd', speed: 4, durability: 131, damage: 1 },
    { key: 'iron', zh: '铁', color: '#d3d7da', edge: '#f2f5f7', speed: 6, durability: 250, damage: 2 },
    { key: 'golden', zh: '金', color: '#e8c243', edge: '#ffe98a', speed: 12, durability: 32, damage: 0 },
    { key: 'diamond', zh: '钻石', color: '#4fd6c8', edge: '#a8fff3', speed: 8, durability: 1561, damage: 3 },
    { key: 'netherite', zh: '下界合金', color: '#5b4a45', edge: '#8d7770', speed: 9, durability: 2031, damage: 4 }
  ];

  /** 工具类型：形状、中文名与对应的方块 tool 字段 */
  const TOOL_KINDS = [
    { kind: 'pickaxe', zh: '镐', shape: 'pickaxe', blockTool: '镐', damage: [2, 3, 4, 2, 5, 6] },
    { kind: 'axe', zh: '斧', shape: 'axe', blockTool: '斧', damage: [7, 9, 9, 7, 9, 10] },
    { kind: 'shovel', zh: '锹', shape: 'shovel', blockTool: '锹', damage: [2, 3, 4, 2, 5, 6] },
    { kind: 'hoe', zh: '锄', shape: 'hoe', blockTool: '锄', damage: [1, 1, 1, 1, 1, 1] }
  ];

  /** 盔甲材质档位：与工具档位分开，包含皮革与锁链 */
  const ARMOR_TIERS = [
    { key: 'leather', zh: '皮革', color: '#a86a3a', edge: '#d0a06a', defense: [1, 3, 2, 1], durability: [55, 80, 75, 65] },
    { key: 'chainmail', zh: '锁链', color: '#8a8a9a', edge: '#c0c0d0', defense: [2, 5, 4, 1], durability: [165, 240, 225, 195] },
    { key: 'iron', zh: '铁', color: '#d3d7da', edge: '#f2f5f7', defense: [2, 6, 5, 2], durability: [165, 240, 225, 195] },
    { key: 'golden', zh: '金', color: '#e8c243', edge: '#ffe98a', defense: [2, 5, 3, 1], durability: [77, 112, 105, 91] },
    { key: 'diamond', zh: '钻石', color: '#4fd6c8', edge: '#a8fff3', defense: [3, 8, 6, 3], durability: [363, 528, 495, 429] },
    { key: 'netherite', zh: '下界合金', color: '#5b4a45', edge: '#8d7770', defense: [3, 8, 6, 3], durability: [407, 592, 555, 481] }
  ];

  /** 盔甲部位：装备槽、中文名、防御值与耐久 */
  const ARMOR_SLOTS = [
    { slot: 'head', zh: '头盔', shape: 'armor_helmet', defense: [1, 2, 2, 2, 3, 3], durability: [55, 165, 240, 80, 363, 481] },
    { slot: 'chest', zh: '胸甲', shape: 'armor_chest', defense: [3, 5, 6, 5, 8, 8], durability: [80, 240, 240, 112, 528, 592] },
    { slot: 'legs', zh: '护腿', shape: 'armor_legs', defense: [2, 4, 5, 3, 6, 6], durability: [75, 225, 225, 105, 495, 555] },
    { slot: 'feet', zh: '靴子', shape: 'armor_boots', defense: [1, 2, 2, 1, 3, 3], durability: [65, 195, 195, 91, 429, 481] }
  ];

  /** 基础物品列表：名称、分类、形状、颜色、堆叠、用途与可选属性 */
  const BASIC_ITEMS = [
    // ---- 武器 / 远程 ----
    { key: 'netherite_sword', name: '下界合金剑', category: '武器', shape: 'sword', color: '#5b4a45', edge: '#8d7770', maxStack: 1, kind: 'sword', damage: 8, cooldown: 0.55, durability: 2031 },
    { key: 'crossbow', name: '弩', category: '武器', shape: 'crossbow', color: '#8a6238', edge: '#d9c39a', maxStack: 1, damage: 6, cooldown: 1.1, durability: 465 },
    { key: 'trident', name: '三叉戟', category: '武器', shape: 'trident', color: '#4a8f96', edge: '#a8e0e2', maxStack: 1, damage: 9, cooldown: 1.1, durability: 250 },
    { key: 'shield', name: '盾牌', category: '武器', shape: 'shield', color: '#7a5a35', edge: '#c9a86f', maxStack: 1, defense: 2, durability: 336 },
    { key: 'arrow', name: '箭', category: '武器', shape: 'arrow', color: '#b58a4f', edge: '#efe9dc', maxStack: 64 },
    { key: 'spectral_arrow', name: '光灵箭', category: '武器', shape: 'arrow', color: '#e8c243', edge: '#fff4b0', maxStack: 64 },

    // ---- 工具 ----
    { key: 'shears', name: '剪刀', category: '工具', shape: 'shears', color: '#c9d0d4', edge: '#f2f5f7', maxStack: 1, durability: 238 },
    { key: 'flint_and_steel', name: '打火石', category: '工具', shape: 'generic', color: '#8b8b8b', edge: '#e8c243', maxStack: 1, durability: 64 },
    { key: 'fishing_rod', name: '钓鱼竿', category: '工具', shape: 'rod', color: '#9a7248', edge: '#efe9dc', maxStack: 1, durability: 64 },
    { key: 'spyglass', name: '望远镜', category: '工具', shape: 'rod', color: '#b08a4a', edge: '#6fd0e8', maxStack: 1, durability: 1 },
    { key: 'brush', name: '刷子', category: '工具', shape: 'generic', color: '#c9a86f', edge: '#efe9dc', maxStack: 1, durability: 64 },
    { key: 'lead', name: '拴绳', category: '工具', shape: 'string', color: '#c9a86f', edge: '#efe9dc', maxStack: 64 },
    { key: 'name_tag', name: '命名牌', category: '工具', shape: 'paper', color: '#e8e2cf', edge: '#9a7248', maxStack: 64 },
    { key: 'bucket', name: '空桶', category: '工具', shape: 'bucket', color: '#aab4b8', edge: '#e3ecef', maxStack: 1 },
    { key: 'water_bucket', name: '水桶', category: '工具', shape: 'bucket', color: '#3b7fd4', edge: '#9fd0ff', maxStack: 1 },
    { key: 'lava_bucket', name: '岩浆桶', category: '工具', shape: 'bucket', color: '#e0622a', edge: '#ffc46a', maxStack: 1 },
    { key: 'milk_bucket', name: '奶桶', category: '工具', shape: 'bucket', color: '#efe9dc', edge: '#ffffff', maxStack: 1 },
    { key: 'powder_snow_bucket', name: '细雪桶', category: '工具', shape: 'bucket', color: '#d9eef5', edge: '#ffffff', maxStack: 1 },
    { key: 'compass', name: '指南针', category: '工具', shape: 'disc', color: '#c9a86f', edge: '#e05a4a', maxStack: 1 },
    { key: 'clock', name: '时钟', category: '工具', shape: 'disc', color: '#c9a86f', edge: '#6fd0e8', maxStack: 1 },
    { key: 'recovery_compass', name: '追溯指针', category: '工具', shape: 'disc', color: '#4a5a6a', edge: '#7fe0ff', maxStack: 1 },
    { key: 'carrot_on_a_stick', name: '胡萝卜钓竿', category: '工具', shape: 'rod', color: '#e08a3a', edge: '#6fbf5a', maxStack: 1, durability: 25 },
    { key: 'warped_fungus_on_a_stick', name: '诡异菌钓竿', category: '工具', shape: 'rod', color: '#3fa8a0', edge: '#8fe0d8', maxStack: 1, durability: 25 },

    // ---- 食物 ----
    { key: 'bread', name: '面包', category: '食物', shape: 'food', color: '#c98b4a', edge: '#f0d09a', maxStack: 64, heal: 5 },
    { key: 'apple', name: '苹果', category: '食物', shape: 'food', color: '#c93a2e', edge: '#e8e2cf', maxStack: 64, heal: 4 },
    { key: 'golden_apple', name: '金苹果', category: '食物', shape: 'food', color: '#e8c243', edge: '#fff4b0', maxStack: 64, heal: 8 },
    { key: 'enchanted_golden_apple', name: '附魔金苹果', category: '食物', shape: 'food', color: '#f0d45a', edge: '#ffffff', maxStack: 64, heal: 12 },
    { key: 'cooked_beef', name: '熟牛肉', category: '食物', shape: 'meat', color: '#8a4a2b', edge: '#c98b4a', maxStack: 64, heal: 8 },
    { key: 'beef', name: '生牛肉', category: '食物', shape: 'meat', color: '#c95a4a', edge: '#f0a08a', maxStack: 64, heal: 3 },
    { key: 'cooked_porkchop', name: '熟猪排', category: '食物', shape: 'meat', color: '#a85a35', edge: '#e0a06a', maxStack: 64, heal: 8 },
    { key: 'porkchop', name: '生猪排', category: '食物', shape: 'meat', color: '#d06a5a', edge: '#f0b09a', maxStack: 64, heal: 3 },
    { key: 'cooked_chicken', name: '熟鸡肉', category: '食物', shape: 'meat', color: '#c98b4a', edge: '#f0d09a', maxStack: 64, heal: 6 },
    { key: 'chicken', name: '生鸡肉', category: '食物', shape: 'meat', color: '#e0a08a', edge: '#f5d0c0', maxStack: 64, heal: 2 },
    { key: 'cooked_mutton', name: '熟羊肉', category: '食物', shape: 'meat', color: '#a85a35', edge: '#e0a06a', maxStack: 64, heal: 6 },
    { key: 'mutton', name: '生羊肉', category: '食物', shape: 'meat', color: '#d06a5a', edge: '#f0b09a', maxStack: 64, heal: 2 },
    { key: 'cooked_rabbit', name: '熟兔肉', category: '食物', shape: 'meat', color: '#c98b4a', edge: '#f0d09a', maxStack: 64, heal: 5 },
    { key: 'rabbit', name: '生兔肉', category: '食物', shape: 'meat', color: '#e0a08a', edge: '#f5d0c0', maxStack: 64, heal: 3 },
    { key: 'cooked_cod', name: '熟鳕鱼', category: '食物', shape: 'fish', color: '#c9a86f', edge: '#f0e0c0', maxStack: 64, heal: 5 },
    { key: 'cod', name: '生鳕鱼', category: '食物', shape: 'fish', color: '#8fb0c0', edge: '#d0e8f0', maxStack: 64, heal: 2 },
    { key: 'cooked_salmon', name: '熟鲑鱼', category: '食物', shape: 'fish', color: '#d06a4a', edge: '#f0a08a', maxStack: 64, heal: 6 },
    { key: 'salmon', name: '生鲑鱼', category: '食物', shape: 'fish', color: '#e08a7a', edge: '#f5c0b0', maxStack: 64, heal: 2 },
    { key: 'tropical_fish', name: '热带鱼', category: '食物', shape: 'fish', color: '#e8c243', edge: '#6fd0e8', maxStack: 64, heal: 1 },
    { key: 'carrot', name: '胡萝卜', category: '食物', shape: 'food', color: '#e08a3a', edge: '#6fbf5a', maxStack: 64, heal: 3 },
    { key: 'potato', name: '土豆', category: '食物', shape: 'food', color: '#c9a86f', edge: '#e8d0a0', maxStack: 64, heal: 1 },
    { key: 'baked_potato', name: '烤土豆', category: '食物', shape: 'food', color: '#c98b4a', edge: '#f0d09a', maxStack: 64, heal: 5 },
    { key: 'beetroot', name: '甜菜根', category: '食物', shape: 'food', color: '#a82e4a', edge: '#e06a8a', maxStack: 64, heal: 1 },
    { key: 'melon_slice', name: '西瓜片', category: '食物', shape: 'food', color: '#e05a4a', edge: '#6fbf5a', maxStack: 64, heal: 2 },
    { key: 'sweet_berries', name: '甜浆果', category: '食物', shape: 'food', color: '#c92e4a', edge: '#6fbf5a', maxStack: 64, heal: 2 },
    { key: 'chorus_fruit', name: '紫颂果', category: '食物', shape: 'food', color: '#8a4a9a', edge: '#d0a0e0', maxStack: 64, heal: 4 },
    { key: 'dried_kelp', name: '干海带', category: '食物', shape: 'food', color: '#4a6a3a', edge: '#8fb06a', maxStack: 64, heal: 1 },
    { key: 'mushroom_stew', name: '蘑菇煲', category: '食物', shape: 'bucket', color: '#a87a5a', edge: '#e0c0a0', maxStack: 1, heal: 6 },
    { key: 'rabbit_stew', name: '兔肉煲', category: '食物', shape: 'bucket', color: '#b07a4a', edge: '#e0b080', maxStack: 1, heal: 10 },
    { key: 'pumpkin_pie', name: '南瓜派', category: '食物', shape: 'food', color: '#d08a3a', edge: '#f0c080', maxStack: 64, heal: 8 },
    { key: 'honey_bottle', name: '蜂蜜瓶', category: '食物', shape: 'bottle', color: '#e8a83a', edge: '#ffe08a', maxStack: 16, heal: 6 },
    { key: 'rotten_flesh', name: '腐肉', category: '食物', shape: 'meat', color: '#6a5a3a', edge: '#9a8a5a', maxStack: 64, heal: 1 },
    { key: 'spider_eye', name: '蜘蛛眼', category: '食物', shape: 'food', color: '#7a2e3a', edge: '#c05a6a', maxStack: 64, heal: 0 },

    // ---- 材料与资源 ----
    { key: 'iron_ingot', name: '铁锭', category: '材料', shape: 'ingot', color: '#d3d7da', edge: '#f2f5f7', maxStack: 64 },
    { key: 'gold_ingot', name: '金锭', category: '材料', shape: 'ingot', color: '#e8c243', edge: '#ffe98a', maxStack: 64 },
    { key: 'copper_ingot', name: '铜锭', category: '材料', shape: 'ingot', color: '#c07a4a', edge: '#e8a87a', maxStack: 64 },
    { key: 'netherite_ingot', name: '下界合金锭', category: '材料', shape: 'ingot', color: '#5b4a45', edge: '#8d7770', maxStack: 64 },
    { key: 'netherite_scrap', name: '下界合金碎片', category: '材料', shape: 'ingot', color: '#6a4a3a', edge: '#a07a5a', maxStack: 64 },
    { key: 'diamond', name: '钻石', category: '材料', shape: 'gem', color: '#4fd6c8', edge: '#a8fff3', maxStack: 64 },
    { key: 'emerald', name: '绿宝石', category: '材料', shape: 'gem', color: '#2fbf5a', edge: '#8ff0a8', maxStack: 64 },
    { key: 'lapis_lazuli', name: '青金石', category: '材料', shape: 'gem', color: '#28549a', edge: '#6a9ae0', maxStack: 64 },
    { key: 'redstone', name: '红石粉', category: '材料', shape: 'dust', color: '#c92f36', edge: '#ff6a6a', maxStack: 64 },
    { key: 'coal', name: '煤炭', category: '材料', shape: 'gem', color: '#2a2a2a', edge: '#6a6a6a', maxStack: 64 },
    { key: 'charcoal', name: '木炭', category: '材料', shape: 'gem', color: '#3a2a1a', edge: '#7a5a3a', maxStack: 64 },
    { key: 'stick', name: '木棍', category: '材料', shape: 'rod', color: '#9a7248', edge: '#c9a86f', maxStack: 64 },
    { key: 'string', name: '线', category: '材料', shape: 'string', color: '#e8e2cf', edge: '#ffffff', maxStack: 64 },
    { key: 'feather', name: '羽毛', category: '材料', shape: 'generic', color: '#e8e2cf', edge: '#ffffff', maxStack: 64 },
    { key: 'leather', name: '皮革', category: '材料', shape: 'paper', color: '#a86a3a', edge: '#d0a06a', maxStack: 64 },
    { key: 'paper', name: '纸', category: '材料', shape: 'paper', color: '#e8e2cf', edge: '#ffffff', maxStack: 64 },
    { key: 'book', name: '书', category: '材料', shape: 'paper', color: '#8a4a2b', edge: '#e8e2cf', maxStack: 64 },
    { key: 'quartz', name: '下界石英', category: '材料', shape: 'gem', color: '#e8e2cf', edge: '#ffffff', maxStack: 64 },
    { key: 'amethyst_shard', name: '紫水晶碎片', category: '材料', shape: 'gem', color: '#9a6ae0', edge: '#d0b0ff', maxStack: 64 },
    { key: 'slime_ball', name: '黏液球', category: '材料', shape: 'ball', color: '#7fd06a', edge: '#c0f0a8', maxStack: 64 },
    { key: 'magma_cream', name: '岩浆膏', category: '材料', shape: 'ball', color: '#e0622a', edge: '#ffc46a', maxStack: 64 },
    { key: 'blaze_rod', name: '烈焰棒', category: '材料', shape: 'rod', color: '#e8c243', edge: '#fff4b0', maxStack: 64 },
    { key: 'blaze_powder', name: '烈焰粉', category: '材料', shape: 'dust', color: '#e8c243', edge: '#fff4b0', maxStack: 64 },
    { key: 'ghast_tear', name: '恶魂之泪', category: '材料', shape: 'gem', color: '#d0e8f0', edge: '#ffffff', maxStack: 64 },
    { key: 'nether_star', name: '下界之星', category: '材料', shape: 'gem', color: '#e8e2cf', edge: '#ffffff', maxStack: 64 },
    { key: 'ender_pearl', name: '末影珍珠', category: '材料', shape: 'ball', color: '#2f8a7a', edge: '#8fe0d8', maxStack: 16 },
    { key: 'ender_eye', name: '末影之眼', category: '材料', shape: 'gem', color: '#6fd0a8', edge: '#d0ffe8', maxStack: 64 },
    { key: 'raw_iron', name: '粗铁', category: '材料', shape: 'ball', color: '#c9a08a', edge: '#e8d0c0', maxStack: 64 },
    { key: 'raw_copper', name: '粗铜', category: '材料', shape: 'ball', color: '#c07a4a', edge: '#e8a87a', maxStack: 64 },
    { key: 'raw_gold', name: '粗金', category: '材料', shape: 'ball', color: '#e8c243', edge: '#ffe98a', maxStack: 64 },
    { key: 'clay_ball', name: '黏土球', category: '材料', shape: 'ball', color: '#aab4b8', edge: '#d0d8da', maxStack: 64 },
    { key: 'brick', name: '砖块', category: '材料', shape: 'ingot', color: '#a84a3a', edge: '#d07a6a', maxStack: 64 },
    { key: 'wheat', name: '小麦', category: '材料', shape: 'food', color: '#d0b05a', edge: '#f0e0a0', maxStack: 64 },
    { key: 'wheat_seeds', name: '种子', category: '材料', shape: 'dust', color: '#6fbf5a', edge: '#a8e08a', maxStack: 64 },
    { key: 'bone', name: '骨头', category: '材料', shape: 'rod', color: '#e8e2cf', edge: '#ffffff', maxStack: 64 },
    { key: 'bone_meal', name: '骨粉', category: '材料', shape: 'dust', color: '#efe9dc', edge: '#ffffff', maxStack: 64 },
    { key: 'gunpowder', name: '火药', category: '材料', shape: 'dust', color: '#6a6a6a', edge: '#a8a8a8', maxStack: 64 },
    { key: 'glowstone_dust', name: '萤石粉', category: '材料', shape: 'dust', color: '#e8c243', edge: '#fff4b0', maxStack: 64 },
    { key: 'sugar', name: '糖', category: '材料', shape: 'dust', color: '#efe9dc', edge: '#ffffff', maxStack: 64 },
    { key: 'ink_sac', name: '墨囊', category: '材料', shape: 'ball', color: '#1a1a2a', edge: '#4a4a6a', maxStack: 64 },
    { key: 'prismarine_shard', name: '海晶碎片', category: '材料', shape: 'gem', color: '#4a9a8a', edge: '#8fd0c0', maxStack: 64 },
    { key: 'prismarine_crystals', name: '海晶砂粒', category: '材料', shape: 'gem', color: '#8fd0c0', edge: '#d0ffe8', maxStack: 64 },
    { key: 'shulker_shell', name: '潜影壳', category: '材料', shape: 'generic', color: '#8a6a9a', edge: '#c0a0d0', maxStack: 64 },
    { key: 'echo_shard', name: '回响碎片', category: '材料', shape: 'gem', color: '#2a4a6a', edge: '#6fd0e8', maxStack: 64 },
    { key: 'nautilus_shell', name: '鹦鹉螺壳', category: '材料', shape: 'generic', color: '#e8e2cf', edge: '#d0a06a', maxStack: 64 },
    { key: 'heart_of_the_sea', name: '海洋之心', category: '材料', shape: 'gem', color: '#2f8a7a', edge: '#8fe0d8', maxStack: 64 },

    // ---- 酿造 / 附魔 ----
    { key: 'glass_bottle', name: '玻璃瓶', category: '酿造', shape: 'bottle', color: '#d0e8f0', edge: '#ffffff', maxStack: 64 },
    { key: 'brewing_stand', name: '酿造台', category: '酿造', shape: 'generic', color: '#8a4a2b', edge: '#e8c243', maxStack: 64 },
    { key: 'cauldron', name: '炼药锅', category: '酿造', shape: 'bucket', color: '#3a3a3a', edge: '#8a8a8a', maxStack: 64 },
    { key: 'nether_wart', name: '地狱疣', category: '酿造', shape: 'food', color: '#8a2e3a', edge: '#d06a7a', maxStack: 64 },
    { key: 'fermented_spider_eye', name: '发酵蛛眼', category: '酿造', shape: 'food', color: '#6a2e3a', edge: '#b05a6a', maxStack: 64 },
    { key: 'glistering_melon_slice', name: '闪烁西瓜片', category: '酿造', shape: 'food', color: '#e8c243', edge: '#ffe98a', maxStack: 64 },
    { key: 'golden_carrot', name: '金胡萝卜', category: '酿造', shape: 'food', color: '#e8c243', edge: '#fff4b0', maxStack: 64 },
    { key: 'phantom_membrane', name: '幻翼膜', category: '酿造', shape: 'paper', color: '#c0b0a0', edge: '#e8e2cf', maxStack: 64 },
    { key: 'rabbit_foot', name: '兔子脚', category: '酿造', shape: 'generic', color: '#c9a86f', edge: '#e8d0a0', maxStack: 64 },
    { key: 'dragon_breath', name: '龙息', category: '酿造', shape: 'bottle', color: '#9a4ae0', edge: '#d0a0ff', maxStack: 64 },
    { key: 'fire_charge', name: '火焰弹', category: '酿造', shape: 'ball', color: '#e0622a', edge: '#ffc46a', maxStack: 64 },
    { key: 'experience_bottle', name: '经验瓶', category: '附魔', shape: 'bottle', color: '#7fd06a', edge: '#d0ffa8', maxStack: 64 },
    { key: 'enchanted_book', name: '附魔书', category: '附魔', shape: 'paper', color: '#8a4a9a', edge: '#e0a8ff', maxStack: 1 },
    { key: 'anvil', name: '铁砧', category: '附魔', shape: 'generic', color: '#5a5a5a', edge: '#a8a8a8', maxStack: 64 },

    // ---- 功能 / 装饰 / 杂项 ----
    { key: 'totem_of_undying', name: '不死图腾', category: '装饰', shape: 'generic', color: '#e8c243', edge: '#6fbf5a', maxStack: 1 },
    { key: 'saddle', name: '鞍', category: '装饰', shape: 'generic', color: '#8a4a2b', edge: '#c9a86f', maxStack: 1 },
    { key: 'elytra', name: '鞘翅', category: '装饰', shape: 'armor_chest', color: '#8a8a9a', edge: '#d0d0e0', maxStack: 1, durability: 432 },
    { key: 'firework_rocket', name: '烟花火箭', category: '装饰', shape: 'rod', color: '#e05a4a', edge: '#ffe98a', maxStack: 64 },
    { key: 'end_crystal', name: '末地水晶', category: '装饰', shape: 'gem', color: '#e06ae0', edge: '#ffd0ff', maxStack: 64 },
    { key: 'conduit', name: '潮涌核心', category: '装饰', shape: 'gem', color: '#4a9a8a', edge: '#8fe0d8', maxStack: 64 },
    { key: 'beacon', name: '信标', category: '装饰', shape: 'generic', color: '#4fd6c8', edge: '#e8e2cf', maxStack: 64 },
    { key: 'lodestone', name: '磁石', category: '装饰', shape: 'generic', color: '#6a6a7a', edge: '#c0c0d0', maxStack: 64 },
    { key: 'respawn_anchor', name: '重生锚', category: '装饰', shape: 'generic', color: '#4a2a5a', edge: '#d06ae0', maxStack: 64 },
    { key: 'painting', name: '画', category: '装饰', shape: 'paper', color: '#c9a86f', edge: '#8a4a2b', maxStack: 64 },
    { key: 'item_frame', name: '物品展示框', category: '装饰', shape: 'paper', color: '#c9a86f', edge: '#8a6238', maxStack: 64 },
    { key: 'armor_stand', name: '盔甲架', category: '装饰', shape: 'generic', color: '#c9a86f', edge: '#8a6238', maxStack: 64 },
    { key: 'music_disc_13', name: '音乐唱片 13', category: '装饰', shape: 'disc', color: '#2a2a2a', edge: '#c9a86f', maxStack: 1 },
    { key: 'music_disc_cat', name: '音乐唱片 cat', category: '装饰', shape: 'disc', color: '#2a4a2a', edge: '#8fd06a', maxStack: 1 },
    { key: 'music_disc_blocks', name: '音乐唱片 blocks', category: '装饰', shape: 'disc', color: '#4a2a1a', edge: '#e08a3a', maxStack: 1 },
    { key: 'music_disc_chirp', name: '音乐唱片 chirp', category: '装饰', shape: 'disc', color: '#4a1a2a', edge: '#e06a8a', maxStack: 1 },
    { key: 'music_disc_far', name: '音乐唱片 far', category: '装饰', shape: 'disc', color: '#2a3a4a', edge: '#6fd0e8', maxStack: 1 },
    { key: 'music_disc_mall', name: '音乐唱片 mall', category: '装饰', shape: 'disc', color: '#3a2a4a', edge: '#b08ae0', maxStack: 1 },
    { key: 'music_disc_mellohi', name: '音乐唱片 mellohi', category: '装饰', shape: 'disc', color: '#4a3a2a', edge: '#d0a06a', maxStack: 1 },
    { key: 'music_disc_stal', name: '音乐唱片 stal', category: '装饰', shape: 'disc', color: '#1a1a2a', edge: '#8a8aa8', maxStack: 1 },
    { key: 'music_disc_strad', name: '音乐唱片 strad', category: '装饰', shape: 'disc', color: '#4a3a1a', edge: '#e8c243', maxStack: 1 },
    { key: 'music_disc_ward', name: '音乐唱片 ward', category: '装饰', shape: 'disc', color: '#1a2a1a', edge: '#6fbf5a', maxStack: 1 },
    { key: 'music_disc_11', name: '音乐唱片 11', category: '装饰', shape: 'disc', color: '#2a1a1a', edge: '#a86a6a', maxStack: 1 },
    { key: 'music_disc_wait', name: '音乐唱片 wait', category: '装饰', shape: 'disc', color: '#1a2a3a', edge: '#6fa8e8', maxStack: 1 },
    { key: 'music_disc_pigstep', name: '音乐唱片 Pigstep', category: '装饰', shape: 'disc', color: '#4a1a1a', edge: '#e8a03a', maxStack: 1 },
    { key: 'music_disc_otherside', name: '音乐唱片 otherside', category: '装饰', shape: 'disc', color: '#1a3a2a', edge: '#6fe0b0', maxStack: 1 },
    { key: 'music_disc_relic', name: '音乐唱片 relic', category: '装饰', shape: 'disc', color: '#3a3a1a', edge: '#d0d06a', maxStack: 1 }
  ];

  /** 16 色染料 */
  const DYES = [
    ['white_dye', '白色染料', '#efefef'], ['orange_dye', '橙色染料', '#e08a3a'],
    ['magenta_dye', '品红色染料', '#c04ac0'], ['light_blue_dye', '淡蓝色染料', '#6fd0e8'],
    ['yellow_dye', '黄色染料', '#e8d04a'], ['lime_dye', '黄绿色染料', '#8fe04a'],
    ['pink_dye', '粉红色染料', '#e88aa8'], ['gray_dye', '灰色染料', '#6a6a6a'],
    ['light_gray_dye', '淡灰色染料', '#a8a8a8'], ['cyan_dye', '青色染料', '#3a9a9a'],
    ['purple_dye', '紫色染料', '#8a4ac0'], ['blue_dye', '蓝色染料', '#3a4ac0'],
    ['brown_dye', '棕色染料', '#7a4a2a'], ['green_dye', '绿色染料', '#3a7a2a'],
    ['red_dye', '红色染料', '#c02a2a'], ['black_dye', '黑色染料', '#2a2a2a']
  ];

  /** 药水：名称与颜色，堆叠 1 */
  const POTIONS = [
    ['potion_healing', '治疗药水', '#e05a7a'], ['potion_regeneration', '再生药水', '#d06ac0'],
    ['potion_swiftness', '迅捷药水', '#6fd0e8'], ['potion_strength', '力量药水', '#c02a2a'],
    ['potion_leaping', '跳跃药水', '#6fbf5a'], ['potion_fire_resistance', '抗火药水', '#e08a3a'],
    ['potion_water_breathing', '水肺药水', '#3a7fd4'], ['potion_invisibility', '隐身药水', '#a8a8c0'],
    ['potion_night_vision', '夜视药水', '#3a5a8a'], ['potion_poison', '剧毒药水', '#4a7a2a'],
    ['splash_potion_healing', '喷溅治疗药水', '#ff7a9a'], ['lingering_potion_healing', '滞留治疗药水', '#ffa0b8']
  ];

  const LIST = [];
  const BY_KEY = new Map();
  const BY_NAME = new Map();

  /**
   * 注册一条物品；重复键会被忽略
   * @param {object} entry 物品条目
   */
  function register(entry) {
    if (!entry || !entry.key || BY_KEY.has(entry.key)) return;
    entry.maxStack = entry.maxStack || 64;
    entry.icon = null;
    LIST.push(entry);
    BY_KEY.set(entry.key, entry);
    if (!BY_NAME.has(entry.name)) BY_NAME.set(entry.name, entry);
  }

  /**
   * 从方块注册表生成方块物品：直接复用方块贴图与分类
   */
  function registerBlocks() {
    Blocks.HOTBAR.forEach(function (id) {
      const def = Blocks.DEF[id];
      if (!def) return;
      register({
        key: 'block_' + id,
        name: def.name,
        category: def.category || '方块',
        type: 'block',
        blockId: id,
        maxStack: 64,
        shape: 'block',
        iconUrl: Blocks.getIconDataURL(def.tiles.side)
      });
    });
  }

  /**
   * 生成六档工具：镐、锹、锄；斧沿用现有武器条目
   */
  function registerTools() {
    TIERS.forEach(function (tier, ti) {
      TOOL_KINDS.forEach(function (tool) {
        register({
          key: tier.key + '_' + tool.kind,
          name: tier.zh + tool.zh,
          category: '工具',
          type: 'tool',
          shape: tool.shape,
          color: tier.color,
          edge: tier.edge,
          maxStack: 1,
          durability: tier.durability,
          damage: tool.damage[ti],
          cooldown: 0.75,
          tool: { kind: tool.kind, blockTool: tool.blockTool, speed: tier.speed, tier: tier.key }
        });
      });
    });
  }

  /**
   * 生成六档四部位盔甲与海龟壳
   */
  function registerArmor() {
    ARMOR_TIERS.forEach(function (tier, ti) {
      ARMOR_SLOTS.forEach(function (part, pi) {
        register({
          key: tier.key + '_' + part.slot,
          name: tier.zh + part.zh,
          category: '盔甲',
          type: 'armor',
          shape: part.shape,
          color: tier.color,
          edge: tier.edge,
          maxStack: 1,
          durability: tier.durability[pi],
          armor: { slot: part.slot, defense: tier.defense[pi] }
        });
      });
    });
    register({
      key: 'turtle_helmet', name: '海龟壳', category: '盔甲', type: 'armor',
      shape: 'armor_helmet', color: '#3a8a5a', edge: '#8fd0a8', maxStack: 1,
      durability: 275, armor: { slot: 'head', defense: 2 }
    });
  }

  /**
   * 生成基础条目、染料、药水与刷怪蛋
   */
  function registerBasics() {
    BASIC_ITEMS.forEach(function (entry) {
      register(Object.assign({ type: entry.category === '盔甲' ? 'armor' : 'misc' }, entry));
    });
    DYES.forEach(function (d) {
      register({
        key: d[0], name: d[1], category: '材料', type: 'misc',
        shape: 'dust', color: d[2], edge: '#ffffff', maxStack: 64
      });
    });
    POTIONS.forEach(function (p) {
      register({
        key: p[0], name: p[1], category: '酿造', type: 'misc',
        shape: 'bottle', color: p[2], edge: '#ffffff', maxStack: 1
      });
    });
    // 刷怪蛋：清单里的生物逐条生成，仅作注册表与收藏，不生成对应生物
    const mobs = (Voxel.ContentData && Voxel.ContentData.mobs) || {};
    const eggKeys = [];
    Object.keys(mobs).forEach(function (group) {
      mobs[group].forEach(function (m) {
        if (eggKeys.length >= 60) return;
        if (m.type && m.type.indexOf('投') >= 0) return;
        eggKeys.push(m);
      });
    });
    eggKeys.forEach(function (m, i) {
      const hue = (i * 47) % 360;
      register({
        key: 'spawn_egg_' + m.id, name: m.zh + '刷怪蛋', category: '装饰', type: 'misc',
        shape: 'egg', color: 'hsl(' + hue + ', 55%, 58%)', edge: '#e8e2cf', maxStack: 64,
        note: '仅注册表，不生成生物'
      });
    });
  }

  // ---------------------------------------------------------------- 图标绘制
  /**
   * 在 32×32 画布上画一个 2×2 像素块
   * @param {CanvasRenderingContext2D} ctx 画布
   * @param {number} x 像素坐标
   * @param {number} y 像素坐标
   * @param {string} color 颜色
   */
  function px(ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x * 2, y * 2, 2, 2);
  }

  /**
   * 按形状绘制非方块物品图标；相同材质族共享轮廓，用材质色与描边区分档位
   * @param {object} entry 物品条目
   * @returns {HTMLCanvasElement} 画布
   */
  function paintIcon(entry) {
    const canvas = document.createElement('canvas');
    // 64×64 画布配合 2×2 像素块，坐标按 32 格设计，避免图形被裁掉
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const c = entry.color || '#9a9a9a';
    const e = entry.edge || '#e8e8e8';
    const shape = entry.shape || 'generic';
    let i;
    let x;
    let y;
    /**
     * 填充一个矩形像素区，便于画出厚度足够、缩略图可辨的工具与盔甲
     * @param {number} x0 左
     * @param {number} y0 上
     * @param {number} x1 右
     * @param {number} y1 下
     * @param {string} color 颜色
     */
    function rect(x0, y0, x1, y1, color) {
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) px(ctx, xx, yy, color);
    }

    if (shape.indexOf('armor_') === 0) {
      if (shape === 'armor_helmet') {
        rect(8, 6, 23, 15, e);
        rect(9, 7, 22, 14, c);
        rect(9, 12, 22, 15, e);
        rect(7, 12, 8, 17, c);
        rect(23, 12, 24, 17, c);
        rect(13, 9, 18, 13, '#1a1a1a');
      } else if (shape === 'armor_chest') {
        rect(9, 7, 22, 24, e);
        rect(10, 8, 21, 23, c);
        rect(6, 9, 9, 16, c);
        rect(22, 9, 25, 16, c);
        rect(13, 7, 18, 10, '#1a1a1a');
        rect(10, 16, 21, 18, e);
      } else if (shape === 'armor_legs') {
        rect(9, 7, 22, 12, e);
        rect(10, 8, 21, 11, c);
        rect(9, 11, 14, 25, e);
        rect(10, 12, 13, 24, c);
        rect(17, 11, 22, 25, e);
        rect(18, 12, 21, 24, c);
      } else {
        rect(8, 15, 14, 24, e);
        rect(9, 16, 13, 23, c);
        rect(17, 15, 23, 24, e);
        rect(18, 16, 22, 23, c);
        rect(8, 23, 14, 25, e);
        rect(17, 23, 23, 25, e);
      }
      return canvas;
    }

    if (shape === 'sword' || shape === 'pickaxe' || shape === 'axe' || shape === 'shovel' || shape === 'hoe') {
      // 4 像素宽木柄，保证 30px 缩略图也能看清
      for (i = 0; i < 11; i++) {
        rect(7 + i, 24 - i, 10 + i, 27 - i, '#6b4a2b');
        rect(8 + i, 25 - i, 9 + i, 26 - i, '#9a7248');
      }
      if (shape === 'sword') {
        for (i = 0; i < 12; i++) rect(12 + i, 20 - i, 15 + i, 23 - i, i % 3 === 0 ? e : c);
        rect(23, 5, 27, 9, e);
        rect(12, 23, 18, 26, e);
      } else if (shape === 'pickaxe') {
        rect(12, 6, 25, 11, e);
        rect(13, 7, 24, 9, c);
        rect(10, 9, 12, 13, c);
        rect(25, 9, 27, 13, c);
      } else if (shape === 'axe') {
        rect(15, 5, 25, 16, e);
        rect(16, 6, 24, 15, c);
        rect(20, 7, 24, 14, e);
        rect(14, 10, 16, 13, c);
      } else if (shape === 'shovel') {
        rect(16, 4, 25, 14, e);
        rect(17, 5, 24, 13, c);
        rect(18, 6, 23, 12, e);
      } else {
        rect(13, 5, 26, 9, e);
        rect(14, 6, 25, 8, c);
        rect(19, 9, 23, 12, c);
      }
      return canvas;
    }

    if (shape === 'bow' || shape === 'crossbow' || shape === 'trident' || shape === 'shield' || shape === 'arrow' || shape === 'shears') {
      if (shape === 'bow') {
        for (i = 0; i < 22; i++) {
          const yy = 5 + i;
          const xx = 8 + Math.round(5 * Math.pow((yy - 16) / 11, 2));
          rect(xx, yy, xx + 3, yy + 1, c);
          px(ctx, xx + 2, yy, e);
        }
        for (i = 0; i < 20; i++) rect(19, 6 + i, 19, 7 + i, '#efe9dc');
      } else if (shape === 'crossbow') {
        rect(14, 8, 18, 26, '#6b4a2b');
        rect(8, 8, 25, 12, e);
        rect(9, 9, 24, 10, c);
        rect(8, 13, 11, 20, e);
      } else if (shape === 'trident') {
        rect(15, 8, 18, 27, '#6b4a2b');
        rect(10, 5, 23, 9, e);
        rect(10, 6, 23, 7, c);
        rect(10, 9, 13, 15, c);
        rect(20, 9, 23, 15, c);
      } else if (shape === 'shield') {
        for (y = 6; y <= 26; y++) {
          const half = Math.max(2, 9 - Math.max(0, y - 18));
          rect(15 - half, y, 16 + half, y, y < 9 ? e : c);
        }
        rect(14, 12, 17, 20, e);
      } else if (shape === 'arrow') {
        rect(13, 8, 17, 27, '#9a7248');
        rect(10, 6, 14, 11, e);
        rect(17, 6, 21, 11, e);
        rect(11, 10, 13, 14, c);
        rect(18, 10, 20, 14, c);
      } else {
        rect(11, 6, 14, 26, c);
        rect(18, 6, 21, 26, c);
        rect(9, 7, 12, 9, e);
        rect(19, 7, 22, 9, e);
      }
      return canvas;
    }

    if (shape === 'ingot') {
      for (y = 11; y <= 20; y++) for (x = 7; x <= 24; x++) px(ctx, x, y, (y === 11 || y === 20 || x === 7 || x === 24) ? e : c);
      for (x = 10; x <= 21; x++) px(ctx, x, 13, e);
    } else if (shape === 'gem') {
      for (y = 6; y <= 25; y++) for (x = 6; x <= 25; x++) {
        const d = Math.abs(x - 15.5) + Math.abs(y - 15.5);
        if (d <= 10) px(ctx, x, y, d > 8 ? e : c);
      }
    } else if (shape === 'dust' || shape === 'ball') {
      for (y = 8; y <= 23; y++) for (x = 8; x <= 23; x++) {
        if ((x + y) % 3 === 0) continue;
        const d = Math.hypot(x - 15.5, y - 15.5);
        if (d <= 8) px(ctx, x, y, d > 6 ? e : c);
      }
    } else if (shape === 'rod' || shape === 'string') {
      for (i = 0; i < 18; i++) { px(ctx, 6 + i, 25 - i, c); px(ctx, 7 + i, 25 - i, e); }
    } else if (shape === 'paper') {
      for (y = 7; y <= 24; y++) for (x = 8; x <= 23; x++) px(ctx, x, y, (y === 7 || y === 24 || x === 8 || x === 23) ? e : c);
      for (y = 11; y <= 20; y += 3) for (x = 11; x <= 20; x++) px(ctx, x, y, e);
    } else if (shape === 'food' || shape === 'meat' || shape === 'fish') {
      if (shape === 'fish') {
        for (y = 12; y <= 20; y++) for (x = 6; x <= 24; x++) if (Math.abs(y - 16) <= 4 - Math.abs(x - 15) / 6) px(ctx, x, y, c);
        px(ctx, 23, 11, e); px(ctx, 24, 10, e); px(ctx, 23, 21, e); px(ctx, 24, 22, e);
      } else {
        for (y = 8; y <= 23; y++) for (x = 8; x <= 23; x++) {
          const d = Math.hypot(x - 15.5, y - 15.5);
          if (d <= 8) px(ctx, x, y, d > 6 ? e : c);
        }
        if (shape === 'food') { px(ctx, 15, 5, '#6fbf5a'); px(ctx, 16, 4, '#6fbf5a'); }
        if (shape === 'meat') { px(ctx, 12, 12, e); px(ctx, 19, 19, e); }
      }
    } else if (shape === 'bottle' || shape === 'bucket') {
      if (shape === 'bucket') {
        for (y = 10; y <= 23; y++) for (x = 8; x <= 23; x++) if (x === 8 || x === 23 || y === 23) px(ctx, x, y, e);
        for (y = 12; y <= 21; y++) for (x = 9; x <= 22; x++) px(ctx, x, y, c);
        for (x = 10; x <= 21; x++) px(ctx, x, 10, e);
      } else {
        for (y = 8; y <= 15; y++) { px(ctx, 14, y, e); px(ctx, 17, y, e); }
        for (y = 15; y <= 25; y++) for (x = 11; x <= 20; x++) px(ctx, x, y, (y === 25 || x === 11 || x === 20) ? e : c);
      }
    } else if (shape === 'disc') {
      for (y = 6; y <= 25; y++) for (x = 6; x <= 25; x++) {
        const d = Math.hypot(x - 15.5, y - 15.5);
        if (d <= 10) px(ctx, x, y, d > 8 ? e : c);
      }
      for (y = 13; y <= 18; y++) for (x = 13; x <= 18; x++) px(ctx, x, y, '#1a1a1a');
    } else if (shape === 'egg') {
      for (y = 5; y <= 26; y++) for (x = 8; x <= 23; x++) {
        const rx = 7.5, ry = 10.5;
        const dx = (x - 15.5) / rx, dy = (y - 15.5) / ry;
        if (dx * dx + dy * dy <= 1) px(ctx, x, y, c);
      }
      for (y = 9; y <= 12; y++) for (x = 10; x <= 13; x++) px(ctx, x, y, e);
    } else {
      for (y = 7; y <= 24; y++) for (x = 7; x <= 24; x++) px(ctx, x, y, (y === 7 || y === 24 || x === 7 || x === 24) ? e : c);
      for (x = 10; x <= 21; x++) px(ctx, x, 15, e);
      for (y = 11; y <= 20; y++) px(ctx, 15, y, e);
    }
    return canvas;
  }

  /**
   * 取物品图标：方块直接用方块贴图，其余首次访问时绘制并缓存
   * @param {object} entry 物品条目
   * @returns {string} dataURL
   */
  function getIcon(entry) {
    if (entry.iconUrl) return entry.iconUrl;
    if (!entry.icon) entry.icon = paintIcon(entry).toDataURL('image/png');
    return entry.icon;
  }

  /**
   * 按注册键取物品
   * @param {string} key 注册键
   * @returns {object|null} 物品条目
   */
  function get(key) {
    return BY_KEY.get(key) || null;
  }

  /**
   * 按中文名取物品（用于把旧的物资名映射到新物品栏）
   * @param {string} name 中文名
   * @returns {object|null} 物品条目
   */
  function byName(name) {
    return BY_NAME.get(name) || null;
  }

  registerBlocks();
  registerTools();
  registerArmor();
  registerBasics();
  // 现有武器沿用原键，避免旧存档耐久迁移丢失；斧已由六档工具注册，不再重复
  (Voxel.Weapons ? Voxel.Weapons.LIST : []).forEach(function (w) {
    if (w.kind === 'axe') return;
    register({
      key: w.key, name: w.name, category: '武器', type: 'weapon',
      shape: w.kind === 'bow' ? 'bow' : 'sword',
      color: w.color, edge: w.edge, maxStack: 1, kind: w.kind,
      durability: w.durability, damage: w.damage, cooldown: w.cooldown,
      tool: null
    });
  });

  /**
   * 外部贴图接入后刷新方块物品图标：
   * 注册键、分类、数量都不变，只重算图标 dataURL，避免旧图标缓存。
   */
  function refreshBlockIcons() {
    LIST.forEach(function (entry) {
      if (entry.type !== 'block' || entry.blockId === undefined) return;
      const def = Blocks.DEF[entry.blockId];
      if (!def) return;
      entry.iconUrl = Blocks.getIconDataURL(def.tiles.side);
      entry.icon = null;
    });
  }

  Voxel.ItemRegistry = {
    LIST: LIST,
    TIERS: TIERS,
    get: get,
    byName: byName,
    getIcon: getIcon,
    refreshBlockIcons: refreshBlockIcons,
    get size() { return LIST.length; },
    /** 分类列表：方块分类 + 非方块分类，去重后保持顺序 */
    CATEGORIES: (function () {
      const out = ['全部'];
      LIST.forEach(function (entry) {
        if (out.indexOf(entry.category) < 0) out.push(entry.category);
      });
      return out;
    })()
  };
})(window.Voxel = window.Voxel || {});
