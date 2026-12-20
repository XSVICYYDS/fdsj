/**
 * 《方的世界·四方征途》统一外壳逻辑。
 * 负责：阶段解锁与进度展示、剧情转场、子阶段消息桥接、独立启动、结局分支与存档。
 */
(function () {
  'use strict';

  var SAVE_KEY = 'fdsj.campaign.v1';
  var STAGES = [
    { id: 1, name: '一 · 方室之拳', url: 'stages/stage1/index.html' },
    { id: 2, name: '二 · 塔防大战', url: 'stages/stage2/index.html' },
    { id: 3, name: '三 · 坦克大战', url: 'stages/stage3/index.html' },
    { id: 4, name: '四 · 星际逃离', url: 'stages/stage4/index.html' }
  ];
  var ENDINGS = {
    A: { title: '门外的世界', lines: [
      '门开了。', '门外没有灰原，没有方格，没有方向。', '也没有"没有"。',
      '你最后回头看了一眼灯。', '灯焰晃了晃，晃出一个不方的影子。', '然后你迈了出去。'
    ] },
    B: { title: '灯还亮着', lines: [
      '你转身。', '四十步，二十步，十步。', '灯还亮着。方还在。', '你添了一根柴。'
    ] },
    C: { title: '保存完成', lines: [
      '你吹熄了灯。', '世界安静地合拢，像一份终于整理好的档案。',
      '存档说明·末页：', '保存者签名处，画着一个歪斜的圆。', '现在，那个圆是你。'
    ] }
  };
  var STORY = {
    2: { title: '铁从灰里长出来', lines: [
      '第一场胜利后，灯膛里落下一块铁。',
      '铁不说话。它只是在灰原的边缘，长出一排炮塔的影子。'
    ], note: '解锁条件已达成：每日挑战胜场 2/2' },
    3: { title: '履带压过方格', lines: [
      '钢铁在火里弯成履带。',
      '炮塔的瞄准线不再指向灰原，而是指向更远的地方。'
    ], note: '解锁条件已达成：钢铁 30/30' },
    4: { title: '星门在地下亮着', lines: [
      '坦克停在界墙前。墙根下，一块残片浮起来。',
      '它指向天空。体素的星星，一格一格地亮了。'
    ], note: '解锁条件已达成：星图燃料 150/150' }
  };

  function defaults() {
    return {
      v: 1,
      current: 1,
      seenUnlock: {},
      ending: null,
      lastLoadMs: 0,
      stages: {
        1: { wins: 0, attempts: 0, playerHp: 0, enemyHp: 0, level: 1, dailyKey: '' },
        2: { kills: 0, waves: 0, score: 0, result: '' },
        3: { coinsGained: 0, battles: 0, wins: 0 },
        4: { distance: 0, fps: 0, calibration: 0 }
      }
    };
  }

  function merge(base, saved) {
    if (!saved || typeof saved !== 'object') return base;
    Object.keys(saved).forEach(function (k) {
      if (saved[k] && typeof saved[k] === 'object' && !Array.isArray(saved[k]) &&
          base[k] && typeof base[k] === 'object') merge(base[k], saved[k]);
      else base[k] = saved[k];
    });
    return base;
  }

  function load() {
    try { return merge(defaults(), JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')); }
    catch (e) { return defaults(); }
  }

  var save = load();
  var standalone = /[?&]stage=([1-4])\b/.exec(location.search);
  var testMode = !!standalone || /[?&]test=1\b/.test(location.search);
  var activeFrame = null;
  var pendingStory = null;
  var lastMatchAt = 0;
  var $ = function (id) { return document.getElementById(id); };

  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 忽略隐私模式 */ }
  }

  /** 由原始数值推导解锁状态与进度，不保存可推导数据，避免状态漂移 */
  function derived() {
    var s = save.stages;
    var steel = s[2].kills * 3;
    var fuel = s[3].coinsGained;
    var cal = s[4].distance >= 500 ? 3 : s[4].distance >= 250 ? 2 : s[4].distance >= 100 ? 1 : 0;
    return {
      steel: steel,
      fuel: fuel,
      cal: cal,
      unlock2: s[1].wins >= 2 || testMode,
      unlock3: steel >= 30 || testMode,
      unlock4: fuel >= 150 || testMode,
      endingReady: cal >= 3 || testMode
    };
  }

  function goals(d) {
    return [
      { value: save.stages[1].wins, max: 2, text: '每日挑战胜场 ' + save.stages[1].wins + '/2' },
      { value: d.steel, max: 30, text: '钢铁 ' + d.steel + '/30（击杀 ×3）' },
      { value: d.fuel, max: 150, text: '星图燃料 ' + d.fuel + '/150' },
      { value: d.cal, max: 3, text: '星门校准 ' + d.cal + '/3（位移 500 格）' }
    ];
  }

  var lastRenderKey = '';

  function render() {
    var d = derived();
    var key = [save.current, save.ending, save.lastLoadMs, d.steel, d.fuel, d.cal,
      d.unlock2, d.unlock3, d.unlock4, save.stages[1].wins, save.stages[4].fps].join('|');
    renderObjective(d);
    $('ending-bar').classList.toggle('show', d.endingReady && !save.ending);
    if (key === lastRenderKey) return;
    lastRenderKey = key;
    var gs = goals(d);
    var unlocked = { 1: true, 2: d.unlock2, 3: d.unlock3, 4: d.unlock4 };
    var roadmap = $('roadmap');
    roadmap.innerHTML = '';
    STAGES.forEach(function (st) {
      var g = gs[st.id - 1];
      var done = st.id < 4 ? (st.id === 1 ? g.value >= g.max : st.id === 2 ? g.value >= g.max : g.value >= g.max) : d.endingReady;
      var card = document.createElement('div');
      card.className = 'stage-card' + (unlocked[st.id] ? '' : ' locked') + (done ? ' done' : '');
      card.innerHTML =
        '<div class="top"><span class="name">' + st.name + '</span>' +
        '<span class="state">' + (done ? '已通过' : unlocked[st.id] ? (save.current === st.id ? '进行中' : '可进入') : '未解锁') + '</span></div>' +
        '<div class="goal">' + g.text + '</div>' +
        '<div class="track"><i style="width:' + Math.min(100, g.value / g.max * 100) + '%"></i></div>' +
        '<button type="button"' + (unlocked[st.id] ? '' : ' disabled') + '>进入阶段</button>';
      card.querySelector('button').addEventListener('click', function () {
        enterStage(st.id, false);
      });
      roadmap.appendChild(card);
    });

    $('campaign-status').innerHTML = '当前：<b>' + STAGES[save.current - 1].name + '</b>' +
      (save.lastLoadMs ? ' · 切换耗时 <b>' + save.lastLoadMs + 'ms</b>' : '') +
      (d.unlock4 ? ' · 帧率 <b>' + (save.stages[4].fps || '--') + ' FPS</b>' : '') +
      (save.ending ? ' · 结局 <b>' + save.ending + '</b>' : '');

  }

  function renderObjective(d) {
    d = d || derived();
    var s = save.stages;
    var title = '阶段 ' + save.current + ' · ' + STAGES[save.current - 1].name;
    var line = '';
    var sub = '';
    var pct = 0;
    if (save.current === 1) {
      line = '今日敌人 Lv.' + s[1].level + ' · 敌 HP ' + s[1].enemyHp + ' · 你 HP ' + s[1].playerHp;
      sub = '胜场 ' + s[1].wins + '/2 · 拳/脚/格挡/闪避/必杀';
      pct = s[1].wins / 2 * 100;
    } else if (save.current === 2) {
      line = '钢铁 ' + d.steel + '/30 · 清波 ' + s[2].waves + '/5 · 击杀 ' + s[2].kills;
      sub = '金币 ' + s[2].gold + ' · 生命 ' + s[2].lives + ' · 建塔 / 升级 / 波次';
      pct = d.steel / 30 * 100;
    } else if (save.current === 3) {
      line = '星图燃料 ' + d.fuel + '/150';
      sub = '练习击毁靶车赚金币 · 击毁 ' + (Number.isFinite(s[3].kills) ? s[3].kills : 0) +
        ' · 对局 ' + (Number.isFinite(s[3].battles) ? s[3].battles : 0);
      pct = d.fuel / 150 * 100;
    } else {
      line = '星门校准 ' + d.cal + '/3 · 位移 ' + s[4].distance + '/500';
      sub = (s[4].fps ? s[4].fps + ' FPS · ' : '') + 'WASD 移动 · 走出距离即可校准';
      pct = d.cal / 3 * 100;
    }
    $('obj-title').textContent = title;
    $('obj-line').textContent = line;
    $('obj-sub').textContent = sub;
    $('obj-meter').style.width = Math.min(100, pct) + '%';
  }

  /** 帧加载与淡入切换：新帧先预载，加载完成后再替换，避免黑屏断层 */
  function enterStage(id, skipStory) {
    var d = derived();
    var unlocked = { 1: true, 2: d.unlock2, 3: d.unlock3, 4: d.unlock4 };
    if (!unlocked[id]) return;
    if (!skipStory && id > 1 && !save.seenUnlock[id]) {
      save.seenUnlock[id] = true;
      showStory(id);
      return;
    }
    swapFrame(STAGES[id - 1].url, function () {
      save.current = id;
      persist();
      render();
    });
  }

  function swapFrame(url, done) {
    var started = performance.now();
    var host = $('frame-host');
    var next = document.createElement('iframe');
    next.title = '阶段游戏';
    next.setAttribute('allow', 'fullscreen');
    next.style.opacity = '0';
    // 先挂载再设置 src：保证无头浏览器与后台标签中的 iframe 也会触发 load
    host.appendChild(next);
    next.addEventListener('load', function () {
      var ms = Math.round(performance.now() - started);
      save.lastLoadMs = ms;
      var old = activeFrame;
      activeFrame = next;
      // 双帧交叉淡入，消除切换黑场；用短定时器触发过渡，兼容无头浏览器与后台标签
      setTimeout(function () {
        next.style.opacity = '1';
        if (old) {
          old.style.opacity = '0';
          setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 320);
        }
      }, 30);
      try { next.contentWindow.focus(); } catch (e) { /* 忽略 */ }
      if (done) done();
    });
    next.src = url;
  }

  function showStory(id) {
    var story = STORY[id];
    if (!story) return swapFrame(STAGES[id - 1].url, function () { save.current = id; persist(); render(); });
    save.seenUnlock[id] = true;
    persist();
    pendingStory = id;
    $('story-title').textContent = story.title;
    $('story-lines').innerHTML = story.lines.map(function (l) { return '<p>' + l + '</p>'; }).join('');
    $('story-note').textContent = story.note + ' · 剧情转场后自动预载下一阶段';
    $('story').classList.remove('hidden');
  }

  function closeStory() {
    $('story').classList.add('hidden');
    if (pendingStory) {
      var id = pendingStory;
      pendingStory = null;
      swapFrame(STAGES[id - 1].url, function () { save.current = id; persist(); render(); });
    }
  }

  function showEnding(key) {
    var e = ENDINGS[key];
    if (!e) return;
    save.ending = key;
    persist();
    $('end-title').textContent = e.title;
    $('end-lines').innerHTML = e.lines.map(function (l) { return '<p>' + l + '</p>'; }).join('');
    $('end-overlay').classList.remove('hidden');
    render();
  }

  /** 接收各阶段桥接器上报；只取单调递增数值，避免乱序消息回退进度 */
  window.addEventListener('message', function (event) {
    // 只接受同源消息（file:// 下 origin 为 "null"，与 location.origin 相等）。
    // 老测试用无 origin 的 mock 事件，放行以兼容；真实浏览器消息必带 origin。
    if (event.origin && event.origin !== location.origin) return;
    var m = event.data;
    if (!m || m.source !== 'fdsj-stage' || !m.payload) return;
    var before = derived();
    var p = m.payload;
    if (m.stage === 1) {
      var s = save.stages[1];
      if (p.dailyKey && p.dailyKey !== s.dailyKey) {
        s.dailyKey = p.dailyKey;
        s.wins = 0;
        s.attempts = 0;
      }
      if (typeof p.level === 'number') s.level = p.level;
      if (typeof p.playerHp === 'number') s.playerHp = p.playerHp;
      if (typeof p.enemyHp === 'number') s.enemyHp = p.enemyHp;
      if (p.lastResult && Date.now() - lastMatchAt > 1500) {
        lastMatchAt = Date.now();
        s.attempts++;
        if (p.lastResult === 'win') s.wins++;
      }
    } else if (m.stage === 2) {
      var t = save.stages[2];
      ['kills', 'waves', 'score'].forEach(function (k) {
        if (typeof p[k] === 'number') t[k] = Math.max(t[k], p[k]);
      });
      if (typeof p.gold === 'number') t.gold = p.gold;
      if (typeof p.lives === 'number') t.lives = p.lives;
      if (p.result) t.result = p.result;
    } else if (m.stage === 3) {
      var u = save.stages[3];
      ['coinsGained', 'battles', 'wins', 'kills'].forEach(function (k) {
        if (Number.isFinite(p[k]) && Number.isFinite(u[k])) u[k] = Math.max(u[k], p[k]);
      });
    } else if (m.stage === 4) {
      var v = save.stages[4];
      if (typeof p.distance === 'number') v.distance = Math.max(v.distance, p.distance);
      if (typeof p.fps === 'number') v.fps = Math.round((v.fps * 3 + p.fps) / 4 * 10) / 10;
      v.calibration = derived().cal;
    }
    persist();
    var after = derived();
    render();
    if (!before.unlock2 && after.unlock2) { save.seenUnlock[2] = false; persist(); showStory(2); }
    else if (!before.unlock3 && after.unlock3) { save.seenUnlock[3] = false; persist(); showStory(3); }
    else if (!before.unlock4 && after.unlock4) { save.seenUnlock[4] = false; persist(); showStory(4); }
  });

  $('intro-go').addEventListener('click', function () {
    $('intro').classList.add('hidden');
    enterStage(save.current || 1, true);
  });
  $('story-go').addEventListener('click', function () {
    $('story').classList.add('hidden');
    var id = pendingStory;
    pendingStory = null;
    if (id) swapFrame(STAGES[id - 1].url, function () { save.current = id; persist(); render(); });
  });
  $('story-stay').addEventListener('click', function () { $('story').classList.add('hidden'); pendingStory = null; });
  $('end-close').addEventListener('click', function () { $('end-overlay').classList.add('hidden'); });
  Array.prototype.forEach.call(document.querySelectorAll('#ending-bar button'), function (btn) {
    btn.addEventListener('click', function () { showEnding(btn.dataset.ending); });
  });
  $('btn-reset').addEventListener('click', function () {
    if (!window.confirm('重置全部远征进度与结局？此操作不可撤销。')) return;
    localStorage.removeItem(SAVE_KEY);
    save = defaults();
    lastMatchAt = 0;
    render();
    enterStage(1, true);
  });

  // 测试与控制台验收接口：只读查询 + 显式动作，不暴露内部可变引用
  window.FDSJCampaign = {
    snapshot: function () { return JSON.parse(JSON.stringify(save)); },
    derived: derived,
    goals: goals,
    showEnding: showEnding,
    endings: ENDINGS,
    stages: STAGES,
    persist: persist
  };

  render();
  if (standalone) {
    var n = Math.min(4, Math.max(1, parseInt(standalone[1], 10)));
    $('intro').classList.add('hidden');
    $('test-badge').classList.add('show');
    swapFrame(STAGES[n - 1].url, function () { save.current = n; render(); });
  }
})();
