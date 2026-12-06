/**
 * menu.js —— DOM 菜单：模式 / 人数 / 玩法 / 关卡 / 地图选择
 * 支持键盘与鼠标操作，Esc 返回上一级。
 */
window.SK = window.SK || {};
SK.UI = SK.UI || {};

SK.UI.Menu = {
  root: null,
  isOpen: false,
  screen: null,
  index: 0,
  _keyHandler: null,

  /** 初始化菜单容器与键盘监听 */
  init() {
    this.root = document.getElementById('menu-root');
    this._keyHandler = (e) => this.onKey(e);
    window.addEventListener('keydown', this._keyHandler);
    this.close();
  },

  /** 打开菜单并显示指定面板 */
  open(screen) {
    this.isOpen = true;
    this.root.style.display = 'flex';
    SK.Core.Input.block(true);
    this.show(screen || this.screenMain());
  },

  /** 关闭菜单 */
  close() {
    this.isOpen = false;
    if (this.root) {
      this.root.innerHTML = '';
      this.root.style.display = 'none';
    }
    this.screen = null;
    SK.Core.Input.block(false);
  },

  /** 切换到某个面板 */
  show(screen) {
    if (!screen) return;
    this.screen = screen;
    this.index = 0;
    this.render();
  },

  /** 返回上一级 */
  back() {
    if (this.screen && this.screen.back) this.show(this.screen.back());
  },

  /** 重建菜单 DOM */
  render() {
    if (!this.isOpen) return;
    const s = this.screen;
    const wrap = document.createElement('div');
    wrap.className = 'menu';

    const title = document.createElement('div');
    title.className = 'menu-title';
    title.textContent = s.title;
    wrap.appendChild(title);

    if (s.subtitle) {
      const sub = document.createElement('div');
      sub.className = 'menu-sub';
      sub.textContent = s.subtitle;
      wrap.appendChild(sub);
    }

    const div = document.createElement('div');
    div.className = 'menu-divider';
    wrap.appendChild(div);

    if (s.desc) {
      const desc = document.createElement('div');
      desc.className = 'menu-desc';
      desc.textContent = s.desc;
      wrap.appendChild(desc);
    }

    const list = document.createElement('div');
    list.className = s.grid ? 'menu-list menu-grid' : 'menu-list';
    const items = s.items || [];

    // 修正当前选中项（跳过禁用项）
    if (items[this.index] && items[this.index].disabled) this.index = this._firstEnabled(items);

    items.forEach((item, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-btn' + (i === this.index ? ' active' : '');
      if (item.disabled) btn.disabled = true;

      if (item.badge != null) {
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = item.badge;
        btn.appendChild(badge);
      }

      const txt = document.createElement('span');
      txt.className = 'txt';
      txt.textContent = item.label;
      if (item.sub) {
        const sub = document.createElement('span');
        sub.className = 'sub';
        sub.textContent = item.sub;
        txt.appendChild(sub);
      }
      btn.appendChild(txt);

      if (item.tag) {
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = item.tag;
        btn.appendChild(tag);
      }

      btn.addEventListener('mouseenter', () => {
        if (item.disabled) return;
        this.index = i;
        this._highlight();
      });
      btn.addEventListener('click', () => {
        this.index = i;
        this.activate(i);
      });

      list.appendChild(btn);
    });
    wrap.appendChild(list);

    const hint = document.createElement('div');
    hint.className = 'menu-hint';
    hint.innerHTML = '<span><span class="keycap">W A S D</span> / <span class="keycap">↑ ↓ ← →</span> 选择</span>' +
      '<span><span class="keycap">Space</span> / <span class="keycap">Enter</span> 确认</span>' +
      '<span><span class="keycap">Esc</span> 返回</span>';
    wrap.appendChild(hint);

    this.root.innerHTML = '';
    this.root.appendChild(wrap);
  },

  /** 找到第一个可用项 */
  _firstEnabled(items) {
    for (let i = 0; i < items.length; i++) if (!items[i].disabled) return i;
    return 0;
  },

  /** 只更新高亮样式，避免整页重建 */
  _highlight() {
    const btns = this.root.querySelectorAll('.menu-btn');
    btns.forEach((b, i) => b.classList.toggle('active', i === this.index));
  },

  /** 上下移动选中项 */
  move(delta) {
    const items = this.screen.items || [];
    if (!items.length) return;
    let i = this.index;
    for (let guard = 0; guard < items.length; guard++) {
      i = (i + delta + items.length) % items.length;
      if (!items[i].disabled) break;
    }
    this.index = i;
    this._highlight();
  },

  /** 触发当前项 */
  activate(i) {
    const items = this.screen.items || [];
    const item = items[i];
    if (!item) return;
    if (item.disabled) {
      SK.Core.Audio.play('deny');
      return;
    }
    SK.Core.Audio.play('buy');
    if (item.action) item.action();
  },

  /** 键盘处理 */
  onKey(e) {
    if (!this.isOpen) return;
    const k = e.code;
    if (k === 'KeyW' || k === 'ArrowUp') { e.preventDefault(); this.move(-1); }
    else if (k === 'KeyS' || k === 'ArrowDown') { e.preventDefault(); this.move(1); }
    else if (k === 'KeyA' || k === 'ArrowLeft') { e.preventDefault(); this.move(-1); }
    else if (k === 'KeyD' || k === 'ArrowRight') { e.preventDefault(); this.move(1); }
    else if (k === 'Space' || k === 'Enter') { e.preventDefault(); this.activate(this.index); }
    else if (k === 'Escape') {
      e.preventDefault();
      if (this.screen && this.screen.back) this.back();
    }
  },

  /* ================= 各面板 ================= */

  /** 主菜单 */
  screenMain() {
    return {
      title: '火柴人竞技场',
      subtitle: 'STICKMAN ARENA · 2D',
      desc: '八大模式，同一套操作：跑酷、枪战、起床战争、足球、射箭、拳击、迷宫、赛车。支持单人闯关与双人同屏。',
      items: [
        { label: '开始游戏', sub: '选择模式 → 人数 → 玩法', badge: '▶', action: () => this.show(this.screenModes()) },
        { label: '操作说明', sub: '键位与规则速查', badge: '?', action: () => this.show(this.screenHelp()) },
        { label: '设置', sub: '音量 / 画质 / 皮肤 / 键位', badge: '⚙', action: () => SK.UI.Settings.open() },
        { label: '成就', sub: '查看已解锁成就', badge: '🏆', action: () => this.show(this.screenAchievements()) },
        { label: '记录', sub: '各模式最佳成绩', badge: '📊', action: () => this.show(this.screenRecords()) },
        {
          label: '音效：' + (SK.Core.Audio.muted ? '关闭' : '开启'),
          sub: '按确认切换静音', badge: '♪',
          action: () => {
            SK.Core.Audio.toggleMute();
            SK.UI.toast(SK.Core.Audio.muted ? '音效已关闭' : '音效已开启');
            this.render();
          }
        }
      ],
      back: null
    };
  },

  /** 模式选择（从注册表动态读取） */
  screenModes() {
    const modes = SK.ModeRegistry.list();
    const items = modes.map((m) => ({
      label: m.name,
      sub: m.desc,
      badge: m.badge || '',
      action: () => this.show(this.screenPlayers(m.id))
    }));
    items.push({ label: '返回主菜单', sub: '', badge: '←', action: () => this.show(this.screenMain()) });
    return {
      title: '选择模式',
      subtitle: 'MODE SELECT',
      desc: '所有模式彼此独立，进入后可随时按 Esc 暂停并返回主菜单。',
      grid: true,
      items: items,
      back: () => this.screenMain()
    };
  },

  /** 人数选择 */
  screenPlayers(mode) {
    const m = SK.ModeRegistry.get(mode) || {};
    const title = m.name || mode;
    const descMap = {
      parkour: '双人模式为左右分屏竞速：先到终点者获胜，同时到达则比金币数。',
      shooter: '双人可使用同一键盘：P1 用 WASD + 空格，P2 用方向键 + 回车。',
      bedwars: '双人可对抗（P1 红队 vs P2 蓝队）或合作对抗 AI 蓝队。',
      soccer: '单人对抗 AI，双人同屏对战。先进 3 球获胜。',
      archery: '单人打靶挑战，双人对射。拉弓蓄力，抛物线命中。',
      boxing: '近身格斗，拳/脚/格挡/闪避/必杀。先击倒对手获胜。',
      maze: '随机迷宫，找钥匙开门逃生。单人计时，双人竞速。',
      racing: '俯视角赛道竞速，支持漂移与道具。单人打 AI，双人同屏。'
    };
    return {
      title: title + ' · 人数',
      subtitle: 'PLAYERS',
      desc: descMap[mode] || '支持单人挑战与双人同屏。',
      items: [
        { label: '单人游戏', sub: '单人挑战 / 对抗 AI', badge: '1P', action: () => this._afterPlayers(mode, 1) },
        { label: '双人游戏', sub: '同屏双人 · 键盘左右分区', badge: '2P', action: () => this._afterPlayers(mode, 2) },
        { label: '返回', sub: '', badge: '←', action: () => this.show(this.screenModes()) }
      ],
      back: () => this.screenModes()
    };
  },

  /** 各模式的关卡总数 */
  _levelCount(mode) {
    const map = {
      parkour: SK.PARKOUR_LEVEL_COUNT || 500,
      shooter: SK.SHOOTER_MAP_COUNT || 500,
      bedwars: 500,
      soccer: 500,
      archery: 500,
      boxing: 500,
      maze: 500,
      racing: SK.RACING_TRACK_COUNT || 500
    };
    return map[mode] || 500;
  },

  /** 启动指定模式的指定关卡 */
  _startLevel(mode, players, level, extra) {
    extra = extra || {};
    const o = Object.assign({ players: players, level: level }, extra);
    SK.App['start' + mode.charAt(0).toUpperCase() + mode.slice(1)](o);
  },

  /**
   * 通用关卡选择：分页网格 1..500，每页 12 关
   * @param {string} mode 模式 id
   * @param {number} players 1|2
   * @param {object} [extra] 透传给启动函数的额外参数（style/cls 等）
   */
  screenLevelPick(mode, players, extra) {
    extra = extra || {};
    const total = this._levelCount(mode);
    const pageSize = 12;
    const stateKey = '_lp_' + mode;
    this[stateKey] = this[stateKey] || 0;
    let page = this[stateKey];
    const pages = Math.ceil(total / pageSize);
    page = Math.max(0, Math.min(pages - 1, page));
    this[stateKey] = page;

    const start = page * pageSize + 1;
    const end = Math.min(start + pageSize - 1, total);
    const prog = SK.App.progress || { unlocked: 1 };

    const items = [];
    for (let lv = start; lv <= end; lv++) {
      const locked = mode === 'parkour' && players === 1 && lv > (prog.unlocked || 1);
      let name = '第 ' + lv + ' 关';
      if (mode === 'parkour' && lv <= (SK.LEVELS ? SK.LEVELS.length : 0)) {
        name = SK.LEVELS[lv - 1].name;
      }
      items.push({
        label: name,
        sub: locked ? '通关前一关后解锁' : '点击进入',
        badge: String(lv),
        disabled: locked,
        action: () => this._startLevel(mode, players, lv, extra)
      });
    }
    // 翻页
    if (pages > 1) {
      if (page > 0) {
        items.push({ label: '← 上一页', sub: '第 ' + page + ' / ' + pages + ' 页', badge: '◀',
          action: () => { this[stateKey] = page - 1; this.show(this.screenLevelPick(mode, players, extra)); } });
      }
      if (page < pages - 1) {
        items.push({ label: '下一页 →', sub: '第 ' + (page + 2) + ' / ' + pages + ' 页', badge: '▶',
          action: () => { this[stateKey] = page + 1; this.show(this.screenLevelPick(mode, players, extra)); } });
      }
    }
    items.push({ label: '返回', sub: '', badge: '←', action: () => this.show(this.screenPlayers(mode)) });

    return {
      title: (SK.ModeRegistry.get(mode) || {}).name || mode + ' · 选关',
      subtitle: 'STAGE ' + start + '-' + end,
      desc: '共 ' + total + ' 关，难度随关卡提升。',
      grid: true,
      items: items,
      back: () => this.screenPlayers(mode)
    };
  },

  /** 人数确定后进入子玩法 / 关卡 */
  _afterPlayers(mode, players) {
    const style = players === 1 ? 'solo' : 'pvp';
    if (mode === 'parkour') {
      this.show(this.screenLevelPick('parkour', players));
    } else if (mode === 'shooter') {
      if (players === 1) this.show(this.screenLevelPick('shooter', 1, { style: 'solo' }));
      else this.show(this.screenPlaystyle('shooter', players));
    } else if (mode === 'bedwars') {
      if (players === 1) this.show(this.screenClass(players, 'solo'));
      else this.show(this.screenPlaystyle('bedwars', players));
    } else {
      // 足球/射箭/拳击/迷宫/赛车：直接选关
      this.show(this.screenLevelPick(mode, players, { style: style }));
    }
  },

  /** 枪战 / 起床战争的对抗方式 */
  screenPlaystyle(mode, players) {
    const isShooter = mode === 'shooter';
    return {
      title: (isShooter ? '枪战' : '起床战争') + ' · 双人玩法',
      subtitle: '2P MODE',
      desc: isShooter
        ? '对抗：先达到 5 杀的一方获胜。合作：两人共同抵御 5 波 AI 敌人。'
        : '对抗：P1 红队 vs P2 蓝队，互相拆床。合作：两人同属红队，共同拆掉蓝队的床。',
      items: [
        {
          label: '对抗模式 (PVP)', sub: isShooter ? '先到 5 杀获胜' : '拆掉对方的床即可淘汰对手', badge: 'VS',
          action: () => {
            if (isShooter) this.show(this.screenLevelPick('shooter', players, { style: 'pvp' }));
            else this.show(this.screenClass(players, 'pvp'));
          }
        },
        {
          label: '合作模式', sub: isShooter ? '两人共同抵御 5 波 AI' : '两人同队，对抗 2 个 AI', badge: 'CO',
          action: () => {
            if (isShooter) this.show(this.screenLevelPick('shooter', players, { style: 'coop' }));
            else this.show(this.screenClass(players, 'coop'));
          }
        },
        { label: '返回', sub: '', badge: '←', action: () => this.show(this.screenPlayers(mode)) }
      ],
      back: () => this.show(this.screenPlayers(mode))
    };
  },

  /** 起床战争职业选择 */
  screenClass(players, style) {
    const items = SK.CLASS_LIST.map((key) => {
      const c = SK.CLASSES[key];
      return {
        label: c.name,
        sub: c.desc,
        badge: c.ult.name,
        action: () => this.show(this.screenLevelPick('bedwars', players, { style: style, cls: key }))
      };
    });
    items.push({ label: '返回', sub: '', badge: '←', action: () => this.show(this.screenPlayers('bedwars')) });
    return {
      title: '起床战争 · 选择职业',
      subtitle: 'CLASS',
      desc: '不同职业拥有专属被动与终极技能，Shift 键释放必杀。',
      items: items,
      back: () => this.screenPlayers('bedwars')
    };
  },

  /** 跑酷关卡选择 */
  screenLevels(players) {
    const prog = SK.App.progress || { unlocked: 1, best: {} };
    const items = SK.LEVELS.map((lv) => {
      const locked = players === 1 && lv.id > (prog.unlocked || 1);
      const best = prog.best ? prog.best[lv.id] : null;
      return {
        label: lv.name,
        sub: locked ? '通关前一关后解锁' : (best ? '最佳 ' + best + ' 秒' : '点击进入'),
        badge: String(lv.id),
        disabled: locked,
        action: () => SK.App.startParkour({ players: players, level: lv.id })
      };
    });
    items.push({ label: '返回', sub: '', badge: '←', action: () => this.show(this.screenPlayers('parkour')) });
    return {
      title: '跑酷 · 选择关卡',
      subtitle: 'STAGE SELECT',
      desc: players === 1
        ? '单人模式需逐关解锁；通关记录会保存在本机。'
        : '双人竞速模式全部关卡开放，先到终点者获胜。',
      grid: true,
      items: items,
      back: () => this.show(this.screenPlayers('parkour'))
    };
  },

  /** 枪战地图选择 */
  screenMaps(mode, players, style) {
    const items = SK.SHOOTER_MAPS.map((m, i) => ({
      label: m.name,
      sub: style === 'coop' ? '合作生存' : (style === 'pvp' ? '双人对抗' : '单人挑战'),
      badge: String(i + 1),
      action: () => SK.App.startShooter({ players: players, mapId: m.id, style: style })
    }));
    items.push({
      label: '返回', sub: '', badge: '←',
      action: () => this.show(players === 1 ? this.screenPlayers('shooter') : this.screenPlaystyle('shooter', players))
    });
    return {
      title: '枪战 · 选择地图',
      subtitle: 'ARENA SELECT',
      desc: '平台与武器补给箱会定期刷新，注意抢占高地。',
      grid: true,
      items: items,
      back: () => this.show(players === 1 ? this.screenPlayers('shooter') : this.screenPlaystyle('shooter', players))
    };
  },

  /** 成就列表 */
  screenAchievements() {
    const list = SK.Achievements.list();
    const unlocked = list.filter(a => a.unlocked).length;
    const items = list.map(a => ({
      label: (a.unlocked ? '✓ ' : '🔒 ') + a.name,
      sub: a.desc + (a.unlocked ? '（已解锁）' : ''),
      badge: a.icon || '',
      disabled: false
    }));
    items.push({ label: '返回', sub: '', badge: '←', action: () => this.show(this.screenMain()) });
    return {
      title: '成就',
      subtitle: 'ACHIEVEMENTS',
      desc: '已解锁 ' + unlocked + ' / ' + list.length,
      grid: true,
      items: items,
      back: () => this.screenMain()
    };
  },

  /** 最佳记录 */
  screenRecords() {
    const recs = SK.Records.list();
    const keys = Object.keys(recs);
    const items = keys.length ? keys.map(k => ({
      label: k,
      sub: '最佳：' + recs[k],
      badge: '★'
    })) : [{ label: '暂无记录', sub: '完成游戏后此处会显示最佳成绩', badge: '' }];
    items.push({ label: '返回', sub: '', badge: '←', action: () => this.show(this.screenMain()) });
    return {
      title: '最佳记录',
      subtitle: 'RECORDS',
      desc: '本机保存的各模式最佳成绩',
      grid: true,
      items: items,
      back: () => this.screenMain()
    };
  },

  /** 操作说明 */
  screenHelp() {
    return {
      title: '操作说明',
      subtitle: 'CONTROLS',
      desc: '两个玩家可在同一键盘上同时操作。',
      items: [
        {
          label: '玩家一', badge: 'P1',
          sub: 'W A S D 移动 / 跳跃 · Space 主动作 · Q 切换 · E 交互 · Shift 冲刺'
        },
        {
          label: '玩家二', badge: 'P2',
          sub: '↑ ← ↓ → 移动 / 跳跃 · Enter 主动作 · , 切换 · . 交互 · / 冲刺'
        },
        { label: '主动作', badge: '!', sub: '跑酷=跳跃 · 枪战=射击 · 战争=攻击/采集/破坏床' },
        { label: '交互', badge: '!', sub: '战争模式：购买 / 放置方块 / 播种收获 / 吃面包' },
        { label: '鼠标（玩家一）', badge: '🖱', sub: '左键 = 主动作/点选商店条目购买 · 右键 = 交互' },
        { label: '终极技能', badge: '⚡', sub: '起床战争：Shift（P2 为 /）释放职业必杀，有冷却' },
        { label: '暂停', badge: 'Esc', sub: '任意时刻暂停，可继续、重开或返回主菜单' },
        { label: '返回', badge: '←', action: () => this.show(this.screenMain()) }
      ],
      back: () => this.screenMain()
    };
  }
};
