/**
 * 塔防大战 · 引导启动
 * 在页面加载完成后创建游戏实例与界面实例，并暴露调试句柄。
 */
(function () {
  /**
   * 启动游戏
   */
  function boot() {
    var canvas = document.getElementById('game');
    if (!canvas) return;

    var game = new TD.Game(canvas);
    var ui = new TD.UI(game);
    game.ui = ui;

    // 供浏览器控制台验收使用
    window.__td = game;
    window.__tdUI = ui;

    console.log('塔防大战已启动：可在控制台执行 TD.selftest() 检查数据完整性');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
