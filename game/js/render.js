// render.js — all canvas painting: terrain, move/attack overlays that never
// hide the board, distinct unit silhouettes per class, HP bars, floating
// combat feedback and projectiles. Pure drawing; game rules live elsewhere.
import { COLS, ROWS, TILE, terrainChar, tileKey } from './board.js';

// Deterministic per-tile jitter so meadow/forest texture is stable per frame.
function jitter(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 974634211) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}

const GROUND = {
  '.': ['#5d8a48', '#557f42'], 'r': ['#b49b72', '#a99068'],
  'f': ['#41663a', '#3a5c34'], 'h': ['#a8895a', '#9c7d52'],
  '~': ['#2b6cb0', '#25619e'], '=': ['#8fb8cf', '#7fa9c0'],
  '#': ['#7a7f87', '#6e737c'],
};

export function drawBoard(ctx, state) {
  ctx.clearRect(0, 0, COLS * TILE, ROWS * TILE);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, x, y, state.time);
  drawOverlays(ctx, state);
  // Units sorted by row so southern tokens overlap northern ones naturally.
  const sorted = [...state.units].filter((u) => u.hp > 0).sort((a, b) => a.drawY - b.drawY);
  for (const unit of sorted) drawUnitToken(ctx, unit, state);
  drawProjectiles(ctx, state);
  drawFloaters(ctx, state);
  drawCursor(ctx, state);
}

function drawTerrainTile(ctx, x, y, time) {
  const ch = terrainChar(x, y);
  const px = x * TILE, py = y * TILE;
  ctx.fillStyle = GROUND[ch][(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);

  if (ch === '.' || ch === 'r') { // grass flecks / road stones
    ctx.fillStyle = ch === '.' ? 'rgba(255,255,220,0.16)' : 'rgba(90,70,40,0.25)';
    for (let i = 0; i < 5; i++) {
      const gx = px + 6 + jitter(x, y, i) * (TILE - 12);
      const gy = py + 6 + jitter(x, y, i + 9) * (TILE - 12);
      ctx.fillRect(gx, gy, 3, ch === '.' ? 6 : 4);
    }
  }
  if (ch === 'f') { // three pines per forest tile
    for (let i = 0; i < 3; i++) {
      const tx = px + 16 + jitter(x, y, i * 3) * 40;
      const ty = py + 20 + jitter(x, y, i * 3 + 1) * 34;
      drawPine(ctx, tx, ty, 15 + jitter(x, y, i) * 7);
    }
  }
  if (ch === 'h') { // contour arcs + peak
    ctx.strokeStyle = 'rgba(90,64,32,0.55)'; ctx.lineWidth = 2.5;
    for (const r of [26, 17]) {
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2 + 12, r, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    }
    ctx.fillStyle = '#c9a86a';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 13); ctx.lineTo(px + TILE / 2 + 13, py + 36);
    ctx.lineTo(px + TILE / 2 - 13, py + 36); ctx.closePath(); ctx.fill();
  }
  if (ch === '~' || ch === '=') { // animated current lines
    ctx.strokeStyle = ch === '~' ? 'rgba(190,225,255,0.55)' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 20 + Math.sin(time / 500 + x + i) * 2.5;
      ctx.beginPath();
      ctx.moveTo(px + 7, wy);
      ctx.quadraticCurveTo(px + TILE / 2, wy - 6, px + TILE - 7, wy);
      ctx.stroke();
    }
    if (ch === '=') { // ford stepping stones
      ctx.fillStyle = 'rgba(120,110,95,0.85)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(px + 13 + i * 16, py + 20 + jitter(x, y, i) * 32, 8, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (ch === '#') { // broken ruin wall with battlements
    ctx.fillStyle = '#565b63'; ctx.fillRect(px + 5, py + 18, TILE - 10, TILE - 24);
    ctx.fillStyle = '#6e737c';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 7 + i * 16, py + 9, 10, 13);
    ctx.strokeStyle = 'rgba(30,32,38,0.6)'; ctx.lineWidth = 2;
    ctx.strokeRect(px + 5, py + 18, TILE - 10, TILE - 24);
    ctx.beginPath();
    ctx.moveTo(px + 5, py + 38); ctx.lineTo(px + TILE - 5, py + 38);
    ctx.moveTo(px + 26, py + 18); ctx.lineTo(px + 26, py + 38);
    ctx.moveTo(px + 47, py + 38); ctx.lineTo(px + 47, py + TILE - 6);
    ctx.stroke();
  }
  // Grid line, soft so overlays stay readable on top.
  ctx.strokeStyle = 'rgba(20,28,18,0.28)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawPine(ctx, x, y, size) {
  ctx.fillStyle = '#5b4028'; ctx.fillRect(x - 2.5, y + size * 0.55, 5, 8);
  ctx.fillStyle = '#24512e';
  for (let i = 0; i < 3; i++) {
    const w = size * (1 - i * 0.26), top = y - size + i * size * 0.42;
    ctx.beginPath();
    ctx.moveTo(x, top); ctx.lineTo(x + w / 2, top + size * 0.62);
    ctx.lineTo(x - w / 2, top + size * 0.62); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(140,220,150,0.35)';
  ctx.beginPath(); ctx.moveTo(x, y - size); ctx.lineTo(x + 5, y - size + 11); ctx.lineTo(x - 5, y - size + 11);
  ctx.closePath(); ctx.fill();
}

// Blue move tiles, red attackable foes, amber ability area, path preview.
function drawOverlays(ctx, state) {
  const { selected, reach, hover, mode, abilityTiles, dangerTiles } = state;
  if (dangerTiles && dangerTiles.length) {
    ctx.fillStyle = 'rgba(220,53,53,0.20)';
    for (const t of dangerTiles) ctx.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4);
  }
  if (selected && reach && mode !== 'ability') {
    for (const key of reach.dist.keys()) {
      const [x, y] = key.split(',').map(Number);
      if (x === selected.x && y === selected.y) continue;
      ctx.fillStyle = 'rgba(66,150,255,0.42)';
      ctx.fillRect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6);
      ctx.strokeStyle = 'rgba(170,215,255,0.75)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(x * TILE + 3.5, y * TILE + 3.5, TILE - 7, TILE - 7);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(x * TILE + TILE / 2, y * TILE + TILE / 2, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (abilityTiles && abilityTiles.length) {
    for (const t of abilityTiles) {
      ctx.fillStyle = 'rgba(255,160,40,0.45)';
      ctx.fillRect(t.x * TILE + 3, t.y * TILE + 3, TILE - 6, TILE - 6);
      ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 2;
      ctx.strokeRect(t.x * TILE + 3.5, t.y * TILE + 3.5, TILE - 7, TILE - 7);
    }
  }
  // Attackable foes get a pulsing red frame + crossed-swords marker.
  for (const foe of state.attackable || []) {
    const pulse = 2.5 + Math.sin(state.time / 180) * 1.2;
    ctx.strokeStyle = '#ff3b30'; ctx.lineWidth = pulse;
    ctx.strokeRect(foe.x * TILE + 4, foe.y * TILE + 4, TILE - 8, TILE - 8);
    ctx.fillStyle = '#ff3b30';
    ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚔', foe.x * TILE + TILE - 13, foe.y * TILE + 19);
  }
  if (state.pathPreview && state.pathPreview.length > 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.setLineDash([2, 9]); ctx.lineCap = 'round';
    ctx.beginPath();
    state.pathPreview.forEach((p, i) => {
      const cx = p.x * TILE + TILE / 2, cy = p.y * TILE + TILE / 2;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (selected) { // selection ring
    const cx = selected.drawX * TILE + TILE / 2, cy = selected.drawY * TILE + TILE / 2;
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx, cy + 4, 30 + Math.sin(state.time / 220) * 2, 0, Math.PI * 2); ctx.stroke();
  }
  if (hover && !(selected && hover.x === selected.x && hover.y === selected.y)) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(hover.x * TILE + 2.5, hover.y * TILE + 2.5, TILE - 5, TILE - 5);
  }
}

// One unit token: faction base, class silhouette, glyph, HP bar, status pips.
export function drawUnitToken(ctx, unit, state) {
  const cx = (unit.drawX + unit.lungeX) * TILE + TILE / 2;
  const cy = (unit.drawY + unit.lungeY) * TILE + TILE / 2;
  const exhausted = unit.side === 'player' && unit.moved && unit.acted && state.phase === 'player';
  ctx.save();
  if (exhausted) ctx.globalAlpha = 0.55;

  // Ground shadow + faction base ring (blue disc vs red spiked disc).
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24, 25, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = unit.side === 'player' ? '#1d5fb8' : '#a51f16';
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (unit.side === 'player') ctx.arc(cx, cy + 16, 21, 0, Math.PI * 2);
  else for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, r = i % 2 ? 17 : 23;
    const px = cx + Math.cos(a) * r, py = cy + 16 + Math.sin(a) * r * 0.82;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();

  drawClassSilhouette(ctx, unit, cx, cy);
  if (unit.flash > 0) {
    ctx.fillStyle = 'rgba(255,70,50,' + (unit.flash * 0.55) + ')';
    ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.fill();
  }

  // Name plate (small, high contrast) + HP bar with numbers.
  ctx.font = 'bold 11.5px sans-serif'; ctx.textAlign = 'center';
  const label = unit.name.replace(/^(Ser|Mother|Captain|Spearman|Crossbow) /, '');
  const w = Math.max(46, ctx.measureText(label).width + 12);
  ctx.fillStyle = 'rgba(10,14,22,0.78)';
  roundRect(ctx, cx - w / 2, cy - 47, w, 16, 5); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(label, cx, cy - 35);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(10,14,22,0.85)'; roundRect(ctx, cx - 26, cy + 30, 52, 11, 4); ctx.fill();
  ctx.fillStyle = frac > 0.5 ? '#37d67a' : frac > 0.25 ? '#ffb03a' : '#ff5040';
  if (frac > 0) { roundRect(ctx, cx - 24.5, cy + 31.5, 49 * frac, 8, 3); ctx.fill(); }
  ctx.fillStyle = '#fff'; ctx.font = 'bold 9.5px sans-serif';
  ctx.fillText(unit.hp + '/' + unit.maxHp, cx, cy + 39.5);

  if (unit.stunned) {
    ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#ffe066';
    ctx.fillText('✶ STUNNED', cx, cy - 52);
  } else if (unit.cooldown > 0 && unit.side === 'player') {
    ctx.font = 'bold 10px sans-serif'; ctx.fillStyle = '#ffd9a0';
    ctx.fillText('ability ' + unit.cooldown, cx + 30, cy - 30);
  }
  if (unit.side === 'player' && state.phase === 'player' && !(unit.moved && unit.acted)) {
    ctx.fillStyle = '#ffd60a'; // ready pip: still has something to do
    ctx.beginPath(); ctx.arc(cx + 24, cy - 24, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5b00'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.restore();
}

// Distinct body shape per class so roles read at a glance, even shrunk.
function drawClassSilhouette(ctx, unit, cx, cy) {
  ctx.fillStyle = unit.color; ctx.strokeStyle = unit.dark; ctx.lineWidth = 2.5;
  const k = unit.classKey;
  ctx.beginPath();
  if (k === 'knight' || k === 'captain') { // shield body
    ctx.moveTo(cx - 17, cy - 22); ctx.lineTo(cx + 17, cy - 22); ctx.lineTo(cx + 17, cy + 4);
    ctx.quadraticCurveTo(cx + 17, cy + 20, cx, cy + 27);
    ctx.quadraticCurveTo(cx - 17, cy + 20, cx - 17, cy + 4); ctx.closePath();
  } else if (k === 'mage' || k === 'cultist') { // tall hat + robe triangle
    ctx.moveTo(cx, cy - 34); ctx.lineTo(cx + 19, cy + 24); ctx.lineTo(cx - 19, cy + 24); ctx.closePath();
  } else if (k === 'archer' || k === 'crossbow') { // hooded cloak wedge
    ctx.moveTo(cx, cy - 28); ctx.quadraticCurveTo(cx + 20, cy - 4, cx + 15, cy + 24);
    ctx.lineTo(cx - 15, cy + 24); ctx.quadraticCurveTo(cx - 20, cy - 4, cx, cy - 28);
  } else if (k === 'hound') { // low quadruped
    ctx.ellipse(cx, cy + 8, 24, 13, 0, 0, Math.PI * 2);
  } else if (k === 'brute') { // broad square
    roundRectPath(ctx, cx - 21, cy - 24, 42, 48, 9);
  } else if (k === 'scout') { // slim diamond
    ctx.moveTo(cx, cy - 29); ctx.lineTo(cx + 15, cy); ctx.lineTo(cx, cy + 25); ctx.lineTo(cx - 15, cy);
    ctx.closePath();
  } else { // cleric / spear: robed pillar
    roundRectPath(ctx, cx - 15, cy - 26, 30, 50, 13);
  }
  ctx.fill(); ctx.stroke();

  // Head + class prop.
  ctx.fillStyle = '#f2c99a'; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, k === 'hound' ? cy - 2 : cy - 17, k === 'hound' ? 10 : 9.5, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#f5f0e1'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  ctx.beginPath();
  if (k === 'knight' || k === 'captain') { ctx.moveTo(cx + 15, cy + 14); ctx.lineTo(cx + 27, cy - 16); } // sword/axe
  else if (k === 'spear') { ctx.moveTo(cx + 17, cy + 22); ctx.lineTo(cx + 17, cy - 30); }
  else if (k === 'mage' || k === 'cultist') { ctx.moveTo(cx + 16, cy + 22); ctx.lineTo(cx + 20, cy - 26); }
  else if (k === 'scout') { ctx.moveTo(cx - 16, cy + 12); ctx.lineTo(cx - 25, cy - 4); ctx.moveTo(cx + 16, cy + 12); ctx.lineTo(cx + 25, cy - 4); }
  ctx.stroke();
  if (k === 'archer' || k === 'crossbow') { // bow arc
    ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx + 17, cy - 2, 17, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + 17 + Math.cos(-1.25) * 17, cy - 2 + Math.sin(-1.25) * 17);
    ctx.lineTo(cx + 17 + Math.cos(1.25) * 17, cy - 2 + Math.sin(1.25) * 17); ctx.stroke();
  }
  if (k === 'captain') { // crown horns mark the boss
    ctx.fillStyle = '#ffd60a';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 7, cy - 26); ctx.lineTo(cx + s * 16, cy - 38); ctx.lineTo(cx + s * 15, cy - 22);
      ctx.closePath(); ctx.fill();
    }
  }
  if (k === 'hound') { // ears + tail
    ctx.fillStyle = unit.dark;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(cx + s * 5, cy - 10); ctx.lineTo(cx + s * 11, cy - 20); ctx.lineTo(cx + s * 12, cy - 6);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = unit.dark; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx - 22, cy + 4); ctx.quadraticCurveTo(cx - 32, cy - 6, cx - 27, cy - 14); ctx.stroke();
  }
  // Class glyph on the chest.
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = 'bold 19px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(unit.glyph, cx, cy + 13);
}

function drawProjectiles(ctx, state) {
  for (const p of state.projectiles) {
    const x = p.x * TILE + TILE / 2, y = p.y * TILE + TILE / 2 - 14 - Math.sin(p.t * Math.PI) * 26;
    ctx.strokeStyle = p.color; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - p.dx * 13, y - p.dy * 13); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
  }
}

// Floating combat text: "-9", "MISS — forest cover", "+14 HP", "CRIT!".
function drawFloaters(ctx, state) {
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const x = f.x * TILE + TILE / 2, y = f.y * TILE + 6 - f.t * 44;
    ctx.globalAlpha = Math.max(0, 1 - f.t * f.t);
    ctx.font = '900 ' + (f.big ? 30 : 21) + 'px sans-serif';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(8,10,16,0.85)';
    ctx.strokeText(f.text, x, y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, x, y);
    if (f.sub) {
      ctx.font = 'bold 13.5px sans-serif'; ctx.lineWidth = 4;
      ctx.strokeText(f.sub, x, y + 19);
      ctx.fillStyle = '#fff'; ctx.fillText(f.sub, x, y + 19);
    }
    ctx.globalAlpha = 1;
  }
}

function drawCursor(ctx, state) {
  if (!state.cursor || state.phase !== 'player') return;
  const { x, y } = state.cursor;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
  const px = x * TILE, py = y * TILE, L = 16;
  for (const [cx, cy, sx, sy] of [[px, py, 1, 1], [px + TILE, py, -1, 1], [px, py + TILE, 1, -1], [px + TILE, py + TILE, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * 3, cy + sy * (3 + L)); ctx.lineTo(cx + sx * 3, cy + sy * 3);
    ctx.lineTo(cx + sx * (3 + L), cy + sy * 3); ctx.stroke();
  }
}

function roundRect(ctx, x, y, w, h, r) { roundRectPath(ctx, x, y, w, h, r); }
function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export { tileKey };
