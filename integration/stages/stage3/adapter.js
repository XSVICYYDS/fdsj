/**
 * 阶段三桥接器：坦克大战接入远征进度系统。
 * 职责：自动进入自由练习，上报制造进度（战斗获得的金币）与战绩。
 */
(function () {
  'use strict';
  // 宿主模式（主游戏内嵌）下由 ../host/host.js 接管，本适配器保持静默
  if (new URLSearchParams(location.search).get('host') === '1') return;

  var STAGE = 3;
  var KEY = 'tankBattleSave_v1';
  var baseline = null;

  function send(type, payload) {
    try {
      window.parent.postMessage({ source: 'fdsj-stage', stage: STAGE, type: type, payload: payload || {} }, '*');
    } catch (e) { /* 独立打开时忽略 */ }
  }

  function readSave() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }

  function report(data) {
    if (!data || !data.stats) return;
    if (baseline === null) baseline = data.coins || 0;
    send('progress', {
      coinsGained: Math.max(0, (data.coins || 0) - baseline),
      coins: data.coins || 0,
      battles: data.stats.battles || 0,
      wins: data.stats.wins || 0,
      kills: data.stats.kills || 0
    });
  }

  window.addEventListener('fdsj:tank-save', function (e) {
    report(e.detail);
  });

  window.addEventListener('load', function () {
    var save = readSave();
    baseline = save ? (save.coins || 0) : 0;
    report(save);

    // 自动进入自由练习：先选模式，再点开始战斗
    setTimeout(function () {
      var card = document.querySelector('.mode-card[data-mode="practice"]');
      if (card) card.click();
      setTimeout(function () {
        var start = document.getElementById('loadout-start');
        if (start) start.click();
        send('ready', { mode: 'practice' });
      }, 180);
    }, 150);

    setInterval(function () { report(readSave()); }, 1200);
  });

  window.addEventListener('error', function (e) {
    send('error', { message: String(e && e.message || e) });
  });
})();
