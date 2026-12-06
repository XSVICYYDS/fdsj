/**
 * inventory.js
 * 通用物品栏：36 个背包格（前 9 格为快捷栏）+ 4 个盔甲槽，支持堆叠、移动、装备与存档序列化。
 * 只保存物品键、数量与剩余耐久，不改变方块 ID 或世界存档结构。
 */
(function (Voxel) {
  'use strict';

  const SLOT_COUNT = 36;
  const ARMOR_SLOTS = ['head', 'chest', 'legs', 'feet'];

  class Inventory {
    /**
     * @param {object} [data] 序列化数据（读档时传入）
     */
    constructor(data) {
      this.slots = new Array(SLOT_COUNT).fill(null);
      this.armor = { head: null, chest: null, legs: null, feet: null };
      if (data) this.restore(data);
    }

    /**
     * 创建物品堆叠，耐久物品自动带满耐久
     * @param {string} key 物品键
     * @param {number} count 数量
     * @param {number} [durability] 指定剩余耐久
     * @returns {object|null} 堆叠对象
     */
    static makeStack(key, count, durability) {
      const def = Voxel.ItemRegistry.get(key);
      if (!def) return null;
      const stack = { key: key, count: Math.max(1, Math.min(def.maxStack, count || 1)) };
      if (def.durability) stack.d = Number.isFinite(durability) ? durability : def.durability;
      return stack;
    }

    /**
     * 取指定格子的堆叠
     * @param {number} index 格子下标 0~35
     * @returns {object|null} 堆叠
     */
    get(index) {
      return this.slots[index] || null;
    }

    /**
     * 直接设置格子内容
     * @param {number} index 格子下标
     * @param {object|null} stack 堆叠
     */
    set(index, stack) {
      if (index >= 0 && index < SLOT_COUNT) this.slots[index] = stack || null;
    }

    /**
     * 向背包添加物品：先补已有堆叠，再占用空格；返回放不下的数量
     * @param {string} key 物品键
     * @param {number} count 数量
     * @param {number} [durability] 耐久
     * @returns {number} 未放入的数量
     */
    add(key, count, durability) {
      const def = Voxel.ItemRegistry.get(key);
      if (!def) return count;
      let left = Math.max(0, Math.floor(count));
      const max = def.maxStack;

      // 可堆叠物品优先补满已有堆叠
      if (max > 1) {
        for (let i = 0; i < SLOT_COUNT && left > 0; i++) {
          const stack = this.slots[i];
          if (!stack || stack.key !== key) continue;
          const room = max - stack.count;
          if (room <= 0) continue;
          const put = Math.min(room, left);
          stack.count += put;
          left -= put;
        }
      }
      // 再占用空格；耐久物品每件独立占一格
      for (let i = 0; i < SLOT_COUNT && left > 0; i++) {
        if (this.slots[i]) continue;
        const put = max > 1 ? Math.min(max, left) : 1;
        this.slots[i] = Inventory.makeStack(key, put, durability);
        left -= put;
      }
      return left;
    }

    /**
     * 从格子移除指定数量；数量归零时清空格子
     * @param {number} index 格子下标
     * @param {number} [count] 移除数量
     * @returns {object|null} 被移除的堆叠（数量为实际移除数）
     */
    removeAt(index, count) {
      const stack = this.slots[index];
      if (!stack) return null;
      const take = Math.max(1, Math.min(stack.count, count || 1));
      const removed = { key: stack.key, count: take };
      if (stack.d !== undefined) removed.d = stack.d;
      stack.count -= take;
      if (stack.count <= 0) this.slots[index] = null;
      return removed;
    }

    /**
     * 扣除指定物品数量（用于吃食物、消耗箭矢等）
     * @param {string} key 物品键
     * @param {number} count 数量
     * @returns {boolean} 是否足够并扣除
     */
    consume(key, count) {
      let need = count;
      for (let i = 0; i < SLOT_COUNT && need > 0; i++) {
        const stack = this.slots[i];
        if (!stack || stack.key !== key) continue;
        const take = Math.min(stack.count, need);
        stack.count -= take;
        need -= take;
        if (stack.count <= 0) this.slots[i] = null;
      }
      return need <= 0;
    }

    /**
     * 统计某物品的总数量
     * @param {string} key 物品键
     * @returns {number} 数量
     */
    count(key) {
      let total = 0;
      this.slots.forEach(function (stack) {
        if (stack && stack.key === key) total += stack.count;
      });
      return total;
    }

    /**
     * 移动或交换两个格子（拖放 / 点选移动共用）
     * @param {number} from 来源格子
     * @param {number} to 目标格子
     * @returns {boolean} 是否发生变化
     */
    move(from, to) {
      if (from === to || from < 0 || to < 0 || from >= SLOT_COUNT || to >= SLOT_COUNT) return false;
      const a = this.slots[from];
      const b = this.slots[to];
      if (!a) return false;
      if (b && b.key === a.key && Voxel.ItemRegistry.get(a.key).maxStack > 1) {
        const room = Voxel.ItemRegistry.get(a.key).maxStack - b.count;
        const put = Math.min(room, a.count);
        b.count += put;
        a.count -= put;
        if (a.count <= 0) this.slots[from] = null;
      } else {
        this.slots[from] = b || null;
        this.slots[to] = a;
      }
      return true;
    }

    /**
     * 把堆叠装备到对应盔甲槽；返回被替换下来的旧装备
     * @param {object} stack 盔甲堆叠
     * @returns {object|null} 旧装备
     */
    equipArmor(stack) {
      const def = stack && Voxel.ItemRegistry.get(stack.key);
      if (!def || !def.armor) return null;
      const slot = def.armor.slot;
      const old = this.armor[slot];
      this.armor[slot] = stack;
      return old;
    }

    /**
     * 卸下指定盔甲槽
     * @param {string} slot 装备槽
     * @returns {object|null} 卸下的装备
     */
    unequipArmor(slot) {
      const old = this.armor[slot];
      this.armor[slot] = null;
      return old;
    }

    /** 当前盔甲总防御值 */
    armorPoints() {
      let total = 0;
      ARMOR_SLOTS.forEach((slot) => {
        const stack = this.armor[slot];
        const def = stack && Voxel.ItemRegistry.get(stack.key);
        if (def && def.armor) total += def.armor.defense;
      });
      return total;
    }

    /**
     * 盔甲受击磨损：每次受伤随机磨损一件装备 1 点
     * @returns {string[]} 本次损坏的装备名
     */
    damageArmor() {
      const broken = [];
      const worn = ARMOR_SLOTS.filter((slot) => this.armor[slot]);
      if (!worn.length) return broken;
      const slot = worn[Math.floor(Math.random() * worn.length)];
      const stack = this.armor[slot];
      const def = Voxel.ItemRegistry.get(stack.key);
      if (!def || !def.durability) return broken;
      stack.d = Math.max(0, (stack.d === undefined ? def.durability : stack.d) - 1);
      if (stack.d <= 0) {
        this.armor[slot] = null;
        broken.push(def.name);
      }
      return broken;
    }

    /** 序列化为存档 JSON：只保存键、数量与耐久 */
    serialize() {
      const pack = function (stack) {
        if (!stack) return null;
        const out = { k: stack.key, c: stack.count };
        if (stack.d !== undefined) out.d = stack.d;
        return out;
      };
      return {
        slots: this.slots.map(pack),
        armor: {
          head: pack(this.armor.head), chest: pack(this.armor.chest),
          legs: pack(this.armor.legs), feet: pack(this.armor.feet)
        }
      };
    }

    /**
     * 从存档恢复；兼容旧版只有 slots 数组或空数据
     * @param {object} data 序列化数据
     */
    restore(data) {
      const unpack = function (raw) {
        if (!raw || !raw.k) return null;
        const def = Voxel.ItemRegistry.get(raw.k);
        if (!def) return null;
        const stack = { key: raw.k, count: Math.max(1, Math.min(def.maxStack, raw.c || 1)) };
        if (def.durability) stack.d = Number.isFinite(raw.d) ? Math.max(0, raw.d) : def.durability;
        return stack;
      };
      if (Array.isArray(data.slots)) {
        for (let i = 0; i < SLOT_COUNT; i++) this.slots[i] = unpack(data.slots[i]);
      }
      const armor = data.armor || {};
      ARMOR_SLOTS.forEach((slot) => { this.armor[slot] = unpack(armor[slot]); });
    }

    /**
     * 新世界初始物品：9 格常用方块 + 一套石质工具、食物与皮革盔甲
     * @returns {Inventory} 初始背包
     */
    static createDefault() {
      const inv = new Inventory();
      const Blocks = Voxel.Blocks;
      // 前 6 格常用方块，后 3 格给石质工具，保证新档可以直接挖掘与战斗
      for (let i = 0; i < 6 && i < Blocks.HOTBAR.length; i++) {
        inv.set(i, Inventory.makeStack('block_' + Blocks.HOTBAR[i], 64));
      }
      inv.set(6, Inventory.makeStack('stone_pickaxe', 1));
      inv.set(7, Inventory.makeStack('stone_axe', 1));
      inv.set(8, Inventory.makeStack('stone_sword', 1));

      const torch = Voxel.ItemRegistry.byName('火把');
      const extras = [
        'bread', torch ? torch.key : 'block_1',
        'leather_head', 'leather_chest', 'leather_legs', 'leather_feet'
      ];
      extras.forEach(function (key) {
        const def = Voxel.ItemRegistry.get(key);
        if (!def) return;
        const count = key === 'bread' ? 8 : def.name === '火把' ? 32 : 1;
        inv.add(key, count);
      });
      return inv;
    }

    /**
     * 旧版存档迁移：保留旧武器耐久，把 11 件武器与初始物资放进背包
     * @param {object} legacy 旧存档 state 字段
     * @returns {Inventory} 迁移后的背包
     */
    static fromLegacy(legacy) {
      const inv = Inventory.createDefault();
      const durability = (legacy && legacy.itemDurability) || {};
      (Voxel.Weapons ? Voxel.Weapons.LIST : []).forEach(function (w) {
        const def = Voxel.ItemRegistry.get(w.key);
        if (!def) return;
        const d = Number.isFinite(durability[w.key]) ? durability[w.key] : def.durability;
        // 默认工具已占格时只更新耐久，避免旧档迁移出现重复武器
        let existing = null;
        for (let i = 0; i < SLOT_COUNT; i++) {
          const stack = inv.slots[i];
          if (stack && stack.key === w.key) { existing = stack; break; }
        }
        if (existing) existing.d = d;
        else inv.add(w.key, 1, d);
      });
      return inv;
    }
  }

  Inventory.SLOT_COUNT = SLOT_COUNT;
  Inventory.ARMOR_SLOTS = ARMOR_SLOTS;
  Voxel.Inventory = Inventory;
})(window.Voxel = window.Voxel || {});
