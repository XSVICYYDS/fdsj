/**
 * fluid.js
 * 水与岩浆的流动模拟。
 * - 源方块（没有等级记录的液体）沿低处下灌，并在平地上按等级逐格衰减扩散；
 * - 流动格记录 1~上限 的等级，等级越大表示离源头越远（渲染时更矮更暗）；
 * - 只处理活跃格队列，不做全图扫描；每帧的处理量有上限，避免手机掉帧；
 * - 源被替换成固体或周围支撑消失后，等级链逐格回退，末端自然消退。
 */
(function (Voxel) {
  'use strict';

  const Blocks = Voxel.Blocks;
  const ID = Blocks.ID;

  /** 四向水平偏移（固定顺序，保证同一局面每次推演结果一致） */
  const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  /** 六向偏移（唤醒邻居用） */
  const DIRS6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  class FluidManager {
    /**
     * @param {Voxel.World} world 所属世界（每个维度一个实例）
     */
    constructor(world) {
      this.world = world;
      /** 岩浆方块 ID（目录方块，缺失时为 0，此时只处理水） */
      this.lavaId = Blocks.BY_KEY['minecraft:lava'] || 0;

      /** 每种液体的参数：最大等级、更新节拍、单批预算 */
      this.rules = new Map();
      this.rules.set(ID.WATER, { max: 7, interval: 0.1, batch: 10 });
      if (this.lavaId) this.rules.set(this.lavaId, { max: 4, interval: 0.32, batch: 4 });

      /** 活跃格：方块索引 -> { id, due } */
      this.pending = new Map();
      /** 虚拟时钟（秒），用于给活跃格排定到期时间 */
      this.now = 0;
      /** 每种液体的节拍累加器：id -> 秒 */
      this.acc = new Map();
      this.rules.forEach(function (rule, id) { this.acc.set(id, 0); }, this);
    }

    /**
     * 判断方块 ID 是否由本管理器模拟
     * @param {number} id 方块 ID
     * @returns {boolean} 是否液体
     */
    isFluid(id) {
      return this.rules.has(id);
    }

    /**
     * 读取某个方块的流体参数
     * @param {number} id 方块 ID
     * @returns {object|null} 参数对象
     */
    ruleFor(id) {
      return this.rules.get(id) || null;
    }

    /**
     * 判断目标位置能否被液体占据（空气、同类液体、可冲走的植物）
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     * @returns {boolean} 是否可流入
     */
    canFill(x, y, z) {
      const cur = this.world.getBlock(x, y, z);
      if (cur === ID.AIR) return true;
      const def = Blocks.DEF[cur];
      if (!def) return false;
      // 花草、睡莲等非固体装饰会被水流冲走
      return !!(def.cross || def.shape === 'lily');
    }

    /**
     * 把位置加入活跃队列；同一格重复唤醒时只保留最早的到期时间
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     * @param {number} id 液体方块 ID
     * @param {number} delay 延迟秒数
     */
    wake(x, y, z, id, delay) {
      const w = this.world;
      if (x < 0 || x >= w.W || z < 0 || z >= w.D || y < 0 || y >= w.H) return;
      if (!this.isFluid(id)) return;
      const key = w.index(x, y, z);
      if (this.pending.size > 4000 && !this.pending.has(key)) return; // 防御性上限
      const due = this.now + (delay || 0);
      const cur = this.pending.get(key);
      if (cur) {
        if (due < cur.due) cur.due = due;
        cur.id = id;
      } else {
        this.pending.set(key, { id: id, due: due });
      }
    }

    /**
     * 唤醒某位置自身及六个邻居中的液体，让它们重新判断支撑与扩散
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     */
    wakeNeighbors(x, y, z) {
      const w = this.world;
      for (let i = 0; i < DIRS6.length; i++) {
        const d = DIRS6[i];
        const nx = x + d[0], ny = y + d[1], nz = z + d[2];
        const id = w.getBlock(nx, ny, nz);
        if (this.isFluid(id)) this.wake(nx, ny, nz, id, 0);
      }
      const here = w.getBlock(x, y, z);
      if (this.isFluid(here)) this.wake(x, y, z, here, 0);
    }

    /**
     * 放置方块后通知：液体作为新源头激活；其他方块则唤醒邻居重算（例如把水源埋掉）
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     * @param {number} id 新方块 ID
     */
    onBlockPlaced(x, y, z, id) {
      if (this.isFluid(id)) {
        this.world.setFluidLevel(x, y, z, 0);
        this.wake(x, y, z, id, 0);
      }
      this.wakeNeighbors(x, y, z);
    }

    /**
     * 方块被挖掉后通知：唤醒周围液体，让它们灌入新空隙或回收失去支撑的流动格
     * @param {number} x 坐标
     * @param {number} y 坐标
     * @param {number} z 坐标
     */
    onBlockRemoved(x, y, z) {
      this.wakeNeighbors(x, y, z);
    }

    /**
     * 每帧推进：按液体各自的节拍分批处理已到期的活跃格
     * @param {number} dt 帧间隔秒数
     */
    update(dt) {
      if (this.pending.size === 0) return;
      this.now += dt;
      const self = this;
      this.rules.forEach(function (rule, id) {
        let acc = (self.acc.get(id) || 0) + dt;
        let guard = 0;
        // 单帧最多补三次节拍，避免掉帧后一次性爆发
        while (acc >= rule.interval && guard < 3) {
          acc -= rule.interval;
          self.stepFluid(id, rule);
          guard++;
        }
        self.acc.set(id, acc);
      });
    }

    /**
     * 处理某一液体的单批活跃格
     * @param {number} id 液体方块 ID
     * @param {object} rule 该液体的参数
     */
    stepFluid(id, rule) {
      let budget = rule.batch;
      const due = [];
      const self = this;
      // 先收集到期的格，避免在遍历中修改 Map 造成遗漏
      this.pending.forEach(function (entry, key) {
        if (entry.id === id && entry.due <= self.now && due.length < budget) due.push(key);
      });
      for (let i = 0; i < due.length; i++) {
        const key = due[i];
        if (!this.pending.has(key)) continue;
        this.pending.delete(key);
        this.processCell(key, id, rule);
      }
    }

    /**
     * 处理单个流体格：重算等级、决定继续扩散或消退
     * @param {number} key 方块索引
     * @param {number} id 液体方块 ID
     * @param {object} rule 该液体的参数
     */
    processCell(key, id, rule) {
      const w = this.world;
      const p = w.decodeKey(key);
      if (w.getBlock(p.x, p.y, p.z) !== id) {
        // 已经被别的方块替换，清理等级并唤醒周围
        w.setFluidLevel(p.x, p.y, p.z, 0);
        this.wakeNeighbors(p.x, p.y, p.z);
        return;
      }

      const rec = w.fluidLevels.get(key);
      const aboveSame = w.getBlock(p.x, p.y + 1, p.z) === id;
      let level;

      if (rec === undefined) {
        // 没有等级记录 = 源头，永不自然消退
        level = 0;
      } else if (aboveSame) {
        // 上方有同类液体：视为下落柱，等级固定为 1（渲染为满高）
        level = 1;
        if (level !== rec) w.setFluidLevel(p.x, p.y, p.z, level);
      } else {
        // 从四邻同类液体取最低等级，自身等级 = 最低等级 + 1
        let min = Infinity;
        for (let i = 0; i < DIRS4.length; i++) {
          const nx = p.x + DIRS4[i][0];
          const nz = p.z + DIRS4[i][1];
          if (w.getBlock(nx, p.y, nz) !== id) continue;
          const lv = w.fluidLevels.get(w.index(nx, p.y, nz));
          min = Math.min(min, lv === undefined ? 0 : lv);
        }
        if (min === Infinity) {
          this.dry(p);
          return;
        }
        level = min + 1;
        if (level > rule.max) {
          this.dry(p);
          return;
        }
        // 严格递减校验：必须有一个等级更低的邻居真正支撑自己。
        // 否则只可能是同级流动格互相“撑住”（源头已被挖掉），应当消退。
        if (min >= rec) {
          this.dry(p);
          return;
        }
        if (level !== rec) w.setFluidLevel(p.x, p.y, p.z, level);
      }

      this.spread(p, id, level, rule);
    }

    /**
     * 让一处液体向外扩散：优先向下灌，再按等级水平蔓延
     * @param {{x:number,y:number,z:number}} p 液体坐标
     * @param {number} id 液体方块 ID
     * @param {number} level 当前等级
     * @param {object} rule 该液体的参数
     */
    spread(p, id, level, rule) {
      const w = this.world;

      // 1) 优先向低处流：下方可占用时形成下落柱（等级 1）
      const bx = p.x, by = p.y - 1, bz = p.z;
      const downFree = w.getBlock(bx, by, bz) !== id && this.canFill(bx, by, bz);
      if (downFree) {
        w.setBlock(bx, by, bz, id);
        w.setFluidLevel(bx, by, bz, 1);
        this.wake(bx, by, bz, id, 0);
        // 流动中的水遇到落差只向下灌，不再在半空横向铺开；源头允许同时向四周漫出
        if (level > 0) return;
      }

      // 2) 末端等级不再横向蔓延，避免无限铺开
      if (level >= rule.max) return;

      const next = level + 1;
      for (let i = 0; i < DIRS4.length; i++) {
        const nx = p.x + DIRS4[i][0];
        const nz = p.z + DIRS4[i][1];
        const nId = w.getBlock(nx, p.y, nz);

        // 相邻已有同类液体：只有等级比预期更差时才下调，形成更短的路径
        if (nId === id) {
          const nKey = w.index(nx, p.y, nz);
          const nLv = w.fluidLevels.get(nKey);
          const effective = nLv === undefined ? 0 : nLv;
          if (effective > next) {
            w.setFluidLevel(nx, p.y, nz, next);
            this.wake(nx, p.y, nz, id, 0);
          }
          continue;
        }

        if (!this.canFill(nx, p.y, nz)) continue;
        if (!w.setBlock(nx, p.y, nz, id)) continue;
        w.setFluidLevel(nx, p.y, nz, next);
        this.wake(nx, p.y, nz, id, 0);
      }
    }

    /**
     * 消退一处失去支撑的流动格，并唤醒邻居继续级联回收
     * @param {{x:number,y:number,z:number}} p 坐标
     */
    dry(p) {
      const w = this.world;
      w.setBlock(p.x, p.y, p.z, ID.AIR);
      w.setFluidLevel(p.x, p.y, p.z, 0);
      this.wakeNeighbors(p.x, p.y, p.z);
    }
  }

  Voxel.FluidManager = FluidManager;
})(window.Voxel = window.Voxel || {});
