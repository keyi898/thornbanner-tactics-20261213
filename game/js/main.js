// main.js — Ember Standard game state and turn flow: selection, moving,
// attacking with a forecast, hero abilities, the enemy phase, win/lose,
// side-panel rendering, and staged screenshot states (?shot=cover etc.).
import { COLS, ROWS, TILE, terrainAt, reachableTiles, pathTo, canHitFrom,
         threatenedTiles, unitAt, manhattan, tileKey } from './board.js';
import { freshRoster, living, initiativeOrder } from './units.js';
import { forecastAttack, resolveStrike, seededRng } from './combat.js';
import { planEnemyActivation, enemyActivationOrder } from './ai.js';
import { drawBoard } from './render.js';
import { bindInput } from './input.js';
import { sfx, setSoundEnabled, soundEnabled } from './audio.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const els = {};
for (const id of ['unitCard', 'forecastCard', 'actionButtons', 'battleLog', 'hint',
  'roundBadge', 'initiativeTrack', 'phaseBanner', 'endOverlay', 'endPhaseBtn',
  'helpOverlay']) els[id] = document.getElementById(id);

const shotMode = new URLSearchParams(location.search).get('shot');
const rng = shotMode ? seededRng(20261213) : Math.random;

const state = {
  units: [], round: 1, phase: 'player', busy: false, over: false,
  selected: null, inspected: null, reach: null, hover: null,
  cursor: { x: 3, y: 4 }, mode: 'normal', // normal | ability
  forecastTarget: null, abilityCenter: null,
  floaters: [], projectiles: [], time: 0, kills: 0, losses: 0,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wait = shotMode ? () => sleep(10) : sleep; // staged shots resolve instantly

function log(text, cls) {
  const li = document.createElement('li');
  li.textContent = text;
  if (cls) li.className = cls;
  els.battleLog.prepend(li);
  while (els.battleLog.children.length > 30) els.battleLog.lastChild.remove();
}
function addFloater(unit, text, color, sub, big) {
  state.floaters.push({ x: unit.x, y: unit.y, text, color, sub: sub || '', big: !!big, t: 0 });
}

// ---------- selection & overlays ----------
function attackableFor(unit) {
  if (!unit || unit.acted) return [];
  return living(state.units, unit.side === 'player' ? 'enemy' : 'player')
    .filter((foe) => canHitFrom(unit, unit.x, unit.y, foe));
}
function selectUnit(unit) {
  state.selected = unit;
  state.inspected = unit;
  state.mode = 'normal';
  state.forecastTarget = null;
  state.abilityCenter = null;
  state.reach = unit && !unit.moved ? reachableTiles(unit, state.units) : null;
  if (unit) { state.cursor = { x: unit.x, y: unit.y }; sfx.select(); }
  refreshPanels();
}
function currentAttackable() { return attackableFor(state.selected); }

function abilityTilesFor(unit) {
  if (!unit || state.mode !== 'ability') return [];
  if (unit.classKey === 'mage') {
    const c = state.abilityCenter || { x: Math.min(COLS - 1, unit.x + 2), y: unit.y };
    const tiles = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = c.x + dx, y = c.y + dy;
      if (x >= 0 && y >= 0 && x < COLS && y < ROWS) tiles.push({ x, y });
    }
    return tiles;
  }
  if (unit.classKey === 'scout') {
    const tiles = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (manhattan(unit, { x, y }) <= 4 && terrainAt(x, y).passable && !unitAt(state.units, x, y)) {
        tiles.push({ x, y });
      }
    }
    return tiles;
  }
  if (unit.classKey === 'cleric') {
    return living(state.units, 'player')
      .filter((a) => manhattan(unit, a) <= 3).map((a) => ({ x: a.x, y: a.y }));
  }
  // Knight / archer abilities target a foe in weapon range.
  return living(state.units, 'enemy')
    .filter((foe) => canHitFrom(unit, unit.x, unit.y, foe)).map((f) => ({ x: f.x, y: f.y }));
}

// ---------- actions ----------
async function animateMove(unit, path) {
  for (const step of path.slice(1)) {
    unit.x = step.x; unit.y = step.y;
    sfx.step();
    await wait(105);
  }
  unit.drawX = unit.x; unit.drawY = unit.y;
}

async function doMove(unit, x, y) {
  const path = pathTo(state.reach, unit, x, y);
  state.busy = true; state.reach = null; state.forecastTarget = null;
  await animateMove(unit, path);
  unit.moved = true;
  state.busy = false;
  log(unit.name + ' moves to the ' + terrainAt(x, y).name.toLowerCase() + '.', '');
  selectUnit(unit);
  checkAutoAdvance();
}

async function strikeVisual(attacker, defender) {
  const dx = Math.sign(defender.x - attacker.x), dy = Math.sign(defender.y - attacker.y);
  if (manhattan(attacker, defender) > 1) {
    sfx.bow();
    const proj = { x: attacker.x, y: attacker.y, dx, dy, t: 0,
      color: attacker.classKey === 'mage' || attacker.classKey === 'cultist' ? '#ff9f43' : '#ffe9b0' };
    state.projectiles.push(proj);
    for (let i = 0; i <= 6; i++) {
      proj.t = i / 6;
      proj.x = attacker.x + (defender.x - attacker.x) * proj.t;
      proj.y = attacker.y + (defender.y - attacker.y) * proj.t;
      await wait(38);
    }
    state.projectiles = state.projectiles.filter((p) => p !== proj);
  } else {
    attacker.lungeX = dx * 0.32; attacker.lungeY = dy * 0.32;
    await wait(130);
    attacker.lungeX = 0; attacker.lungeY = 0;
  }
}

async function performAttack(attacker, defender, opts = {}) {
  const forecast = forecastAttack(attacker, defender, state.units,
    attacker.x, attacker.y, opts);
  await strikeVisual(attacker, defender);
  const result = resolveStrike(attacker, defender, forecast, rng);
  if (result.outcome === 'miss') {
    sfx.miss();
    const why = forecast.reasons.find((r) => r.includes('cover')) || 'evaded';
    addFloater(defender, 'MISS', '#dfe6f2', why, false);
    log(result.text, attacker.side === 'player' ? 'warn' : 'good');
  } else {
    if (result.outcome === 'crit') sfx.crit(); else sfx.hit();
    addFloater(defender, '-' + result.damage, result.outcome === 'crit' ? '#ffd60a' : '#ff6b5e',
      result.outcome === 'crit' ? 'CRITICAL!' : '', result.outcome === 'crit');
    log(result.text, attacker.side === 'player' ? 'good' : 'bad');
  }
  if (defender.hp <= 0) {
    sfx.death();
    addFloater(defender, 'FALLEN', '#ffffff', defender.name, true);
    log(defender.name + ' falls!', defender.side === 'enemy' ? 'good' : 'bad');
    if (defender.side === 'enemy') state.kills++; else state.losses++;
  }
  await wait(420);
  // Counterattack if the defender lived and can reach back.
  if (defender.hp > 0 && forecast.counter && !opts.noCounter &&
      canHitFrom(defender, defender.x, defender.y, attacker)) {
    log(defender.name + ' counterattacks!', 'warn');
    const back = forecastAttack(defender, attacker, state.units);
    await strikeVisual(defender, attacker);
    const counterResult = resolveStrike(defender, attacker, back, rng);
    if (counterResult.outcome === 'miss') {
      sfx.miss(); addFloater(attacker, 'MISS', '#dfe6f2', 'counter evaded', false);
    } else {
      sfx.hit();
      addFloater(attacker, '-' + counterResult.damage, '#ff6b5e', 'counter', false);
    }
    log(counterResult.text, defender.side === 'player' ? 'good' : 'bad');
    if (attacker.hp <= 0) {
      sfx.death(); addFloater(attacker, 'FALLEN', '#ffffff', attacker.name, true);
      if (attacker.side === 'enemy') state.kills++; else state.losses++;
    }
    await wait(420);
  }
  checkEnd();
}

async function doAttack(unit, foe, opts = {}) {
  state.busy = true;
  state.forecastTarget = null;
  await performAttack(unit, foe, opts);
  unit.acted = true;
  state.busy = false;
  if (!state.over) { selectUnit(unit.hp > 0 ? unit : null); checkAutoAdvance(); }
}

async function doAbility(unit, tile) {
  const target = unitAt(state.units, tile.x, tile.y);
  state.busy = true;
  if (unit.classKey === 'knight' && target && target.side === 'enemy') {
    log(unit.name + ' uses Shield Slam!', 'warn');
    await performAttack(unit, target, { noCounter: true });
    if (target.hp > 0) {
      target.stunned = true; sfx.stun();
      addFloater(target, 'STUNNED', '#ffe066', 'loses next phase', true);
      log(target.name + ' is stunned and will lose its next phase.', 'good');
    }
  } else if (unit.classKey === 'archer' && target && target.side === 'enemy') {
    log(unit.name + ' looses a Piercing Shot — cover means nothing.', 'warn');
    await performAttack(unit, target, { ignoreCover: true });
  } else if (unit.classKey === 'mage') {
    state.abilityCenter = tile;
    sfx.nova();
    log(unit.name + ' calls Ember Nova!', 'warn');
    for (const t of abilityTilesFor(unit)) {
      const victim = unitAt(state.units, t.x, t.y);
      if (victim && victim.side === 'enemy') {
        const dmg = Math.max(3, 11 - victim.def);
        victim.hp = Math.max(0, victim.hp - dmg); victim.flash = 1;
        addFloater(victim, '-' + dmg, '#ff9f43', 'Ember Nova', false);
        log('Ember Nova burns ' + victim.name + ' for ' + dmg + '.', 'good');
        if (victim.hp <= 0) { state.kills++; addFloater(victim, 'FALLEN', '#fff', victim.name, true); }
      }
    }
    await wait(550);
  } else if (unit.classKey === 'cleric' && target && target.side === 'player') {
    const healed = Math.min(14, target.maxHp - target.hp);
    target.hp += healed; sfx.heal();
    addFloater(target, '+' + healed + ' HP', '#8ce99a', 'Mend', true);
    log(unit.name + ' mends ' + target.name + ' for ' + healed + ' HP.', 'good');
    await wait(450);
  } else if (unit.classKey === 'scout') {
    addFloater(unit, 'SHADOWSTEP', '#7ef0e0', '', false);
    unit.x = tile.x; unit.y = tile.y; unit.drawX = tile.x; unit.drawY = tile.y;
    unit.moved = true; sfx.select();
    log(unit.name + ' shadowsteps across the vale.', 'warn');
    await wait(300);
    unit.cooldown = 3; unit.acted = false; // may still strike after stepping
    state.mode = 'normal'; state.busy = false;
    selectUnit(unit); checkEnd();
    return;
  } else { state.busy = false; return; }
  unit.acted = true; unit.cooldown = 3;
  state.mode = 'normal'; state.busy = false;
  checkEnd();
  if (!state.over) { selectUnit(unit.hp > 0 ? unit : null); checkAutoAdvance(); }
}

function waitUnit(unit) {
  unit.moved = true; unit.acted = true;
  log(unit.name + ' holds position.', '');
  selectUnit(unit);
  checkAutoAdvance();
}

// If every hero is spent, nudge the player; never auto-end without consent.
function checkAutoAdvance() {
  const ready = living(state.units, 'player').filter((u) => !(u.moved && u.acted));
  if (ready.length && state.selected && state.selected.moved && state.selected.acted) {
    selectUnit(ready[0]);
  }
  refreshPanels();
}

// ---------- enemy phase ----------
async function runEnemyPhase() {
  state.phase = 'enemy'; state.selected = null; state.reach = null;
  state.forecastTarget = null; state.busy = true;
  showBanner('ENEMY PHASE');
  sfx.phase();
  refreshPanels();
  await wait(850);
  for (const foe of enemyActivationOrder(state.units)) {
    if (state.over) break;
    if (foe.hp <= 0) continue;
    if (foe.stunned) {
      foe.stunned = false;
      addFloater(foe, 'STUNNED', '#ffe066', 'phase lost', false);
      log(foe.name + ' is stunned and cannot act.', 'good');
      foe.moved = true; foe.acted = true;
      refreshPanels();
      await wait(550);
      continue;
    }
    const plan = planEnemyActivation(foe, state.units);
    if (plan && (plan.x !== foe.x || plan.y !== foe.y)) {
      await animateMove(foe, pathTo(plan.reach, foe, plan.x, plan.y));
    }
    foe.moved = true;
    refreshPanels();
    if (plan && plan.attack && plan.attack.target.hp > 0) {
      await performAttack(foe, plan.attack.target);
    }
    foe.acted = true;
    refreshPanels();
    await wait(260);
    checkEnd();
  }
  state.busy = false;
  if (!state.over) startPlayerPhase();
}

function startPlayerPhase() {
  state.round++;
  state.phase = 'player';
  for (const u of state.units) {
    u.moved = false; u.acted = false;
    if (u.cooldown > 0) u.cooldown--;
  }
  if (state.round > 12) {
    endGame(false, 'Twelve rounds pass and Captain Vhar still holds the ford. The vale is lost — this time.');
    return;
  }
  showBanner('ROUND ' + state.round + ' — YOUR PHASE');
  sfx.phase();
  log('— Round ' + state.round + ': your phase. ' +
    living(state.units, 'enemy').length + ' foes remain. —', 'warn');
  const first = living(state.units, 'player')[0];
  selectUnit(first || null);
}

function showBanner(text) {
  if (shotMode) return;
  els.phaseBanner.innerHTML = '<span>' + text + '</span>';
  els.phaseBanner.classList.remove('hidden');
  setTimeout(() => els.phaseBanner.classList.add('hidden'), 1050);
}

function checkEnd() {
  if (state.over) return;
  if (living(state.units, 'enemy').length === 0) {
    endGame(true, 'The warband breaks and flees across the river. The Ember Standard still flies over the Cinder Vale.');
  } else if (living(state.units, 'player').length === 0) {
    endGame(false, 'Your company has fallen at the ford. The standard sinks into the river mist.');
  }
}
function endGame(won, text) {
  state.over = true; state.phase = 'over';
  if (won) sfx.victory(); else sfx.defeat();
  els.endOverlay.innerHTML =
    '<div class="end-card"><h2>' + (won ? '★ VICTORY ★' : 'DEFEAT') + '</h2>' +
    '<p>' + text + '</p>' +
    '<p>Rounds fought: <strong>' + state.round + '</strong> · Foes defeated: <strong>' +
    state.kills + '/8</strong> · Heroes fallen: <strong>' + state.losses + '/5</strong></p>' +
    '<button type="button" id="againBtn">↻ Play again</button></div>';
  els.endOverlay.classList.remove('hidden');
  document.getElementById('againBtn').addEventListener('click', () => newGame());
  refreshPanels();
}

// ---------- side panels ----------
function refreshPanels() {
  renderRoundBadge();
  renderInitiative();
  renderUnitCard(state.inspected || state.selected);
  renderForecast();
  renderActions();
  const foeCount = living(state.units, 'enemy').length;
  els.hint.textContent = state.over ? 'Battle over — play again?'
    : state.phase === 'enemy' ? 'Enemy phase — the warband answers…'
    : state.mode === 'ability' && state.selected
      ? state.selected.ability + ': choose a highlighted target (Esc cancels)'
    : state.selected
      ? state.selected.name + ' selected · blue = move · red ⚔ = attack · ' + foeCount + ' foes left'
      : 'Select a blue unit — ' + foeCount + ' foes remain';
}
function renderRoundBadge() {
  const label = state.over ? 'BATTLE OVER'
    : 'ROUND ' + state.round + ' · ' + (state.phase === 'player' ? 'YOUR PHASE' : 'ENEMY PHASE');
  els.roundBadge.textContent = label;
  els.roundBadge.classList.toggle('enemy', state.phase === 'enemy');
  els.endPhaseBtn.disabled = state.phase !== 'player' || state.busy || state.over;
}
function renderInitiative() {
  els.initiativeTrack.innerHTML = '';
  for (const u of initiativeOrder(state.units)) {
    const chip = document.createElement('div');
    chip.className = 'init-chip ' + u.side +
      (u.hp <= 0 ? ' dead' : (u.moved && u.acted ? ' acted' : '')) +
      (state.selected === u ? ' current' : '');
    chip.innerHTML = '<span class="dot">' + u.glyph + '</span>' +
      u.name.replace(/^(Ser|Mother|Captain|Spearman|Crossbow) /, '').replace('Ash Sister', 'Ash') +
      ' <small>' + u.speed + '</small>';
    chip.title = u.name + ' — ' + u.label + ', ' + u.hp + '/' + u.maxHp + ' HP';
    els.initiativeTrack.appendChild(chip);
  }
}
function renderUnitCard(unit) {
  if (!unit) {
    els.unitCard.innerHTML = '<h2>Company</h2><p class="forecast-empty">' +
      'Click a blue hero to command them, or a red foe to inspect its threat range.</p>';
    return;
  }
  const frac = Math.max(0, unit.hp / unit.maxHp);
  const ground = terrainAt(unit.x, unit.y);
  els.unitCard.innerHTML =
    '<div class="unit-head"><div class="unit-portrait" style="background:' + unit.color + '">' +
    unit.glyph + '</div><div><h3>' + unit.name + '</h3><div class="cls">' +
    unit.label + ' · ' + (unit.side === 'player' ? 'Your company' : 'Warband') +
    ' · on ' + ground.name + (ground.cover ? ' (cover −' + ground.cover + '%)' : '') +
    '</div></div></div>' +
    '<div class="hpbar' + (frac <= 0.3 ? ' low' : '') + '"><i style="width:' + (frac * 100) + '%"></i></div>' +
    '<div class="hp-text">HP <strong>' + unit.hp + ' / ' + unit.maxHp + '</strong> · ' +
    unit.weapon + (unit.stunned ? ' · <strong>STUNNED</strong>' : '') + '</div>' +
    '<div class="stat-grid">' +
    stat(unit.atk, 'Attack') + stat(unit.def, 'Defence') +
    stat(unit.move, 'Move') + stat(unit.rangeMin + '–' + unit.rangeMax, 'Range') +
    stat(unit.speed, 'Speed') + stat(unit.hit + '%', 'Hit') +
    stat(unit.crit + '%', 'Crit') + stat(unit.moved && unit.acted ? 'Done' : 'Ready', 'Status') +
    '</div><div class="ability-line">★ ' + unit.abilityText +
    (unit.side === 'player' && unit.cooldown > 0 ? ' (ready in ' + unit.cooldown + ' rounds)' : '') +
    '</div>';
  function stat(v, label) { return '<div class="stat"><b>' + v + '</b><span>' + label + '</span></div>'; }
}
function renderForecast() {
  const sel = state.selected, target = state.forecastTarget;
  if (state.mode === 'ability' && sel) {
    els.forecastCard.innerHTML = '<h2>Ability — ' + sel.ability + '</h2>' +
      '<p class="forecast-empty">' + sel.abilityText +
      '<br><strong>Click a highlighted tile/foe to unleash it.</strong> Esc cancels.</p>';
    return;
  }
  if (!sel || !target || target.hp <= 0) {
    els.forecastCard.innerHTML = '<h2>Damage forecast</h2><p class="forecast-empty">' +
      'Hover or click a red foe in range to preview hit %, damage, crit and the ' +
      'counterattack — <strong>before</strong> you commit. Click again to strike.</p>';
    return;
  }
  const f = forecastAttack(sel, target, state.units);
  const counterHtml = f.counter
    ? '<div class="vs-side"><div class="who">' + target.name + ' counters</div>' +
      '<div class="big">' + f.counter.damage + ' dmg</div><div class="sub">' +
      f.counter.hit + '% to hit you back</div></div>'
    : '<div class="vs-side"><div class="who">No counter</div><div class="big">—</div>' +
      '<div class="sub">out of their reach</div></div>';
  els.forecastCard.innerHTML = '<h2>Damage forecast — click foe again to strike</h2>' +
    '<div class="vs-row"><div class="vs-side"><div class="who">' + sel.name + '</div>' +
    '<div class="big">' + f.damage + ' dmg</div><div class="sub">' + f.hit + '% hit · ' +
    f.crit + '% crit (' + f.critDamage + ')</div></div><div class="vs-mid">⚔</div>' +
    counterHtml + '</div>' +
    '<ul class="forecast-reasons">' + f.reasons.map((r) => '<li>' + r + '</li>').join('') + '</ul>' +
    '<div class="forecast-verdict' + (f.counter && f.counter.damage >= sel.hp ? ' bad' : '') + '">' +
    (f.lethal ? '☠ Lethal — this can finish ' + target.name + '!'
      : 'Expected damage ' + f.expected + ' · ' + target.name + ' at ' + target.hp + ' HP') +
    (f.counter && f.counter.damage >= sel.hp ? ' ⚠ Counter could kill ' + sel.name + '!' : '') +
    '</div>';
}
function renderActions() {
  const sel = state.selected;
  els.actionButtons.innerHTML = '';
  const mk = (label, fn, disabled, armed) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.disabled = !!disabled;
    if (armed) b.classList.add('armed');
    b.addEventListener('click', fn);
    els.actionButtons.appendChild(b);
  };
  if (sel && state.phase === 'player' && !state.over) {
    mk('⚔ Attack', () => { state.mode = 'normal'; refreshPanels(); },
      sel.acted, state.mode === 'normal');
    mk('★ ' + sel.ability + (sel.cooldown ? ' (' + sel.cooldown + ')' : ''),
      () => { state.mode = state.mode === 'ability' ? 'normal' : 'ability'; refreshPanels(); },
      sel.acted || sel.cooldown > 0, state.mode === 'ability');
    mk('⛨ Wait', () => waitUnit(sel), sel.moved && sel.acted, false);
  } else {
    mk('Select a hero', () => {}, true, false);
  }
}

// ---------- input intents ----------
function onTile(tile) {
  if (state.busy || state.over || state.phase !== 'player') return;
  state.cursor = tile;
  const clicked = unitAt(state.units, tile.x, tile.y);
  const sel = state.selected;

  if (state.mode === 'ability' && sel) {
    const legal = abilityTilesFor(sel).some((t) => t.x === tile.x && t.y === tile.y);
    if (legal) { doAbility(sel, tile); return; }
    state.mode = 'normal'; refreshPanels(); return;
  }
  if (clicked && clicked.side === 'player') { selectUnit(clicked); return; }
  if (sel && clicked && clicked.side === 'enemy' && !sel.acted &&
      canHitFrom(sel, sel.x, sel.y, clicked)) {
    if (state.forecastTarget === clicked) { doAttack(sel, clicked); return; }
    state.forecastTarget = clicked; state.inspected = clicked;
    sfx.select(); refreshPanels(); return;
  }
  if (sel && !sel.moved && state.reach && state.reach.dist.has(tileKey(tile.x, tile.y)) &&
      !(tile.x === sel.x && tile.y === sel.y)) {
    doMove(sel, tile.x, tile.y); return;
  }
  if (clicked) { // inspect any unit + show a foe's threat range
    state.inspected = clicked;
    if (clicked.side === 'enemy') state.selected = null, state.reach = null;
    refreshPanels(); return;
  }
  state.forecastTarget = null; refreshPanels();
}
function onHover(tile) {
  state.hover = tile;
  if (!tile || state.busy) return;
  if (state.mode === 'ability' && state.selected && state.selected.classKey === 'mage') {
    if (manhattan(state.selected, tile) <= 3) state.abilityCenter = tile;
  }
  const sel = state.selected;
  if (sel && state.phase === 'player' && !sel.acted) {
    const foe = unitAt(state.units, tile.x, tile.y);
    if (foe && foe.side === 'enemy' && canHitFrom(sel, sel.x, sel.y, foe)) {
      if (state.forecastTarget !== foe) { state.forecastTarget = foe; renderForecast(); }
    }
  }
}
function onConfirm() { if (state.cursor) onTile({ ...state.cursor }); }
function onCancel() {
  if (state.mode === 'ability') { state.mode = 'normal'; refreshPanels(); return; }
  state.forecastTarget = null; selectUnit(null);
}
function cycleUnit() {
  const ready = living(state.units, 'player').filter((u) => !(u.moved && u.acted));
  if (!ready.length) return;
  const idx = ready.indexOf(state.selected);
  selectUnit(ready[(idx + 1) % ready.length]);
}

bindInput(canvas, {
  onTile, onHover, onConfirm, onCancel, onCycleUnit: cycleUnit,
  onCursorMove(dx, dy) {
    state.cursor = {
      x: Math.max(0, Math.min(COLS - 1, state.cursor.x + dx)),
      y: Math.max(0, Math.min(ROWS - 1, state.cursor.y + dy)),
    };
    onHover(state.cursor);
  },
  onEndPhase() {
    if (state.phase === 'player' && !state.busy && !state.over) runEnemyPhase();
  },
  onWait() { if (state.selected && state.phase === 'player' && !state.busy) waitUnit(state.selected); },
  onHelp() { els.helpOverlay.classList.toggle('hidden'); },
});
els.endPhaseBtn.addEventListener('click', () => {
  if (state.phase === 'player' && !state.busy && !state.over) runEnemyPhase();
});
document.getElementById('restartBtn').addEventListener('click', () => newGame());
document.getElementById('helpBtn').addEventListener('click', () => els.helpOverlay.classList.remove('hidden'));
document.getElementById('helpClose').addEventListener('click', () => els.helpOverlay.classList.add('hidden'));
document.getElementById('soundBtn').addEventListener('click', (e) => {
  setSoundEnabled(!soundEnabled());
  e.target.textContent = soundEnabled() ? '♪ Sound on' : '♪ Sound off';
});

// ---------- render loop ----------
let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastTime); lastTime = now;
  state.time = now;
  for (const u of state.units) {
    u.drawX += (u.x - u.drawX) * Math.min(1, dt / 70);
    u.drawY += (u.y - u.drawY) * Math.min(1, dt / 70);
    if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / 380);
  }
  if (!shotMode) { // staged shots freeze feedback mid-air for the camera
    for (const f of state.floaters) f.t += dt / 1700;
    state.floaters = state.floaters.filter((f) => f.t < 1);
  }
  const sel = state.selected;
  const hoverPath = sel && state.reach && state.hover &&
    state.reach.dist.has(tileKey(state.hover.x, state.hover.y))
    ? pathTo(state.reach, sel, state.hover.x, state.hover.y) : null;
  drawBoard(ctx, {
    units: state.units, selected: sel, reach: state.reach, hover: state.hover,
    cursor: state.cursor, mode: state.mode, time: now, phase: state.phase,
    attackable: state.mode === 'normal' ? currentAttackable() : [],
    abilityTiles: abilityTilesFor(sel),
    dangerTiles: state.inspected && state.inspected.side === 'enemy' && !sel
      ? threatenedTiles(state.inspected, state.units) : [],
    pathPreview: hoverPath,
    floaters: state.floaters, projectiles: state.projectiles,
  });
  requestAnimationFrame(frame);
}

// ---------- game setup + staged screenshot states ----------
function place(unit, x, y, hp) {
  unit.x = x; unit.y = y; unit.drawX = x; unit.drawY = y;
  if (hp !== undefined) unit.hp = hp;
}
function byName(name) { return state.units.find((u) => u.name === name); }

// Mid-battle staging shared by cover/combat/ability shots: the company has
// pushed to the ford, both sides bloodied, heroes in striking distance.
function stageMidBattle() {
  state.round = 3;
  place(byName('Ser Bram'), 6, 4, 27);
  place(byName('Wren'), 4, 1, 22);            // on the hill: +range
  place(byName('Isolde'), 5, 6, 16);
  place(byName('Mother Pell'), 5, 4, 24);
  place(byName('Fenn'), 6, 6, 19);
  place(byName('Captain Vhar'), 8, 4, 31);
  place(byName('Ghor'), 7, 4, 18);            // on the ford, Bram's target
  place(byName('Spearman Ulf'), 8, 5, 26);
  place(byName('Spearman Rook'), 9, 6, 14);
  place(byName('Crossbow Sable'), 9, 1, 20);  // hilltop crossbow
  place(byName('Ash Sister'), 9, 3, 19);
  place(byName('Fang'), 8, 7, 11);
  place(byName('Briar'), 9, 7, 18);
  byName('Fenn').moved = true; byName('Fenn').acted = true; // greyed in turn order
  log('Fenn darts in and cuts Fang for 7 — then slips back.', 'good');
  log('Crossbow Sable misses Wren (rolled 71 vs 61% — forest cover −25%).', 'warn');
  log('— Round 3: your phase. 8 foes remain. —', 'warn');
}

function stageShot(kind) {
  if (kind === 'cover') {
    stageMidBattle();
    const bram = byName('Ser Bram');
    selectUnit(bram);
    state.hover = { x: 5, y: 3 };
    state.forecastTarget = byName('Ghor');   // forecast panel filled
    state.inspected = bram;
    refreshPanels();
  } else if (kind === 'combat') {
    stageMidBattle();
    place(byName('Crossbow Sable'), 8, 1, 17); // in Wren's hill-extended range (4)
    const wren = byName('Wren');
    selectUnit(wren);
    state.forecastTarget = byName('Crossbow Sable');
    state.inspected = wren;
    state.projectiles.push({ x: 6.4, y: 1, dx: 1, dy: 0, t: 0.55, color: '#ffe9b0' });
    state.floaters.push(
      { x: 7, y: 4, text: '-9', color: '#ff6b5e', sub: 'Ser Bram hits!', big: false, t: 0.55 },
      { x: 8, y: 7, text: 'CRIT -13', color: '#ffd60a', sub: 'Fenn strikes from flank', big: true, t: 0.35 },
      { x: 4, y: 1, text: 'MISS', color: '#dfe6f2', sub: 'forest cover −25%', big: false, t: 0.5 },
      { x: 5, y: 4, text: '+14 HP', color: '#8ce99a', sub: 'Mend', big: false, t: 0.65 });
    byName('Ghor').flash = 0.8;
    log('Ser Bram hits Ghor for 9 (18/34 HP left).', 'good');
    log('Fenn CRITS Fang for 13 — flanking by Isolde +15% hit, +2 dmg.', 'good');
    refreshPanels();
  } else if (kind === 'ability') {
    stageMidBattle();
    place(byName('Spearman Ulf'), 8, 5, 20);
    place(byName('Ash Sister'), 8, 3, 15);
    const isolde = byName('Isolde');
    place(isolde, 6, 5, 16);
    place(byName('Fenn'), 4, 7, 19);
    selectUnit(isolde);
    state.mode = 'ability';
    state.abilityCenter = { x: 8, y: 4 };    // blast covers Vhar, Ulf, Ash Sister
    state.inspected = isolde;
    log('Isolde raises her cinder staff — Ember Nova ready.', 'warn');
    refreshPanels();
  } else if (kind === 'victory') {
    state.round = 7;
    place(byName('Ser Bram'), 10, 4, 19);
    place(byName('Wren'), 9, 2, 14);
    place(byName('Isolde'), 10, 6, 9);
    place(byName('Mother Pell'), 10, 5, 21);
    place(byName('Fenn'), 11, 4, 12);
    for (const foe of living(state.units, 'enemy')) foe.hp = 0;
    state.kills = 8; state.losses = 0;
    log('Captain Vhar falls! The warband breaks and flees.', 'good');
    selectUnit(byName('Ser Bram'));
    endGame(true, 'The warband breaks and flees across the river. The Ember Standard still flies over the Cinder Vale.');
  }
}

function newGame() {
  state.units = freshRoster();
  state.round = 1; state.phase = 'player'; state.busy = false; state.over = false;
  state.floaters = []; state.projectiles = []; state.kills = 0; state.losses = 0;
  els.endOverlay.classList.add('hidden');
  els.battleLog.innerHTML = '';
  log('Captain Vhar\'s warband holds the ford. Rout all 8 foes!', 'warn');
  log('Tip: put Wren on a hill (+1 range) and Bram in the forest (cover).', '');
  if (shotMode) stageShot(shotMode);
  else selectUnit(byName('Ser Bram'));
  refreshPanels();
}

newGame();
requestAnimationFrame(frame);
