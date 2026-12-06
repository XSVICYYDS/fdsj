/**
 * 阶段三前置桥接器：在游戏脚本执行前监听 localStorage 写入。
 * 坦克游戏为自包含 IIFE，无对外 API；其存档落盘是唯一稳定的可观测事件。
 */
(function () {
  'use strict';
  var KEY = 'tankBattleSave_v1';
  var original = Storage.prototype.setItem;

  Storage.prototype.setItem = function (k, v) {
    if (k === KEY) {
      try {
        var data = JSON.parse(v);
        window.dispatchEvent(new CustomEvent('fdsj:tank-save', { detail: data }));
      } catch (e) { /* 忽略损坏存档 */ }
    }
    return original.apply(this, arguments);
  };
})();
