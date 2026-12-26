import { CFG } from './config.js'

export const OPENING = ['灯芯是冷的。', '房间是方的。', '你不记得别的形状。']

export const WHISPERS = [
  '墙的另一面没有声音。',
  '灰落在窗台上，落得很整齐。',
  '你数了数地砖。四块。一直是四块。',
  '远处有东西被折了一下。',
  '灯焰晃了晃，晃出一个不方的影子。',
  '你想起一个词，但那个词是圆的。',
  '风从四个方向轮流吹。',
  '有人在很远的地方，把一样东西摆正了。'
]

export const WHISPERS_EXTRA = [
  '你试着想起圆。想起了一半。',
  '画上的东西没有角。它后来去哪儿了。'
]

export const FLAVORS = [
  '灰原很平。平得像被熨过。',
  '这一步和上一步，没有区别。',
  '有东西在远处对齐了自己。',
  '风停了一瞬，像在等你走过。',
  '地上的格子线浅得几乎看不见。',
  '你回头。方室已经是一个点了。',
  '这里安静得能听见柴在烧。',
  '一只不方的虫子爬过。你没有告诉任何人。'
]

export const FRAGMENTS = {
  1: ['井是方的。', '水记得圆。'],
  2: ['他们把门改窄了。', '后来把人也改窄了。'],
  3: ['第无数次修订：', '删去"曲线"词条。'],
  4: ['灰里有一枚纽扣。', '它拒绝变方。', '所以它还在。'],
  5: ['墙外的人敲门。', '敲了四下。', '我们只听得懂四下。'],
  6: ['轨道通向四方。', '没有一方通向外面。'],
  7: ['名册上全是方格。', '每个格子里打过一个勾。', '勾是斜的。', '斜的都被擦掉了。'],
  8: ['他们供奉一撮火苗。', '火苗不方。', '他们为此道歉。'],
  9: ['存档说明·一：', '为免于消亡，', '请将世界整理为可保存的形状。'],
  10: ['存档说明·二：', '不规则者无法保存。', '不规则者将被裁剪。'],
  11: ['存档说明·三：', '保存完成后，', '请勿唤醒。'],
  12: ['存档说明·末页：', '保存者签名处，', '画着一个歪斜的圆。']
}

export const POIS = [
  { id: 'well', x: 6, y: 2, name: '枯井', frag: 1 },
  { id: 'ruin', x: -5, y: 7, name: '废屋', frag: 2 },
  { id: 'stele', x: 9, y: -4, name: '断碑', frag: 3 },
  { id: 'ash', x: -11, y: -3, name: '灰堆', frag: 4, loot: { fiber: 5 } },
  { id: 'brokenwall', x: 14, y: 8, name: '断墙', frag: 5 },
  { id: 'rail', x: -16, y: 10, name: '锈轨', frag: 6 },
  { id: 'shed', x: 18, y: -12, name: '空棚', frag: 7, loot: { raw: 8 } },
  { id: 'shrine', x: -20, y: -15, name: '石龛', frag: 8 },
  { id: 'coreE', x: 28, y: 0, name: '东核心方', frag: 9, core: true },
  { id: 'coreW', x: -28, y: 0, name: '西核心方', frag: 10, core: true },
  { id: 'coreS', x: 0, y: 28, name: '南核心方', frag: 11, core: true },
  { id: 'coreN', x: 0, y: -28, name: '北核心方', frag: 12, core: true },
  { id: 'rustwell', x: 12, y: -6, name: '锈井', loot: { iron: 10 } },
  { id: 'woodyard', x: -8, y: -9, name: '废柴场', loot: { wood: 25 } },
  { id: 'stonepile', x: 16, y: 4, name: '石堆', loot: { stone: 20 } },
  { id: 'cellar', x: -13, y: 14, name: '旧粮窖', loot: { food: 20 } },
  { id: 'fiberbed', x: 7, y: 17, name: '纤维丛', loot: { fiber: 12 } },
  { id: 'railend', x: -22, y: 8, name: '锈轨尽头', loot: { iron: 15 }, potion: 1 },
  // 彩色像素包：三处，收集后全局视觉从黑白平滑转彩色（纯视觉，不改资源）
  { id: 'pixel1', x: 11, y: 11, name: '彩色像素包', pixel: 1 },
  { id: 'pixel2', x: -12, y: -11, name: '彩色像素包', pixel: 1 },
  { id: 'pixel3', x: 3, y: -19, name: '彩色像素包', pixel: 1 },
  // 外星飞船：首次抵达触发星球逃离剧情，完成后解锁 3D 星球场景
  { id: 'alienShip', x: CFG.discovery.shipX, y: CFG.discovery.shipY, name: '外星飞船', ship: true }
]

/** 像素包的观察式文案：集齐后世界不再是黑的白的 */
export const PIXEL_LINES = [
  '你捡起一块颜色。它和别的东西都不一样。',
  '第二块颜色在口袋里发烫。',
  '三块颜色拼在一起。灰原有了红，有了蓝。'
]

/** 星球逃离剧情：分四段，在日志里逐行展开 */
export const SHIP_LINES = [
  '一艘船埋在灰里。它不是方的。',
  '舱门上写着别的文字。你看不懂，但手先伸了过去。',
  '里面有座位。座椅朝着天。',
  '你按下唯一的圆按钮。灰原在脚下缩成一小块。'
]

// size：事件规模，与 CFG.event 的 4/6/12 小时分级触发对应（small/medium/large）。
// 只标注归属，不改任何事件的文案、选项与结算数值。
export const EVENTS = [
  { id: 'beggar', name: '乞者', size: 'medium', w: 8, text: '一个乞者站在界桩外。他不说话，只伸出手。', options: ['给干粮5', '拒绝'] },
  { id: 'stray', name: '迷途者', size: 'medium', w: 6, text: '一个迷途者问路。他的眼睛不看方向，只看格子。', options: ['收留', '指路'] },
  { id: 'omen', name: '削蚀前兆', size: 'medium', w: 5, text: '阴影在安全区边缘排成了一行。整齐的行列。' },
  { id: 'rain', name: '雨', size: 'small', w: 6, text: '雨落下来。每一滴都落在格子的交点上。' },
  { id: 'merchant', name: '哑商', size: 'large', w: 4, text: '哑商摆开他的货。他比划着，等你选。', options: [...CFG.merchant.offers.map((o) => o.label), CFG.merchant.leave] },
  { id: 'whisper', name: '低语', size: 'small', w: 5, text: null },
  { id: 'drawing', name: '孩童的画', size: 'medium', w: 2, once: true, text: '有人在墙上留了一幅画。画上是圆的东西。' },
  { id: 'sick', name: '病', size: 'medium', w: 4, minPop: 6, text: '一个居民病倒了。他咳出的声音是方的。', options: ['给汤药', '不给'] },
  { id: 'wind', name: '空位的风', size: 'small', w: 3, text: '风从空位吹进来，卷走了一些柴。' },
  { id: 'knock', name: '敲门', size: 'medium', w: 2, once: true, minT: 5400, text: '有人敲门。敲了四下。', options: ['开门', '不开'] },
  { id: 'notice', name: '规整通告', size: 'small', w: 3, needStake: true, text: null },
  { id: 'wick', name: '旧灯芯', size: 'large', w: 1, once: true, text: '灰里埋着一截旧灯芯。它还没有变方。' },
  // U6：三类大型惊喜事件，沿用 size/w/minPop/options 结构；致死分支受叙事强度开关控制
  { id: 'fire', name: '火灾', size: 'large', w: 3, text: '柴堆烧起来了。火苗不肯待在方格子里。', options: ['抢救物资', '撤离'] },
  { id: 'plague', name: '瘟疫', size: 'large', w: 3, minPop: 6, text: '几个人同时咳出方形的声音。病在屋子里传开。', options: ['分发汤药', '隔离'] },
  { id: 'war', name: '守夜战', size: 'large', w: 3, minPop: 4, text: '一整列阴影停在界桩外，比往常更整齐。', options: ['正面守夜', '退守'] },
  { id: 'reward', name: '回报', size: 'large', w: 0, hidden: true, text: '门口放着一捆干粮。没有脚印。' }
]

export const MARK_LINES = {
  start: '灯要亮着。',
  visitor: '墙外有脚步。',
  stake: '灰原上有东西留着。',
  edge: '边缘在四十步之外。',
  gate: '门缺一个回答。'
}

export const ENDINGS = {
  A: {
    title: '门外的世界',
    lines: [
      '门开了。',
      '门外没有灰原，没有方格，没有方向。',
      '也没有"没有"。',
      '你最后回头看了一眼灯。',
      '灯焰晃了晃，晃出一个不方的影子。',
      '然后你迈了出去。'
    ]
  },
  B: {
    title: '灯还亮着',
    lines: [
      '你转身。',
      '四十步，二十步，十步。',
      '灯还亮着。方还在。',
      '你添了一根柴。'
    ]
  },
  C: {
    title: '保存完成',
    lines: [
      '你吹熄了灯。',
      '世界安静地合拢，像一份终于整理好的档案。',
      '存档说明·末页：',
      '保存者签名处，画着一个歪斜的圆。',
      '现在，那个圆是你。'
    ]
  }
}

export const JOB_NAMES = {
  idle: '闲',
  fuel: '拾柴',
  stone: '采石',
  iron: '掘铁',
  cook: '炊事',
  guard: '守夜',
  survey: '测绘'
}

export const RES_NAMES = {
  fuel: '柴薪',
  wood: '方木',
  stone: '方石',
  iron: '铁料',
  fiber: '纤维',
  raw: '生料',
  food: '干粮'
}