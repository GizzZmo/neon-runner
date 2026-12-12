// @ts-nocheck
/** Neon Runner — cyberpunk platformer. Ported from the supplied single-file build. */
export function mountNeonRunner(canvas, onChrome) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const W = 800;
  const H = 500;
  canvas.width = W;
  canvas.height = H;
  const TILE = 32;

  // =========================================================
  // PRE-RENDERED GLOW SPRITES (FAST HARDWARE-ACCELERATED BLOOM)
  // =========================================================
  function createGlow(r, g, b) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const gctx = c.getContext('2d');
    const grad = gctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.95)`);
    grad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, 0.38)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 64, 64);
    return c;
  }

  const GLOW = {
    cyan: createGlow(0, 240, 255),
    pink: createGlow(255, 42, 133),
    yellow: createGlow(255, 230, 0),
    green: createGlow(57, 255, 20),
    orange: createGlow(255, 140, 0)
  };

  function drawGlow(sprite, x, y, radius, alpha = 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  // =========================================================
  // PROCEDURAL WEB AUDIO SYNTH
  // =========================================================
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.musicTimer = null;
      this.step = 0;
    }
    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }
    tone(freq, dur, type = 'square', vol = 0.12, slideTo = null, delay = 0) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
    jump(big) { this.tone(big ? 220 : 280, 0.16, 'square', 0.1, big ? 520 : 620); }
    shard() {
      this.tone(880, 0.06, 'triangle', 0.12);
      this.tone(1320, 0.12, 'triangle', 0.12, null, 0.05);
    }
    powerup() {
      [440, 554, 659, 880, 1108].forEach((f, i) => this.tone(f, 0.09, 'sawtooth', 0.09, null, i * 0.055));
    }
    shoot() { this.tone(920, 0.11, 'sawtooth', 0.09, 180); }
    stomp() { this.tone(240, 0.1, 'square', 0.14, 70); }
    brick() { this.tone(140, 0.14, 'sawtooth', 0.14, 45); }
    bump() { this.tone(160, 0.07, 'triangle', 0.12, 95); }
    hurt() {
      this.tone(320, 0.15, 'sawtooth', 0.14, 90);
      this.tone(180, 0.25, 'square', 0.14, 55, 0.12);
    }
    oneUp() {
      [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.09, 'square', 0.1, null, i * 0.07));
    }
    win() {
      [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.14, 'sawtooth', 0.1, null, i * 0.09));
    }
    startMusic(getPlayingState) {
      if (this.musicTimer) return;
      const bassNotes = [110, 110, 130.8, 110, 146.8, 130.8, 98, 110, 110, 110, 164.8, 146.8, 130.8, 110, 98, 82.4];
      const leadNotes = [440, 0, 523.2, 0, 587.3, 523.2, 440, 392, 440, 0, 659.2, 0, 587.3, 523.2, 392, 329.6];
      this.musicTimer = setInterval(() => {
        if (this.muted || !this.ctx || !getPlayingState()) return;
        const idx = this.step % bassNotes.length;
        this.tone(bassNotes[idx], 0.13, 'sawtooth', 0.036);
        if (leadNotes[idx]) this.tone(leadNotes[idx], 0.11, 'square', 0.02);
        this.step++;
      }, 155);
    }
  }
  const sfx = new SoundEngine();

  // =========================================================
  // INPUT HANDLING
  // =========================================================
  const keys = {};
  const justPressed = {};
  const BLOCK_SCROLL = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

  function onKeyDown(e) {
    sfx.init();
    if (BLOCK_SCROLL.includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'KeyM') sfx.muted = !sfx.muted;
    if (e.code === 'KeyP') togglePause();
    if (e.code === 'KeyR' && gameState !== 'TITLE') startNewGame();
  }
  function onKeyUp(e) { keys[e.code] = false; }
  function onBlur() {
    for (const k in keys) keys[k] = false;
  }
  function onVis() {
    if (document.visibilityState === 'visible' && sfx.ctx && sfx.ctx.state === 'suspended') {
      sfx.ctx.resume();
    }
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVis);

  function hold(code, down) {
    sfx.init();
    if (down) {
      if (!keys[code]) justPressed[code] = true;
      keys[code] = true;
    } else {
      keys[code] = false;
    }
  }
  function toggleMute() {
    sfx.init();
    sfx.muted = !sfx.muted;
  }
  function togglePause() {
    if (gameState === 'PLAYING' || gameState === 'PAUSED') {
      gameState = gameState === 'PLAYING' ? 'PAUSED' : 'PLAYING';
    }
  }
  function restart() {
    if (gameState !== 'TITLE') startNewGame();
  }
  function start() {
    if (gameState === 'TITLE' || gameState === 'GAME_OVER' || gameState === 'VICTORY') startNewGame();
  }

  const isLeft = () => keys['ArrowLeft'] || keys['KeyA'];
  const isRight = () => keys['ArrowRight'] || keys['KeyD'];
  const isJumpHeld = () => keys['Space'] || keys['ArrowUp'] || keys['KeyW'] || keys['KeyZ'];
  const isJumpJust = () => justPressed['Space'] || justPressed['ArrowUp'] || justPressed['KeyW'] || justPressed['KeyZ'];
  const isActionHeld = () => keys['ShiftLeft'] || keys['ShiftRight'] || keys['KeyX'] || keys['KeyK'];
  const isActionJust = () => justPressed['ShiftLeft'] || justPressed['ShiftRight'] || justPressed['KeyX'] || justPressed['KeyK'];

  // =========================================================
  // LEVELS
  // =========================================================
  const LEVELS = [
    {
      name: 'SECTOR 01 // NEON SLUMS',
      palette: {
        skyTop: '#060212', skyMid: '#150730', skyBot: '#290d4a',
        cityFar: '#0f0624', cityMid: '#180a36',
        accent: '#00f0ff', accent2: '#ff2a85', glowA: GLOW.cyan, glowB: GLOW.pink
      },
      map: [
        '........................................................................................................................................',
        '........................................................................................................................................',
        '........................................................................................................................................',
        '........................................................................................................................................',
        '..........................................................CCCC..........................................................................',
        '......................................BBBBPBBB...........SSSSSS.........................................................................',
        '...................................................................................P........................CCCC........................',
        '.........................?......B?P?B..........C...C............................BBBB?BBB..................SSSSSS........................',
        '.............................................D.............................................................................F............',
        '....................?.........B......B..........E........?..?..?..........C.C..............................................|............',
        '.............C..C.......................T[...........E.............B?B...SSSSS.....T[.........E.....K......................|............',
        '......@......SSSS....E......K...........|].....E..............K..........E.........|]...E...................E....K.........|.....SSSS...',
        '################...#####..#######...#####]..###########...########...#########..####]..######LLL#####...#############..#################',
        '################...#####..#######...#####]..###########...########...#########..####]..######LLL#####...#############..#################',
        '################...#####..#######...#####]..###########...########...#########..####]..######LLL#####...#############..#################'
      ]
    },
    {
      name: 'SECTOR 02 // ORBITAL REACTOR',
      palette: {
        skyTop: '#030812', skyMid: '#071b2e', skyBot: '#0c3042',
        cityFar: '#051220', cityMid: '#0a2236',
        accent: '#39ff14', accent2: '#ffae00', glowA: GLOW.green, glowB: GLOW.orange
      },
      map: [
        '........................................................................................................................................',
        '........................................................................................................................................',
        '........................................................................................................................................',
        '.................................................................CCCC..................................................................',
        '........................................BBBBPBBB................SSSSSS..................................................................',
        '...........................C..C.......................................................................?.................................',
        '....................?.....SSSSSS...................P.....................B?P?B..................SSSS.....SSSS...........................',
        '......................................B?B.......BBBBBBB...................................D................................F............',
        '................B?P?B......................D........................................C..C...................................|............',
        '.........C..C..............E......K.........................E......K...........?...SSSSSS.....E.....K......................|............',
        '........SSSSS........T[.................T[....E......K......SSSSSSS.....T[...................SSSSSSSSS.....E....K..........|............',
        '.....@...............|]...E.......K.....|]..............................|]....E.......K....................SSSSSSS.........|....SSSS....',
        '##########LLL#####..##]..###########...##]..LLL######..LLL..#######..####]..###########..LLL####...#####....#####....###################',
        '##########LLL#####..##]..###########...##]..LLL######..LLL..#######..####]..###########..LLL####...#####....#####....###################',
        '##########LLL#####..##]..###########...##]..LLL######..LLL..#######..####]..###########..LLL####...#####....#####....###################'
      ]
    }
  ];

  // =========================================================
  // GAME STATE & ATMOSPHERE ARRAYS
  // =========================================================
  let gameState = 'TITLE';
  let currentLevelIdx = 0;
  let score = 0;
  let highScore = 0;
  try { highScore = Number(localStorage.getItem('neon-runner-high')) || 0; } catch (err) { highScore = 0; }
  let shards = 0;
  let lives = 3;
  let timer = 300;
  let timerAccum = 0;
  let stateTimer = 0;
  let cameraX = 0;
  let globalTime = 0;
  let screenShake = 0;

  let grid = [];
  let levelWidth = 0;
  let levelHeight = 0;
  let levelPalette = LEVELS[0].palette;

  let player = null;
  let enemies = [];
  let items = [];
  let projectiles = [];
  let particles = [];
  let popups = [];
  let afterimages = [];

  // Stars
  const stars = Array.from({ length: 70 }, () => ({
    x: Math.random() * W,
    y: Math.random() * (H * 0.55),
    size: Math.random() < 0.75 ? 1 : 2,
    phase: Math.random() * Math.PI * 2
  }));

  // Flying cyberpunk traffic in background
  const traffic = Array.from({ length: 14 }, (_, i) => ({
    x: Math.random() * W,
    y: 95 + (i * 19) % 190,
    dir: i % 2 === 0 ? 1 : -1,
    speed: 55 + (i % 4) * 35,
    len: 10 + (i % 3) * 6,
    layer: i % 2, // 0 = far, 1 = mid
    color: i % 3 === 0 ? '#00f0ff' : (i % 3 === 1 ? '#ff2a85' : '#ffe600')
  }));

  // World-space neon rain
  const rain = Array.from({ length: 85 }, () => ({
    x: Math.random() * (W + 200),
    y: Math.random() * H,
    len: 10 + Math.random() * 14,
    speed: 420 + Math.random() * 200,
    alpha: 0.14 + Math.random() * 0.22
  }));

  function createPlayer(x, y, power = 0) {
    const h = power > 0 ? 38 : 26;
    const scarf = Array.from({ length: 8 }, () => ({ x: x + 11, y: y + 12 }));
    return {
      x, y, w: 22, h,
      vx: 0, vy: 0,
      facing: 1,
      onGround: false,
      coyoteTimer: 0,
      jumpBuffer: 0,
      power,
      invulnTimer: 0,
      animTime: 0,
      fireCooldown: 0,
      afterimageTimer: 0,
      stompCombo: 0,
      dead: false,
      winSliding: false,
      scarf
    };
  }

  function addPopup(x, y, text, color = '#00f0ff') {
    popups.push({ x, y, text, color, life: 0.9, vy: -48 });
  }

  function spawnParticles(x, y, color, count = 10, speed = 150, glow = null) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.25 + Math.random() * 0.75) * speed;
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        size: 2 + Math.random() * 3.5,
        color,
        glow,
        life: 0.3 + Math.random() * 0.35,
        maxLife: 0.65,
        grav: 440
      });
    }
  }

  function addScore(pts, x, y, color = '#ffe600') {
    score += pts;
    if (score > highScore) {
      highScore = score;
      try { localStorage.setItem('neon-runner-high', String(highScore)); } catch (err) { /* private mode */ }
    }
    if (x !== undefined) addPopup(x, y, '+' + pts, color);
  }

  function collectShard(x, y) {
    shards++;
    sfx.shard();
    addScore(100, x, y, '#00f0ff');
    spawnParticles(x, y, '#00f0ff', 8, 110, GLOW.cyan);
    if (shards >= 100) {
      shards -= 100;
      lives++;
      sfx.oneUp();
      addPopup(player.x, player.y - 20, '1-UP!', '#39ff14');
    }
  }

  function loadLevel(idx, keepPower = true) {
    const lvl = LEVELS[idx];
    levelPalette = lvl.palette;
    const rows = lvl.map;
    levelHeight = rows.length;
    levelWidth = rows[0].length;
    grid = [];
    enemies = [];
    items = [];
    projectiles = [];
    particles = [];
    popups = [];
    afterimages = [];
    timer = 300;
    timerAccum = 0;
    cameraX = 0;

    const savedPower = keepPower && player ? player.power : 0;
    let spawnX = 64, spawnY = 300;

    for (let r = 0; r < levelHeight; r++) {
      const rowArr = [];
      for (let c = 0; c < levelWidth; c++) {
        const ch = rows[r][c] || '.';
        if (ch === '@') {
          spawnX = c * TILE;
          spawnY = r * TILE;
          rowArr.push('.');
        } else if (ch === 'E') {
          enemies.push({
            type: 'drone', x: c * TILE + 3, y: r * TILE + 6, w: 26, h: 26,
            vx: -65, vy: 0, dead: false, deathTimer: 0
          });
          rowArr.push('.');
        } else if (ch === 'K') {
          enemies.push({
            type: 'shell', x: c * TILE + 3, y: r * TILE + 2, w: 26, h: 30,
            vx: -60, vy: 0, state: 'walk', dead: false
          });
          rowArr.push('.');
        } else if (ch === 'D') {
          enemies.push({
            type: 'hover', x: c * TILE, y: r * TILE, w: 28, h: 22,
            baseY: r * TILE, phase: c * 0.7, vx: -50, vy: 0, dead: false
          });
          rowArr.push('.');
        } else if (ch === 'C') {
          items.push({ type: 'shard', x: c * TILE + 8, y: r * TILE + 8, w: 16, h: 16, bob: c * 0.5 });
          rowArr.push('.');
        } else if (ch === '?') {
          rowArr.push({ type: '?', content: 'shard', bump: 0 });
        } else if (ch === 'P') {
          rowArr.push({ type: '?', content: 'power', bump: 0 });
        } else if (ch === 'U') {
          rowArr.push({ type: '?', content: '1up', bump: 0 });
        } else if (ch === 'B') {
          rowArr.push({ type: 'B', bump: 0 });
        } else {
          rowArr.push(ch);
        }
      }
      grid.push(rowArr);
    }

    const h = savedPower > 0 ? 38 : 26;
    player = createPlayer(spawnX, spawnY + (TILE - h), savedPower);
  }

  function startNewGame() {
    sfx.init();
    currentLevelIdx = 0;
    score = 0;
    shards = 0;
    lives = 3;
    player = null;
    loadLevel(0, false);
    gameState = 'PLAYING';
    sfx.startMusic(() => gameState === 'PLAYING');
  }

  // =========================================================
  // TILE HELPERS & COLLISION
  // =========================================================
  function getTile(c, r) {
    if (c < 0 || c >= levelWidth) return '#';
    if (r < 0 || r >= levelHeight) return '.';
    return grid[r][c];
  }

  function isSolid(cell) {
    if (!cell) return false;
    if (typeof cell === 'object') return true;
    return ['#', 'S', 'T', '[', '|', ']'].includes(cell);
  }

  function hitBlockFromBelow(c, r) {
    const cell = getTile(c, r);
    if (!cell || typeof cell !== 'object') return;

    if (cell.type === '?') {
      cell.type = 'used';
      cell.bump = 1;
      const bx = c * TILE + TILE / 2;
      const by = r * TILE;

      if (cell.content === 'shard') {
        collectShard(bx, by - 12);
        particles.push({
          x: bx - 4, y: by - 14, vx: 0, vy: -250, size: 8,
          color: '#00f0ff', glow: GLOW.cyan, life: 0.35, maxLife: 0.35, grav: 700
        });
      } else if (cell.content === 'power') {
        sfx.powerup();
        const itemType = player.power === 0 ? 'core' : 'plasma';
        items.push({
          type: itemType, x: c * TILE + 4, y: r * TILE - 26, w: 24, h: 24,
          vx: itemType === 'core' ? 85 : 0, vy: -60
        });
      } else if (cell.content === '1up') {
        sfx.powerup();
        items.push({
          type: '1up', x: c * TILE + 4, y: r * TILE - 26, w: 24, h: 24,
          vx: 85, vy: -60
        });
      }
      bumpEnemiesAboveTile(c, r);
    } else if (cell.type === 'B') {
      if (player.power > 0) {
        grid[r][c] = '.';
        sfx.brick();
        screenShake = 0.14;
        addScore(50);
        spawnParticles(c * TILE + 16, r * TILE + 16, '#ff2a85', 16, 220, GLOW.pink);
        bumpEnemiesAboveTile(c, r);
      } else {
        cell.bump = 1;
        sfx.bump();
        bumpEnemiesAboveTile(c, r);
      }
    }
  }

  function bumpEnemiesAboveTile(c, r) {
    const tx = c * TILE;
    for (const e of enemies) {
      if (!e.dead && e.x + e.w > tx && e.x < tx + TILE && Math.abs((e.y + e.h) - r * TILE) < 12) {
        killEnemy(e, true);
      }
    }
  }

  function killEnemy(e, flip = false) {
    if (e.dead) return;
    e.dead = true;
    e.deathTimer = 0.45;
    if (flip) {
      e.vy = -240;
      e.vx = (Math.random() > 0.5 ? 1 : -1) * 90;
      e.flipped = true;
    }
    sfx.stomp();
    spawnParticles(e.x + e.w / 2, e.y + e.h / 2, '#ff2a85', 12, 165, GLOW.pink);
    addScore(200, e.x + e.w / 2, e.y);
  }

  function hurtPlayer() {
    if (player.invulnTimer > 0 || player.dead || player.winSliding) return;
    if (player.power > 0) {
      player.power = 0;
      const oldBottom = player.y + player.h;
      player.h = 26;
      player.y = oldBottom - player.h;
      player.invulnTimer = 2.0;
      screenShake = 0.22;
      sfx.hurt();
      spawnParticles(player.x + player.w / 2, player.y + player.h / 2, '#00f0ff', 18, 190, GLOW.cyan);
      addPopup(player.x, player.y - 10, 'SHIELD DOWN!', '#ff2a85');
    } else {
      killPlayer();
    }
  }

  function killPlayer() {
    if (player.dead) return;
    player.dead = true;
    player.vy = -460;
    player.vx = 0;
    sfx.hurt();
    screenShake = 0.25;
    spawnParticles(player.x + player.w / 2, player.y + player.h / 2, '#ff2a85', 22, 220, GLOW.pink);
    stateTimer = 1.6;
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // =========================================================
  // PHYSICS & UPDATE
  // =========================================================
  function moveEntityX(ent, dt) {
    ent.x += ent.vx * dt;
    const topR = Math.floor((ent.y + 2) / TILE);
    const botR = Math.floor((ent.y + ent.h - 2) / TILE);
    if (ent.vx > 0) {
      const rightC = Math.floor((ent.x + ent.w) / TILE);
      for (let r = topR; r <= botR; r++) {
        if (isSolid(getTile(rightC, r))) { ent.x = rightC * TILE - ent.w; return true; }
      }
    } else if (ent.vx < 0) {
      const leftC = Math.floor(ent.x / TILE);
      for (let r = topR; r <= botR; r++) {
        if (isSolid(getTile(leftC, r))) { ent.x = (leftC + 1) * TILE; return true; }
      }
    }
    return false;
  }

  function moveEntityY(ent, dt, isPlayer = false) {
    ent.y += ent.vy * dt;
    ent.onGround = false;
    const leftC = Math.floor((ent.x + 2) / TILE);
    const rightC = Math.floor((ent.x + ent.w - 2) / TILE);
    if (ent.vy > 0) {
      const botR = Math.floor((ent.y + ent.h) / TILE);
      for (let c = leftC; c <= rightC; c++) {
        if (isSolid(getTile(c, botR))) {
          ent.y = botR * TILE - ent.h;
          ent.vy = 0;
          ent.onGround = true;
          return 'ground';
        }
      }
    } else if (ent.vy < 0) {
      const topR = Math.floor(ent.y / TILE);
      for (let c = leftC; c <= rightC; c++) {
        if (isSolid(getTile(c, topR))) {
          ent.y = (topR + 1) * TILE;
          ent.vy = 0;
          if (isPlayer) {
            const pMid = ent.x + ent.w / 2;
            let hitC = c;
            if (leftC !== rightC) {
              hitC = Math.abs((leftC * TILE + 16) - pMid) < Math.abs((rightC * TILE + 16) - pMid) ? leftC : rightC;
            }
            hitBlockFromBelow(hitC, topR);
          }
          return 'ceil';
        }
      }
    }
    return null;
  }

  function updateScarf(dt) {
    if (!player) return;
    const anchorX = player.x + player.w / 2 - player.facing * 4;
    const anchorY = player.y + (player.power > 0 ? 15 : 10);
    player.scarf[0].x = anchorX;
    player.scarf[0].y = anchorY;
    for (let i = 1; i < player.scarf.length; i++) {
      const prev = player.scarf[i - 1];
      const cur = player.scarf[i];
      // Flutter & drag behind runner
      const targetX = prev.x - player.facing * 4.5 - player.vx * 0.012;
      const targetY = prev.y + 1.1 + Math.sin(globalTime * 14 + i * 0.9) * 1.3;
      cur.x += (targetX - cur.x) * Math.min(1, dt * 26);
      cur.y += (targetY - cur.y) * Math.min(1, dt * 26);
    }
  }

  function update(dt) {
    globalTime += dt;

    // Background traffic
    for (const car of traffic) {
      car.x += car.dir * car.speed * dt;
      if (car.dir > 0 && car.x > W + 40) car.x = -50;
      if (car.dir < 0 && car.x < -50) car.x = W + 40;
    }

    // World-space rain & platform splashes
    for (const r of rain) {
      r.y += r.speed * dt;
      r.x -= r.speed * 0.16 * dt;
      const worldX = r.x + cameraX;
      if (grid.length > 0) {
        const tc = Math.floor(worldX / TILE);
        const tr = Math.floor(r.y / TILE);
        if (tr >= 0 && tr < levelHeight && isSolid(getTile(tc, tr))) {
          if (Math.random() < 0.25) {
            particles.push({
              x: worldX, y: tr * TILE - 1,
              vx: (Math.random() - 0.5) * 40, vy: -35 - Math.random() * 25,
              size: 1.5, color: levelPalette.accent, life: 0.16, maxLife: 0.16, grav: 260
            });
          }
          r.y = -20;
          r.x = Math.random() * (W + 180);
        }
      }
      if (r.y > H) { r.y = -20; r.x = Math.random() * (W + 180); }
    }

    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt);

    if (gameState === 'TITLE') {
      if (isJumpJust() || justPressed['Enter']) startNewGame();
      return;
    }
    if (gameState === 'PAUSED') return;

    if (gameState === 'LEVEL_CLEAR') {
      stateTimer -= dt;
      if (stateTimer <= 0) {
        currentLevelIdx++;
        if (currentLevelIdx < LEVELS.length) {
          loadLevel(currentLevelIdx, true);
          gameState = 'PLAYING';
        } else {
          gameState = 'VICTORY';
        }
      }
      return;
    }

    if (gameState === 'GAME_OVER' || gameState === 'VICTORY') {
      if (isJumpJust() || justPressed['Enter']) startNewGame();
      return;
    }

    // Bumped blocks decay
    for (let r = 0; r < levelHeight; r++) {
      for (let c = 0; c < levelWidth; c++) {
        const cell = grid[r][c];
        if (cell && typeof cell === 'object' && cell.bump > 0) {
          cell.bump = Math.max(0, cell.bump - dt * 6);
        }
      }
    }

    if (!player.dead && !player.winSliding) {
      timerAccum += dt;
      if (timerAccum >= 1) {
        timerAccum -= 1;
        timer--;
        if (timer <= 0) killPlayer();
      }
    }

    if (player.dead) {
      player.vy += 1200 * dt;
      player.y += player.vy * dt;
      updateScarf(dt);
      updateParticlesAndPopups(dt);
      stateTimer -= dt;
      if (stateTimer <= 0) {
        lives--;
        if (lives <= 0) gameState = 'GAME_OVER';
        else loadLevel(currentLevelIdx, false);
      }
      return;
    }

    if (player.winSliding) {
      if (!player.onGround) {
        player.vy = 220;
        if (moveEntityY(player, dt, false) === 'ground') player.onGround = true;
      } else {
        player.vx = 145;
        player.facing = 1;
        player.animTime += dt * 9;
        moveEntityX(player, dt);
        stateTimer -= dt;
        if (stateTimer <= 0) {
          gameState = 'LEVEL_CLEAR';
          stateTimer = 2.0;
        }
      }
      updateScarf(dt);
      updateParticlesAndPopups(dt);
      return;
    }

    // ---------------------------------------------------------
    // PLAYER MOVEMENT & PHYSICS
    // ---------------------------------------------------------
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    if (player.fireCooldown > 0) player.fireCooldown = Math.max(0, player.fireCooldown - dt);

    const sprinting = isActionHeld();
    const maxSpeed = sprinting ? 310 : 225;
    const accel = player.onGround ? 1750 : 1200;
    const friction = player.onGround ? 1500 : 350;
    const wasOnGround = player.onGround;

    if (isLeft() && !isRight()) {
      if (player.onGround && player.vx > 90) {
        spawnParticles(player.x + player.w / 2, player.y + player.h, '#ffe600', 1, 55);
      }
      player.vx = Math.max(-maxSpeed, player.vx - accel * dt);
      player.facing = -1;
    } else if (isRight() && !isLeft()) {
      if (player.onGround && player.vx < -90) {
        spawnParticles(player.x + player.w / 2, player.y + player.h, '#ffe600', 1, 55);
      }
      player.vx = Math.min(maxSpeed, player.vx + accel * dt);
      player.facing = 1;
    } else {
      if (player.vx > 0) player.vx = Math.max(0, player.vx - friction * dt);
      else if (player.vx < 0) player.vx = Math.min(0, player.vx + friction * dt);
    }

    if (player.onGround) {
      player.coyoteTimer = 0.1;
      player.stompCombo = 0;
    } else {
      player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
    }

    if (isJumpJust()) player.jumpBuffer = 0.12;
    else player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);

    if (player.jumpBuffer > 0 && player.coyoteTimer > 0) {
      const speedBoost = Math.abs(player.vx) > 250 ? 25 : 0;
      player.vy = -(610 + speedBoost);
      player.onGround = false;
      player.coyoteTimer = 0;
      player.jumpBuffer = 0;
      sfx.jump(player.power > 0);
      spawnParticles(player.x + player.w / 2, player.y + player.h, '#00f0ff', 7, 95, GLOW.cyan);
    }

    let grav = 1550;
    if (player.vy < 0 && !isJumpHeld()) grav = 3300;
    else if (player.vy > 0) grav = 1850;
    player.vy = Math.min(780, player.vy + grav * dt);

    if (player.power === 2 && isActionJust() && player.fireCooldown <= 0 && projectiles.length < 3) {
      player.fireCooldown = 0.22;
      sfx.shoot();
      projectiles.push({
        x: player.x + (player.facing > 0 ? player.w : -8),
        y: player.y + 14,
        w: 10, h: 10,
        vx: player.facing * 440,
        vy: 60,
        life: 2.2
      });
    }

    if (moveEntityX(player, dt)) player.vx = 0;
    if (player.x < 0) { player.x = 0; player.vx = 0; }
    moveEntityY(player, dt, true);

    if (!wasOnGround && player.onGround) {
      spawnParticles(player.x + player.w / 2, player.y + player.h, '#00f0ff', 4, 65);
    }

    if (Math.abs(player.vx) > 15 && player.onGround) {
      player.animTime += dt * (Math.abs(player.vx) / 26);
    }

    updateScarf(dt);

    // Sprint afterimages
    player.afterimageTimer -= dt;
    if ((Math.abs(player.vx) > 265 || player.power === 2) && Math.abs(player.vx) > 190 && player.afterimageTimer <= 0) {
      player.afterimageTimer = 0.045;
      afterimages.push({
        x: player.x, y: player.y, w: player.w, h: player.h,
        facing: player.facing, life: 0.2,
        color: player.power === 2 ? '#ff2a85' : '#00f0ff'
      });
    }

    // Laser / Pit hazard
    const midC = Math.floor((player.x + player.w / 2) / TILE);
    const botR = Math.floor((player.y + player.h - 2) / TILE);
    if (getTile(midC, botR) === 'L' || player.y > levelHeight * TILE + 40) {
      killPlayer();
      return;
    }

    // Extraction Spire
    const checkC = Math.floor((player.x + player.w / 2) / TILE);
    const checkR = Math.floor((player.y + player.h / 2) / TILE);
    const tileHere = getTile(checkC, checkR);
    if ((tileHere === '|' || tileHere === 'F') && checkC > levelWidth - 20) {
      player.winSliding = true;
      player.vx = 0;
      player.x = checkC * TILE + 4;
      const heightBonus = Math.max(200, Math.round((levelHeight - checkR) * 400));
      addScore(heightBonus + timer * 20, player.x, player.y - 10, '#39ff14');
      sfx.win();
      stateTimer = 1.4;
      return;
    }

    const targetCam = player.x - W * 0.36;
    cameraX += (targetCam - cameraX) * Math.min(1, dt * 10);
    cameraX = Math.max(0, Math.min(levelWidth * TILE - W, cameraX));

    // Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.life -= dt;
      p.vy += 1100 * dt;
      const hitX = moveEntityX(p, dt);
      const hitY = moveEntityY(p, dt, false);
      if (hitY === 'ground') {
        p.vy = -310;
        spawnParticles(p.x + 5, p.y + 10, '#ffe600', 3, 60);
      }
      if (hitX || p.life <= 0 || p.y > levelHeight * TILE) {
        spawnParticles(p.x + 5, p.y + 5, '#ffe600', 7, 110, GLOW.yellow);
        projectiles.splice(i, 1);
        continue;
      }
      for (const e of enemies) {
        if (!e.dead && rectsOverlap(p, e)) {
          killEnemy(e, true);
          spawnParticles(p.x + 5, p.y + 5, '#ffe600', 10, 140, GLOW.yellow);
          projectiles.splice(i, 1);
          break;
        }
      }
    }

    // Items
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.type === 'shard') {
        it.bob += dt * 4;
        if (rectsOverlap(player, it)) {
          collectShard(it.x + 8, it.y);
          items.splice(i, 1);
        }
        continue;
      }

      it.vy = Math.min(600, it.vy + 1200 * dt);
      if (it.vx !== 0 && moveEntityX(it, dt)) it.vx = -it.vx;
      moveEntityY(it, dt, false);

      if (rectsOverlap(player, it)) {
        if (it.type === 'core') {
          sfx.powerup();
          if (player.power === 0) {
            player.power = 1;
            const oldBot = player.y + player.h;
            player.h = 38;
            player.y = oldBot - player.h;
          }
          addScore(1000, it.x, it.y, '#39ff14');
          addPopup(player.x, player.y - 24, 'OVERCLOCKED!', '#39ff14');
        } else if (it.type === 'plasma') {
          sfx.powerup();
          if (player.power < 2) {
            player.power = 2;
            const oldBot = player.y + player.h;
            player.h = 38;
            player.y = oldBot - player.h;
          }
          addScore(1000, it.x, it.y, '#ff2a85');
          addPopup(player.x, player.y - 24, 'PLASMA MODE!', '#ff2a85');
        } else if (it.type === '1up') {
          lives++;
          sfx.oneUp();
          addPopup(player.x, player.y - 24, '1-UP!', '#39ff14');
        }
        spawnParticles(it.x + 12, it.y + 12, '#39ff14', 14, 150, GLOW.green);
        items.splice(i, 1);
      }
    }

    // Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.dead) {
        if (e.flipped) {
          e.vy += 1200 * dt;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
        }
        e.deathTimer -= dt;
        if (e.deathTimer <= 0 || e.y > levelHeight * TILE + 60) enemies.splice(i, 1);
        continue;
      }

      if (e.x > cameraX + W + 160 || e.x + e.w < cameraX - 160) continue;

      if (e.type === 'hover') {
        e.phase += dt * 3;
        e.x += e.vx * dt;
        e.y = e.baseY + Math.sin(e.phase) * 26;
        const checkC = Math.floor((e.vx > 0 ? e.x + e.w : e.x) / TILE);
        const checkR = Math.floor((e.y + e.h / 2) / TILE);
        if (isSolid(getTile(checkC, checkR)) || e.x < 16) e.vx = -e.vx;
      } else {
        e.vy = Math.min(700, e.vy + 1400 * dt);
        if (moveEntityX(e, dt) || e.x <= 4) {
          e.vx = -e.vx;
          if (e.type === 'shell' && e.state === 'sliding') sfx.bump();
        }
        moveEntityY(e, dt, false);

        if (e.type === 'shell' && e.state === 'sliding') {
          if (Math.random() < 0.5) {
            spawnParticles(e.x + e.w / 2, e.y + e.h, '#39ff14', 1, 50);
          }
          for (const other of enemies) {
            if (other !== e && !other.dead && rectsOverlap(e, other)) killEnemy(other, true);
          }
        }
        if (e.y > levelHeight * TILE + 40) { enemies.splice(i, 1); continue; }
      }

      if (rectsOverlap(player, e)) {
        const isStomp = player.vy > 0 && (player.y + player.h) <= (e.y + e.h * 0.55 + 10);

        if (e.type === 'shell' && e.state === 'shell') {
          e.state = 'sliding';
          e.vx = (player.x + player.w / 2 < e.x + e.w / 2 ? 1 : -1) * 360;
          e.x += (e.vx > 0 ? 8 : -8);
          sfx.stomp();
          addScore(100, e.x, e.y);
        } else if (isStomp && e.type !== 'hover') {
          player.vy = isJumpHeld() ? -460 : -340;
          player.stompCombo++;
          const pts = 100 * Math.pow(2, Math.min(4, player.stompCombo - 1));
          if (e.type === 'drone') {
            e.dead = true; e.h = 10; e.y += 16; e.deathTimer = 0.25;
            sfx.stomp();
            addScore(pts, e.x, e.y);
            spawnParticles(e.x + 13, e.y, '#00f0ff', 10, 130, GLOW.cyan);
          } else if (e.type === 'shell') {
            e.state = 'shell';
            e.vx = 0;
            sfx.stomp();
            addScore(pts, e.x, e.y);
          }
        } else if (isStomp && e.type === 'hover') {
          player.vy = -380;
          killEnemy(e, true);
        } else {
          hurtPlayer();
        }
      }
    }

    updateParticlesAndPopups(dt);
  }

  function updateParticlesAndPopups(dt) {
    for (let i = afterimages.length - 1; i >= 0; i--) {
      afterimages[i].life -= dt;
      if (afterimages[i].life <= 0) afterimages.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.life -= dt;
      pop.y += pop.vy * dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }
  }

  // =========================================================
  // HIGH-DETAIL CYBERPUNK RENDERER
  // =========================================================
  function drawBackground() {
    const pal = levelPalette;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(0.55, pal.skyMid);
    sky.addColorStop(1, pal.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Twinkling stars
    for (const st of stars) {
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(globalTime * 2 + st.phase));
      ctx.fillStyle = `rgba(210, 245, 255, ${tw})`;
      ctx.fillRect(st.x, st.y, st.size, st.size);
    }

    // Sweeping Sky Searchlights
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let s = 0; s < 2; s++) {
      const baseX = (s === 0 ? 190 : 590) - cameraX * 0.06;
      const ang = -Math.PI / 2 + Math.sin(globalTime * 0.7 + s * 2) * 0.42;
      const lGrad = ctx.createLinearGradient(baseX, H - 80, baseX + Math.cos(ang) * 420, H - 80 + Math.sin(ang) * 420);
      lGrad.addColorStop(0, s === 0 ? 'rgba(0,240,255,0.12)' : 'rgba(255,42,133,0.10)');
      lGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lGrad;
      ctx.beginPath();
      ctx.moveTo(baseX - 8, H - 80);
      ctx.lineTo(baseX + Math.cos(ang - 0.08) * 460, H - 80 + Math.sin(ang - 0.08) * 460);
      ctx.lineTo(baseX + Math.cos(ang + 0.08) * 460, H - 80 + Math.sin(ang + 0.08) * 460);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Giant Synthwave Sun / Orbital Moon + Halo
    const sunX = 620 - cameraX * 0.04;
    const sunY = 122;
    drawGlow(pal.glowB, sunX, sunY, 130, 0.38);
    ctx.save();
    const sunGrad = ctx.createLinearGradient(0, sunY - 58, 0, sunY + 58);
    sunGrad.addColorStop(0, '#ffe600');
    sunGrad.addColorStop(0.5, pal.accent2);
    sunGrad.addColorStop(1, pal.accent);
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.skyMid;
    for (let sy = sunY + 6; sy < sunY + 58; sy += 8) {
      ctx.fillRect(sunX - 60, sy, 120, 2 + (sy - sunY) * 0.04);
    }
    ctx.restore();

    // Far Layer: Mega-Arcologies & Spires
    const farOff = -(cameraX * 0.12) % 240;
    for (let x = farOff - 240; x < W + 240; x += 80) {
      const idx = Math.abs(Math.round((x + cameraX * 0.12) / 80));
      const bh = 135 + ((idx * 47) % 135);
      ctx.fillStyle = pal.cityFar;
      ctx.fillRect(x, H - bh - 45, 72, bh + 45);
      // Slanted roof / spire
      if (idx % 3 === 0) {
        ctx.fillRect(x + 33, H - bh - 75, 4, 30);
        if (Math.floor(globalTime * 2 + idx) % 2 === 0) {
          ctx.fillStyle = '#ff2a85';
          ctx.fillRect(x + 32, H - bh - 78, 6, 4);
        }
      }
      // Window matrix
      ctx.fillStyle = 'rgba(0, 240, 255, 0.13)';
      for (let wy = H - bh - 30; wy < H - 65; wy += 14) {
        if ((wy + idx) % 4 !== 0) ctx.fillRect(x + 10, wy, 10, 5);
        ctx.fillRect(x + 28, wy, 12, 5);
        if ((wy + idx) % 3 !== 0) ctx.fillRect(x + 48, wy, 10, 5);
      }
    }

    // Far flying traffic
    for (const car of traffic) {
      if (car.layer !== 0) continue;
      ctx.fillStyle = car.color;
      ctx.fillRect(car.x, car.y, car.len, 2);
      ctx.globalAlpha = 0.25;
      ctx.fillRect(car.x - car.dir * 16, car.y, 16, 2);
      ctx.globalAlpha = 1;
    }

    // Mid Layer: Cyberpunk Skyscrapers + Animated Neon Billboards
    const midOff = -(cameraX * 0.28) % 360;
    for (let x = midOff - 360; x < W + 360; x += 120) {
      const idx = Math.abs(Math.round((x + cameraX * 0.28) / 120));
      const bh = 95 + ((idx * 59) % 120);
      const topY = H - bh - 15;
      ctx.fillStyle = pal.cityMid;
      ctx.fillRect(x, topY, 102, bh + 15);
      // Subtle vertical edge highlight
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(x, topY, 4, bh + 15);
      // Neon cornice
      ctx.fillStyle = idx % 2 === 0 ? pal.accent : pal.accent2;
      ctx.fillRect(x, topY, 102, 3);

      // Animated Holographic Billboards
      if (idx % 2 === 0) {
        const bx = x + 14, by = topY + 18, bw = 74, bhb = 34;
        ctx.fillStyle = 'rgba(10, 4, 24, 0.75)';
        ctx.fillRect(bx, by, bw, bhb);
        ctx.strokeStyle = pal.accent2;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, bw, bhb);
        ctx.lineWidth = 1;

        if (idx % 4 === 0) {
          // Animated Audio Bars Billboard
          ctx.fillStyle = pal.accent;
          for (let b = 0; b < 7; b++) {
            const barH = 6 + Math.abs(Math.sin(globalTime * 6 + b + idx)) * 20;
            ctx.fillRect(bx + 7 + b * 9, by + bhb - 4 - barH, 6, barH);
          }
        } else {
          // Cyber Eye / Emblem Billboard
          ctx.strokeStyle = pal.accent;
          ctx.beginPath();
          ctx.ellipse(bx + bw / 2, by + bhb / 2, 22, 10, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = pal.accent2;
          ctx.beginPath();
          ctx.arc(bx + bw / 2 + Math.sin(globalTime * 2) * 5, by + bhb / 2, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Mid flying traffic
    for (const car of traffic) {
      if (car.layer !== 1) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(car.x, car.y, car.len, 3);
      ctx.fillStyle = car.color;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(car.x - car.dir * 26, car.y + 1, 26, 2);
      ctx.globalAlpha = 1;
      drawGlow(car.color === '#00f0ff' ? GLOW.cyan : GLOW.pink, car.x + (car.dir > 0 ? car.len : 0), car.y + 1, 12, 0.45);
    }

    // Atmospheric Horizon Fog separating BG from gameplay
    const fog = ctx.createLinearGradient(0, H - 150, 0, H);
    fog.addColorStop(0, 'rgba(0,0,0,0)');
    fog.addColorStop(1, 'rgba(10, 28, 52, 0.45)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, H - 150, W, 150);

    // World-space Neon Rain
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1;
    for (const r of rain) {
      ctx.globalAlpha = r.alpha;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - 3, r.y + r.len);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawTiles() {
    const startC = Math.max(0, Math.floor(cameraX / TILE));
    const endC = Math.min(levelWidth - 1, Math.ceil((cameraX + W) / TILE));

    for (let r = 0; r < levelHeight; r++) {
      for (let c = startC; c <= endC; c++) {
        const cell = grid[r][c];
        if (!cell || cell === '.') continue;
        const x = Math.floor(c * TILE - cameraX);
        const y = Math.floor(r * TILE);

        if (cell === '#') {
          const topAir = getTile(c, r - 1) !== '#';
          const leftAir = getTile(c - 1, r) !== '#';
          const rightAir = getTile(c + 1, r) !== '#';

          // Dark metallic body gradient
          ctx.fillStyle = topAir ? '#172038' : '#101628';
          ctx.fillRect(x, y, TILE, TILE);

          // Inner recessed panel & cyber circuit trace
          ctx.fillStyle = '#0c1020';
          ctx.fillRect(x + 4, y + 6, TILE - 8, TILE - 10);
          ctx.fillStyle = '#1e2b4d';
          ctx.fillRect(x + 6, y + 8, TILE - 12, 2);
          ctx.fillRect(x + 14, y + 8, 2, 12);

          // Neon top crust when exposed to air
          if (topAir) {
            ctx.fillStyle = levelPalette.accent;
            ctx.fillRect(x, y, TILE, 4);
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = 0.55;
            ctx.fillRect(x, y, TILE, 1);
            ctx.globalAlpha = 1;
            // Subtle under-crust glow
            ctx.fillStyle = levelPalette.accent;
            ctx.globalAlpha = 0.16;
            ctx.fillRect(x, y + 4, TILE, 6);
            ctx.globalAlpha = 1;
          }
          // Beveled cliff side neon lines
          if (leftAir) {
            ctx.fillStyle = levelPalette.accent;
            ctx.globalAlpha = 0.45;
            ctx.fillRect(x, y, 2, TILE);
            ctx.globalAlpha = 1;
          }
          if (rightAir) {
            ctx.fillStyle = levelPalette.accent;
            ctx.globalAlpha = 0.45;
            ctx.fillRect(x + TILE - 2, y, 2, TILE);
            ctx.globalAlpha = 1;
          }
        } else if (cell === 'S') {
          // Industrial Hazard Steel Platform
          const sGrad = ctx.createLinearGradient(x, y, x, y + TILE);
          sGrad.addColorStop(0, '#36466d');
          sGrad.addColorStop(1, '#1a2238');
          ctx.fillStyle = sGrad;
          ctx.fillRect(x, y, TILE, TILE);

          // Top caution stripe band
          ctx.fillStyle = '#111624';
          ctx.fillRect(x, y, TILE, 7);
          ctx.fillStyle = '#ffe600';
          for (let sx = 0; sx < TILE; sx += 10) {
            ctx.beginPath();
            ctx.moveTo(x + sx, y + 7);
            ctx.lineTo(x + sx + 5, y);
            ctx.lineTo(x + sx + 9, y);
            ctx.lineTo(x + sx + 4, y + 7);
            ctx.fill();
          }
          // Rivets & neon center bar
          ctx.strokeStyle = '#536b9e';
          ctx.strokeRect(x + 1, y + 7, TILE - 2, TILE - 8);
          ctx.fillStyle = levelPalette.accent;
          ctx.fillRect(x + 8, y + 18, TILE - 16, 3);
        } else if (cell === 'T' || cell === '[' || cell === '|' || cell === ']') {
          if (c > levelWidth - 20 && (cell === '|' || cell === 'F')) {
            // Extraction Spire Energy Beam
            const beamW = 8 + Math.sin(globalTime * 10) * 2;
            ctx.fillStyle = 'rgba(0, 240, 255, 0.25)';
            ctx.fillRect(x + 16 - beamW, y, beamW * 2, TILE);
            ctx.fillStyle = '#00f0ff';
            ctx.fillRect(x + 13, y, 6, TILE);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x + 15, y, 2, TILE);
          } else {
            // 3D Shaded Cyber Pipe / Server Column
            const pGrad = ctx.createLinearGradient(x, y, x + TILE, y);
            pGrad.addColorStop(0, '#0f2030');
            pGrad.addColorStop(0.3, '#234a66');
            pGrad.addColorStop(0.55, '#3b7499');
            pGrad.addColorStop(1, '#0b1622');
            ctx.fillStyle = pGrad;
            ctx.fillRect(x, y, TILE, TILE);

            if (cell === 'T' || cell === '[') {
              ctx.fillStyle = '#39ff14';
              ctx.fillRect(x, y + 2, TILE, 5);
              ctx.fillStyle = '#ffffff';
              ctx.globalAlpha = 0.6;
              ctx.fillRect(x, y + 2, TILE, 2);
              ctx.globalAlpha = 1;
            } else {
              // Blinking Server LEDs
              ctx.fillStyle = '#08121c';
              ctx.fillRect(x + 6, y + 6, TILE - 12, TILE - 12);
              const blink = (Math.floor(globalTime * 5) + r + c) % 3;
              ctx.fillStyle = blink === 0 ? '#00f0ff' : (blink === 1 ? '#ff2a85' : '#39ff14');
              ctx.fillRect(x + 9, y + 10, 5, 3);
              ctx.fillStyle = '#00f0ff';
              ctx.fillRect(x + 9, y + 18, 12, 2);
            }
          }
        } else if (cell === 'F') {
          // Extraction Spire Top Beacon
          ctx.fillStyle = '#00f0ff';
          ctx.fillRect(x + 13, y + 10, 6, TILE - 10);
          drawGlow(GLOW.pink, x + 16, y + 8, 28, 0.85);
          ctx.strokeStyle = '#00f0ff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x + 16, y + 8, 12 + Math.sin(globalTime * 8) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.fillStyle = '#ff2a85';
          ctx.beginPath();
          ctx.arc(x + 16, y + 8, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x + 16, y + 8, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (cell === 'L') {
          // Glowing Neon Plasma / Acid Pool
          const wave = Math.sin(globalTime * 7 + c * 1.1) * 2.5;
          drawGlow(GLOW.pink, x + 16, y + 12, 26, 0.55);
          const lGrad = ctx.createLinearGradient(0, y + 6, 0, y + TILE);
          lGrad.addColorStop(0, '#ff2a85');
          lGrad.addColorStop(1, '#590036');
          ctx.fillStyle = lGrad;
          ctx.fillRect(x, y + 8 + wave, TILE, TILE - 8 - wave);
          ctx.fillStyle = '#ffe600';
          ctx.fillRect(x, y + 7 + wave, TILE, 3);
          // Rising bubble
          const bubY = y + TILE - ((globalTime * 28 + c * 13) % 22);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x + ((c * 11) % 20) + 4, bubY, 3, 3);
        } else if (typeof cell === 'object') {
          const by = y - Math.sin(cell.bump * Math.PI) * 9;
          if (cell.type === 'B') {
            // Energy Brick
            ctx.fillStyle = '#290d2d';
            ctx.fillRect(x, by, TILE, TILE);
            ctx.strokeStyle = '#ff2a85';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 1, by + 1, TILE - 2, TILE - 2);
            ctx.lineWidth = 1;
            ctx.fillStyle = '#ff2a85';
            ctx.fillRect(x + 3, by + 15, TILE - 6, 2);
            ctx.fillRect(x + 15, by + 2, 2, 13);
            ctx.fillRect(x + 7, by + 17, 2, 12);
            ctx.fillRect(x + 23, by + 17, 2, 12);
          } else if (cell.type === '?') {
            // Holographic Data-Cache Cube
            const pulse = 0.78 + 0.22 * Math.sin(globalTime * 6);
            drawGlow(GLOW.yellow, x + 16, by + 16, 24, 0.45 * pulse);
            const qGrad = ctx.createLinearGradient(x, by, x + TILE, by + TILE);
            qGrad.addColorStop(0, '#ffae00');
            qGrad.addColorStop(1, '#ff5500');
            ctx.fillStyle = qGrad;
            ctx.fillRect(x + 1, by + 1, TILE - 2, TILE - 2);
            ctx.strokeStyle = '#fff6b3';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 2, by + 2, TILE - 4, TILE - 4);
            ctx.lineWidth = 1;
            // Corner screws
            ctx.fillStyle = '#331100';
            ctx.fillRect(x + 4, by + 4, 3, 3);
            ctx.fillRect(x + TILE - 7, by + 4, 3, 3);
            ctx.fillRect(x + 4, by + TILE - 7, 3, 3);
            ctx.fillRect(x + TILE - 7, by + TILE - 7, 3, 3);
            // Glowing Glyph
            ctx.fillStyle = '#18051a';
            ctx.font = 'bold 20px Courier New';
            ctx.fillText('?', x + 11, by + 24);
            ctx.fillStyle = '#ffffff';
            ctx.fillText('?', x + 10, by + 23);
          } else if (cell.type === 'used') {
            ctx.fillStyle = '#171b2b';
            ctx.fillRect(x, by, TILE, TILE);
            ctx.strokeStyle = '#353e5e';
            ctx.strokeRect(x + 1, by + 1, TILE - 2, TILE - 2);
            ctx.fillStyle = '#252c45';
            ctx.fillRect(x + 7, by + 7, TILE - 14, TILE - 14);
          }
        }
      }
    }
  }

  function drawItems() {
    for (const it of items) {
      const x = it.x - cameraX;
      const y = it.y + (it.type === 'shard' ? Math.sin(it.bob) * 3.5 : 0);

      if (it.type === 'shard') {
        drawGlow(GLOW.cyan, x + 8, y + 8, 16, 0.55);
        const spin = 0.55 + 0.45 * Math.abs(Math.sin(globalTime * 4 + it.bob));
        const hw = 7 * spin;
        ctx.fillStyle = '#00f0ff';
        ctx.beginPath();
        ctx.moveTo(x + 8, y);
        ctx.lineTo(x + 8 + hw, y + 8);
        ctx.lineTo(x + 8, y + 16);
        ctx.lineTo(x + 8 - hw, y + 8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 7, y + 4, 2, 5);
      } else if (it.type === 'core' || it.type === '1up') {
        const is1Up = it.type === '1up';
        drawGlow(is1Up ? GLOW.green : GLOW.pink, x + 12, y + 12, 22, 0.75);
        ctx.fillStyle = is1Up ? '#39ff14' : '#ff2a85';
        ctx.beginPath();
        ctx.arc(x + 12, y + 12, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 7, y + 7, 10, 10);
        ctx.fillStyle = '#070314';
        ctx.fillRect(x + 10, y + 10, 4, 4);
      } else if (it.type === 'plasma') {
        drawGlow(GLOW.yellow, x + 12, y + 8, 22, 0.8);
        ctx.fillStyle = '#39ff14';
        ctx.fillRect(x + 10, y + 12, 4, 12);
        ctx.fillStyle = '#156625';
        ctx.fillRect(x + 5, y + 16, 6, 3);
        ctx.fillRect(x + 13, y + 18, 6, 3);
        const col = Math.floor(globalTime * 10) % 2 === 0 ? '#ffe600' : '#ff2a85';
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x + 12, y + 8, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#00f0ff';
        ctx.beginPath();
        ctx.arc(x + 12, y + 8, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawEnemies() {
    for (const e of enemies) {
      const x = e.x - cameraX;
      const y = e.y;
      ctx.save();
      if (e.flipped) {
        ctx.translate(x + e.w / 2, y + e.h / 2);
        ctx.scale(1, -1);
        ctx.translate(-(x + e.w / 2), -(y + e.h / 2));
      }

      if (e.type === 'drone') {
        // Security Bot with metallic chassis & glowing red targeting visor
        const grad = ctx.createLinearGradient(x, y, x, y + e.h);
        grad.addColorStop(0, '#4f386b');
        grad.addColorStop(1, '#201430');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 2, y + 2, e.w - 4, e.h - 6);
        ctx.strokeStyle = '#8b6bb5';
        ctx.strokeRect(x + 2, y + 2, e.w - 4, e.h - 6);

        // Glowing cyclops visor
        drawGlow(GLOW.pink, x + e.w / 2, y + 9, 14, 0.55);
        ctx.fillStyle = '#120518';
        ctx.fillRect(x + 4, y + 6, e.w - 8, 6);
        ctx.fillStyle = '#ff2a85';
        const eyeX = x + 6 + (e.vx > 0 ? 7 : 1);
        ctx.fillRect(eyeX, y + 7, 6, 4);

        // Articulated cyber legs
        const legOff = e.dead ? 0 : Math.sin(globalTime * 15) * 2.5;
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(x + 4, y + e.h - 5, 6, 5 + legOff);
        ctx.fillRect(x + e.w - 10, y + e.h - 5, 6, 5 - legOff);
      } else if (e.type === 'shell') {
        if (e.state === 'walk') {
          // Cyber Mech-Turtle
          ctx.fillStyle = '#132e26';
          ctx.fillRect(x + 2, y + 8, e.w - 4, e.h - 11);
          // Segmented Neon Shell
          ctx.fillStyle = '#39ff14';
          ctx.fillRect(x + 4, y + 10, e.w - 8, 12);
          ctx.fillStyle = '#0e4d23';
          ctx.fillRect(x + 8, y + 13, e.w - 16, 6);
          // Head & visor
          const hx = e.vx > 0 ? x + e.w - 10 : x;
          ctx.fillStyle = '#ffe600';
          ctx.fillRect(hx, y + 1, 10, 10);
          ctx.fillStyle = '#ff2a85';
          ctx.fillRect(e.vx > 0 ? hx + 5 : hx + 1, y + 4, 4, 3);
          // Feet
          const legOff = Math.sin(globalTime * 14) * 2;
          ctx.fillStyle = '#00f0ff';
          ctx.fillRect(x + 4, y + e.h - 4, 6, 4 + legOff);
          ctx.fillRect(x + e.w - 10, y + e.h - 4, 6, 4 - legOff);
        } else {
          drawGlow(GLOW.green, x + e.w / 2, y + 20, 18, 0.55);
          ctx.fillStyle = '#39ff14';
          ctx.fillRect(x + 2, y + 12, e.w - 4, 18);
          ctx.strokeStyle = '#ffffff';
          ctx.strokeRect(x + 2, y + 12, e.w - 4, 18);
          ctx.fillStyle = '#ff2a85';
          ctx.fillRect(x + 7, y + 18, 12, 6);
        }
      } else if (e.type === 'hover') {
        // Hunter-Killer Hover Drone
        drawGlow(GLOW.orange, x + e.w / 2, y + e.h / 2, 22, 0.55);
        // Spinning thruster plume underneath
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(x + 9, y + e.h, 10, 4 + Math.random() * 5);
        // Metallic hull
        const hGrad = ctx.createLinearGradient(x, y, x, y + e.h);
        hGrad.addColorStop(0, '#3a2d5c');
        hGrad.addColorStop(1, '#140e24');
        ctx.fillStyle = hGrad;
        ctx.beginPath();
        ctx.ellipse(x + e.w / 2, y + e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffae00';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.lineWidth = 1;
        // Core lens
        ctx.fillStyle = '#ff2a85';
        ctx.fillRect(x + 8, y + 8, 12, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 11, y + 9, 4, 3);
      }
      ctx.restore();
    }
  }

  function drawRunnerCharacter(px, py, w, h, facing, power, animTime, onGround, vx, alpha = 1) {
    const x = Math.floor(px - cameraX);
    const y = Math.floor(py);
    const isBig = power > 0;
    const isPlasma = power === 2;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(facing, 1);
    ctx.translate(-(x + w / 2), -(y + h / 2));

    // Legs
    const walkSwing = onGround && Math.abs(vx) > 20 ? Math.sin(animTime) * 4.5 : (!onGround ? 3 : 0);
    ctx.fillStyle = '#111a33';
    ctx.fillRect(x + 3 + walkSwing, y + h - 9, 6, 9);
    ctx.fillRect(x + w - 9 - walkSwing, y + h - 9, 6, 9);
    // Neon boot soles
    ctx.fillStyle = isPlasma ? '#ffe600' : '#00f0ff';
    ctx.fillRect(x + 3 + walkSwing, y + h - 2, 6, 2);
    ctx.fillRect(x + w - 9 - walkSwing, y + h - 2, 6, 2);

    // Cyber Jacket Torso
    const jTop = y + (isBig ? 14 : 9);
    const jH = isBig ? 16 : 10;
    const jGrad = ctx.createLinearGradient(x, jTop, x, jTop + jH);
    jGrad.addColorStop(0, isPlasma ? '#ff2a85' : (isBig ? '#00d9ff' : '#30497a'));
    jGrad.addColorStop(1, isPlasma ? '#8f0047' : (isBig ? '#005b8f' : '#162340'));
    ctx.fillStyle = jGrad;
    ctx.fillRect(x + 2, jTop, w - 4, jH);

    // Jacket neon collar & stripe
    ctx.fillStyle = isPlasma ? '#ffe600' : '#ff2a85';
    ctx.fillRect(x + 2, jTop, 4, jH - 2);

    // Pumping Arm
    const armSwing = onGround && Math.abs(vx) > 20 ? -Math.sin(animTime) * 4 : 0;
    ctx.fillStyle = isPlasma ? '#ff80b5' : '#1f3257';
    ctx.fillRect(x + 7 + armSwing, jTop + 2, 6, isBig ? 10 : 7);

    // Head
    ctx.fillStyle = '#f5cbb4';
    ctx.fillRect(x + 4, y + (isBig ? 3 : 1), w - 8, 11);

    // Reflective Cyber Visor
    ctx.fillStyle = isPlasma ? '#ffe600' : '#00f0ff';
    ctx.fillRect(x + 10, y + (isBig ? 6 : 4), 10, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 15, y + (isBig ? 6 : 4), 4, 2);

    // Punk Mohawk (Giana Sisters homage!)
    ctx.fillStyle = isPlasma ? '#ffe600' : '#ff2a85';
    if (isBig) {
      ctx.fillRect(x + 2, y - 4, 15, 7);
      ctx.fillRect(x + 5, y - 9, 9, 5);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillRect(x + 7, y - 7, 5, 2);
    } else {
      ctx.fillRect(x + 4, y - 3, 12, 4);
    }

    ctx.restore();
  }

  function drawPlayer() {
    // Draw sprint afterimages
    for (const a of afterimages) {
      drawRunnerCharacter(a.x, a.y, a.w, a.h, a.facing, player.power, player.animTime, true, 0, a.life * 2.2);
    }

    if (player.invulnTimer > 0 && Math.floor(globalTime * 20) % 2 === 0) return;

    // Ambient glow around upgraded runner
    if (player.power > 0) {
      drawGlow(player.power === 2 ? GLOW.pink : GLOW.cyan, player.x + player.w / 2 - cameraX, player.y + player.h / 2, 32, 0.35);
    }

    // Dynamic Physics Scarf Ribbon
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = player.power === 2 ? '#ffe600' : '#ff2a85';
    ctx.lineWidth = player.power > 0 ? 5 : 4;
    ctx.beginPath();
    ctx.moveTo(player.scarf[0].x - cameraX, player.scarf[0].y);
    for (let i = 1; i < player.scarf.length; i++) {
      ctx.lineTo(player.scarf[i].x - cameraX, player.scarf[i].y);
    }
    ctx.stroke();
    ctx.restore();

    drawRunnerCharacter(player.x, player.y, player.w, player.h, player.facing, player.power, player.animTime, player.onGround, player.vx, 1);
  }

  function drawProjectilesParticlesPopups() {
    for (const p of projectiles) {
      const px = p.x - cameraX;
      drawGlow(GLOW.yellow, px + 5, p.y + 5, 18, 0.85);
      ctx.fillStyle = '#ffe600';
      ctx.beginPath();
      ctx.arc(px + 5, p.y + 5, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px + 5, p.y + 5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      if (p.glow) drawGlow(p.glow, p.x - cameraX, p.y, p.size * 3, alpha * 0.6);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - cameraX, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    ctx.font = 'bold 13px Courier New';
    for (const pop of popups) {
      ctx.globalAlpha = Math.min(1, pop.life * 1.6);
      ctx.fillStyle = '#000';
      ctx.fillText(pop.text, pop.x - cameraX - 9, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x - cameraX - 10, pop.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    // Angled Sci-Fi HUD Bar
    ctx.fillStyle = 'rgba(6, 3, 18, 0.78)';
    ctx.fillRect(0, 0, W, 40);
    ctx.fillStyle = levelPalette.accent;
    ctx.fillRect(0, 39, W, 2);

    ctx.font = 'bold 15px Courier New';
    ctx.fillStyle = '#8aa6c4';
    ctx.fillText('SCORE', 16, 25);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(score).padStart(6, '0'), 70, 25);

    // Animated diamond shard icon
    ctx.fillStyle = '#00f0ff';
    ctx.beginPath();
    ctx.moveTo(168, 12); ctx.lineTo(175, 19); ctx.lineTo(168, 26); ctx.lineTo(161, 19);
    ctx.closePath();
    ctx.fill();
    ctx.fillText(`x${String(shards).padStart(2, '0')}`, 181, 25);

    // Lives
    ctx.fillStyle = '#ff2a85';
    ctx.fillText(`♥ ${lives}`, 245, 25);

    // Level name badge
    ctx.fillStyle = '#b4d2f0';
    ctx.fillText(LEVELS[currentLevelIdx].name, 330, 25);

    // Timer
    ctx.fillStyle = timer <= 30 ? '#ff2a85' : '#ffe600';
    ctx.fillText(`TIME ${String(timer).padStart(3, '0')}`, W - 104, 25);
  }

  function drawPostEffects() {
    // Crisp subtle CRT scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    for (let y = 0; y < H; y += 3) {
      ctx.fillRect(0, y, W, 1);
    }
    // Subtle corner vignette
    const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.35, W / 2, H / 2, W * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(3, 1, 10, 0.45)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  function drawTitleScreen() {
    // Animated synthwave horizon grid at bottom
    ctx.save();
    const horizonY = H * 0.62;
    ctx.fillStyle = 'rgba(8, 3, 24, 0.72)';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.32)';
    ctx.lineWidth = 1;
    // Perspective vertical lines
    for (let i = -12; i <= 12; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * 28, horizonY);
      ctx.lineTo(W / 2 + i * 115, H);
      ctx.stroke();
    }
    // Scrolling horizontal grid lines
    const scroll = (globalTime * 40) % 24;
    for (let y = horizonY; y < H; y += 20) {
      const sy = horizonY + Math.pow((y - horizonY) / (H - horizonY), 1.6) * (H - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, sy + scroll * 0.3);
      ctx.lineTo(W, sy + scroll * 0.3);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    // Chromatic aberration glow title
    ctx.font = 'bold 54px Courier New';
    ctx.fillStyle = '#ff2a85';
    ctx.fillText('NEON RUNNER', W / 2 + 3, H / 2 - 58);
    ctx.fillStyle = '#00f0ff';
    ctx.fillText('NEON RUNNER', W / 2 - 2, H / 2 - 60);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('NEON RUNNER', W / 2, H / 2 - 59);

    ctx.fillStyle = '#ff2a85';
    ctx.font = 'bold 18px Courier New';
    ctx.fillText('CYBERPUNK EDITION // GIANA x WONDER x MARIO', W / 2, H / 2 - 10);

    ctx.fillStyle = '#9bb4cc';
    ctx.font = '14px Courier New';
    ctx.fillText('Grab Cyber-Cores to smash neon bricks & Plasma Cores to shoot bolts!', W / 2, H / 2 + 95);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  function drawOverlay(title, sub1, sub2) {
    ctx.fillStyle = 'rgba(6, 2, 18, 0.8)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff2a85';
    ctx.font = 'bold 44px Courier New';
    ctx.fillText(title, W / 2 + 2, H / 2 - 46);
    ctx.fillStyle = '#00f0ff';
    ctx.fillText(title, W / 2, H / 2 - 48);

    ctx.fillStyle = '#ff2a85';
    ctx.font = 'bold 20px Courier New';
    ctx.fillText(sub1, W / 2, H / 2 + 8);

    ctx.fillStyle = '#ffe600';
    ctx.font = 'bold 16px Courier New';
    ctx.fillText(sub2, W / 2, H / 2 + 52);
    ctx.textAlign = 'left';
  }

  function render() {
    ctx.save();
    if (screenShake > 0) {
      ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }

    drawBackground();

    if (gameState !== 'TITLE') {
      drawTiles();
      drawItems();
      drawEnemies();
      drawPlayer();
      drawProjectilesParticlesPopups();
      drawHUD();
    }

    if (gameState === 'TITLE') drawTitleScreen();
    else if (gameState === 'PAUSED') drawOverlay('SYSTEM PAUSED', 'NEURAL LINK ON STANDBY', 'PRESS P TO RESUME');
    else if (gameState === 'LEVEL_CLEAR') drawOverlay('SECTOR CLEARED!', `SCORE: ${score}`, 'UPLOADING TO NEXT SECTOR...');
    else if (gameState === 'GAME_OVER') drawOverlay('FLATLINED', `FINAL SCORE: ${score}`, 'PRESS SPACE OR ENTER TO REBOOT');
    else if (gameState === 'VICTORY') drawOverlay('SYSTEM LIBERATED!', `FINAL SCORE: ${score}  //  HIGH: ${highScore}`, 'PRESS SPACE OR ENTER TO PLAY AGAIN');

    ctx.restore();
    drawPostEffects();
  }

  // =========================================================
  // MAIN GAME LOOP
  // =========================================================
  let lastTime = performance.now();
  let rafId = 0;
  let alive = true;
  let lastChrome = '';
  function emitChrome() {
    const sig = gameState + '|' + highScore + '|' + (sfx.muted ? 1 : 0);
    if (sig === lastChrome) return;
    lastChrome = sig;
    onChrome({ phase: gameState, high: highScore, muted: !!sfx.muted, score });
  }
  function loop(now) {
    if (!alive) return;
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    emitChrome();
    for (const k in justPressed) delete justPressed[k];
    rafId = requestAnimationFrame(loop);
  }
  const probe = {
    getX: () => (player ? player.x : 0),
    getVx: () => (player ? player.vx : 0),
    getFacing: () => (player ? player.facing : 1),
    getPhase: () => gameState,
    setKeys(codes) {
      sfx.init();
      for (const k of Object.keys(keys)) keys[k] = false;
      for (const code of codes) {
        if (!keys[code]) justPressed[code] = true;
        keys[code] = true;
      }
    },
  };
  window.__controlsTest = probe;
  rafId = requestAnimationFrame(loop);

  function dispose() {
    alive = false;
    cancelAnimationFrame(rafId);
    if (sfx.musicTimer) {
      clearInterval(sfx.musicTimer);
      sfx.musicTimer = null;
    }
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVis);
    if (window.__controlsTest === probe) delete window.__controlsTest;
    if (sfx.ctx) sfx.ctx.close().catch(() => {});
  }

  return { start, togglePause, toggleMute, restart, hold, dispose };
}
