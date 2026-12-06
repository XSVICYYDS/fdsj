/**
 * maze.js —— 迷宫寻宝模式
 * 俯视视角，随机生成迷宫，找钥匙开门逃生。支持单人计时与双人竞速。
 */
window.SK = window.SK || {};
SK.Modes = SK.Modes || {};

SK.Modes.Maze = class {
  /**
   * @param {object} o {players, style, level}
   */
  constructor(o = {}) {
    this.players = o.players || 1;
    this.style = o.style || 'solo';
    this.level = Math.max(1, o.level || 1);
    this.cell = 64;
    // 关卡越高迷宫越大：从 20×11 逐步增长到 38×21
    const diff = Math.min(1, (this.level - 1) / 499);
    this.cols = 20 + Math.floor(diff * 18);
    this.rows = 11 + Math.floor(diff * 10);
    this.world = { w: this.cols * this.cell, h: this.rows * this.cell };
    this.cam = new SK.Core.Camera(SK.CONF.W, SK.CONF.H);

    this.maze = this._generateMaze();
    // 预生成所有墙段矩形，移动时用 AABB 精确判定
    this.wallRects = this._buildWallRects();
    this.state = 'playing';
    this.time = 0;

    // 玩家（传中心点，函数内部换算左上角）
    this.players_list = [];
    this.players_list.push(this._makePlayer(1, SK.COLORS.p1, 1.5 * this.cell, 1.5 * this.cell, false));
    if (this.players === 2) {
      this.players_list.push(this._makePlayer(2, SK.COLORS.p2, 1.5 * this.cell, 2.5 * this.cell, false));
    } else {
      // 单人模式无对手，纯逃生
    }

    // 钥匙、门、出口
    this.keys = [];
    this.doors = [];
    this.exit = null;
    this.gems = [];
    this._placeItems();

    this.hasKey = { 1: false, 2: false };
  }

  /** 生成迷宫（DFS 回溯） */
  _generateMaze() {
    const grid = [];
    for (let r = 0; r < this.rows; r++) {
      grid[r] = [];
      for (let c = 0; c < this.cols; c++) {
        grid[r][c] = { walls: { t: true, r: true, b: true, l: true }, visited: false };
      }
    }
    const stack = [[0, 0]];
    grid[0][0].visited = true;
    const dirs = [[0, -1, 't', 'b'], [1, 0, 'r', 'l'], [0, 1, 'b', 't'], [-1, 0, 'l', 'r']];
    while (stack.length) {
      const [r, c] = stack[stack.length - 1];
      const neighbors = [];
      for (const [dc, dr, w, ow] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols && !grid[nr][nc].visited) {
          neighbors.push([nr, nc, w, ow]);
        }
      }
      if (neighbors.length) {
        const [nr, nc, w, ow] = neighbors[Math.floor(Math.random() * neighbors.length)];
        grid[r][c].walls[w] = false;
        grid[nr][nc].walls[ow] = false;
        grid[nr][nc].visited = true;
        stack.push([nr, nc]);
      } else {
        stack.pop();
      }
    }
    return grid;
  }

  /** 放置钥匙、门、出口、宝石 */
  _placeItems() {
    const free = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (r + c > 2) free.push({ r, c });
      }
    }
    // 打乱
    free.sort(() => Math.random() - 0.5);
    // 钥匙
    const k = free.pop();
    this.keys.push({ r: k.r, c: k.c, x: k.c * this.cell + this.cell / 2, y: k.r * this.cell + this.cell / 2, taken: false });
    // 出口（放在右下角）
    const exitC = this.cols - 1, exitR = this.rows - 1;
    this.exit = { r: exitR, c: exitC, x: exitC * this.cell + this.cell / 2, y: exitR * this.cell + this.cell / 2 };
    // 宝石
    for (let i = 0; i < 5 && free.length; i++) {
      const g = free.pop();
      this.gems.push({ r: g.r, c: g.c, x: g.c * this.cell + this.cell / 2, y: g.r * this.cell + this.cell / 2, taken: false });
    }
  }

  /**
   * 把迷宫的每段墙展开成薄矩形（厚度 8px）
   * 后续移动只需对这些矩形做 AABB 判定，避免格子内边判定错乱
   * @returns {Array} 墙段矩形列表
   */
  _buildWallRects() {
    const t = 8;
    const cell = this.cell;
    const rects = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const walls = this.maze[r][c].walls;
        const x = c * cell;
        const y = r * cell;
        if (walls.t) rects.push({ x: x, y: y - t / 2, w: cell, h: t });
        if (walls.b) rects.push({ x: x, y: y + cell - t / 2, w: cell, h: t });
        if (walls.l) rects.push({ x: x - t / 2, y: y, w: t, h: cell });
        if (walls.r) rects.push({ x: x + cell - t / 2, y: y, w: t, h: cell });
      }
    }
    return rects;
  }

  /**
   * 创建玩家（俯视模式：使用 24×24 的小碰撞盒，能在 64px 通道内自由通行）
   * @param {number} id 玩家编号
   * @param {string} color 颜色
   * @param {number} cx 初始中心 X
   * @param {number} cy 初始中心 Y
   * @param {boolean} isBot 是否 AI
   */
  _makePlayer(id, color, cx, cy, isBot) {
    const p = new SK.Entities.Player({ id, color, name: 'P' + id, isBot });
    p.w = 24;
    p.h = 24;
    p.maxHp = 999;
    p.reset(cx - p.w / 2, cy - p.h / 2);
    p.hp = 999;
    p.speed = 200;
    return p;
  }

  /** 每帧更新 */
  update(dt) {
    if (this.state === 'over') return;
    this.time += dt;

    for (const p of this.players_list) {
      if (!p.isBot) {
        const st = SK.Core.Input.snapshot(p.id);
        p.input = st;
      }
      // 俯视移动
      this._moveTopDown(p, dt);
      // 拾取
      this._pickup(p);
    }

    // 摄像机跟随 P1
    const p1 = this.players_list[0];
    this.cam.x = SK.Util.clamp(p1.x + p1.w / 2 - SK.CONF.W / 2, 0, this.world.w - SK.CONF.W);
    this.cam.y = SK.Util.clamp(p1.y + p1.h / 2 - SK.CONF.H / 2, 0, this.world.h - SK.CONF.H);
  }

  /** 俯视移动 + 墙壁碰撞（X / Y 轴分离，可沿墙滑动） */
  _moveTopDown(p, dt) {
    const st = p.input || {};
    let dx = (st.right ? 1 : 0) - (st.left ? 1 : 0);
    let dy = (st.down ? 1 : 0) - (st.up ? 1 : 0);
    if (!dx && !dy) {
      p.state = 'idle';
      return;
    }
    // 斜向归一化，避免斜着走比直线快
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const sp = p.speed * dt;

    // 分小步推进，防止高速穿越薄墙
    const steps = Math.max(1, Math.ceil(sp / 6));
    const stepX = dx * sp / steps;
    const stepY = dy * sp / steps;
    for (let i = 0; i < steps; i++) {
      const nx = p.x + stepX;
      if (!this._collidesWall(nx, p.y, p.w, p.h)) p.x = nx;
      const ny = p.y + stepY;
      if (!this._collidesWall(p.x, ny, p.w, p.h)) p.y = ny;
    }

    p.x = SK.Util.clamp(p.x, 0, this.world.w - p.w);
    p.y = SK.Util.clamp(p.y, 0, this.world.h - p.h);
    p.state = 'run';
    p.animT += dt;
    p.face = dx > 0 ? 1 : (dx < 0 ? -1 : p.face);
  }

  /**
   * 检查矩形是否与任意墙段 / 世界边界重叠
   * @param {number} x 左
   * @param {number} y 上
   * @param {number} w 宽
   * @param {number} h 高
   * @returns {boolean}
   */
  _collidesWall(x, y, w, h) {
    if (x < 0 || y < 0 || x + w > this.world.w || y + h > this.world.h) return true;
    for (let i = 0; i < this.wallRects.length; i++) {
      const r = this.wallRects[i];
      if (x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y) return true;
    }
    return false;
  }

  /** 拾取物品 */
  _pickup(p) {
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    for (const k of this.keys) {
      if (!k.taken && Math.hypot(cx - k.x, cy - k.y) < 30) {
        k.taken = true;
        this.hasKey[p.id] = true;
        SK.Core.Audio.play('coin');
        SK.UI.toast('P' + p.id + ' 获得钥匙！');
      }
    }
    for (const g of this.gems) {
      if (!g.taken && Math.hypot(cx - g.x, cy - g.y) < 30) {
        g.taken = true;
        SK.Core.Audio.play('coin');
      }
    }
    if (this.exit && this.hasKey[p.id]) {
      if (Math.hypot(cx - this.exit.x, cy - this.exit.y) < 34) {
        this._win(p);
      }
    }
  }

  /** 获胜 */
  _win(p) {
    this.state = 'over';
    SK.Core.Audio.play('win');
    if (this.time < 60) SK.Achievements.unlock('maze_master');
    SK.Records.submit('maze', Math.floor(this.time), true);
    SK.UI.Overlay.result({
      title: 'P' + p.id + ' 逃出迷宫！',
      desc: '用时 ' + this.time.toFixed(1) + ' 秒',
      stats: [{ k: '用时', v: this.time.toFixed(1) + ' 秒' }],
      actions: [
        { label: '再来一局', action: () => SK.App.startMaze({ players: this.players, style: this.style }) },
        { label: '返回主菜单', action: () => SK.App.toMenu() }
      ]
    });
  }

  /** 绘制 */
  render(ctx) {
    SK.Core.R.begin(ctx, { x: 0, y: 0, w: SK.CONF.W, h: SK.CONF.H }, this.cam);
    // 地面
    ctx.fillStyle = '#1a1f2a';
    ctx.fillRect(0, 0, this.world.w, this.world.h);
    // 迷宫墙
    ctx.strokeStyle = '#5a7ab0';
    ctx.lineWidth = 4;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = this.maze[r][c];
        const x = c * this.cell, y = r * this.cell;
        ctx.beginPath();
        if (cell.walls.t) { ctx.moveTo(x, y); ctx.lineTo(x + this.cell, y); }
        if (cell.walls.r) { ctx.moveTo(x + this.cell, y); ctx.lineTo(x + this.cell, y + this.cell); }
        if (cell.walls.b) { ctx.moveTo(x, y + this.cell); ctx.lineTo(x + this.cell, y + this.cell); }
        if (cell.walls.l) { ctx.moveTo(x, y); ctx.lineTo(x, y + this.cell); }
        ctx.stroke();
      }
    }
    // 钥匙
    for (const k of this.keys) {
      if (k.taken) continue;
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(k.x, k.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a1f2a';
      ctx.fillRect(k.x - 2, k.y - 2, 4, 4);
    }
    // 宝石
    for (const g of this.gems) {
      if (g.taken) continue;
      SK.Core.R.diamond(ctx, g.x, g.y, 8, '#5ad1ff');
    }
    // 出口
    if (this.exit) {
      const open = Object.values(this.hasKey).some(v => v);
      ctx.fillStyle = open ? '#4bd6a1' : '#555';
      SK.Util.roundRect(ctx, this.exit.x - 18, this.exit.y - 18, 36, 36, 4);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('出', this.exit.x, this.exit.y);
    }
    // 玩家
    for (const p of this.players_list) p.draw(ctx, { showName: true });
    SK.Core.R.end(ctx);

    // HUD
    SK.Core.R.panel(ctx, 16, 16, 200, 40, { r: 8 });
    SK.Core.R.text(ctx, '时间 ' + this.time.toFixed(1) + 's', 28, 42, { size: 16, color: '#fff' });
    const p1HasKey = this.hasKey[1];
    SK.Core.R.text(ctx, '钥匙: ' + (p1HasKey ? '✓' : '✗'), 140, 42, { size: 16, color: p1HasKey ? '#ffd166' : '#888' });
  }

  destroy() {}
};
