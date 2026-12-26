/**
 * 阶段三前置桥接器：在游戏脚本执行前监听 localStorage 写入。
 * 坦克游戏为自包含 IIFE，无对外 API；其存档落盘是唯一稳定的可观测事件。
 */
(function () {
  'use strict';
  var KEY = 'tankBattleSave_v1';
  var original = Storage.prototype.setItem;

  // 主游戏 iframe 已加 sandbox（无 allow-same-origin），origin 为 null 时 localStorage 抛 SecurityError。
  // 提供只读内存垫片，保证坦克游戏自身的存档调用与 fdsj:tank-save 桥接在沙箱内仍可用；
  // 主存档始终由父页持有，子游戏不写父页 localStorage。
  try {
    var probe = '__fdsj_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
  } catch (e) {
    var mem = {};
    try {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        value: {
          getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
          setItem: function (k, v) {
            mem[k] = String(v);
            if (k === KEY) {
              try {
                window.dispatchEvent(new CustomEvent('fdsj:tank-save', { detail: JSON.parse(v) }));
              } catch (e) { /* 忽略损坏存档 */ }
            }
          },
          removeItem: function (k) { delete mem[k]; },
          clear: function () { mem = {}; },
          key: function (i) { return Object.keys(mem)[i] || null; },
          get length() { return Object.keys(mem).length; }
        }
      });
    } catch (e2) { /* 忽略 */ }
  }

  Storage.prototype.setItem = function (k, v) {
    if (k === KEY) {
      try {
        var data = JSON.parse(v);
        window.dispatchEvent(new CustomEvent('fdsj:tank-save', { detail: data }));
      } catch (e) { /* 忽略损坏存档 */ }
    }
    if (this instanceof Storage) return original.apply(this, arguments);
  };
})();
