/**
 * 塔防大战 · 玩法模式模块
 * 三种模式共享实体与渲染，差异集中在各自控制器内：
 *   WaveMode  经典波次防守
 *   MazeMode  迷宫建造（动态寻路 + 防封死）
 *   VersusMode 双向对战（玩家 vs 本地 AI）
 */

/* ================= 经典波次 ================= */

/**
 * 经典波次模式：敌人沿固定路线分批进攻，抵御全部波次即胜利
 */
TD.WaveMode = class WaveMode {
  /**
   * @param {Object} game 游戏实例
   * @param {Object} map 地图数据
   * @param {Object} parsed 地图解析结果
   */
  constructor(game, map, parsed) {
    this.game = game;
    this.map = map;
    this.parsed = parsed;
    this.paths = parsed.paths;
    this.waves = map.waves || [];
    this.waveNo = 0;
    this.state = 'prep';
    this.prepTimer = TD.BALANCE.prepTime;
    this.queue = [];
    this.spawnTimer = 0;
  }

  /**
   * 初始化基地
   */
  init() {
    var lives = TD.BALANCE.lives[this.game.modeId] || TD.BALANCE.lives.wave;
    this.game.bases = [new TD.Base('player', this.parsed.bases[0], lives)];
  }

  /**
   * 每帧更新波次流程
   * @param {number} dt 时间步长
   */
  update(dt) {
    if (this.state === 'prep') {
      this.prepTimer -= dt;
      if (this.prepTimer <= 0) this.startWave();
      return;
    }
    if (this.state === 'spawning') {
      this.spawnTimer += dt;
      while (this.queue.length && this.queue[0].t <= this.spawnTimer) {
        this.spawnEnemy(this.queue.shift().type);
      }
      if (!this.queue.length && this.game.enemies.length === 0) {
        this.finishWave();
      }
    }
  }

  /**
   * 开始下一波进攻
   */
  startWave() {
    if (this.state !== 'prep') return;
    if (this.waveNo >= this.waves.length) return;
    var wave = this.waves[this.waveNo];
    this.waveNo++;
    this.queue = this.buildQueue(wave);
    this.spawnTimer = 0;
    this.state = 'spawning';
    this.game.toast('第 ' + this.waveNo + ' 波敌人来袭');
  }

  /**
   * 将一波配置展开为按时间排序的出怪队列
   * @param {Object} wave 波次配置
   * @returns {Array<{t:number,type:string}>} 出怪队列
   */
  buildQueue(wave) {
    var q = [];
    var t = 0;
    wave.groups.forEach(function (g) {
      for (var i = 0; i < g.count; i++) {
        q.push({ t: t, type: g.type });
        t += g.gap || 0.8;
      }
      t += 1.0;
    });
    return q;
  }

  /**
   * 生成一个敌人
   * @param {string} type 敌人类型
   */
  spawnEnemy(type) {
    var hpMul = (1 + (this.waveNo - 1) * TD.BALANCE.hpScalePerWave) * this.game.diff.hpMul;
    var path = TD.pick(this.paths);
    var base = this.game.playerBase;
    this.game.enemies.push(new TD.Enemy(type, {
      path: path,
      hpMul: hpMul,
      team: 'enemy',
      basePos: base ? base.pos : null
    }));
  }

  /**
   * 一波结束：发放奖励并进入下一轮准备
   */
  finishWave() {
    var bonus = TD.BALANCE.waveBonusBase + this.waveNo * TD.BALANCE.waveBonusPerWave;
    this.game.earn(bonus);
    this.game.score += 100 + this.waveNo * 20;
    this.game.wavesCleared++;
    this.game.toast('第 ' + this.waveNo + ' 波已击退，奖励 ' + bonus + ' 金币');
    if (this.waveNo >= this.waves.length) {
      this.state = 'done';
      this.game.endGame('win');
      return;
    }
    this.state = 'prep';
    this.prepTimer = TD.BALANCE.prepTime;
  }

  /**
   * 是否可以手动开始下一波
   * @returns {boolean} 是否可开始
   */
  canStartWave() {
    return this.state === 'prep' && this.waveNo < this.waves.length;
  }

  /**
   * 手动提前开始下一波
   */
  manualStart() {
    if (this.canStartWave()) this.startWave();
  }

  /**
   * 需要绘制的路线
   * @returns {Array<Array<{gx:number,gy:number}>>} 路线数组
   */
  getRenderPaths() {
    return this.paths;
  }

  /**
   * 画布顶部横幅文本
   * @returns {string|null} 文本
   */
  getBanner() {
    if (this.state === 'prep') {
      return '下一波进攻倒计时 ' + Math.ceil(this.prepTimer) + 's（空格可提前开始）';
    }
    if (this.state === 'spawning') {
      return '第 ' + this.waveNo + ' / ' + this.waves.length + ' 波进攻中';
    }
    return null;
  }

  /**
   * HUD 状态数据
   * @returns {Object} 状态
   */
  getHud() {
    return {
      waveLabel: '波次',
      waveValue: this.waveNo + ' / ' + this.waves.length
    };
  }

  /**
   * 迷宫模式的建造校验，经典模式恒为允许
   * @returns {boolean} 允许建造
   */
  checkPlacement() {
    return true;
  }

  /**
   * 地图变化回调，经典模式无需处理
   */
  handleMapChange() {}
};

/* ================= 迷宫建造 ================= */

/**
 * 迷宫建造模式：路线由 BFS 动态计算，建塔会改变路线且禁止完全封死
 */
TD.MazeMode = class MazeMode extends TD.WaveMode {
  constructor(game, map, parsed) {
    super(game, map, parsed);
    this.pathVersionSeen = -1;
    this.currentPaths = [];
  }

  /**
   * 初始化并计算首条路线
   */
  init() {
    super.init();
    this.refreshPath();
  }

  /**
   * 重新计算从出生点到基地的最短路线
   */
  refreshPath() {
    var occ = new Set();
    this.game.towers.forEach(function (t) {
      occ.add(TD.key(t.cell.gx, t.cell.gy));
    });
    var spawn = this.parsed.spawns[0];
    var goal = this.parsed.bases[0];
    var path = TD.bfsPath(this.parsed, occ, spawn, goal);
    if (path) {
      this.currentPaths = [path];
    }
    this.pathVersionSeen = TD.pathVersion;
  }

  /**
   * 校验建造后路线仍可通行
   * @param {{gx:number,gy:number}} cell 计划建造格
   * @returns {boolean} 是否允许
   */
  checkPlacement(cell) {
    var occ = new Set();
    this.game.towers.forEach(function (t) {
      occ.add(TD.key(t.cell.gx, t.cell.gy));
    });
    return TD.canPlace(this.parsed, occ, cell, this.parsed.spawns[0], this.parsed.bases[0]);
  }

  /**
   * 建/卖塔后：刷新路线并让所有地面敌人重新寻路
   */
  handleMapChange() {
    this.refreshPath();
    if (!this.currentPaths.length) return;
    var path = this.currentPaths[0];
    this.game.enemies.forEach(function (e) {
      if (e.team === 'enemy' && !e.flying) e.repath(path);
    });
  }

  /**
   * 生成敌人：沿当前动态路线前进
   * @param {string} type 敌人类型
   */
  spawnEnemy(type) {
    var hpMul = (1 + (this.waveNo - 1) * TD.BALANCE.hpScalePerWave) * this.game.diff.hpMul;
    var path = this.currentPaths[0];
    var base = this.game.playerBase;
    this.game.enemies.push(new TD.Enemy(type, {
      path: path,
      hpMul: hpMul,
      team: 'enemy',
      basePos: base ? base.pos : null
    }));
  }

  getRenderPaths() {
    return this.currentPaths;
  }
};

/* ================= 双向对战 ================= */

/**
 * 双向对战模式：左右两座基地，玩家派兵进攻、建塔防守，敌方 AI 同步行动
 */
TD.VersusMode = class VersusMode {
  constructor(game, map, parsed) {
    this.game = game;
    this.map = map;
    this.parsed = parsed;
    this.lanes = parsed.paths;
    this.cfg = TD.BALANCE.versus;
    this.time = 0;
    this.aiGold = this.cfg.aiGoldStart;
    this.aiSpawnTimer = 5;
    this.aiBuildTimer = 3;
    this.aiCandidates = [];
  }

  /**
   * 初始化双基地与 AI 候选建造点
   */
  init() {
    var hp = this.cfg.baseHp;
    this.game.bases = [
      new TD.Base('player', this.parsed.bases[0], hp),
      new TD.Base('enemy', this.parsed.bases[1], hp)
    ];
    this.buildCandidates();
  }

  /**
   * 收集靠近路线的可建造格，作为 AI 建塔候选点
   */
  buildCandidates() {
    var laneCells = [];
    var self = this;
    this.lanes.forEach(function (lane) {
      lane.forEach(function (c) {
        laneCells.push(c);
      });
    });
    var seen = new Set();
    var candidates = [];
    laneCells.forEach(function (c) {
      for (var dx = -3; dx <= 3; dx++) {
        for (var dy = -3; dy <= 3; dy++) {
          var gx = c.gx + dx;
          var gy = c.gy + dy;
          var k = TD.key(gx, gy);
          if (seen.has(k)) continue;
          seen.add(k);
          if (!self.parsed.buildable.has(k)) continue;
          if (Math.abs(dx) + Math.abs(dy) > 3) continue;
          candidates.push({ gx: gx, gy: gy });
        }
      }
    });
    this.aiCandidates = candidates;
  }

  /**
   * 每帧更新 AI 行为与胜负判定
   * @param {number} dt 时间步长
   */
  update(dt) {
    this.time += dt;
    this.aiGold += this.cfg.aiGoldPerSec * dt;

    this.aiSpawnTimer -= dt;
    if (this.aiSpawnTimer <= 0) {
      this.aiSpawnTimer = this.cfg.aiSpawnInterval;
      this.aiSpawn();
    }

    this.aiBuildTimer -= dt;
    if (this.aiBuildTimer <= 0) {
      this.aiBuildTimer = this.cfg.aiBuildInterval;
      this.aiBuild();
    }

    var pb = this.game.bases[0];
    var eb = this.game.bases[1];
    if (pb && pb.hp <= 0) this.game.endGame('lose');
    if (eb && eb.hp <= 0) this.game.endGame('win');
  }

  /**
   * AI 派兵：用预算一次性尽可能派出多个单位
   */
  aiSpawn() {
    var units = [
      { type: 'grunt', cost: 60 },
      { type: 'runner', cost: 70 },
      { type: 'tank', cost: 140 }
    ];
    var guard = 0;
    while (this.aiGold >= 60 && guard < 6) {
      guard++;
      var list = units.filter(function (u) { return u.cost <= this.aiGold; }, this);
      if (!list.length) break;
      var u = TD.pick(list);
      this.aiGold -= u.cost;
      this.spawnUnit(u.type, 'enemy');
    }
  }

  /**
   * AI 建塔：在候选点中随机挑选并建造
   * @returns {boolean} 是否成功建造
   */
  aiBuild() {
    var enemyTowers = this.game.towers.filter(function (t) { return t.team === 'enemy'; });
    if (enemyTowers.length >= this.cfg.aiMaxTowers) return false;
    var self = this;
    var free = this.aiCandidates.filter(function (c) {
      return !self.game.occupied.has(TD.key(c.gx, c.gy)) && self.game.parsed.buildable.has(TD.key(c.gx, c.gy));
    });
    if (!free.length) return false;
    var affordable = this.cfg.aiTowerKeys.filter(function (k) {
      return TD.TOWERS[k].cost <= self.aiGold;
    });
    if (!affordable.length) return false;
    var key = TD.pick(affordable);
    var cell = TD.pick(free);
    var tower = this.game.addTower(key, cell, 'enemy');
    if (tower) {
      this.aiGold -= TD.TOWERS[key].cost;
      return true;
    }
    return false;
  }

  /**
   * 生成一个作战单位
   * @param {string} type 单位类型
   * @param {string} team 阵营
   */
  spawnUnit(type, team) {
    var forward = team === 'player';
    var lane = TD.pick(this.lanes);
    var path = forward ? lane.slice() : lane.slice().reverse();
    var minutes = this.time / 60;
    var hpMul = 1 + minutes * this.cfg.hpScalePerMinute * this.game.diff.hpMul;
    var targetBase = team === 'player' ? this.game.bases[1] : this.game.bases[0];
    this.game.enemies.push(new TD.Enemy(type, {
      path: path,
      hpMul: hpMul,
      team: team,
      basePos: targetBase ? targetBase.pos : null
    }));
  }

  /**
   * 玩家派兵（由 UI 调用）
   * @param {string} type 单位类型
   * @returns {boolean} 是否成功
   */
  deployPlayerUnit(type) {
    var unit = null;
    for (var i = 0; i < this.cfg.units.length; i++) {
      if (this.cfg.units[i].type === type) unit = this.cfg.units[i];
    }
    if (!unit) return false;
    if (this.game.gold < unit.cost) {
      this.game.toast('金币不足，无法派兵');
      return false;
    }
    this.game.gold -= unit.cost;
    this.spawnUnit(type, 'player');
    TD.audio.sfx('place');
    return true;
  }

  getRenderPaths() {
    return this.lanes;
  }

  /**
   * 画布横幅：显示对战时间
   * @returns {string} 文本
   */
  getBanner() {
    return '双向对战进行中 ' + Math.floor(this.time / 60) + ':' + ('0' + Math.floor(this.time % 60)).slice(-2) + ' · 摧毁敌方基地即可获胜';
  }

  getHud() {
    return {
      waveLabel: '时间',
      waveValue: Math.floor(this.time) + 's'
    };
  }

  canStartWave() {
    return false;
  }

  manualStart() {}

  checkPlacement() {
    return true;
  }

  handleMapChange() {}
};
