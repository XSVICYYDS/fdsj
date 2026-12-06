/**
 * ui.js
 * 游戏 HUD、9 格快捷栏与 1001 方块背包。
 * 背包按 45 格分页渲染，避免一次创建大量 DOM；支持分类、中文名/编号搜索与详情预览。
 */
(function (Voxel) {
  'use strict';

  /** 世界百科分类顺序（与界面页签一致） */
  const CODEX_TABS = ['总览', '群系', '生物', '物品', '结构', '机制', '红石'];

  class UI {
    /**
     * @param {object} blocks Voxel.Blocks 方块注册表
     */
    constructor(blocks) {
      this.blocks = blocks;
      this.pageSize = blocks.PAGE_SIZE || 9;
      this.invPageSize = 45;
      this.page = 0;
      this.invPage = 0;
      this.selected = 0;
      this.selectedSlot = 0;
      this.category = '全部';
      this.query = '';
      this.filtered = [];
      this.invItems = [];
      this.slots = [];
      this.onPick = null;
      this.onClose = null;
      /** 通用物品栏实例（由 main.js 注入） */
      this.inventory = null;
      /** 背包 / 物品库视图 */
      this.invView = 'pack';
      /** 点选移动时暂存的堆叠 */
      this.cursorStack = null;
      /** 桌面拖放来源 */
      this.dragFrom = null;
      /** 物品库当前预览的物品键 */
      this.selectedKey = null;
      this.ownedSlots = [];
      this.armorSlots = [];
      /** 加入物品回调（由 main.js 设置） */
      this.onAddItem = null;
      /** 背包内容变化回调 */
      this.onInventoryChange = null;
      /** 关闭时归还光标堆叠 */
      this.onReturnCursor = null;
      /** 交互面板关闭回调（由 main.js 设置） */
      this.onInteractClose = null;
      this.toastTimer = null;

      const ids = [
        'overlay', 'overlay-title', 'overlay-sub', 'loading', 'loading-bar', 'loading-text',
        'start-btn', 'error-box', 'hud-pos', 'hud-fps', 'hud-block', 'hotbar',
        'hotbar-name', 'hotbar-page', 'inventory', 'inventory-grid', 'inventory-search',
        'inventory-count', 'inventory-categories', 'inventory-prev', 'inventory-next',
        'inventory-page', 'inventory-close', 'inventory-equip', 'inventory-preview',
        'inventory-selected-name', 'inventory-selected-meta', 'inventory-selected-desc',
        'inventory-selected-stats', 'dig-progress', 'toast',
        'hud-mode', 'hud-time', 'hud-health', 'hud-dim', 'hud-biome', 'mode-select',
        'interact', 'interact-title', 'interact-desc', 'interact-resources',
        'interact-body', 'interact-actions', 'interact-close',
        'save-btn', 'load-btn', 'save-status', 'export-btn', 'import-btn', 'import-file',
        'hand-bar', 'hand-switch', 'hand-label', 'hand-durability', 'hand-arrows', 'bow-charge',
        'codex', 'codex-close', 'codex-search', 'codex-tabs', 'codex-body',
        'codex-count', 'codex-summary', 'codex-btn',
        'inventory-mode-tabs', 'inventory-total', 'inventory-pack', 'inventory-armor',
        'inventory-armor-points', 'inventory-owned', 'inventory-pack-count', 'inventory-cursor'
      ];
      this.el = {};
      ids.forEach((id) => {
        const key = id.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
        this.el[key] = document.getElementById(id);
      });

      this.buildHotbar();
      this.buildInventory();
      this.buildCodex();

      // 交互面板：关闭按钮与点击遮罩都交回 main.js 处理（需要重新锁定鼠标）
      this.el.interactClose.addEventListener('click', () => {
        if (typeof this.onInteractClose === 'function') this.onInteractClose();
      });
      this.el.interact.addEventListener('click', (e) => {
        if (e.target === this.el.interact && typeof this.onInteractClose === 'function') {
          this.onInteractClose();
        }
      });
      this.setHealth(20, 20);
    }

    /**
     * 创建固定 9 格快捷栏，翻页时只更新图标而不重复创建节点
     */
    buildHotbar() {
      this.el.hotbar.innerHTML = '';
      this.slots = [];
      for (let i = 0; i < this.pageSize; i++) {
        const slot = document.createElement('div');
        slot.className = 'slot';
        const img = document.createElement('img');
        img.alt = '';
        img.draggable = false;
        const num = document.createElement('span');
        num.className = 'num';
        num.textContent = String(i + 1);
        const count = document.createElement('span');
        count.className = 'count';
        count.textContent = '';
        slot.appendChild(img);
        slot.appendChild(num);
        slot.appendChild(count);
        this.el.hotbar.appendChild(slot);
        this.slots.push(slot);
      }
    }

    /**
     * 初始化物品栏：背包视图（36 格 + 4 装备槽）与物品库（约 1255 条注册表）
     */
    buildInventory() {
      const Items = Voxel.ItemRegistry;
      if (this.el.inventoryTotal) this.el.inventoryTotal.textContent = Items ? Items.size : 0;

      // 视图切换：背包 / 物品库
      Array.from(this.el.inventoryModeTabs.querySelectorAll('.category-btn')).forEach((button) => {
        button.addEventListener('click', () => this.setInvView(button.dataset.view));
      });

      const categories = Items ? Items.CATEGORIES : ['全部'].concat(this.blocks.CATEGORIES);
      this.el.inventoryCategories.innerHTML = '';
      categories.forEach((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'category-btn';
        const count = Items ? (name === '全部' ? Items.size :
          Items.LIST.filter((entry) => entry.category === name).length) :
          (name === '全部' ? this.blocks.HOTBAR.length : 0);
        button.textContent = name + ' ' + count;
        button.dataset.category = name;
        button.addEventListener('click', () => {
          this.category = name;
          this.invPage = 0;
          this.renderInventory();
        });
        this.el.inventoryCategories.appendChild(button);
      });

      this.el.inventorySearch.addEventListener('input', (e) => {
        this.query = e.target.value.trim().toLowerCase();
        this.invPage = 0;
        this.renderInventory();
      });
      this.el.inventoryPrev.addEventListener('click', () => this.flipInventory(-1));
      this.el.inventoryNext.addEventListener('click', () => this.flipInventory(1));
      this.el.inventoryClose.addEventListener('click', () => {
        this.returnCursor();
        if (typeof this.onClose === 'function') this.onClose();
      });
      this.el.inventoryEquip.addEventListener('click', () => {
        if (!this.selectedKey || typeof this.onAddItem !== 'function') return;
        this.onAddItem(this.selectedKey);
      });

      // 4 个盔甲装备槽
      const armorLabels = { head: '头盔', chest: '胸甲', legs: '护腿', feet: '靴子' };
      this.el.inventoryArmor.innerHTML = '';
      this.armorSlots = [];
      ['head', 'chest', 'legs', 'feet'].forEach((slot) => {
        const node = this.makePackSlot(-1, 'armor-slot');
        node.dataset.armor = slot;
        node.querySelector('.inv-slot-label').textContent = armorLabels[slot];
        node.addEventListener('click', () => this.clickArmorSlot(slot));
        node.addEventListener('dragover', (e) => e.preventDefault());
        node.addEventListener('drop', (e) => {
          e.preventDefault();
          if (this.dragFrom && this.dragFrom.type === 'owned') this.equipFromSlot(this.dragFrom.index, slot);
          this.dragFrom = null;
        });
        this.el.inventoryArmor.appendChild(node);
        this.armorSlots.push(node);
      });

      // 36 个背包格；前 9 格显示 1~9 快捷栏编号
      this.el.inventoryOwned.innerHTML = '';
      this.ownedSlots = [];
      for (let i = 0; i < 36; i++) {
        const node = this.makePackSlot(i, i < 9 ? 'hotbar-slot' : '');
        if (i < 9) node.querySelector('.inv-slot-label').textContent = String(i + 1);
        node.addEventListener('click', () => this.clickOwnedSlot(i));
        node.addEventListener('dragover', (e) => e.preventDefault());
        node.addEventListener('dragstart', (e) => {
          const stack = this.inventory && this.inventory.get(i);
          if (!stack) { e.preventDefault(); return; }
          this.dragFrom = { type: 'owned', index: i };
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        });
        node.addEventListener('drop', (e) => {
          e.preventDefault();
          if (!this.dragFrom) return;
          if (this.dragFrom.type === 'owned' && this.dragFrom.index !== i) {
            this.inventory.move(this.dragFrom.index, i);
            this.afterPackChange();
          } else if (this.dragFrom.type === 'armor') {
            this.unequipToSlot(this.dragFrom.index, i);
          }
          this.dragFrom = null;
        });
        node.draggable = true;
        this.el.inventoryOwned.appendChild(node);
        this.ownedSlots.push(node);
      }
    }

    /**
     * 创建一个背包格子 DOM
     * @param {number} index 背包下标（装备槽为 -1）
     * @param {string} extraClass 额外样式
     * @returns {HTMLElement} 格子节点
     */
    makePackSlot(index, extraClass) {
      const node = document.createElement('div');
      node.className = 'inv-slot ' + (extraClass || '');
      node.dataset.index = String(index);
      const label = document.createElement('span');
      label.className = 'inv-slot-label';
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.hidden = true;
      const name = document.createElement('span');
      name.className = 'inv-slot-name';
      const count = document.createElement('span');
      count.className = 'inv-slot-count';
      node.appendChild(label);
      node.appendChild(img);
      node.appendChild(name);
      node.appendChild(count);
      return node;
    }

    /**
     * 设置当前物品栏实例与快捷栏选中格
     * @param {object} inv Inventory 实例
     * @param {number} selected 快捷栏下标 0~8
     */
    setInventory(inv, selected) {
      this.inventory = inv;
      this.selectedSlot = Number.isFinite(selected) ? selected : 0;
    }

    /**
     * 切换背包 / 物品库视图
     * @param {'pack'|'library'} view 视图键
     */
    setInvView(view) {
      this.invView = view === 'library' ? 'library' : 'pack';
      this.el.inventory.classList.toggle('pack-mode', this.invView === 'pack');
      Array.from(this.el.inventoryModeTabs.querySelectorAll('.category-btn')).forEach((button) => {
        button.classList.toggle('active', button.dataset.view === this.invView);
      });
      if (this.invView === 'pack') this.renderPack();
      else this.renderInventory();
    }

    /**
     * 刷新快捷栏 9 格：图标、数量、耐久与选中高亮
     * @param {object} inv Inventory 实例
     * @param {number} selected 选中格 0~8
     */
    renderHotbar(inv, selected) {
      this.setInventory(inv, selected);
      this.slots.forEach((slot, i) => {
        const stack = inv ? inv.get(i) : null;
        const def = stack ? Voxel.ItemRegistry.get(stack.key) : null;
        const img = slot.querySelector('img');
        const count = slot.querySelector('.count');
        const oldBar = slot.querySelector('.dur-bar');
        if (oldBar) oldBar.remove();
        if (!stack || !def) {
          img.removeAttribute('src');
          img.alt = '';
          if (count) count.textContent = '';
          slot.title = '空槽位 ' + (i + 1);
          slot.classList.toggle('active', i === selected);
          slot.classList.add('empty');
          return;
        }
        slot.classList.remove('empty');
        img.src = Voxel.ItemRegistry.getIcon(def);
        img.alt = def.name;
        if (count) count.textContent = stack.count > 1 ? String(stack.count) : '';
        slot.title = def.name + ' ×' + stack.count + '（数字键 ' + (i + 1) + '）';
        slot.classList.toggle('active', i === selected);
        if (def.durability && stack.d !== undefined) {
          const ratio = Math.max(0, stack.d / def.durability);
          if (ratio < 0.35) {
            const bar = document.createElement('span');
            bar.className = 'dur-bar';
            const fill = document.createElement('i');
            fill.style.display = 'block';
            fill.style.height = '100%';
            fill.style.width = Math.max(6, Math.round(ratio * 100)) + '%';
            fill.style.background = ratio > 0.2 ? '#e8c243' : '#e05a4a';
            bar.appendChild(fill);
            slot.appendChild(bar);
          }
        }
      });

      const stack = inv ? inv.get(selected) : null;
      const def = stack ? Voxel.ItemRegistry.get(stack.key) : null;
      this.el.hudBlock.textContent = def ? def.name + (stack.count > 1 ? ' ×' + stack.count : '') : '空手';
      this.el.hotbarName.textContent = def ? def.name + ' · ' + def.category : '空手 · 挖方块或打开物品库';
      this.el.hotbarPage.textContent = '快捷栏 ' + (selected + 1) + ' / 9 · 数字键选择 · E 打开物品栏';
    }

    /**
     * 刷新背包视图：格子内容、装备槽、防御值与光标堆叠
     */
    renderPack() {
      if (!this.inventory) return;
      let used = 0;
      this.ownedSlots.forEach((node, i) => {
        const stack = this.inventory.get(i);
        if (stack) used++;
        this.paintPackSlot(node, stack);
      });
      ['head', 'chest', 'legs', 'feet'].forEach((slot, i) => {
        this.paintPackSlot(this.armorSlots[i], this.inventory.armor[slot]);
      });
      this.el.inventoryArmorPoints.textContent = '防御 ' + this.inventory.armorPoints();
      this.el.inventoryPackCount.textContent = used + ' / 36';
      if (this.cursorStack) {
        const def = Voxel.ItemRegistry.get(this.cursorStack.key);
        this.el.inventoryCursor.hidden = false;
        this.el.inventoryCursor.textContent = '手持：' + (def ? def.name : '?') +
          ' ×' + this.cursorStack.count + ' · 点击目标格放下';
      } else {
        this.el.inventoryCursor.hidden = true;
      }
    }

    /**
     * 把堆叠画到一个格子里
     * @param {HTMLElement} node 格子
     * @param {object|null} stack 堆叠
     */
    paintPackSlot(node, stack) {
      const img = node.querySelector('img');
      const name = node.querySelector('.inv-slot-name');
      const count = node.querySelector('.inv-slot-count');
      const oldBar = node.querySelector('.dur-bar');
      if (oldBar) oldBar.remove();
      const def = stack ? Voxel.ItemRegistry.get(stack.key) : null;
      if (!def) {
        img.hidden = true;
        img.removeAttribute('src');
        name.textContent = '';
        count.textContent = '';
        node.title = '空槽位';
        return;
      }
      img.hidden = false;
      img.src = Voxel.ItemRegistry.getIcon(def);
      img.alt = def.name;
      name.textContent = def.name;
      count.textContent = stack.count > 1 ? String(stack.count) : '';
      node.title = def.name + ' ×' + stack.count;
      if (def.durability && stack.d !== undefined) {
        const bar = document.createElement('span');
        bar.className = 'dur-bar';
        const fill = document.createElement('i');
        const ratio = Math.max(0, stack.d / def.durability);
        fill.style.width = Math.max(4, Math.round(ratio * 100)) + '%';
        fill.style.background = ratio > 0.35 ? '#b7df72' : ratio > 0.15 ? '#e8c243' : '#e05a4a';
        bar.appendChild(fill);
        node.appendChild(bar);
      }
    }

    /**
     * 点击背包格：无光标时拿起，有光标时放下/合并/交换
     * @param {number} index 背包下标
     */
    clickOwnedSlot(index) {
      if (!this.inventory) return;
      if (!this.cursorStack) {
        const stack = this.inventory.get(index);
        if (!stack) return;
        this.cursorStack = stack;
        this.inventory.set(index, null);
      } else if (!this.inventory.get(index)) {
        this.inventory.set(index, this.cursorStack);
        this.cursorStack = null;
      } else {
        const target = this.inventory.get(index);
        const def = Voxel.ItemRegistry.get(target.key);
        if (target.key === this.cursorStack.key && def.maxStack > 1) {
          const room = def.maxStack - target.count;
          const put = Math.min(room, this.cursorStack.count);
          target.count += put;
          this.cursorStack.count -= put;
          if (this.cursorStack.count <= 0) this.cursorStack = null;
        } else {
          this.inventory.set(index, this.cursorStack);
          this.cursorStack = target;
        }
      }
      this.afterPackChange();
    }

    /**
     * 点击盔甲槽：空光标时卸下，有光标时装备匹配部位
     * @param {string} slot 装备槽
     */
    clickArmorSlot(slot) {
      if (!this.inventory) return;
      if (!this.cursorStack) {
        const old = this.inventory.unequipArmor(slot);
        if (old) this.cursorStack = old;
      } else {
        const def = Voxel.ItemRegistry.get(this.cursorStack.key);
        if (!def || !def.armor || def.armor.slot !== slot) {
          this.toast('该物品不能装备到' + ({ head: '头盔', chest: '胸甲', legs: '护腿', feet: '靴子' }[slot]) + '槽');
          return;
        }
        const old = this.inventory.equipArmor(this.cursorStack);
        this.cursorStack = old || null;
      }
      this.afterPackChange();
    }

    /**
     * 从背包装备到盔甲槽（桌面拖放）
     * @param {number} index 背包下标
     * @param {string} slot 装备槽
     */
    equipFromSlot(index, slot) {
      if (!this.inventory) return;
      const stack = this.inventory.get(index);
      const def = stack && Voxel.ItemRegistry.get(stack.key);
      if (!def || !def.armor || def.armor.slot !== slot) return;
      this.inventory.set(index, null);
      const old = this.inventory.equipArmor(stack);
      if (old) this.inventory.set(index, old);
      this.afterPackChange();
    }

    /**
     * 把盔甲槽装备卸到指定背包格（桌面拖放）
     * @param {string} slot 装备槽
     * @param {number} index 背包下标
     */
    unequipToSlot(slot, index) {
      if (!this.inventory) return;
      if (this.inventory.get(index)) return;
      const old = this.inventory.unequipArmor(slot);
      if (old) this.inventory.set(index, old);
      this.afterPackChange();
    }

    /** 背包变化后重绘并通知主逻辑 */
    afterPackChange() {
      this.renderPack();
      if (this.inventory) this.renderHotbar(this.inventory, this.selectedSlot);
      if (typeof this.onInventoryChange === 'function') this.onInventoryChange();
    }

    /** 关闭物品栏时把光标堆叠放回背包，放不下则直接塞入第一个空格 */
    returnCursor() {
      if (!this.cursorStack || !this.inventory) return;
      const stack = this.cursorStack;
      const left = this.inventory.add(stack.key, stack.count, stack.d);
      if (left > 0 && typeof this.onReturnCursor === 'function') this.onReturnCursor(stack);
      this.cursorStack = null;
    }

    /**
     * 初始化世界百科：分类页签、搜索框、入口按钮与关闭事件
     * 数据来自 Voxel.ContentData，仅用于展示，不写回世界或存档。
     */
    buildCodex() {
      const data = Voxel.ContentData;
      this.codexData = data || null;
      this.codexTab = '总览';
      this.codexQuery = '';
      /** 本站已实装条目：用于在资料清单中标注，不改变任何玩法数据 */
      this.codexInstalled = {
        biomes: new Set([
          'plains', 'forest', 'desert', 'snowy_plains', 'windswept_hills',
          'nether_wastes', 'soul_sand_valley', 'crimson_forest', 'warped_forest', 'basalt_deltas',
          'end_highlands', 'end_barrens', 'end_midlands', 'small_end_islands'
        ]),
        // 生物图鉴的「已实装」标记直接取当前生物属性表，新增物种无需再手改清单
        mobs: new Set(Object.keys(Voxel.MOB_DEFS || {})),
        structures: new Set(['村庄 Village'])
      };

      if (!data) {
        this.el.codexBtn.disabled = true;
        this.el.codexBtn.textContent = '世界百科数据未加载';
        return;
      }

      const totalBiomes = data.biomes.overworld.length + data.biomes.nether.length + data.biomes.end.length;
      const totalMobs = Object.keys(data.mobs).reduce(function (sum, key) {
        return sum + data.mobs[key].length;
      }, 0);
      // 清单 meta 的 80 指生存生物；载具/投射物/展示等非生物实体另外统计
      this.codexLivingMobs = ['被动与友好', '中立', '敌对', 'BOSS'].reduce(function (sum, key) {
        return sum + (data.mobs[key] ? data.mobs[key].length : 0);
      }, 0);
      this.codexEntityTotal = totalMobs;
      const totalStructures = Object.keys(data.structures).reduce(function (sum, key) {
        return sum + data.structures[key].length;
      }, 0);
      this.el.codexCount.textContent = totalBiomes + ' 群系 · ' + this.codexLivingMobs + ' 生物 · ' + totalStructures + ' 结构';

      this.el.codexTabs.innerHTML = '';
      CODEX_TABS.forEach((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'category-btn';
        button.dataset.tab = name;
        button.textContent = name;
        button.addEventListener('click', () => {
          this.codexTab = name;
          this.renderCodex();
        });
        this.el.codexTabs.appendChild(button);
      });

      this.el.codexSearch.addEventListener('input', (e) => {
        this.codexQuery = e.target.value.trim().toLowerCase();
        this.renderCodex();
      });
      this.el.codexClose.addEventListener('click', () => this.closeCodex());
      this.el.codex.addEventListener('click', (e) => {
        if (e.target === this.el.codex) this.closeCodex();
      });
      this.el.codexBtn.addEventListener('click', () => this.openCodex());
      this.renderCodex();
    }

    /** 打开世界百科并重置搜索词（入口位于开始 / 暂停面板） */
    openCodex() {
      if (!this.codexData) return;
      this.codexQuery = '';
      this.el.codexSearch.value = '';
      this.el.codex.classList.add('visible');
      document.body.classList.add('codex-open');
      this.renderCodex();
      // 手机端不自动聚焦，避免弹出软键盘挤压百科布局
      if (!document.body.classList.contains('mobile-mode')) this.el.codexSearch.focus();
    }

    /** 关闭世界百科并释放搜索焦点 */
    closeCodex() {
      this.el.codex.classList.remove('visible');
      document.body.classList.remove('codex-open');
      this.el.codexSearch.blur();
    }

    /**
     * 按当前页签或搜索词收集百科条目
     * @param {string} tab 页签名
     * @returns {object[]} 条目数组：title/meta/desc/group/chips/badge
     */
    codexEntries(tab) {
      const d = this.codexData;
      const out = [];
      const dimZh = { overworld: '主世界', nether: '下界', end: '末地' };
      const dimKeys = ['overworld', 'nether', 'end'];

      if (tab === '总览') {
        out.push({
          title: d.meta.title,
          meta: d.meta.gameVersion + ' · ' + d.meta.loader,
          desc: d.meta.note,
          chips: [
            '方块 ' + d.meta.counts.blocks,
            '物品 ' + d.meta.counts.itemsRegistry,
            '生物 ' + d.meta.counts.mobs,
            '实体条目 ' + this.codexEntityTotal,
            '群系 ' + d.meta.counts.biomes,
            '维度 ' + d.meta.counts.dimensions
          ],
          group: '清单概况'
        });
        d.dimensions.forEach((dim) => {
          out.push({
            title: dim.zh,
            meta: dim.id,
            desc: dim.desc,
            chips: dim.features,
            badge: '本站已实装',
            group: '维度'
          });
        });
        out.push({
          title: '本站实装范围',
          meta: '体素工坊',
          desc: '1001 种可放置方块、3 个维度、14 个群系、12 种生物、11 种武器。' +
            '清单中其余原版内容（合成、附魔、酿造、红石逻辑、多数结构与生物）仅作资料展示，' +
            '不会出现在世界生成或存档中。',
          group: '说明'
        });
        out.push({
          title: 'Forge 加载器',
          meta: d.forge.loader,
          desc: d.forge.how_it_works.join('；') + '。' + d.forge.scope_note,
          group: '说明'
        });
        return out;
      }

      if (tab === '群系') {
        dimKeys.forEach((key) => {
          d.biomes[key].forEach((b) => {
            out.push({
              title: b.zh,
              meta: dimZh[key] + ' · ' + b.id + ' · ' + b.category + ' · 温度 ' + b.temperature,
              desc: '降水：' + (b.precipitation ? '有' : '无') + '。',
              group: dimZh[key],
              badge: this.codexInstalled.biomes.has(b.id) ? '本站已实装' : ''
            });
          });
        });
        return out;
      }

      if (tab === '生物') {
        Object.keys(d.mobs).forEach((group) => {
          d.mobs[group].forEach((m) => {
            out.push({
              title: m.zh,
              meta: group + ' · ' + m.id + (m.type ? ' · ' + m.type : ''),
              desc: m.desc,
              group: group,
              badge: this.codexInstalled.mobs.has(m.id) ? '本站已实装' : ''
            });
          });
        });
        return out;
      }

      if (tab === '物品') {
        d.itemGroups.forEach((g) => {
          out.push({
            title: g.group,
            meta: g.items.length + ' 类',
            desc: g.desc,
            chips: g.items,
            badge: g.group === '武器' ? '部分实装' : ''
          });
        });
        return out;
      }

      if (tab === '结构') {
        Object.keys(d.structures).forEach((group) => {
          d.structures[group].forEach((s) => {
            out.push({
              title: s.id,
              meta: group,
              desc: s.desc,
              group: group,
              badge: this.codexInstalled.structures.has(s.id) ? '本站已实装' : ''
            });
          });
        });
        return out;
      }

      if (tab === '机制') {
        d.mechanics.forEach((m) => {
          out.push({ title: m.name, desc: m.desc, group: '' });
        });
        return out;
      }

      d.redstone.forEach((r) => {
        out.push({ title: r.name, desc: r.desc, group: '' });
      });
      return out;
    }

    /**
     * 创建一张百科资料卡片
     * @param {object} entry 条目
     * @returns {HTMLElement} 卡片节点
     */
    buildCodexCard(entry) {
      const card = document.createElement('article');
      card.className = 'codex-card';

      const head = document.createElement('div');
      head.className = 'codex-card-head';
      const title = document.createElement('b');
      title.textContent = entry.title;
      head.appendChild(title);
      if (entry.meta) {
        const meta = document.createElement('span');
        meta.className = 'codex-meta';
        meta.textContent = entry.meta;
        head.appendChild(meta);
      }
      if (entry.badge) {
        const badge = document.createElement('i');
        badge.className = 'codex-badge';
        badge.textContent = entry.badge;
        head.appendChild(badge);
      }
      card.appendChild(head);

      if (entry.desc) {
        const desc = document.createElement('p');
        desc.textContent = entry.desc;
        card.appendChild(desc);
      }
      if (entry.chips && entry.chips.length) {
        const chips = document.createElement('div');
        chips.className = 'codex-chips';
        entry.chips.forEach((text) => {
          const chip = document.createElement('span');
          chip.textContent = text;
          chips.appendChild(chip);
        });
        card.appendChild(chips);
      }
      return card;
    }

    /**
     * 把某一分类的条目按 group 分组渲染成一个区块
     * @param {string} tab 页签名
     * @param {object[]} entries 条目数组
     * @returns {HTMLElement} 区块节点
     */
    buildCodexBlock(tab, entries) {
      const section = document.createElement('section');
      section.className = 'codex-section';
      const heading = document.createElement('h3');
      heading.textContent = tab;
      const count = document.createElement('span');
      count.textContent = entries.length + ' 条';
      heading.appendChild(count);
      section.appendChild(heading);

      // 生物页签同时包含非生物实体，明确区分生存生物与载具/投射物条目
      if (tab === '生物' && this.codexEntityTotal) {
        const note = document.createElement('p');
        note.className = 'codex-note';
        note.textContent = '生存生物 ' + this.codexLivingMobs + ' 条（被动与友好 / 中立 / 敌对 / BOSS）；' +
          '另含载具、投射物、展示与其他系统实体 ' + (this.codexEntityTotal - this.codexLivingMobs) + ' 条。';
        section.appendChild(note);
      }

      const order = [];
      const groups = new Map();
      entries.forEach((entry) => {
        const key = entry.group || '';
        if (!groups.has(key)) {
          groups.set(key, []);
          order.push(key);
        }
        groups.get(key).push(entry);
      });

      order.forEach((key) => {
        if (key) {
          const sub = document.createElement('h4');
          sub.className = 'codex-group-title';
          sub.textContent = key;
          section.appendChild(sub);
        }
        const grid = document.createElement('div');
        grid.className = 'codex-grid';
        groups.get(key).forEach((entry) => grid.appendChild(this.buildCodexCard(entry)));
        section.appendChild(grid);
      });
      return section;
    }

    /**
     * 渲染百科内容：有搜索词时跨分类检索，否则只显示当前页签
     */
    renderCodex() {
      if (!this.codexData) return;
      const body = this.el.codexBody;
      body.innerHTML = '';
      const query = this.codexQuery;
      const tabs = query ? CODEX_TABS : [this.codexTab];
      let total = 0;

      tabs.forEach((tab) => {
        const all = this.codexEntries(tab);
        const entries = query ? all.filter((entry) => {
          const haystack = [
            entry.title, entry.meta || '', entry.desc || '', entry.group || '',
            (entry.chips || []).join(' ')
          ].join(' ').toLowerCase();
          return haystack.indexOf(query) >= 0;
        }) : all;
        if (!entries.length) return;
        total += entries.length;
        body.appendChild(this.buildCodexBlock(tab, entries));
      });

      if (!total) {
        const empty = document.createElement('div');
        empty.className = 'codex-empty';
        empty.textContent = '没有匹配的条目，试试「下界」「龙」「红石」或群系英文 id';
        body.appendChild(empty);
      }

      this.el.codexSummary.textContent = query
        ? '找到 ' + total + ' 条'
        : '本站：1001 方块 · 14 群系 · 12 生物 · 11 武器';
      Array.from(this.el.codexTabs.children).forEach((button) => {
        button.classList.toggle('active', button.dataset.tab === this.codexTab);
      });
    }

    /**
     * 按分类和搜索词过滤物品库条目
     * @returns {number[]} ItemRegistry.LIST 下标数组
     */
    getFilteredIndices() {
      const query = this.query;
      const list = Voxel.ItemRegistry.LIST;
      const result = [];
      for (let index = 0; index < list.length; index++) {
        const entry = list[index];
        if (this.category !== '全部' && entry.category !== this.category) continue;
        if (query) {
          const numeric = query.replace(/^#/, '');
          const key = (entry.key || '').toLowerCase();
          const match = entry.name.toLowerCase().includes(query) ||
            key.includes(query) ||
            entry.category.toLowerCase().includes(query) ||
            String(entry.blockId) === numeric;
          if (!match) continue;
        }
        result.push(index);
      }
      return result;
    }

    /**
     * 渲染物品库当前页的 45 个条目及分页状态
     */
    renderInventory() {
      this.filtered = this.getFilteredIndices();
      const pageCount = Math.max(1, Math.ceil(this.filtered.length / this.invPageSize));
      this.invPage = Math.max(0, Math.min(this.invPage, pageCount - 1));
      const start = this.invPage * this.invPageSize;
      const visible = this.filtered.slice(start, start + this.invPageSize);
      const grid = this.el.inventoryGrid;
      grid.innerHTML = '';
      this.invItems = [];

      const fragment = document.createDocumentFragment();
      visible.forEach((index) => {
        const entry = Voxel.ItemRegistry.LIST[index];
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'inv-item';
        item.dataset.index = String(index);
        item.dataset.key = entry.key;
        item.title = entry.name + ' · ' + entry.category;

        const type = document.createElement('span');
        type.className = 'inv-id';
        type.textContent = entry.type === 'block' ? '方块' : entry.category;
        const img = document.createElement('img');
        img.src = Voxel.ItemRegistry.getIcon(entry);
        img.alt = entry.name;
        img.draggable = false;
        const label = document.createElement('span');
        label.className = 'inv-label';
        label.textContent = entry.name;

        item.appendChild(type);
        item.appendChild(img);
        item.appendChild(label);
        item.addEventListener('click', () => {
          this.selectedKey = entry.key;
          if (typeof this.onAddItem === 'function') this.onAddItem(entry.key);
          this.updateInventorySelection();
        });
        item.addEventListener('dblclick', () => {
          if (typeof this.onClose === 'function') this.onClose();
        });
        fragment.appendChild(item);
        this.invItems.push(item);
      });

      if (visible.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'inv-empty';
        empty.textContent = '没有匹配的物品，请更换分类或搜索词';
        fragment.appendChild(empty);
      }
      grid.appendChild(fragment);

      this.el.inventoryCount.textContent = '找到 ' + this.filtered.length + ' 种';
      this.el.inventoryPage.textContent = '第 ' + (this.invPage + 1) + ' / ' + pageCount + ' 页';
      this.el.inventoryPrev.disabled = this.invPage <= 0;
      this.el.inventoryNext.disabled = this.invPage >= pageCount - 1;
      Array.from(this.el.inventoryCategories.children).forEach((button) => {
        button.classList.toggle('active', button.dataset.category === this.category);
      });
      if (!this.selectedKey && visible.length) this.selectedKey = Voxel.ItemRegistry.LIST[visible[0]].key;
      this.updateInventorySelection();
    }

    /**
     * 背包向前或向后翻页
     * @param {number} direction +1 下一页，-1 上一页
     */
    flipInventory(direction) {
      const pageCount = Math.max(1, Math.ceil(this.filtered.length / this.invPageSize));
      const next = Math.max(0, Math.min(this.invPage + direction, pageCount - 1));
      if (next === this.invPage) return;
      this.invPage = next;
      this.renderInventory();
      this.el.inventoryGrid.scrollTop = 0;
    }

    /**
     * 根据方块硬度推算徒手挖掘耗时（与 main.js 的规则保持一致）
     * @param {object} def 方块定义
     * @returns {number} 秒数；不可破坏返回 Infinity
     */
    digSeconds(def) {
      if (!def.breakable) return Infinity;
      return Math.min(2.6, 0.12 + Math.max(0, def.hardness || 0) * 0.22);
    }

    /**
     * 生成详情区的属性标签文本
     * @param {object} def 方块定义
     * @returns {string[]} 标签文本列表
     */
    buildStats(def) {
      const stats = [];
      if (def.breakable) {
        stats.push('硬度 ' + (def.hardness === undefined ? 1 : def.hardness));
        stats.push('徒手 ' + this.digSeconds(def).toFixed(2).replace(/0$/, '') + ' 秒');
        stats.push('工具 ' + def.tool);
      } else {
        stats.push('不可破坏');
      }
      if (def.light > 0) stats.push('发光 ' + def.light);
      stats.push(def.transparentInfo ? '透明' : '不透明');
      if (def.official && def.official !== def.name) stats.push('官方名 ' + def.official);
      return stats;
    }

    /**
     * 根据方块属性生成背包详情说明
     * @param {object} def 方块定义
     * @returns {string} 简短说明
     */
    describeBlock(def) {
      if (def.liquid) return '半透明液体 · 可进入游泳 · 不可直接挖掘';
      if (!def.breakable) return '世界边界方块 · 坚不可摧';
      if (def.id === this.blocks.ID.TNT) return '右键点燃 · 延时爆炸 · 可连锁引爆';
      if (def.id === this.blocks.ID.REDSTONE) return '右键激活/熄灭 · 相邻红石最多联动 12 格';
      if (def.toggleable) return '可切换功能器件 · 右键切换熄灭/激活纹理';
      if (def.light > 0) return '自发光方块 · 发出亮度 ' + def.light + ' 的光 · 可放置可挖掘';
      if (def.layer === 'glass') return '半透明固体 · 可放置 · 可挖掘';
      if (def.drops) return '矿物方块 · 挖掘显示掉落：' + def.drops.map(function (d) { return d.name + ' ×' + d.count; }).join('，');
      return (def.solid ? '固体方块' : '非阻挡方块') + ' · 可放置 · 可挖掘';
    }

    /**
     * 设置准星下方的挖掘进度条
     * @param {number} value 进度 0~1
     * @param {boolean} visible 是否显示
     */
    setDigProgress(value, visible) {
      const bar = this.el.digProgress;
      if (!bar) return;
      bar.classList.toggle('visible', !!visible);
      const fill = bar.firstElementChild;
      if (fill) fill.style.width = Math.round(Math.min(1, Math.max(0, value)) * 100) + '%';
    }

    /**
     * 生成物品详情区的属性标签
     * @param {object} entry 物品条目
     * @returns {string[]} 标签文本
     */
    buildItemStats(entry) {
      if (entry.type === 'block' && entry.blockId !== undefined) {
        return this.buildStats(this.blocks.DEF[entry.blockId]);
      }
      const stats = [];
      if (entry.tool) {
        stats.push('挖掘 ×' + entry.tool.speed);
        stats.push('适用 ' + entry.tool.blockTool);
      }
      if (entry.damage) stats.push('伤害 ' + entry.damage);
      if (entry.cooldown) stats.push('冷却 ' + entry.cooldown + ' 秒');
      if (entry.armor) stats.push('防御 ' + entry.armor.defense);
      if (entry.durability) stats.push('耐久 ' + entry.durability);
      if (entry.heal) stats.push('回复 ' + entry.heal + ' 点');
      stats.push('堆叠 ' + entry.maxStack);
      return stats;
    }

    /**
     * 生成物品详情说明
     * @param {object} entry 物品条目
     * @returns {string} 说明文本
     */
    describeItem(entry) {
      if (entry.type === 'block' && entry.blockId !== undefined) {
        return this.describeBlock(this.blocks.DEF[entry.blockId]);
      }
      if (entry.tool) return '工具 · 挖掘' + entry.tool.blockTool + '类方块时按档位加速，命中生物造成 ' + (entry.damage || 1) + ' 点伤害';
      if (entry.type === 'weapon') return '武器 · 左键攻击生物，右键按弓类规则使用；耐久耗尽后失效';
      if (entry.armor) return '盔甲 · 装备后增加防御，受击时消耗耐久；耐久归零自动损坏';
      if (entry.type === 'food') return '食物 · 生存模式可用于回复生命（当前通过随身物资自动进食）';
      if (entry.note) return entry.note;
      return '材料 / 杂项 · 可用于收藏、交易或后续合成占位';
    }

    /**
     * 更新物品库右侧的当前预览与属性
     */
    updateInventorySelection() {
      const entry = Voxel.ItemRegistry.get(this.selectedKey) || Voxel.ItemRegistry.LIST[0];
      if (!entry) return;
      this.el.inventoryPreview.src = Voxel.ItemRegistry.getIcon(entry);
      this.el.inventoryPreview.alt = entry.name;
      this.el.inventorySelectedName.textContent = entry.name;
      this.el.inventorySelectedMeta.textContent = entry.category + ' · ' + entry.key +
        (entry.blockId !== undefined ? ' · #' + String(entry.blockId).padStart(3, '0') : '');
      this.el.inventorySelectedDesc.textContent = this.describeItem(entry);
      if (this.el.inventorySelectedStats) {
        this.el.inventorySelectedStats.innerHTML = '';
        this.buildItemStats(entry).forEach((text) => {
          const chip = document.createElement('span');
          chip.className = 'inv-stat';
          chip.textContent = text;
          this.el.inventorySelectedStats.appendChild(chip);
        });
      }
      this.invItems.forEach((item) => {
        item.classList.toggle('active', item.dataset.key === entry.key);
      });
    }

    /**
     * 刷新快捷栏（兼容旧调用）：内部转到通用物品栏渲染
     * @param {number} index 快捷栏下标 0~8
     */
    renderPage(index) {
      if (this.inventory) this.renderHotbar(this.inventory, index);
    }

    /**
     * 设置当前快捷栏槽位
     * @param {number} index 槽位下标 0~8
     */
    setSelected(index) {
      this.selected = index;
      this.selectedSlot = index;
      if (this.inventory) this.renderHotbar(this.inventory, index);
    }

    /**
     * 武器快捷栏渲染（兼容旧调用）：统一由通用物品栏接管
     * @param {Array<object>} items 武器列表（忽略）
     * @param {number} index 下标
     */
    renderItems(items, index) {
      if (this.inventory) this.renderHotbar(this.inventory, index);
    }

    /**
     * 切换快捷栏的方块 / 武器模式外观
     * @param {'block'|'item'} mode 当前手持模式
     */
    setHandMode(mode) {
      const itemMode = mode === 'item';
      document.body.classList.toggle('item-mode', itemMode);
      if (this.el.handSwitch) {
        this.el.handSwitch.textContent = itemMode ? '武器模式' : '方块模式';
        this.el.handSwitch.classList.toggle('item', itemMode);
      }
      if (this.el.handArrows) this.el.handArrows.hidden = !itemMode;
    }

    /**
     * 更新手持信息：名称、耐久与箭矢数量
     * @param {{label:string,durability:number,maxDurability:number,arrows:number,itemMode:boolean}} info 手持状态
     */
    setHandStatus(info) {
      if (this.el.handLabel) this.el.handLabel.textContent = info.label;
      if (this.el.handDurability) {
        if (info.maxDurability > 0) {
          const ratio = Math.max(0, info.durability / info.maxDurability);
          this.el.handDurability.hidden = false;
          this.el.handDurability.firstElementChild.style.width = Math.round(ratio * 100) + '%';
          this.el.handDurability.dataset.level = ratio > 0.5 ? 'ok' : ratio > 0.2 ? 'warn' : 'low';
          this.el.handDurability.title = '耐久 ' + info.durability + ' / ' + info.maxDurability;
        } else {
          this.el.handDurability.hidden = true;
        }
      }
      if (this.el.handArrows) {
        this.el.handArrows.textContent = '箭 ' + info.arrows;
        this.el.handArrows.hidden = !info.itemMode;
      }
    }

    /**
     * 更新弓的蓄力条
     * @param {number} ratio 0~1 的蓄力比例
     * @param {boolean} visible 是否显示
     */
    setBowCharge(ratio, visible) {
      if (!this.el.bowCharge) return;
      this.el.bowCharge.classList.toggle('visible', !!visible);
      this.el.bowCharge.classList.toggle('full', ratio >= 0.999);
      this.el.bowCharge.firstElementChild.style.width = Math.round(ratio * 100) + '%';
    }

    /**
     * 打开物品栏：默认显示背包视图
     */
    showInventory() {
      if (!this.inventory) return;
      this.setInvView('pack');
      this.renderPack();
      this.el.inventory.classList.add('visible');
    }

    /** 隐藏物品栏并归还光标堆叠 */
    hideInventory() {
      this.returnCursor();
      this.el.inventory.classList.remove('visible');
      this.el.inventorySearch.blur();
    }

    /**
     * 更新加载进度
     * @param {number} ratio 0~1
     * @param {string} text 进度文本
     */
    setProgress(ratio, text) {
      this.el.loadingBar.style.width = Math.round(ratio * 100) + '%';
      if (text) this.el.loadingText.textContent = text;
    }

    /**
     * 世界加载完成后启用开始按钮
     * @param {string} [sub] 可选的副标题（用于显示当前世界尺寸）
     */
    setReady(sub) {
      if (sub) this.el.overlaySub.textContent = sub;
      this.el.overlayTitle.textContent = '体素工坊';
      this.el.loading.classList.add('done');
      this.el.startBtn.disabled = false;
      this.el.startBtn.textContent = '进入方块世界';
    }

    /**
     * 回到加载遮罩（切换世界尺寸或重建世界时使用）
     * @param {string} title 标题
     * @param {string} sub 副标题
     */
    showLoading(title, sub) {
      this.el.overlayTitle.textContent = title || '体素工坊';
      this.el.overlaySub.textContent = sub || '';
      this.el.loading.classList.remove('done');
      this.el.loadingBar.style.width = '0%';
      this.el.loadingText.textContent = '正在生成星球地形…';
      this.el.startBtn.disabled = true;
      this.el.startBtn.textContent = '正在加载…';
      this.el.overlay.classList.remove('hidden');
      document.body.classList.remove('playing');
    }

    /** 显示暂停遮罩 */
    showPaused() {
      const mobile = document.body.classList.contains('mobile-mode');
      this.el.overlayTitle.textContent = '已暂停';
      this.el.overlaySub.textContent = mobile ? '点击下方按钮继续，右侧滑动转动视角' : '鼠标已释放，点击下方按钮继续建造';
      this.el.startBtn.textContent = '继续游戏';
      this.el.startBtn.disabled = false;
      this.el.overlay.classList.remove('hidden');
      document.body.classList.remove('playing');
    }

    /**
     * 显示维度穿越 / 读档的加载遮罩
     * @param {string} title 标题
     * @param {string} sub 副标题
     */
    showTravel(title, sub) {
      this.el.overlayTitle.textContent = title;
      this.el.overlaySub.textContent = sub;
      this.el.loading.classList.remove('done');
      this.el.loadingBar.style.width = '0%';
      this.el.loadingText.textContent = '正在构建星球表面…';
      this.el.startBtn.disabled = true;
      this.el.startBtn.textContent = '正在穿越…';
      this.el.overlay.classList.remove('hidden');
      document.body.classList.remove('playing');
    }

    /**
     * 更新穿越进度
     * @param {number} ratio 0~1
     * @param {string} text 进度文本
     */
    setTravelProgress(ratio, text) {
      this.el.loadingBar.style.width = Math.round(ratio * 100) + '%';
      if (text) this.el.loadingText.textContent = text;
    }

    /** 结束穿越加载状态 */
    hideTravel() {
      this.el.loading.classList.add('done');
      this.el.loadingBar.style.width = '100%';
      this.el.startBtn.disabled = false;
    }

    /**
     * 更新 HUD 的维度与群系标签
     * @param {string} name 维度中文名
     * @param {string} key 维度键
     */
    setDimension(name, key) {
      if (this.el.hudDim) {
        this.el.hudDim.textContent = name;
        this.el.hudDim.dataset.dimension = key;
      }
    }

    /**
     * 更新 HUD 的群系名称
     * @param {string} name 群系中文名
     */
    setBiome(name) {
      if (this.el.hudBiome) this.el.hudBiome.textContent = name;
    }

    /** 隐藏遮罩并显示游戏 HUD */
    hideOverlay() {
      this.el.overlay.classList.add('hidden');
      document.body.classList.add('playing');
    }

    /**
     * 显示启动或指针锁定错误
     * @param {string} message 错误文本
     */
    setError(message) {
      this.el.errorBox.hidden = false;
      this.el.errorBox.textContent = message;
    }

    /**
     * 更新 HUD 中的游戏模式与生命显示
     * @param {string} mode 模式键：survival/creative/adventure/spectator
     * @param {string} name 模式中文名
     */
    setMode(mode, name) {
      if (this.el.hudMode) {
        this.el.hudMode.textContent = name + '模式';
        this.el.hudMode.dataset.mode = mode;
      }
      if (this.el.hudHealth) {
        // 创造与旁观模式不显示生命值
        this.el.hudHealth.style.display = (mode === 'creative' || mode === 'spectator') ? 'none' : 'flex';
      }
    }

    /**
     * 渲染 10 颗心形生命值（每颗心代表 2 点）
     * @param {number} hp 当前生命
     * @param {number} max 最大生命
     */
    setHealth(hp, max) {
      if (!this.el.hudHealth) return;
      const total = 10;
      const filled = Math.max(0, Math.min(total, Math.ceil((hp / (max || 20)) * total)));
      let html = '';
      for (let i = 0; i < total; i++) {
        html += '<span class="heart' + (i < filled ? '' : ' empty') + '">♥</span>';
      }
      this.el.hudHealth.innerHTML = html;
      this.el.hudHealth.classList.toggle('low', hp <= 6);
    }

    /**
     * 更新 HUD 顶部的时间与昼夜状态
     * @param {string} text 时间文本，如 “06:00 · 白天”
     * @param {boolean} night 是否夜晚
     */
    setTime(text, night) {
      if (!this.el.hudTime) return;
      this.el.hudTime.textContent = text;
      this.el.hudTime.classList.toggle('night', !!night);
    }

    /**
     * 渲染随身物资标签
     * @param {object} pouch 物资名 -> 数量
     */
    setPouch(pouch) {
      const box = this.el.interactResources;
      if (!box) return;
      box.innerHTML = '';
      const names = Object.keys(pouch || {}).filter(function (key) {
        return pouch[key] > 0;
      });
      if (names.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'pouch-empty';
        empty.textContent = '随身物资为空 · 挖掘方块与搜刮箱子可获得物资';
        box.appendChild(empty);
        return;
      }
      names.forEach(function (name) {
        const chip = document.createElement('span');
        chip.className = 'pouch-chip';
        chip.textContent = name + ' ' + pouch[name];
        box.appendChild(chip);
      });
    }

    /**
     * 打开交互面板
     * @param {object} config { title, desc, lines, buttons, pouch }
     */
    showInteract(config) {
      if (!this.el.interact) return;
      const cfg = config || {};
      this.el.interactTitle.textContent = cfg.title || '交互';
      this.el.interactDesc.textContent = cfg.desc || '';
      this.setPouch(cfg.pouch || {});

      const body = this.el.interactBody;
      body.innerHTML = '';
      (cfg.lines || []).forEach(function (line) {
        const row = document.createElement('div');
        row.className = 'interact-line';
        row.textContent = line;
        body.appendChild(row);
      });

      const actions = this.el.interactActions;
      actions.innerHTML = '';
      (cfg.buttons || []).forEach(function (btn) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'interact-btn' + (btn.primary ? ' primary' : '');
        button.textContent = btn.label;
        if (btn.disabled) button.disabled = true;
        if (typeof btn.onClick === 'function') {
          button.addEventListener('click', btn.onClick);
        }
        actions.appendChild(button);
      });

      this.el.interact.classList.add('visible');
    }

    /** 关闭交互面板 */
    hideInteract() {
      if (this.el.interact) this.el.interact.classList.remove('visible');
    }

    /**
     * 更新坐标与帧率 HUD
     * @param {{x:number,y:number,z:number}} pos 玩家坐标
     * @param {number} fps 帧率
     * @param {number} faces 渲染面数
     * @param {object} [extra] 模式、时间与生命信息
     */
    updateHud(pos, fps, faces, extra) {
      this.el.hudPos.textContent = 'X ' + pos.x.toFixed(1) + '  Y ' + pos.y.toFixed(1) + '  Z ' + pos.z.toFixed(1);
      this.el.hudFps.textContent = 'FPS ' + fps.toFixed(0) + ' · 面 ' + (faces / 1000).toFixed(0) + 'k';
      if (extra) {
        if (typeof extra.health === 'number') this.setHealth(extra.health, extra.maxHealth || 20);
        if (extra.time) this.setTime(extra.time, extra.night);
        if (extra.dimension) this.setDimension(extra.dimension, extra.dimensionKey || '');
        if (extra.biome) this.setBiome(extra.biome);
      }
    }

    /**
     * 显示短时浮动提示
     * @param {string} message 提示内容
     */
    toast(message) {
      const el = this.el.toast;
      el.textContent = message;
      el.classList.add('show');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.remove('show'), 1400);
    }
  }

  Voxel.UI = UI;
})(window.Voxel = window.Voxel || {});
