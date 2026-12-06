/**
 * 阶段一桥接器：把火柴人拳击模式接入《方的世界》远征进度系统。
 * 职责：每日敌人刷新、战斗状态上报、胜利事件上报。不改动原游戏核心逻辑。
 */
(function () {
  'use strict';
  // 宿主模式（主游戏内嵌）下由 ../host/host.js 接管，本适配器保持静默
  if (new URLSearchParams(location.search).get('host') === '1') return;

  var STAGE = 1;

  function send(type, payload) {
    try {
      window.parent.postMessage({ source: 'fdsj-stage', stage: STAGE, type: type, payload: payload || {} }, '*');
    } catch (e) { /* 跨域或独立打开时忽略 */ }
  }

  /** 以本地日期生成每日挑战编号，保证同一天敌人固定、次日自动刷新 */
  function dailyLevel() {
    var d = new Date();
    var day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    return { key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), level: (day % 100) + 1 };
  }

  window.addEventListener('load', function () {
    setTimeout(function () {
      if (!window.SK || !SK.App || !SK.Modes || !SK.Modes.Boxing) return;

      var daily = dailyLevel();
      var proto = SK.Modes.Boxing.prototype;
      var originalEnd = proto._endMatch;

      // 包裹结算函数，捕获胜负而非改写战斗判定
      proto._endMatch = function (winner) {
        send('progress', {
          lastResult: winner && winner.id === 1 ? 'win' : 'lose',
          level: this.level,
          opponentHp: this.oppHp
        });
        return originalEnd.apply(this, arguments);
      };

      SK.App.startBoxing({ players: 1, style: 'solo', level: daily.level });
      send('ready', { dailyKey: daily.key, level: daily.level });

      setInterval(function () {
        var scene = SK.Core.Loop && SK.Core.Loop.top();
        if (!scene || !scene.fighters || scene.fighters.length < 2) return;
        send('progress', {
          playerHp: Math.max(0, Math.round(scene.fighters[0].hp)),
          enemyHp: Math.max(0, Math.round(scene.fighters[1].hp)),
          combo: scene.combo || 0,
          state: scene.state,
          level: scene.level
        });
      }, 400);
    }, 120);
  });

  window.addEventListener('error', function (e) {
    send('error', { message: String(e && e.message || e) });
  });
})();
