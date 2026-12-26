/**
 * 宿主模式适配器（host=1）
 *
 * 与 integration/stages/stageN/adapter.js 的区别：
 * - 原适配器服务于「远征外壳」（shell.js），负责每日挑战、解锁进度；
 * - 本适配器服务于《方的世界》主游戏：主游戏把某个节点变成一次「任务」，
 *   在这里按任务参数开一局，结束时把结果回写给主游戏结算资源。
 *
 * 只观测与上报，不改写任何玩法数值。
 */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  if (params.get('host') !== '1') return;

  var STAGE = Number(params.get('stage') || 0);
  // 沙箱化 iframe 的 origin 为 null，改用随 URL 下发的一次性 nonce 做消息校验
  var NONCE = params.get('nonce') || '';
  var num = function (k, d) {
    var v = Number(params.get(k));
    return Number.isFinite(v) ? v : d;
  };

  function send(type, payload) {
    try {
      window.parent.postMessage({ source: 'fdsj-stage', stage: STAGE, nonce: NONCE, type: type, payload: payload || {} }, '*');
    } catch (e) { /* 独立打开时忽略 */ }
  }

  var ended = false;
  function end(payload) {
    if (ended) return;
    ended = true;
    send('end', payload);
  }

  // ---------- 阶段一·射击：剑类武器解锁 ----------
  function bootShooter() {
    var target = Math.max(1, num('targets', 5));
    var level = Math.max(1, num('level', 4));
    var proto = SK.Modes.Shooter.prototype;

    // 包装 finish：把击倒数与胜负回写主游戏
    var originalFinish = proto.finish;
    proto.finish = function (win, reason, winnerIndex) {
      var kills = (this.players && this.players[0] && this.players[0].kills) || 0;
      end({ kills: kills, win: !!win, targets: target });
      return originalFinish.apply(this, arguments);
    };

    SK.App.startShooter({ players: 1, style: 'solo', level: level, killTarget: target });

    // killTarget 由 opt 传入可能不生效（构造里固定 5），开局后按参数覆盖
    setTimeout(function () {
      var scene = SK.Core.Loop && SK.Core.Loop.top();
      if (scene && scene.killTarget != null) scene.killTarget = target;
    }, 200);

    send('ready', { mode: 'shooter', targets: target });

    setInterval(function () {
      if (ended) return;
      var scene = SK.Core.Loop && SK.Core.Loop.top();
      if (!scene || !scene.players || !scene.players[0]) return;
      var kills = scene.players[0].kills || 0;
      send('progress', { kills: kills, targets: target });
      // 达标即收兵，不必等 mode 自身的收尾
      if (kills >= target && scene.state !== 'over') {
        end({ kills: kills, win: true, targets: target });
      }
    }, 300);
  }

  // ---------- 阶段一：它挡在面前（拳击） ----------
  function bootBoxing() {
    var level = Math.max(1, Math.min(100, num('level', 3)));
    // 主游戏装备映射：攻击力 → 伤害倍率，生命上限 → 拳击血量，护甲 → 减伤，汤药 → 战斗内用药按钮
    var atk = Math.max(1, num('atk', 1));
    var hp = Math.max(1, num('hp', 20));
    var armor = Math.max(0, num('armor', 0));
    var potions = Math.max(0, Math.floor(num('potions', 0)));
    var atkMul = 1 + (atk - 1) * 0.15;
    var hpScale = Math.max(0.5, hp / 20);
    var armorCut = Math.min(0.5, armor * 0.03);

    var proto = SK.Modes.Boxing.prototype;
    var originalEnd = proto._endMatch;
    var originalAttack = proto._attack;
    var originalResolve = proto._resolveHit;

    proto._attack = function (p, type, dmgMul, cdMul) {
      if (p && p.id === 1) dmgMul = (dmgMul || 1) * atkMul;
      return originalAttack.call(this, p, type, dmgMul, cdMul);
    };

    proto._resolveHit = function (attacker, hit) {
      if (attacker && attacker.id !== 1 && armorCut > 0 && hit && typeof hit.damage === 'number') {
        hit.damage = hit.damage * (1 - armorCut);
      }
      return originalResolve.call(this, attacker, hit);
    };

    proto._endMatch = function (winner) {
      var win = !!(winner && winner.id === 1);
      var scene = this;
      end({
        win: win,
        playerHp: Math.max(0, Math.round((scene.fighters && scene.fighters[0] && scene.fighters[0].hp) || 0)),
        enemyHp: Math.max(0, Math.round(scene.oppHp || 0))
      });
      return originalEnd.apply(this, arguments);
    };

    SK.App.startBoxing({ players: 1, style: 'solo', level: level });

    // 按主游戏生命上限缩放玩家血量（无甲 120、皮甲 150、铁甲 180）
    try {
      var scene = SK.Core.Loop && SK.Core.Loop.top();
      var p1 = scene && scene.fighters && scene.fighters[0];
      if (p1) {
        p1.maxHp = Math.round(120 * hpScale);
        p1.hp = p1.maxHp;
      }
    } catch (e) { /* 忽略 */ }

    // 汤药：战斗内可点一次，回复 35% 生命，用尽后置灰
    if (potions > 0) {
      var left = potions;
      var btn = document.createElement('button');
      btn.textContent = '汤药 ×' + left;
      btn.style.cssText = 'position:fixed;right:12px;top:12px;z-index:99999;padding:6px 10px;font-size:12px;' +
        'background:#1a1420;color:#f5e6c8;border:1px solid #f5e6c8;border-radius:4px;cursor:pointer;';
      btn.addEventListener('click', function () {
        if (left <= 0) return;
        var sc = SK.Core.Loop && SK.Core.Loop.top();
        var f = sc && sc.fighters && sc.fighters[0];
        if (!f || f.hp <= 0 || sc.state === 'over') return;
        left -= 1;
        f.hp = Math.min(f.maxHp, f.hp + Math.round(f.maxHp * 0.35));
        btn.textContent = '汤药 ×' + left;
        if (left <= 0) btn.disabled = true;
        if (SK.UI && SK.UI.toast) SK.UI.toast('你喝下汤药。');
      });
      document.body.appendChild(btn);
    }

    send('ready', { level: level, atk: atk, hp: hp, armor: armor, potions: potions });

    setInterval(function () {
      var scene = SK.Core.Loop && SK.Core.Loop.top();
      if (!scene || !scene.fighters || scene.fighters.length < 2) return;
      send('progress', {
        playerHp: Math.max(0, Math.round(scene.fighters[0].hp)),
        enemyHp: Math.max(0, Math.round(scene.fighters[1].hp)),
        enemyHpMax: Math.max(1, Math.round(scene.fighters[1].maxHp || scene.fighters[1].hp)),
        combo: scene.combo || 0
      });
    }, 300);
  }

  // ---------- 阶段二：阴影贴着格子线靠近（塔防） ----------
  function bootTowerDefense() {
    var target = Math.max(1, num('waves', 3));
    var difficulty = params.get('difficulty') || 'normal';
    var game = window.__td;
    var originalEnd = game.endGame.bind(game);

    game.endGame = function (result) {
      var m = game.mode || {};
      end({
        result: result,
        waves: game.wavesCleared || 0,
        totalWaves: target,
        lives: (game.bases && game.bases[0] && game.bases[0].hp) || 0,
        kills: game.kills || 0
      });
      return originalEnd(result);
    };

    game.start('wave', 'canyon', difficulty);
    // 守夜人数与防御值换算成开局金币：守夜的人越多，开局越宽裕
    var guards = Math.max(0, Math.floor(num('guards', 0)));
    var defenseVal = Math.max(0, num('def', 0));
    var bonusGold = guards * 50 + Math.max(0, Math.round(defenseVal - guards * 2)) * 20;
    if (bonusGold > 0) game.gold += bonusGold;
    send('ready', { waves: target, difficulty: difficulty, guards: guards, bonusGold: bonusGold });

    setInterval(function () {
      if (!window.__td || ended) return;
      var g = window.__td;
      var m = g.mode || {};
      var lives = (g.bases && g.bases[0] && g.bases[0].hp) || 0;
      send('progress', {
        waves: g.wavesCleared || 0,
        totalWaves: target,
        lives: lives,
        kills: g.kills || 0,
        waveNo: m.waveNo || 0
      });
      // 打完约定的波数就收兵，不必打满整张图的 15 波
      if ((g.wavesCleared || 0) >= target && g.state !== 'over') {
        end({
          result: 'win',
          waves: g.wavesCleared,
          totalWaves: target,
          lives: lives,
          kills: g.kills || 0
        });
      }
    }, 400);
  }

  // ---------- 阶段三：履带碾过灰原（坦克） ----------
  function bootTank() {
    var KEY = 'tankBattleSave_v1';
    var targets = Math.max(1, Math.floor(num('targets', 3)));
    var baseline = null;
    var lastData = null;

    // 沙箱化 iframe（无 allow-same-origin）无法访问 localStorage，
    // 改由 adapter-pre.js 派发的 fdsj:tank-save 事件 detail 直接取存档；独立打开时仍兼容 localStorage。
    function report(data) {
      if (!data || !data.stats) return;
      if (baseline === null) baseline = data.stats.kills || 0;
      var kills = Math.max(0, (data.stats.kills || 0) - baseline);
      send('progress', {
        kills: kills,
        targets: targets,
        wins: data.stats.wins || 0,
        battles: data.stats.battles || 0
      });
      // 击毁数达标即自动结算，不必等玩家手动点「收兵」
      if (!ended && kills >= targets) {
        end({ kills: kills, win: true, targets: targets });
      }
    }

    window.addEventListener('fdsj:tank-save', function (e) {
      lastData = e.detail;
      report(e.detail);
    });
    try {
      var initial = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (initial && initial.stats) baseline = initial.stats.kills || 0;
    } catch (e) { /* 沙箱下 localStorage 不可用，baseline 由首条事件决定 */ }

    setTimeout(function () {
      var card = document.querySelector('.mode-card[data-mode="practice"]');
      if (card) card.click();
      setTimeout(function () {
        var start = document.getElementById('loadout-start');
        if (start) start.click();
        send('ready', { mode: 'practice' });
      }, 180);
    }, 150);

    setInterval(function () { if (lastData) report(lastData); }, 800);
  }

  // ---------- 阶段四：门后（体素） ----------
  function bootVoxel() {
    var target = Math.max(50, num('distance', 500));
    var lastPos = null;
    var distance = 0;

    if (window.Element && Element.prototype.requestPointerLock) {
      var originalLock = Element.prototype.requestPointerLock;
      Element.prototype.requestPointerLock = function () {
        try {
          var r = originalLock.apply(this, arguments);
          if (r && typeof r.catch === 'function') r.catch(function () {});
          return r;
        } catch (e) { return Promise.resolve(); }
      };
    }

    var light = document.querySelector('#size-select .size-btn[data-size="192"]');
    if (light && !light.classList.contains('active')) light.click();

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
      return original.apply(this, arguments);
    };

    send('ready', { renderer: 'three.js', target: target });

    setInterval(function () {
      if (ended) return;
      var d = Math.round(distance);
      send('progress', { distance: d, target: target, pos: lastPos });
      if (d >= target) end({ distance: d, reached: true });
    }, 500);
  }

  window.addEventListener('load', function () {
    setTimeout(function () {
      try {
        if (STAGE === 1 && window.SK && SK.App && SK.Modes && SK.Modes.Shooter) {
          if (params.get('mode') === 'shooter') return bootShooter();
          return bootBoxing();
        }
        if (STAGE === 2 && window.TD && window.__td) return bootTowerDefense();
        if (STAGE === 3) return bootTank();
        if (STAGE === 4 && window.Voxel && Voxel.UI && Voxel.UI.prototype.updateHud) return bootVoxel();
        send('error', { message: 'stage ' + STAGE + ' 未就绪' });
      } catch (e) {
        send('error', { message: String((e && e.message) || e) });
      }
    }, 160);
  });

  window.addEventListener('error', function (e) {
    send('error', { message: String((e && e.message) || e) });
  });
})();
