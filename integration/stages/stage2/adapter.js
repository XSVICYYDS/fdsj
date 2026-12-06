/**
 * 阶段二桥接器：塔防资源接入远征进度系统。
 * 职责：自动进入经典波次模式，上报击杀数、清理波次与胜负。
 */
(function () {
  'use strict';
  // 宿主模式（主游戏内嵌）下由 ../host/host.js 接管，本适配器保持静默
  if (new URLSearchParams(location.search).get('host') === '1') return;

  var STAGE = 2;

  function send(type, payload) {
    try {
      window.parent.postMessage({ source: 'fdsj-stage', stage: STAGE, type: type, payload: payload || {} }, '*');
    } catch (e) { /* 独立打开时忽略 */ }
  }

  window.addEventListener('load', function () {
    setTimeout(function () {
      if (!window.TD || !window.__td) return;
      var game = window.__td;
      var originalEnd = game.endGame.bind(game);

      game.endGame = function (result) {
        send('progress', { result: result, kills: game.kills, waves: game.wavesCleared, score: game.score });
        return originalEnd(result);
      };

      game.start('wave', 'canyon', 'normal');
      send('ready', { mode: game.modeId, map: game.mapId });

      setInterval(function () {
        if (!window.__td) return;
        send('progress', {
          kills: window.__td.kills || 0,
          waves: window.__td.wavesCleared || 0,
          gold: window.__td.gold || 0,
          lives: window.__td.lives || 0,
          wave: window.__td.mode && window.__td.mode.wave ? window.__td.mode.wave : 0,
          state: window.__td.state
        });
      }, 400);
    }, 150);
  });

  window.addEventListener('error', function (e) {
    send('error', { message: String(e && e.message || e) });
  });
})();
