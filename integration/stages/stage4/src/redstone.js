/**
 * redstone.js
 * 红石信号系统：0~15 强度衰减、按连接方向传导的红石粉、中继器、比较器、
 * 活塞 / 黏性活塞、漏斗、观察者，以及灯 / 火把 / 按钮 / 拉杆 / 压力板。
 * 设计要点：
 * - 只追踪玩家实际放置过的红石元件（由方块变化钩子登记），不做每帧全图扫描；
 * - 每 0.1 秒一个红石 tick，只有“脏”状态或存在计时器时才真正推进；
 * - 单 tick 内定点迭代次数有上限，组合电路即使自激也不会把一帧卡死。
 */
(function (Voxel) {
  'use strict';

  const Blocks = Voxel.Blocks;
  const ID = Blocks.ID;
  const BY_KEY = Blocks.BY_KEY;

  /** 一个红石 tick 的时长（秒），与游戏内常规 0.1s 对齐 */
  const TICK = 0.1;
  /** 单 tick 最大定点迭代轮数，避免回路反复振荡导致死循环 */
  const MAX_PASSES = 6;
  /** 最多追踪的红石方块数（防御性上限，异常存档也不会拖慢主循环） */
  const MAX_CELLS = 6000;
  /** 活塞一次最多推动的方块数 */
  const PISTON_PUSH_LIMIT = 12;
  /** 漏斗传输间隔（tick）：0.4 秒 */
  const HOPPER_INTERVAL = 4;
  /** 单个槽位的堆叠上限（比较器填充度与漏斗入箱都按这个简化） */
  const STACK_LIMIT = 64;

  /** 四向水平偏移：0 东(+X) 1 南(+Z) 2 西(-X) 3 北(-Z) */
  const DIRS4 = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  /** 六向偏移 */
  const DIRS6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  /**
   * 按注册名判断元件种类，空字符串表示不是红石元件
   * @param {string} key 方块注册名
   * @returns {string} 种类
   */
  function classify(key) {
    if (!key) return '';
    if (key === 'minecraft:lever') return 'lever';
    if (key === 'minecraft:redstone_torch' || key === 'minecraft:redstone_wall_torch') return 'torch';
    if (key === 'minecraft:repeater') return 'repeater';
    if (key === 'minecraft:comparator') return 'comparator';
    if (key === 'minecraft:observer') return 'observer';
    if (key === 'minecraft:piston' || key === 'minecraft:sticky_piston') return 'piston';
    if (key === 'minecraft:hopper') return 'hopper';
    if (key === 'minecraft:redstone_lamp') return 'lamp';
    if (/_button$/.test(key)) return 'button';
    if (/_pressure_plate$/.test(key)) return 'plate';
    return '';
  }

  /**
   * 判断注册名是否为可存物品的容器
   * @param {string} key 方块注册名
   * @returns {boolean} 是否容器
   */
  function isContainerKey(key) {
    return /chest|barrel|furnace|dispenser|dropper|shulker_box/.test(key);
  }

  /**
   * 按注册名取容器容量（槽位）
   * @param {string} key 方块注册名
   * @returns {number} 槽位数
   */
  function capacityOf(key) {
    if (/dispenser|dropper/.test(key)) return 9;
    if (/shulker_box/.test(key)) return 27;
    return 27;
  }

  /** 方块 ID -> 元件种类（模块加载时一次性建立） */
  const KIND = new Map();
  /** 方块 ID -> 注册名（便于容器判定） */
  const KEY_OF = new Map();
  Blocks.HOTBAR.forEach(function (id) {
    const def = Blocks.DEF[id];
    if (!def) return;
    const key = def.key || '';
    KEY_OF.set(id, key);
    const kind = classify(key);
    if (kind) KIND.set(id, kind);
  });
  /** 红石粉 ID（1~17 的固定值） */
  const DUST_ID = ID.REDSTONE;

  /**
   * 某个坐标相对六个方向的邻居坐标
   * @param {object} p 坐标
   * @param {number[]} d 方向偏移
   * @returns {{x:number,y:number,z:number}} 邻居坐标
   */
  function addDir(p, d) {
    return { x: p.x + d[0], y: p.y + d[1], z: p.z + d[2] };
  }

  /**
   * 水平方向向量
   * @param {number} dir 0 东 1 南 2 西 3 北
   * @returns {number[]} [dx, dz]
   */
  function dirXZ(dir) {
    return DIRS4[((dir % 4) + 4) % 4];
  }

  class RedstoneManager {
    /**
     * @param {Voxel.World} world 所属世界（每个维度一个实例）
     */
    constructor(world) {
      this.world = world;
      /** 红石粉信号强度：方块索引 -> 1..15 */
      this.levels = new Map();
      /** 已登记的红石元件：方块索引 -> 状态对象 */
      this.comps = new Map();
      /** 容器内容：方块索引 -> { cap, items: Map<物品键, 数量> } */
      this.containers = new Map();
      /** 已登记的红石粉格 */
      this.dust = new Set();

      /** 需要重算信号网络 / 元件 */
      this.dirty = true;
      /** 距下一个红石 tick 的累计时间 */
      this.acc = 0;
      /** 已推进的红石 tick 数（存档里不保存，仅调试用） */
      this.ticks = 0;
      /** 内部改动计数：活塞推拉等自触发改动期间不触发观察者，避免同刻自激 */
      this.mutating = 0;

      /** 玩家位置提供者（由主程序注入，用于压力板） */
      this.getPlayerPos = null;
      /** 提示回调（例如活塞被阻挡），由主程序注入 */
      this.onNotice = null;
    }

    /**
     * 通知界面一条信息（没有注入回调时静默）
     * @param {string} text 文案
     */
    notify(text) {
      if (this.onNotice) this.onNotice(text);
    }

    /**
     * 判断方块 ID 是否为红石粉
     * @param {number} id 方块 ID
     * @returns {boolean} 是否红石粉
     */
    isDust(id) {
      return id === DUST_ID;
    }

    /**
     * 判断方块 ID 是否为可存入物品的容器
     * @param {number} id 方块 ID
     * @returns {boolean} 是否容器
     */
    isContainer(id) {
      const key = KEY_OF.get(id) || '';
      return isContainerKey(key);
    }

    /**
     * 判断红石元件状态是否需要每 tick 检查（有计时器 / 活动信号）
     * @param {object} st 元件状态
     * @returns {boolean} 是否需要持续检查
     */
    hasTimer(st) {
      if (st.kind === 'button' || st.kind === 'repeater') return st.timer > 0;
      if (st.kind === 'observer') return st.pulse > 0;
      return false;
    }

    // ------------------------------------------------------------ 元件登记
    /**
     * 创建元件初始状态
     * @param {string} kind 种类
     * @param {number} id 方块 ID
     * @returns {object} 状态对象
     */
    makeState(kind, id) {
      switch (kind) {
        case 'lever':
          return { kind: 'lever', on: false, dir: 0 };
        case 'button':
          return {
            kind: 'button', timer: 0, power: false, dir: 0,
            duration: /stone_button|polished_blackstone_button/.test(KEY_OF.get(id) || '') ? 10 : 15
          };
        case 'plate':
          return { kind: 'plate', on: false };
        case 'torch':
          return { kind: 'torch', on: true };
        case 'repeater':
          return { kind: 'repeater', dir: 0, delay: 1, timer: 0, pending: 0, powered: false, locked: false };
        case 'comparator':
          return { kind: 'comparator', dir: 0, mode: 'compare', output: 0 };
        case 'observer':
          return { kind: 'observer', dir: 0, pulse: 0, lit: false };
        case 'piston':
          return {
            kind: 'piston',
            sticky: id === BY_KEY['minecraft:sticky_piston'],
            dir: 0, extended: false, moved: null
          };
        case 'lamp':
          return { kind: 'lamp', lit: false };
        case 'hopper':
          return { kind: 'hopper', dir: -1, cool: 0, items: new Map() };
        default:
          return { kind: kind };
      }
    }

    /**
     * 登记一个方块；非红石元件会被忽略
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     * @param {number} id 方块 ID
     */
    register(x, y, z, id) {
      const key = this.world.index(x, y, z);
      if (this.dust.has(key) || this.comps.has(key) || this.containers.has(key)) return;
      if (this.isDust(id)) {
        if (this.dust.size < MAX_CELLS) this.dust.add(key);
        this.dirty = true;
        return;
      }
      const kind = KIND.get(id);
      if (kind) {
        if (this.comps.size >= MAX_CELLS) return;
        this.comps.set(key, this.makeState(kind, id));
        this.dirty = true;
        return;
      }
      if (this.isContainer(id)) {
        this.ensureContainer(key, id);
      }
    }

    /**
     * 注销一个位置的红石登记（方块被替换/挖掉时）
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     */
    unregister(x, y, z) {
      const key = this.world.index(x, y, z);
      let changed = false;
      if (this.dust.delete(key)) changed = true;
      if (this.levels.delete(key)) changed = true;
      const st = this.comps.get(key);
      if (st) {
        // 伸出中的活塞被拆掉：顺手清掉残留的活塞头，避免留下悬空方块
        if (st.kind === 'piston' && st.extended) this.removePistonHead(x, y, z, st);
        this.comps.delete(key);
        changed = true;
      }
      if (this.containers.delete(key)) changed = true;
      if (changed) {
        this.dirty = true;
        this.world.setPowered(x, y, z, false);
      }
    }

    /**
     * 清除活塞正面的活塞头（活塞被拆除或收回时）
     * @param {number} x 活塞坐标
     * @param {number} y 活塞坐标
     * @param {number} z 活塞坐标
     * @param {object} st 活塞状态
     */
    removePistonHead(x, y, z, st) {
      const headId = BY_KEY['minecraft:piston_head'];
      if (!headId) return;
      const f = dirXZ(st.dir);
      const hx = x + f[0];
      const hy = y;
      const hz = z + f[1];
      if (this.world.getBlock(hx, hy, hz) !== headId) return;
      this.mutating++;
      this.world.setBlock(hx, hy, hz, ID.AIR);
      this.mutating--;
    }

    /**
     * 懒创建容器记录
     * @param {number} key 方块索引
     * @param {number} id 方块 ID
     * @returns {object} 容器记录
     */
    ensureContainer(key, id) {
      let rec = this.containers.get(key);
      if (rec) return rec;
      const cap = capacityOf(KEY_OF.get(id) || '');
      rec = { cap: cap, items: new Map() };
      this.containers.set(key, rec);
      return rec;
    }

    /**
     * 方块变化钩子：维护登记表，并把变化通知给背面朝向此格的观察者
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     * @param {number} oldId 原方块 ID
     * @param {number} newId 新方块 ID
     */
    onBlockChanged(x, y, z, oldId, newId) {
      if (oldId === newId) return;
      this.unregister(x, y, z);
      this.register(x, y, z, newId);
      // 活塞推拉等内部改动期间不触发观察者，避免同刻自激
      if (this.mutating > 0) return;
      const pos = { x: x, y: y, z: z };
      const self = this;
      DIRS6.forEach(function (d) {
        const o = addDir(pos, d);
        const st = self.comps.get(self.world.keyOf(o.x, o.y, o.z));
        if (!st || st.kind !== 'observer') return;
        const watched = addDir({ x: o.x, y: o.y, z: o.z }, dirXZVector(st.dir));
        if (watched.x === x && watched.y === y && watched.z === z) {
          // 保留两个 tick 的脉冲量，使其在下一个 tick 内输出 15，再下一个 tick 归零
          st.pulse = 2;
          self.dirty = true;
        }
      });
    }

    /**
     * 放置后按玩家朝向修正方向：中继器/比较器/观察者/活塞/漏斗的正面
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     * @param {number} dir 水平朝向 0 东 1 南 2 西 3 北
     */
    orientPlaced(x, y, z, dir) {
      const st = this.comps.get(this.world.keyOf(x, y, z));
      if (!st) return;
      if (st.kind === 'repeater' || st.kind === 'comparator' ||
        st.kind === 'observer' || st.kind === 'piston' || st.kind === 'lever') {
        st.dir = ((dir % 4) + 4) % 4;
      }
      if (st.kind === 'hopper') st.dir = -1;
      this.dirty = true;
    }

    // ------------------------------------------------------------ 信号查询
    /**
     * 某个元件向目标格输出的信号强度
     * @param {object} st 元件状态
     * @param {object} from 元件所在坐标
     * @param {object} to 接收格坐标
     * @returns {number} 0~15
     */
    outputInto(st, from, to) {
      switch (st.kind) {
        case 'lever':
          return st.on ? 15 : 0;
        case 'button':
          return st.power ? 15 : 0;
        case 'plate':
          return st.on ? 15 : 0;
        case 'torch':
          return st.on ? 15 : 0;
        case 'repeater': {
          if (!st.powered) return 0;
          const f = addDir(from, dirXZVector(st.dir));
          return (f.x === to.x && f.y === to.y && f.z === to.z) ? 15 : 0;
        }
        case 'comparator': {
          if (st.output <= 0) return 0;
          const f = addDir(from, dirXZVector(st.dir));
          return (f.x === to.x && f.y === to.y && f.z === to.z) ? st.output : 0;
        }
        case 'observer': {
          if (st.pulse <= 0) return 0;
          // 观察者从背面输出：背面方向 = 观察方向的反向
          const back = addDir(from, dirXZVector((st.dir + 2) % 4));
          return (back.x === to.x && back.y === to.y && back.z === to.z) ? 15 : 0;
        }
        default:
          return 0;
      }
    }

    /**
     * 查询某个格子本身承载的信号（粉的等级，或指向该格的元件输出）。
     * 用于中继器背侧、比较器背侧/侧面的输入读取——不向更远的粉扩散。
     * @param {number} key 方块索引
     * @returns {number} 0~15
     */
    cellSignal(key) {
      let best = this.levels.get(key) || 0;
      const p = this.world.decodeKey(key);
      const w = this.world;
      for (let i = 0; i < DIRS6.length; i++) {
        const n = addDir(p, DIRS6[i]);
        if (!w.inBounds(n.x, n.y, n.z)) continue;
        const st = this.comps.get(w.keyOf(n.x, n.y, n.z));
        if (!st) continue;
        const v = this.outputInto(st, n, p);
        if (v > best) best = v;
      }
      return best;
    }

    /**
     * 查询某个非粉位置收到的信号强度（相邻粉 + 指向它的元件）
     * @param {number} key 方块索引
     * @param {number} [excludeKey] 需要忽略的邻居索引（例如火把判断自身附着块）
     * @returns {number} 0~15
     */
    powerAtKey(key, excludeKey) {
      let best = this.levels.get(key) || 0;
      if (best >= 15) return 15;
      const p = this.world.decodeKey(key);
      const w = this.world;
      for (let i = 0; i < DIRS6.length; i++) {
        const n = addDir(p, DIRS6[i]);
        if (n.y < 0 || n.y >= w.H || n.x < 0 || n.x >= w.W || n.z < 0 || n.z >= w.D) continue;
        const nk = w.keyOf(n.x, n.y, n.z);
        if (nk === excludeKey) continue;
        // 相邻红石粉同样会给本格供能（灯、中继器背侧、活塞都依赖这条规则）
        const lv = this.levels.get(nk) || 0;
        if (lv > best) best = lv;
        const st = this.comps.get(nk);
        if (!st) continue;
        const v = this.outputInto(st, n, p);
        if (v > best) best = v;
      }
      return best;
    }

    /**
     * 查询某个坐标收到的信号强度
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     * @param {number} [excludeKey] 需要忽略的邻居索引
     * @returns {number} 0~15
     */
    powerAt(x, y, z, excludeKey) {
      return this.powerAtKey(this.world.keyOf(x, y, z), excludeKey);
    }

    /**
     * 读取某个红石粉格的当前信号强度
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     * @returns {number} 0~15
     */
    signalAt(x, y, z) {
      return this.levels.get(this.world.keyOf(x, y, z)) || 0;
    }

    // ------------------------------------------------------------ 每帧推进
    /**
     * 每帧推进：按 0.1s 节拍运行红石 tick，无追踪目标时直接返回
     * @param {number} dt 帧间隔秒数
     */
    update(dt) {
      if (this.dust.size === 0 && this.comps.size === 0) return;
      this.acc += dt;
      let guard = 0;
      // 掉帧后最多补 4 个 tick，避免顿帧后一次性爆发
      while (this.acc >= TICK && guard < 4) {
        this.acc -= TICK;
        this.tick();
        guard++;
      }
      if (guard >= 4) this.acc = 0;
    }

    /**
     * 手动推进指定数量的红石 tick（测试与脚本化验证使用）
     * @param {number} n tick 数
     */
    stepTicks(n) {
      const count = Math.max(1, Math.min(4000, Math.round(n) || 1));
      for (let i = 0; i < count; i++) this.tick();
    }

    /**
     * 单个红石 tick：计时器 -> 压力板 -> 定点迭代 -> 接收端
     */
    tick() {
      this.ticks++;
      this.tickTimers();
      this.updatePlates();

      // 定点迭代：电源变化立即影响粉，粉影响中继器/比较器，再回头影响粉
      for (let pass = 0; pass < MAX_PASSES; pass++) {
        if (!this.dirty) break;
        this.dirty = false;
        this.recomputeDust();
        this.updateTorches();
        this.updateRepeaters();
        this.updateComparators();
        this.updateObservers();
      }

      this.updateLamps();
      this.updatePistons();
      this.updateHoppers();
    }

    /**
     * 推进所有计时器（按钮松开、中继器延迟、观察者脉冲）
     */
    tickTimers() {
      const self = this;
      this.comps.forEach(function (st) {
        if (st.kind === 'button') {
          if (st.timer > 0) {
            st.timer--;
            if (st.timer <= 0) {
              st.power = false;
              self.dirty = true;
            }
          }
        } else if (st.kind === 'repeater') {
          if (st.timer > 0) {
            st.timer--;
            if (st.timer <= 0) {
              st.powered = st.pending > 0;
              self.dirty = true;
            }
          }
        } else if (st.kind === 'observer') {
          if (st.pulse > 0) {
            st.pulse--;
            if (st.pulse <= 0) self.dirty = true;
          }
        }
      });
    }

    /**
     * 压力板检测：站在板上的玩家（按脚下方块格）触发
     */
    updatePlates() {
      let hasPlate = false;
      this.comps.forEach(function (st) { if (st.kind === 'plate') hasPlate = true; });
      if (!hasPlate) return;
      const pp = this.getPlayerPos ? this.getPlayerPos() : null;
      const w = this.world;
      let standingKey = -1;
      if (pp) {
        const bx = Math.floor(pp.x);
        const bz = Math.floor(pp.z);
        const by = Math.floor(pp.y - 0.08);
        if (bx >= 0 && bx < w.W && bz >= 0 && bz < w.D && by >= 0 && by < w.H) {
          standingKey = w.index(bx, by, bz);
        }
      }
      const self = this;
      this.comps.forEach(function (st, key) {
        if (st.kind !== 'plate') return;
        const on = key === standingKey;
        if (st.on !== on) {
          st.on = on;
          self.dirty = true;
        }
      });
    }

    /**
     * 重算全部已登记红石粉的网络强度：从电源种子出发做多源 BFS 衰减
     * 仅在状态脏时调用，复杂度与红石粉数量成正比。
     */
    recomputeDust() {
      const w = this.world;
      const next = new Map();
      const queue = [];
      const self = this;

      // 种子：每个粉格从相邻电源元件取最大强度
      this.dust.forEach(function (key) {
        const p = w.decodeKey(key);
        let seed = 0;
        for (let i = 0; i < DIRS6.length; i++) {
          const n = addDir(p, DIRS6[i]);
          if (n.y < 0 || n.y >= w.H || n.x < 0 || n.x >= w.W || n.z < 0 || n.z >= w.D) continue;
          const nk = w.keyOf(n.x, n.y, n.z);
          const st = self.comps.get(nk);
          if (!st) continue;
          const v = self.outputInto(st, n, p);
          if (v > seed) seed = v;
        }
        // 红石火把既可直接给粉 15，也可通过火把附着关系间接供能
        if (seed > 0) {
          next.set(key, seed);
          queue.push(key);
        }
      });

      // 多源 BFS：每格最多被更强者刷新一次，整体近似 O(粉格数 × 度数)
      let head = 0;
      while (head < queue.length) {
        const key = queue[head++];
        const lv = next.get(key);
        if (!lv || lv <= 1) continue;
        const p = w.decodeKey(key);
        for (let i = 0; i < DIRS6.length; i++) {
          const n = addDir(p, DIRS6[i]);
          if (n.y < 0 || n.y >= w.H || n.x < 0 || n.x >= w.W || n.z < 0 || n.z >= w.D) continue;
          const nk = w.keyOf(n.x, n.y, n.z);
          if (!self.dust.has(nk)) continue;
          const target = lv - 1;
          const old = next.get(nk) || 0;
          if (target > old) {
            next.set(nk, target);
            queue.push(nk);
          }
        }
      }

      // 应用差异并刷新渲染用的通电集合
      let changed = false;
      const applyOne = function (key, lv) {
        if (lv > 0) self.world.setPoweredByKey(key, true);
        else self.world.setPoweredByKey(key, false);
      };
      this.levels.forEach(function (lv, key) {
        const v = next.get(key) || 0;
        if (v !== lv) {
          changed = true;
          applyOne(key, v);
        }
      });
      next.forEach(function (lv, key) {
        if (!self.levels.has(key)) {
          changed = true;
          applyOne(key, lv);
        }
      });
      this.levels = next;
      if (changed) this.dirty = true;
    }

    /**
     * 红石火把：附着方块（脚下）被供能时熄灭，否则常亮
     */
    updateTorches() {
      const w = this.world;
      const self = this;
      this.comps.forEach(function (st, key) {
        if (st.kind !== 'torch') return;
        const p = w.decodeKey(key);
        // 附着块优先取下方（立式火把）；否则找最近的不透明实体方块（墙火把）。
        // 红石粉与红石元件不能作为附着块，否则火把会把自己的输出当成输入而自熄。
        const isAnchor = function (n) {
          const id2 = w.getBlock(n.x, n.y, n.z);
          if (id2 === ID.AIR || self.isDust(id2) || KIND.has(id2)) return false;
          const def = Blocks.DEF[id2];
          return !!(def && def.opaque && !def.liquid);
        };
        let attach = null;
        const below = addDir(p, DIRS6[3]);
        if (isAnchor(below)) {
          attach = below;
        } else {
          for (let i = 0; i < DIRS6.length; i++) {
            const n = addDir(p, DIRS6[i]);
            if (isAnchor(n)) { attach = n; break; }
          }
        }
        let on = true;
        if (attach) {
          const ak = w.keyOf(attach.x, attach.y, attach.z);
          on = self.powerAtKey(ak, key) <= 0;
        }
        if (st.on !== on) {
          st.on = on;
          self.dirty = true;
          w.setPowered(p.x, p.y, p.z, on);
        }
      });
    }

    /**
     * 中继器：单向、1~4 档延迟、侧向锁存
     */
    updateRepeaters() {
      const w = this.world;
      const self = this;
      this.comps.forEach(function (st, key) {
        if (st.kind !== 'repeater') return;
        const p = w.decodeKey(key);
        const f = dirXZ(st.dir);
        const back = { x: p.x - f[0], y: p.y, z: p.z - f[1] };
        const left = { x: p.x + f[1], y: p.y, z: p.z - f[0] };
        const right = { x: p.x - f[1], y: p.y, z: p.z + f[0] };

        // 侧向锁存：左右两侧有指向本中继器的中继器/比较器且处于输出状态
        let locked = false;
        [left, right].forEach(function (side) {
          const sideKey = w.keyOf(side.x, side.y, side.z);
          const sideSt = self.comps.get(sideKey);
          if (!sideSt) return;
          if (sideSt.kind !== 'repeater' && sideSt.kind !== 'comparator') return;
          const sf = dirXZ(sideSt.dir);
          if (side.x + sf[0] !== p.x || side.z + sf[1] !== p.z) return;
          if (self.outputInto(sideSt, side, p) > 0) locked = true;
        });
        st.locked = locked;

        const input = self.cellSignal(w.keyOf(back.x, back.y, back.z)) > 0 ? 1 : 0;
        if (!locked) {
          if (input !== st.pending) {
            st.pending = input;
            st.timer = Math.max(1, st.delay);
          }
        }

        // 输出状态会改变粉网络时，标脏交给下一轮迭代
        const active = st.powered;
        w.setPowered(p.x, p.y, p.z, active);
      });
    }

    /**
     * 比较器：比较/减法两种模式，后侧为容器时读取填充度
     */
    updateComparators() {
      const w = this.world;
      const self = this;
      this.comps.forEach(function (st, key) {
        if (st.kind !== 'comparator') return;
        const p = w.decodeKey(key);
        const f = dirXZ(st.dir);
        const back = { x: p.x - f[0], y: p.y, z: p.z - f[1] };
        const left = { x: p.x + f[1], y: p.y, z: p.z - f[0] };
        const right = { x: p.x - f[1], y: p.y, z: p.z + f[0] };

        // 后侧为容器时读填充度，否则读普通信号
        let a = 0;
        const backId = w.getBlock(back.x, back.y, back.z);
        if (self.isContainer(backId)) {
          a = self.containerStrength(w.keyOf(back.x, back.y, back.z), backId);
        } else {
          a = self.cellSignal(w.keyOf(back.x, back.y, back.z));
        }
        const b = Math.max(self.cellSignal(w.keyOf(left.x, left.y, left.z)),
          self.cellSignal(w.keyOf(right.x, right.y, right.z)));
        const out = st.mode === 'subtract'
          ? Math.max(0, a - b)
          : (a >= b ? a : 0);
        if (out !== st.output) {
          st.output = out;
          self.dirty = true;
        }
        w.setPowered(p.x, p.y, p.z, st.output > 0);
      });
    }

    /**
     * 计算容器填充度对应的红石强度（空容器为 0，非空至少 1，满箱 15）
     * @param {number} key 容器索引
     * @param {number} id 容器方块 ID
     * @returns {number} 0~15
     */
    containerStrength(key, id) {
      const rec = this.ensureContainer(key, id);
      let total = 0;
      rec.items.forEach(function (n) { total += n; });
      if (total <= 0) return 0;
      const full = rec.cap * STACK_LIMIT;
      return Math.max(1, Math.min(15, 1 + Math.floor((total / full) * 14)));
    }

    /**
     * 观察者：脉冲存在时点亮自身，脉冲由方块变化钩子写入
     */
    updateObservers() {
      const w = this.world;
      const self = this;
      this.comps.forEach(function (st, key) {
        if (st.kind !== 'observer') return;
        const p = w.decodeKey(key);
        const active = st.pulse > 0;
        if (st.lit !== active) {
          st.lit = active;
          self.dirty = true;
        }
        w.setPowered(p.x, p.y, p.z, active);
      });
    }

    /**
     * 红石灯：收到的信号 > 0 就点亮（自发光层 + 高亮贴图）
     */
    updateLamps() {
      const w = this.world;
      const self = this;
      this.comps.forEach(function (st, key) {
        if (st.kind !== 'lamp') return;
        const lit = self.powerAtKey(key) > 0;
        if (st.lit !== lit) {
          st.lit = lit;
          const p = w.decodeKey(key);
          w.setPowered(p.x, p.y, p.z, lit);
        }
      });
    }

    /**
     * 判断方块是否可被活塞推动
     * @param {number} id 方块 ID
     * @returns {boolean} 是否可推
     */
    isMovable(id) {
      if (id === ID.AIR) return false;
      if (id === DUST_ID) return false;
      const def = Blocks.DEF[id];
      if (!def) return false;
      if (def.liquid) return false;
      if (def.breakable === false) return false;
      if (def.resistance >= 3600000) return false;
      const key = KEY_OF.get(id) || '';
      if (/obsidian|bedrock|piston_head|moving_piston|repeater|comparator|lever|button|pressure_plate|observer|hopper|redstone_torch|redstone_lamp/.test(key)) return false;
      if (this.isContainer(id)) return false;
      return true;
    }

    /**
     * 活塞：有信号伸出、失去信号收回；黏性活塞会把推出去的方块拉回
     */
    updatePistons() {
      const w = this.world;
      const self = this;
      this.comps.forEach(function (st, key) {
        if (st.kind !== 'piston') return;
        const p = w.decodeKey(key);
        const powered = self.pistonPowered(p, st.dir);
        if (powered && !st.extended) {
          self.extendPiston(key, p, st);
        } else if (!powered && st.extended) {
          self.retractPiston(key, p, st);
        }
        w.setPowered(p.x, p.y, p.z, st.extended);
      });
    }

    /**
     * 活塞是否被供能（正面方向不参与，避免自己推自己）
     * @param {object} p 活塞坐标
     * @param {number} dir 朝向
     * @returns {boolean} 是否供能
     */
    pistonPowered(p, dir) {
      const f = dirXZ(dir);
      const front = { x: p.x + f[0], y: p.y, z: p.z + f[1] };
      for (let i = 0; i < DIRS6.length; i++) {
        const n = addDir(p, DIRS6[i]);
        if (n.x === front.x && n.y === front.y && n.z === front.z) continue;
        if (!this.world.inBounds(n.x, n.y, n.z)) continue;
        const nk = this.world.keyOf(n.x, n.y, n.z);
        if ((this.levels.get(nk) || 0) > 0) return true;
        const st = this.comps.get(nk);
        if (st && this.outputInto(st, n, p) > 0) return true;
      }
      return false;
    }

    /**
     * 伸出活塞：检查可推动后整体前移一格，并在正面放置活塞头
     * @param {number} key 活塞索引
     * @param {object} p 活塞坐标
     * @param {object} st 活塞状态
     */
    extendPiston(key, p, st) {
      const w = this.world;
      const f = dirXZ(st.dir);
      const head = KEY_OF.get(BY_KEY['minecraft:piston_head']) !== undefined
        ? BY_KEY['minecraft:piston_head'] : 0;
      const chain = [];
      for (let i = 1; i <= PISTON_PUSH_LIMIT; i++) {
        const c = { x: p.x + f[0] * i, y: p.y, z: p.z + f[1] * i };
        if (!w.inBounds(c.x, c.y, c.z)) {
          this.notify('活塞前方超出世界边界');
          return;
        }
        const id = w.getBlock(c.x, c.y, c.z);
        if (id === ID.AIR) break;
        if (!this.isMovable(id)) {
          this.notify('活塞被' + ((Blocks.DEF[id] || {}).name || '方块') + '挡住，无法推动');
          return;
        }
        chain.push({ x: c.x, y: c.y, z: c.z, id: id });
        if (i === PISTON_PUSH_LIMIT) {
          this.notify('活塞前方方块过多，无法推动');
          return;
        }
      }

      this.mutating++;
      // 从最远端开始搬运，避免覆盖尚未读取的方块
      for (let i = chain.length - 1; i >= 0; i--) {
        const c = chain[i];
        w.setBlock(c.x + f[0], c.y, c.z + f[1], c.id);
      }
      const first = { x: p.x + f[0], y: p.y, z: p.z + f[1] };
      if (chain.length > 0) {
        // 被推到活塞头前方的方块（黏性活塞回拉的目标）
        st.moved = {
          x: p.x + f[0] * 2, y: p.y, z: p.z + f[1] * 2,
          id: chain[0].id
        };
        w.setBlock(first.x, first.y, first.z, head || ID.AIR);
      } else {
        st.moved = null;
        w.setBlock(first.x, first.y, first.z, head || ID.AIR);
      }
      this.mutating--;
      st.extended = true;
      this.dirty = true;
    }

    /**
     * 收回活塞：移除活塞头；黏性活塞把前方方块拉回原位
     * @param {number} key 活塞索引
     * @param {object} p 活塞坐标
     * @param {object} st 活塞状态
     */
    retractPiston(key, p, st) {
      const w = this.world;
      const f = dirXZ(st.dir);
      const headId = KEY_OF.get(BY_KEY['minecraft:piston_head']) !== undefined
        ? BY_KEY['minecraft:piston_head'] : 0;
      const first = { x: p.x + f[0], y: p.y, z: p.z + f[1] };

      this.mutating++;
      const frontId = w.getBlock(first.x, first.y, first.z);
      if (headId && frontId === headId) w.setBlock(first.x, first.y, first.z, ID.AIR);
      if (st.sticky && st.moved) {
        const m = st.moved;
        const cur = w.getBlock(m.x, m.y, m.z);
        const dest = w.getBlock(first.x, first.y, first.z);
        if (cur === m.id && dest === ID.AIR) {
          w.setBlock(first.x, first.y, first.z, m.id);
          w.setBlock(m.x, m.y, m.z, ID.AIR);
        }
      }
      this.mutating--;
      st.moved = null;
      st.extended = false;
      this.dirty = true;
    }

    /**
     * 漏斗：每个调度周期向下 / 朝向的容器或相邻漏斗转移 1 个物品
     */
    updateHoppers() {
      const w = this.world;
      const self = this;
      this.comps.forEach(function (st, key) {
        if (st.kind !== 'hopper') return;
        if (st.cool > 0) {
          st.cool--;
          if (st.cool > 0) return;
        }
        st.cool = HOPPER_INTERVAL;
        if (!st.items || st.items.size === 0) return;
        const p = w.decodeKey(key);
        const target = self.hopperTarget(p, st);
        if (!target) return;
        let itemKey = null;
        st.items.forEach(function (n, k) { if (itemKey === null) itemKey = k; });
        if (itemKey === null) return;
        if (!self.insertItem(target, itemKey, 1)) return;
        self.takeItem(st, itemKey, 1);
      });
    }

    /**
     * 计算漏斗的输送目标
     * @param {object} p 漏斗坐标
     * @param {object} st 漏斗状态
     * @returns {object|null} { kind:'container'|'hopper', key, rec? }
     */
    hopperTarget(p, st) {
      const w = this.world;
      let c;
      if (st.dir < 0) c = { x: p.x, y: p.y - 1, z: p.z };
      else {
        const f = dirXZ(st.dir);
        c = { x: p.x + f[0], y: p.y, z: p.z + f[1] };
      }
      if (!w.inBounds(c.x, c.y, c.z)) return null;
      const id = w.getBlock(c.x, c.y, c.z);
      const key = w.keyOf(c.x, c.y, c.z);
      if (this.comps.has(key) && this.comps.get(key).kind === 'hopper') {
        return { kind: 'hopper', key: key };
      }
      if (this.isContainer(id)) return { kind: 'container', key: key, rec: this.ensureContainer(key, id) };
      return null;
    }

    /**
     * 向容器或漏斗放入物品，空间不足返回 false
     * @param {object} target 目标
     * @param {string} itemKey 物品键
     * @param {number} count 数量
     * @returns {boolean} 是否放入成功
     */
    insertItem(target, itemKey, count) {
      const map = target.kind === 'hopper'
        ? (this.comps.get(target.key) || {}).items
        : target.rec.items;
      if (!map) return false;
      const cur = map.get(itemKey) || 0;
      if (cur >= STACK_LIMIT) {
        // 已有同类满堆时尝试占用新槽位
        if (map.size >= (target.kind === 'hopper' ? 5 : target.rec.cap)) return false;
        map.set(itemKey + '#' + (map.size + 1), count);
        return true;
      }
      map.set(itemKey, cur + count);
      return true;
    }

    /**
     * 从漏斗扣除物品
     * @param {object} st 漏斗状态
     * @param {string} itemKey 物品键
     * @param {number} count 数量
     */
    takeItem(st, itemKey, count) {
      const cur = st.items.get(itemKey) || 0;
      const left = cur - count;
      if (left > 0) st.items.set(itemKey, left);
      else st.items.delete(itemKey);
    }

    // ------------------------------------------------------------ 交互
    /**
     * 右键交互：拉杆开关、按钮按压、中继器换档、比较器换模式、活塞/漏斗转向
     * @param {{x:number,y:number,z:number}} hit 射线命中方块
     * @returns {string|null} 提示文案；null 表示不是红石元件、未处理
     */
    interact(hit) {
      const w = this.world;
      const id = w.getBlock(hit.x, hit.y, hit.z);
      if (this.isDust(id)) {
        return '红石粉由拉杆 / 火把 / 按钮等电源供能，右键无法直接通电';
      }
      const key = w.keyOf(hit.x, hit.y, hit.z);
      const st = this.comps.get(key);
      if (!st) return null;

      switch (st.kind) {
        case 'lever':
          st.on = !st.on;
          w.setPowered(hit.x, hit.y, hit.z, st.on);
          this.dirty = true;
          return '拉杆已' + (st.on ? '打开（输出 15）' : '关闭');
        case 'button':
          st.power = true;
          st.timer = st.duration;
          w.setPowered(hit.x, hit.y, hit.z, true);
          this.dirty = true;
          return '按钮按下：' + (st.duration / 10).toFixed(1) + ' 秒脉冲';
        case 'repeater':
          st.delay = st.delay >= 4 ? 1 : st.delay + 1;
          return '中继器延迟：' + st.delay + ' 档（' + (st.delay / 10).toFixed(1) + ' 秒）' +
            (st.locked ? '，当前被侧面锁存' : '');
        case 'comparator':
          st.mode = st.mode === 'compare' ? 'subtract' : 'compare';
          this.dirty = true;
          return '比较器模式：' + (st.mode === 'compare' ? '比较' : '减法');
        case 'piston':
          st.dir = (st.dir + 1) % 4;
          this.dirty = true;
          return '活塞朝向已旋转';
        case 'observer':
          st.dir = (st.dir + 1) % 4;
          this.dirty = true;
          return '观察者朝向已旋转';
        case 'hopper':
          st.dir = st.dir === -1 ? 0 : (st.dir >= 3 ? -1 : st.dir + 1);
          return '漏斗输出：' + (st.dir < 0 ? '向下' :
            ['东(+X)', '南(+Z)', '西(-X)', '北(-Z)'][st.dir]);
        default:
          return null;
      }
    }

    // ------------------------------------------------------------ 存档
    /**
     * 导出红石状态：只存不可从方块 ID 推导的部分（方向、延迟、模式、活塞、容器物品）
     * @returns {object} 可 JSON 序列化的状态
     */
    serialize() {
      const comps = [];
      this.comps.forEach(function (st, key) {
        // 第 5 位：拉杆/火把的开关、中继器的当前输出；其余元件不使用
        const active = st.kind === 'repeater' ? st.powered : st.on;
        const rec = [key, st.kind, st.dir | 0, st.delay | 0, st.mode || '', active ? 1 : 0, st.extended ? 1 : 0];
        if (st.kind === 'piston' && st.moved) {
          rec.push(st.moved.x, st.moved.y, st.moved.z, st.moved.id);
        } else {
          rec.push(-1, 0, 0, 0);
        }
        if (st.kind === 'hopper') {
          const items = [];
          st.items.forEach(function (n, k) { items.push(k, n); });
          rec.push(items);
        } else {
          rec.push([]);
        }
        comps.push(rec);
      });
      const containers = [];
      this.containers.forEach(function (rec, key) {
        const items = [];
        rec.items.forEach(function (n, k) { items.push(k, n); });
        containers.push([key, rec.cap, items]);
      });
      return { v: 1, comps: comps, containers: containers };
    }

    /**
     * 从存档恢复红石状态：先按当前世界方块重建登记，再覆盖方向/延迟/模式/物品
     * @param {object|null} data serialize() 的结果，旧存档缺失时传 null
     */
    restore(data) {
      this.levels.clear();
      this.comps.clear();
      this.containers.clear();
      this.dust.clear();
      this.dirty = true;
      this.acc = 0;

      // 从方块增量重建（只认当前确实存在的方块）
      const w = this.world;
      const self = this;
      w.delta.forEach(function (id, index) {
        if (index < 0 || index >= w.data.length) return;
        const cur = w.data[index];
        if (cur === ID.AIR) return;
        const p = w.decodeKey(index);
        const kind = KIND.get(cur);
        if (cur === DUST_ID) {
          if (self.dust.size < MAX_CELLS) self.dust.add(index);
          return;
        }
        if (kind) {
          const st = self.makeState(kind, cur);
          self.comps.set(index, st);
          return;
        }
        if (self.isContainer(cur)) self.ensureContainer(index, cur);
      });

      if (data && Array.isArray(data.comps)) {
        data.comps.forEach(function (rec) {
          if (!Array.isArray(rec) || rec.length < 3) return;
          const key = rec[0];
          const st = self.comps.get(key);
          if (!st) return;
          if (Number.isInteger(rec[2])) st.dir = rec[2];
          if (Number.isInteger(rec[3])) st.delay = Math.max(1, Math.min(4, rec[3] || 1));
          if (typeof rec[4] === 'string' && (rec[4] === 'compare' || rec[4] === 'subtract')) {
            st.mode = rec[4];
          }
          if (rec[5] === 1) {
            if (st.kind === 'lever' || st.kind === 'torch') st.on = true;
            if (st.kind === 'repeater') { st.powered = true; st.pending = 1; }
          }
          if (rec[6] === 1 && st.kind === 'piston') st.extended = true;
          if (st.kind === 'piston' && rec[7] >= 0) {
            st.moved = { x: rec[7], y: rec[8], z: rec[9], id: rec[10] };
          }
          if (st.kind === 'hopper' && Array.isArray(rec[11])) {
            for (let i = 0; i + 1 < rec[11].length; i += 2) {
              if (typeof rec[11][i] === 'string' && Number.isFinite(rec[11][i + 1])) {
                st.items.set(rec[11][i], rec[11][i + 1]);
              }
            }
          }
        });
      }

      if (data && Array.isArray(data.containers)) {
        data.containers.forEach(function (rec) {
          if (!Array.isArray(rec) || rec.length < 3) return;
          const key = rec[0];
          const cur = w.data[key];
          if (cur === undefined || cur === ID.AIR) return;
          let container = self.containers.get(key);
          if (!container) {
            if (!self.isContainer(cur)) return;
            container = self.ensureContainer(key, cur);
          }
          if (Number.isInteger(rec[1]) && rec[1] > 0) container.cap = rec[1];
          if (Array.isArray(rec[2])) {
            for (let i = 0; i + 1 < rec[2].length; i += 2) {
              if (typeof rec[2][i] === 'string' && Number.isFinite(rec[2][i + 1])) {
                container.items.set(rec[2][i], rec[2][i + 1]);
              }
            }
          }
        });
      }

      // 旧存档的 powered 集合可能包含已失效的亮态，交给下一次 tick 重新计算
      w.powered.clear();
      this.dirty = true;
    }

    /**
     * 清空全部红石状态（重新生成世界时调用）
     */
    reset() {
      this.levels.clear();
      this.comps.clear();
      this.containers.clear();
      this.dust.clear();
      this.dirty = true;
      this.acc = 0;
      this.ticks = 0;
    }
  }

  /**
   * 把方向索引转成三维偏移数组（只含水平方向），可直接传给 addDir
   * @param {number} dir 0 东 1 南 2 西 3 北
   * @returns {number[]} [dx, dy, dz]
   */
  function dirXZVector(dir) {
    const d = dirXZ(dir);
    return [d[0], 0, d[1]];
  }

  /**
   * 给测试与排查用的容器/漏斗操作接口
   */
  RedstoneManager.prototype.debugFillHopper = function (x, y, z, itemKey, count) {
    const st = this.comps.get(this.world.keyOf(x, y, z));
    if (!st || st.kind !== 'hopper') return false;
    st.items.set(itemKey, count);
    return true;
  };

  /**
   * 给测试与排查用的容器填充接口
   */
  RedstoneManager.prototype.debugFillContainer = function (x, y, z, itemKey, count) {
    const id = this.world.getBlock(x, y, z);
    if (!this.isContainer(id)) return false;
    const rec = this.ensureContainer(this.world.keyOf(x, y, z), id);
    rec.items.set(itemKey, count);
    this.dirty = true;
    return true;
  };

  /**
   * 给测试与排查用的容器内容读取
   */
  RedstoneManager.prototype.debugContainerItems = function (x, y, z) {
    const rec = this.containers.get(this.world.keyOf(x, y, z));
    if (!rec) return [];
    const out = [];
    rec.items.forEach(function (n, k) { out.push([k, n]); });
    return out;
  };

  Voxel.RedstoneManager = RedstoneManager;
})(window.Voxel = window.Voxel || {});
