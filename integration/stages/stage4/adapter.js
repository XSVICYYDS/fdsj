/**
 * 阶段四桥接器：体素工坊接入远征进度系统。
 * 职责：上报探索位移与实时帧率，作为「星门校准」三段进度的数据源。
 * 不改写体素世界的生成与渲染逻辑。
 */
(function () {
  'use strict';
  // 宿主模式（主游戏内嵌）下由 ../host/host.js 接管，本适配器保持静默
  if (new URLSearchParams(location.search).get('host') === '1') return;

  var STAGE = 4;
  var lastPos = null;
  var distance = 0;
  var fps = 0;
  var faces = 0;

  function send(type, payload) {
    try {
      window.parent.postMessage({ source: 'fdsj-stage', stage: STAGE, type: type, payload: payload || {} }, '*');
    } catch (e) { /* 独立打开时忽略 */ }
  }

  window.addEventListener('load', function () {
    setTimeout(function () {
      if (!window.Voxel || !window.Voxel.UI || !Voxel.UI.prototype.updateHud) return;

      // 自动进入时没有真实用户手势，吞掉指针锁定的拒绝异常，避免控制台报错
      if (window.Element && Element.prototype.requestPointerLock) {
        var originalLock = Element.prototype.requestPointerLock;
        Element.prototype.requestPointerLock = function () {
          try {
            var result = originalLock.apply(this, arguments);
            if (result && typeof result.catch === 'function') result.catch(function () {});
            return result;
          } catch (e) { return Promise.resolve(); }
        };
      }

      // 整合版固定轻量档以保证帧率：若存档选中了更大世界，先切回 192³
      var light = document.querySelector('#size-select .size-btn[data-size="192"]');
      if (light && !light.classList.contains('active')) light.click();

      // 自动进入体素世界，跳过原开始菜单（整合模式下不再要求二次点击）
      var startPoll = setInterval(function () {
        var start = document.getElementById('start-btn');
        if (start && !start.disabled) {
          start.click();
          clearInterval(startPoll);
        }
      }, 300);

      var original = Voxel.UI.prototype.updateHud;

      Voxel.UI.prototype.updateHud = function (pos, frameFps, frameFaces, extra) {
        if (pos && lastPos) {
          var dx = pos.x - lastPos.x;
          var dy = pos.y - lastPos.y;
          var dz = pos.z - lastPos.z;
          var step = Math.sqrt(dx * dx + dy * dy + dz * dz);
          // 过滤传送、读档与重生造成的瞬移
          if (step > 0 && step < 16) distance += step;
        }
        if (pos) lastPos = { x: pos.x, y: pos.y, z: pos.z };
        fps = frameFps || 0;
        faces = frameFaces || 0;
        return original.apply(this, arguments);
      };

      send('ready', { renderer: 'three.js', world: 'voxel-1001' });
      setInterval(function () {
        send('progress', {
          distance: Math.round(distance),
          fps: Math.round(fps * 10) / 10,
          faces: faces,
          pos: lastPos
        });
      }, 500);
    }, 250);
  });

  window.addEventListener('error', function (e) {
    send('error', { message: String(e && e.message || e) });
  });
})();
