// Drawing only: the world's state and the current screen in, pixels out. A 1280x720
// window onto the island through a camera that follows the castaway; the margin is
// filled with the backdrop colour. Flat shapes and canvas text for the HUD and panels.
// At night a darkness layer is painted over the world with holes of light cut around
// the player, the torch and every lit campfire.
import { BUSH, DAY_LENGTH, FONT, PALETTE, POND, RECIPES, WORLD } from './config.js';
import { KIND_BUSH, KIND_ROCK, KIND_TREE, daylight, isNight } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const VIEW = { width: 1280, height: 720 };
const PANEL = { width: 640, line: 32 };
const HOTBAR = { slot: 64, gap: 10 };

/** A stable hash of tile coordinates, so the ground's variation never flickers. */
function tileHash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) { value = next; text = prefix + next; }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const dark = document.createElement('canvas');
  const darkCtx = dark.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, w: VIEW.width, h: VIEW.height };
  const fonts = new Map();
  const scoreLabel = cachedLabel('Score ');
  const bestLabel = cachedLabel('Best ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    dark.width = width;
    dark.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.w = width / view.scale;
    view.h = height / view.scale;
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function bar(x, y, w, h, frac, color, bg) {
    context.fillStyle = bg;
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
    context.strokeStyle = 'rgba(0,0,0,0.45)';
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function drawGround(cam) {
    const tile = 64;
    const x0 = Math.max(0, Math.floor(cam.x / tile));
    const y0 = Math.max(0, Math.floor(cam.y / tile));
    const x1 = Math.min(WORLD.width / tile - 1, Math.ceil((cam.x + cam.w) / tile));
    const y1 = Math.min(WORLD.height / tile - 1, Math.ceil((cam.y + cam.h) / tile));
    for (let ty = y0; ty <= y1; ty += 1) {
      for (let tx = x0; tx <= x1; tx += 1) {
        const h = tileHash(tx, ty);
        let color = h < 0.45 ? PALETTE.grassA : h < 0.8 ? PALETTE.grassB : PALETTE.grassC;
        // Dirt patches: a few tiles per patch, from a second hash.
        if (tileHash(tx + 500, ty + 500) < 0.06) color = PALETTE.dirt;
        // Sand ringing the pond.
        const cx = tx * tile + tile / 2;
        const cy = ty * tile + tile / 2;
        const nx = (cx - POND.x) / (POND.rx + 40);
        const ny = (cy - POND.y) / (POND.ry + 40);
        if (nx * nx + ny * ny < 1) color = PALETTE.sand;
        context.fillStyle = color;
        context.fillRect(tx * tile, ty * tile, tile + 1, tile + 1);
        // A tuft of grass here and there.
        if (h > 0.92) {
          context.strokeStyle = 'rgba(0,0,0,0.25)';
          context.lineWidth = 2;
          context.beginPath();
          context.moveTo(cx - 6, cy + 4);
          context.lineTo(cx - 8, cy - 6);
          context.moveTo(cx, cy + 4);
          context.lineTo(cx, cy - 8);
          context.moveTo(cx + 6, cy + 4);
          context.lineTo(cx + 8, cy - 6);
          context.stroke();
        }
      }
    }
    // The pond, deep in the middle and lighter at the edge.
    context.fillStyle = PALETTE.water;
    context.beginPath();
    context.ellipse(POND.x, POND.y, POND.rx, POND.ry, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.waterDeep;
    context.beginPath();
    context.ellipse(POND.x, POND.y, POND.rx * 0.62, POND.ry * 0.6, 0, 0, Math.PI * 2);
    context.fill();
  }

  function drawResource(res, now) {
    const sway = Math.sin(now / 900 + res.phase) * 2;
    if (!res.active) {
      // A stump where a tree fell, a hollow where a rock broke: it grows back.
      if (res.kind === KIND_TREE) {
        context.fillStyle = PALETTE.treeTrunk;
        context.fillRect(res.x - 8, res.y - 4, 16, 10);
      }
      return;
    }
    // Soft shadow under everything standing.
    context.fillStyle = 'rgba(0,0,0,0.22)';
    context.beginPath();
    context.ellipse(res.x, res.y + res.radius * 0.55, res.radius * 0.9, res.radius * 0.35, 0, 0, Math.PI * 2);
    context.fill();
    if (res.kind === KIND_TREE) {
      context.fillStyle = PALETTE.treeTrunk;
      context.fillRect(res.x - 5, res.y - 6, 10, 22);
      circle(res.x + sway, res.y - 26, 24, PALETTE.treeLeaf);
      circle(res.x - 14 + sway, res.y - 12, 17, PALETTE.treeLeafDark);
      circle(res.x + 14 + sway, res.y - 12, 17, PALETTE.treeLeaf);
      // Hits show: a tree thins as it is chopped.
      if (res.hp < 3) {
        context.fillStyle = 'rgba(255,255,255,0.25)';
        context.fillRect(res.x - 5, res.y - 2, 10, 4 * (3 - res.hp));
      }
    } else if (res.kind === KIND_ROCK) {
      context.fillStyle = PALETTE.rock;
      context.beginPath();
      context.moveTo(res.x - 24, res.y + 12);
      context.lineTo(res.x - 14, res.y - 18);
      context.lineTo(res.x + 10, res.y - 22);
      context.lineTo(res.x + 24, res.y + 8);
      context.closePath();
      context.fill();
      context.fillStyle = PALETTE.rockDark;
      context.beginPath();
      context.moveTo(res.x - 8, res.y + 12);
      context.lineTo(res.x + 2, res.y - 16);
      context.lineTo(res.x + 24, res.y + 8);
      context.closePath();
      context.fill();
    } else {
      circle(res.x, res.y - 4, 18, PALETTE.berryLeaf);
      circle(res.x - 12, res.y + 4, 12, PALETTE.berryLeaf);
      circle(res.x + 12, res.y + 4, 12, PALETTE.berryLeaf);
      for (let i = 0; i < res.berries; i += 1) {
        const a = res.phase + (i * Math.PI * 2) / 3;
        circle(res.x + Math.cos(a) * 11, res.y - 2 + Math.sin(a) * 7, 4, PALETTE.berry);
      }
    }
  }

  function drawFire(s, now) {
    context.fillStyle = 'rgba(0,0,0,0.22)';
    context.beginPath();
    context.ellipse(s.x, s.y + 12, 30, 10, 0, 0, Math.PI * 2);
    context.fill();
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      circle(s.x + Math.cos(a) * 22, s.y + Math.sin(a) * 9, 6, PALETTE.rockDark);
    }
    if (s.fuel <= 0) {
      // Cold ashes: grey logs, no flame.
      context.strokeStyle = '#3a3a3a';
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(s.x - 12, s.y - 2);
      context.lineTo(s.x + 12, s.y + 4);
      context.moveTo(s.x + 12, s.y - 2);
      context.lineTo(s.x - 12, s.y + 4);
      context.stroke();
      return;
    }
    const flick = Math.sin(now / 110 + s.phase) * 3 + Math.sin(now / 47 + s.phase * 2) * 2;
    const glow = context.createRadialGradient(s.x, s.y - 8, 4, s.x, s.y - 8, 60);
    glow.addColorStop(0, 'rgba(255, 210, 62, 0.5)');
    glow.addColorStop(1, 'rgba(255, 140, 46, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(s.x, s.y - 8, 60, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.fireEdge;
    context.beginPath();
    context.moveTo(s.x - 13, s.y + 6);
    context.quadraticCurveTo(s.x - 10, s.y - 18 + flick, s.x, s.y - 26 + flick);
    context.quadraticCurveTo(s.x + 10, s.y - 18 + flick, s.x + 13, s.y + 6);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.fireMid;
    context.beginPath();
    context.moveTo(s.x - 8, s.y + 6);
    context.quadraticCurveTo(s.x - 6, s.y - 10 + flick, s.x, s.y - 16 + flick);
    context.quadraticCurveTo(s.x + 6, s.y - 10 + flick, s.x + 8, s.y + 6);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.fireCore;
    context.beginPath();
    context.ellipse(s.x, s.y + 1, 4.5, 7 + flick * 0.4, 0, 0, Math.PI * 2);
    context.fill();
  }

  function drawWall(s) {
    context.fillStyle = 'rgba(0,0,0,0.22)';
    context.fillRect(s.x - 26, s.y + 8, 52, 8);
    context.fillStyle = PALETTE.wall;
    context.fillRect(s.x - 26, s.y - 22, 52, 34);
    context.fillStyle = PALETTE.wallDark;
    for (let i = -1; i <= 1; i += 1) context.fillRect(s.x + i * 18 - 2, s.y - 22, 4, 34);
    context.fillRect(s.x - 26, s.y - 8, 52, 3);
    context.fillStyle = PALETTE.wallDark;
    context.beginPath();
    context.moveTo(s.x - 26, s.y - 22);
    context.lineTo(s.x - 18, s.y - 30);
    context.lineTo(s.x - 8, s.y - 22);
    context.lineTo(s.x, s.y - 30);
    context.lineTo(s.x + 10, s.y - 22);
    context.lineTo(s.x + 18, s.y - 30);
    context.lineTo(s.x + 26, s.y - 22);
    context.closePath();
    context.fill();
  }

  function drawWolf(w, now) {
    const bob = Math.sin(now / 130 + w.x) * 2;
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.ellipse(w.x, w.y + 12, 20, 7, 0, 0, Math.PI * 2);
    context.fill();
    const dir = w.x < 0 ? 1 : 1;
    void dir;
    context.fillStyle = PALETTE.wolf;
    context.beginPath();
    context.ellipse(w.x, w.y + bob, 22, 12, 0, 0, Math.PI * 2);
    context.fill();
    // Head toward the player: the wolf always faces its prey (left or right).
    const face = w.faceX >= 0 ? 1 : -1;
    circle(w.x + face * 20, w.y - 6 + bob, 10, PALETTE.wolf);
    context.beginPath();
    context.moveTo(w.x + face * 20 - 5, w.y - 14 + bob);
    context.lineTo(w.x + face * 20 - 2, w.y - 22 + bob);
    context.lineTo(w.x + face * 20 + 3, w.y - 14 + bob);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(w.x + face * 20 + 4, w.y - 14 + bob);
    context.lineTo(w.x + face * 20 + 8, w.y - 22 + bob);
    context.lineTo(w.x + face * 20 + 11, w.y - 13 + bob);
    context.closePath();
    context.fill();
    // Snout and red eyes.
    context.fillStyle = '#3a3a44';
    context.beginPath();
    context.ellipse(w.x + face * 28, w.y - 4 + bob, 6, 4, 0, 0, Math.PI * 2);
    context.fill();
    circle(w.x + face * 22, w.y - 9 + bob, 2.4, PALETTE.wolfEye);
    // Tail.
    context.strokeStyle = PALETTE.wolf;
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(w.x - face * 20, w.y + bob);
    context.quadraticCurveTo(w.x - face * 32, w.y - 6 + bob, w.x - face * 30, w.y - 14 + bob);
    context.stroke();
  }

  function drawPlayer(p, now) {
    context.fillStyle = 'rgba(0,0,0,0.28)';
    context.beginPath();
    context.ellipse(p.x, p.y + 14, 18, 7, 0, 0, Math.PI * 2);
    context.fill();
    const blink = p.hurtFlash > 0 && Math.floor(p.hurtFlash * 12) % 2 === 0;
    if (blink) return;
    const face = Math.atan2(p.dirY, p.dirX);
    // Cloak.
    context.fillStyle = PALETTE.playerCloak;
    context.beginPath();
    context.arc(p.x, p.y, 17, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.player;
    context.beginPath();
    context.arc(p.x, p.y - 4, 11, 0, Math.PI * 2);
    context.fill();
    // Hood point and face.
    context.fillStyle = PALETTE.playerCloak;
    context.beginPath();
    context.moveTo(p.x + Math.cos(face) * 10, p.y - 4 + Math.sin(face) * 10);
    context.lineTo(p.x + Math.cos(face + 2.4) * 12, p.y - 4 + Math.sin(face + 2.4) * 12);
    context.lineTo(p.x + Math.cos(face - 2.4) * 12, p.y - 4 + Math.sin(face - 2.4) * 12);
    context.closePath();
    context.fill();
    circle(p.x + Math.cos(face) * 6, p.y - 4 + Math.sin(face) * 6, 5.5, '#f0c98a');
    // The held tool, swinging.
    const tool = p.tool;
    const swingA = p.swing > 0 ? (1 - p.swing / 0.28) * 1.6 - 0.8 : 0;
    const handA = face + swingA;
    const hx = p.x + Math.cos(handA) * 20;
    const hy = p.y - 2 + Math.sin(handA) * 20;
    if (tool === 'axe') {
      context.strokeStyle = '#8a6b46';
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(p.x + Math.cos(handA) * 10, p.y - 2 + Math.sin(handA) * 10);
      context.lineTo(hx, hy);
      context.stroke();
      context.fillStyle = '#c9c9cf';
      context.beginPath();
      context.arc(hx + Math.cos(handA) * 6, hy + Math.sin(handA) * 6, 6, 0, Math.PI * 2);
      context.fill();
    } else if (tool === 'spear') {
      context.strokeStyle = '#8a6b46';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(p.x - Math.cos(handA) * 12, p.y - 2 - Math.sin(handA) * 12);
      context.lineTo(hx + Math.cos(handA) * 14, hy + Math.sin(handA) * 14);
      context.stroke();
      context.fillStyle = '#dfe3e8';
      context.beginPath();
      context.moveTo(hx + Math.cos(handA) * 20, hy + Math.sin(handA) * 20);
      context.lineTo(hx + Math.cos(handA + 2.6) * 8, hy + Math.sin(handA + 2.6) * 8);
      context.lineTo(hx + Math.cos(handA - 2.6) * 8, hy + Math.sin(handA - 2.6) * 8);
      context.closePath();
      context.fill();
    } else if (tool === 'torch' && p.torchOn) {
      context.strokeStyle = '#6b4a2b';
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(p.x + Math.cos(handA) * 8, p.y - 2 + Math.sin(handA) * 8);
      context.lineTo(hx, hy);
      context.stroke();
      const flick = Math.sin(now / 90) * 2;
      circle(hx, hy - 4, 7 + flick * 0.4, PALETTE.fireMid);
      circle(hx, hy - 4, 3.5, PALETTE.fireCore);
    }
  }

  function drawParticles(particles) {
    for (const p of particles) {
      const alpha = 1 - p.age / p.life;
      context.globalAlpha = Math.max(0, alpha);
      context.fillStyle = p.color;
      context.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    context.globalAlpha = 1;
  }

  function drawNight(state, cam, now) {
    const light = daylight(state.time.t);
    const darkness = (1 - light) * 0.86;
    if (darkness <= 0.02) return;
    darkCtx.setTransform(1, 0, 0, 1, 0, 0);
    darkCtx.clearRect(0, 0, dark.width, dark.height);
    darkCtx.fillStyle = PALETTE.night;
    darkCtx.globalAlpha = darkness;
    darkCtx.fillRect(0, 0, dark.width, dark.height);
    darkCtx.globalAlpha = 1;
    darkCtx.globalCompositeOperation = 'destination-out';
    const holes = [];
    const p = state.player;
    holes.push({ x: p.x, y: p.y, r: p.torchOn ? 300 : 185 });
    for (const s of state.structures) {
      if (s.kind === 'fire' && s.fuel > 0) holes.push({ x: s.x, y: s.y, r: 230 });
    }
    for (const h of holes) {
      const sx = (h.x - cam.x) * view.scale + view.x;
      const sy = (h.y - cam.y) * view.scale + view.y;
      const r = h.r * view.scale;
      const g = darkCtx.createRadialGradient(sx, sy, r * 0.15, sx, sy, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.75, 'rgba(0,0,0,0.75)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      darkCtx.fillStyle = g;
      darkCtx.beginPath();
      darkCtx.arc(sx, sy, r, 0, Math.PI * 2);
      darkCtx.fill();
    }
    darkCtx.globalCompositeOperation = 'source-over';
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(dark, 0, 0);
    void now;
  }

  function drawHud(state, ui) {
    const p = state.player;
    const inv = state.inv;
    // Top-left: health and hunger, numbers inside the bars.
    context.fillStyle = PALETTE.hudBg;
    context.fillRect(16, 14, 300, 66);
    context.strokeStyle = PALETTE.hudBorder;
    context.strokeRect(16.5, 14.5, 300, 66);
    context.textBaseline = 'alphabetic';
    text('♥', 26, 37, 20, PALETTE.hp, 'left');
    bar(52, 24, 200, 16, p.hp / 100, PALETTE.hp, '#3a1d1d');
    text(`${Math.ceil(p.hp)}`, 306, 37, 14, PALETTE.text, 'right');
    text('🍖', 26, 65, 18, PALETTE.hunger, 'left');
    bar(52, 52, 200, 16, p.hunger / 100, PALETTE.hunger, '#3a2a12');
    text(`${Math.ceil(p.hunger)}`, 306, 65, 14, PALETTE.text, 'right');
    // Inventory counts under the bars.
    text(`🪵 ${inv.wood}   🪨 ${inv.stone}   🫐 ${inv.berry}   🍖 ${inv.meat}   🍗 ${inv.cooked}`, 26, 108, 18, PALETTE.text, 'left');

    // Top-centre: day label above the sun/moon dial.
    const cx = VIEW.width / 2;
    context.fillStyle = PALETTE.hudBg;
    context.fillRect(cx - 130, 14, 260, 58);
    context.strokeStyle = PALETTE.hudBorder;
    context.strokeRect(cx - 129.5, 14.5, 260, 58);
    const t = state.time.t;
    const night = isNight(t);
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(cx - 88, 62);
    context.quadraticCurveTo(cx, 30, cx + 88, 62);
    context.stroke();
    const dotX = cx + 88 * (2 * t - 1);
    const dotY = 62 - 64 * t * (1 - t);
    circle(dotX, dotY, night ? 9 : 11, night ? '#e8e8f0' : '#ffd23e');
    text(`Day ${state.time.day}  ·  ${night ? 'Night — wolves hunt' : t < 0.45 ? 'Daytime' : t < 0.6 ? 'Dusk — get to your fire' : 'Dawn'}`, cx, 34, 15, PALETTE.text, 'center');

    // Top-right: score.
    context.fillStyle = PALETTE.hudBg;
    context.fillRect(VIEW.width - 196, 14, 180, 44);
    context.strokeStyle = PALETTE.hudBorder;
    context.strokeRect(VIEW.width - 195.5, 14.5, 180, 44);
    text(scoreLabel(state.score), VIEW.width - 26, 32, 20, PALETTE.text, 'right');
    text(bestLabel(ui.best), VIEW.width - 26, 52, 14, PALETTE.muted, 'right');

    drawHotbar(state);

    // Toast, centre-top under the dial.
    if (ui.toast && ui.toastUntil > ui.now) {
      context.textBaseline = 'alphabetic';
      context.font = `17px ${FONT}`;
      const w = context.measureText(ui.toast).width + 36;
      context.fillStyle = PALETTE.hudBg;
      context.fillRect(cx - w / 2, 82, w, 34);
      context.strokeStyle = PALETTE.hudBorder;
      context.strokeRect(cx - w / 2 + 0.5, 82.5, w, 34);
      text(ui.toast, cx, 106, 17, PALETTE.text, 'center');
    }
    if (ui.muted) text('🔇 muted (M)', VIEW.width - 26, VIEW.height - 18, 14, PALETTE.muted, 'right');
  }

  function drawHotbar(state) {
    const p = state.player;
    const inv = state.inv;
    const slots = [
      { key: '1', name: 'Axe', icon: '🪓', count: '', on: p.tool === 'axe' },
      { key: '2', name: 'Spear', icon: '🔱', count: '', on: p.tool === 'spear', dim: !p.spear },
      { key: '3', name: 'Torch', icon: '🔥', count: '', on: p.tool === 'torch', dim: !p.torch },
      { key: '4', name: 'Berries', icon: '🫐', count: String(inv.berry), on: false },
      { key: '5', name: 'Meat', icon: '🍖', count: String(inv.meat + inv.cooked), on: false },
    ];
    const total = slots.length * HOTBAR.slot + (slots.length - 1) * HOTBAR.gap;
    let x = (VIEW.width - total) / 2;
    const y = VIEW.height - HOTBAR.slot - 14;
    for (const slot of slots) {
      context.fillStyle = slot.on ? 'rgba(232, 179, 74, 0.85)' : PALETTE.hudBg;
      context.fillRect(x, y, HOTBAR.slot, HOTBAR.slot);
      context.strokeStyle = slot.on ? '#e8b34a' : PALETTE.hudBorder;
      context.lineWidth = slot.on ? 2 : 1;
      context.strokeRect(x + 0.5, y + 0.5, HOTBAR.slot - 1, HOTBAR.slot - 1);
      context.globalAlpha = slot.dim ? 0.35 : 1;
      text(slot.icon, x + HOTBAR.slot / 2, y + 36, 26, PALETTE.text, 'center');
      text(slot.key, x + 7, y + 18, 13, PALETTE.muted, 'left');
      if (slot.count) text(slot.count, x + HOTBAR.slot - 7, y + 58, 15, PALETTE.text, 'right');
      context.globalAlpha = 1;
      x += HOTBAR.slot + HOTBAR.gap;
    }
  }

  function drawPanel(title, lines, prompt) {
    const height = 120 + lines.length * PANEL.line + 56;
    const x = (VIEW.width - PANEL.width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = 'rgba(8, 12, 20, 0.88)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, PANEL.width - 1, height - 1);
    context.textBaseline = 'alphabetic';
    text(title, VIEW.width / 2, y + 66, 44, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 118 + i * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, VIEW.width / 2, y + height - 30, 22, '#f2c94c', 'center');
  }

  function drawCraftPanel(state) {
    const p = state.player;
    const inv = state.inv;
    const rows = [
      { id: 'fire', cost: `🪵${RECIPES.fire.wood} 🪨${RECIPES.fire.stone}`, afford: inv.wood >= 5 && inv.stone >= 3 },
      { id: 'torch', cost: `🪵${RECIPES.torch.wood}`, afford: inv.wood >= 2 && !p.torch },
      { id: 'spear', cost: `🪵${RECIPES.spear.wood} 🪨${RECIPES.spear.stone}`, afford: inv.wood >= 3 && inv.stone >= 2 && !p.spear },
      { id: 'wall', cost: `🪵${RECIPES.wall.wood}`, afford: inv.wood >= 4 },
      { id: 'cook', cost: `🍖${RECIPES.cook.meat}`, afford: inv.meat >= 1 },
    ];
    const w = 560;
    const h = 92 + rows.length * 56;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    context.fillStyle = 'rgba(8, 12, 20, 0.92)';
    context.fillRect(x, y, w, h);
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    text('Crafting  —  click a recipe, C or Esc to close', VIEW.width / 2, y + 40, 24, PALETTE.text, 'center');
    text(`You carry: 🪵 ${inv.wood}   🪨 ${inv.stone}   🍖 ${inv.meat}   🍗 ${inv.cooked}`, VIEW.width / 2, y + 68, 16, PALETTE.muted, 'center');
    rows.forEach((row, i) => {
      const ry = y + 84 + i * 56;
      const recipe = RECIPES[row.id];
      context.fillStyle = row.afford ? 'rgba(232, 179, 74, 0.16)' : 'rgba(255,255,255,0.05)';
      context.fillRect(x + 16, ry, w - 32, 48);
      context.strokeStyle = row.afford ? '#e8b34a' : 'rgba(255,255,255,0.12)';
      context.strokeRect(x + 16.5, ry + 0.5, w - 33, 48);
      text(recipe.label, x + 32, ry + 31, 20, row.afford ? PALETTE.text : PALETTE.muted, 'left');
      text(recipe.hint, x + 240, ry + 31, 15, PALETTE.muted, 'left');
      text(row.cost, x + w - 32, ry + 31, 17, row.afford ? '#f2c94c' : PALETTE.muted, 'right');
    });
  }

  /** Canvas (CSS) pixels to view (1280x720) coordinates. */
  function toView(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const deviceX = clientX * (canvas.width / rect.width);
    const deviceY = clientY * (canvas.height / rect.height);
    return { x: (deviceX - view.x) / view.scale, y: (deviceY - view.y) / view.scale };
  }

  /** Canvas (CSS) pixels to world coordinates, through the camera centred on (px, py). */
  function toWorld(clientX, clientY, px, py) {
    const v = toView(clientX, clientY);
    const camX = Math.max(0, Math.min(WORLD.width - view.w, px - view.w / 2));
    const camY = Math.max(0, Math.min(WORLD.height - view.h, py - view.h / 2));
    return { x: camX + v.x, y: camY + v.y };
  }

  /** Paint one frame: the island, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, ui) {
    const now = ui.now;
    const p = state.player;
    const cam = {
      x: Math.max(0, Math.min(WORLD.width - view.w, p.x - view.w / 2)),
      y: Math.max(0, Math.min(WORLD.height - view.h, p.y - view.h / 2)),
      w: view.w,
      h: view.h,
    };
    context.setTransform(view.scale, 0, 0, view.scale, view.x - cam.x * view.scale, view.y - cam.y * view.scale);
    drawGround(cam);
    // Painter's order: everything standing, sorted by feet.
    const drawables = [];
    for (const res of state.resources) drawables.push({ y: res.y, fn: () => drawResource(res, now) });
    for (const s of state.structures) {
      drawables.push({ y: s.y, fn: () => (s.kind === 'fire' ? drawFire(s, now) : drawWall(s)) });
    }
    for (const w of state.wolves) {
      w.faceX = p.x - w.x;
      drawables.push({ y: w.y, fn: () => drawWolf(w, now) });
    }
    drawables.push({ y: p.y, fn: () => drawPlayer(p, now) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.fn();
    drawParticles(state.particles);
    drawNight(state, cam, now);

    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(state, ui);
    if (screen === SCREEN_TITLE) {
      drawPanel('EMBER ISLE', [
        'You washed up on a wild island. Survive.',
        'Gather wood, stone and berries by day. Build a campfire',
        'before dark — wolves hunt at night and fear its light.',
        'Eat to stay alive. Craft a spear. See how many days you last.',
        'Move: WASD / arrows · Gather: E · Use tool: click · Craft: C · Campfire: B',
      ], 'Click or press Enter to play');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The island waits for you.'], 'P or Esc to keep playing');
    } else if (screen === SCREEN_OVER) {
      drawPanel('THE ISLE CLAIMS YOU', [
        `You survived ${state.time.day - 1} night${state.time.day - 1 === 1 ? '' : 's'} · Score ${state.score}`,
        `${state.kills} wolves driven off · ${state.gathered} harvests · ${state.crafted} things built`,
        `Best score: ${ui.best}`,
      ], 'Press Enter to try again');
    }
    if (screen === SCREEN_PLAY && ui.craftOpen) drawCraftPanel(state);
    // Keep the status line fresh for screen readers.
    if (ui.announce) ui.announce(screen, state);
  }

  return { draw, resize, toView, toWorld };
}
