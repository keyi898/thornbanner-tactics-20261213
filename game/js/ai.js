// ai.js — warband brain. Each foe scores every tile it can reach: damage it
// can deal (preferring kills and wounded targets), cover it can hide in,
// distance it closes, and the danger it would stand in. Then it moves and
// strikes. Sensible, readable, and it uses the terrain like the player can.
import { reachableTiles, canHitFrom, terrainAt, manhattan, tileKey } from './board.js';
import { forecastAttack } from './combat.js';
import { living } from './units.js';

// How much expected damage the player's living units could deal to a foe
// standing on (x, y) next phase — the AI avoids suicidal tiles.
function dangerAt(foe, x, y, units) {
  let danger = 0;
  const ghost = { ...foe, x, y };
  for (const hero of living(units, 'player')) {
    if (canHitFrom(hero, hero.x, hero.y, ghost)) {
      danger += forecastAttack(hero, ghost, units).expected;
    }
  }
  return danger;
}

// Best attack available to `foe` from tile (x, y): { target, forecast, score }.
function bestAttackFrom(foe, x, y, units) {
  let best = null;
  for (const hero of living(units, 'player')) {
    if (!canHitFrom(foe, x, y, hero)) continue;
    const forecast = forecastAttack(foe, hero, units, x, y);
    let score = forecast.expected * 10;
    if (forecast.lethal) score += 120;                    // finish the wounded
    score += (1 - hero.hp / hero.maxHp) * 25;             // focus fire
    if (hero.classKey === 'mage' || hero.classKey === 'cleric') score += 14; // hunt the soft back line
    if (forecast.counter) score -= forecast.counter.damage * (forecast.counter.hit / 100) * 4;
    if (!best || score > best.score) best = { target: hero, forecast, score };
  }
  return best;
}

// Plan one foe's whole activation: { path, attack } for main.js to animate.
export function planEnemyActivation(foe, units) {
  const reach = reachableTiles(foe, units);
  const heroes = living(units, 'player');
  let best = null;
  for (const [key, cost] of reach.dist) {
    const [x, y] = key.split(',').map(Number);
    const attack = bestAttackFrom(foe, x, y, units);
    const nearest = Math.min(...heroes.map((h) => manhattan({ x, y }, h)));
    let score = 0;
    if (attack) score += 300 + attack.score;
    score += terrainAt(x, y).cover * 0.9;                  // take cover
    if (terrainAt(x, y).highGround && foe.rangeMax > 1) score += 18;
    score -= nearest * 6;                                  // close the distance
    score -= cost * 0.5;
    score -= dangerAt(foe, x, y, units) * (attack && attack.forecast.lethal ? 1.5 : 4.5);
    // Ranged foes keep their distance instead of hugging knights.
    if (foe.rangeMin > 1 && nearest <= 1) score -= 90;
    if (!best || score > best.score) best = { x, y, attack, score, reach };
  }
  return best;
}

// Order the warband acts in: stunned foes skip; the rest by Speed.
export function enemyActivationOrder(units) {
  return living(units, 'enemy').sort((a, b) => b.speed - a.speed);
}
export { tileKey };
