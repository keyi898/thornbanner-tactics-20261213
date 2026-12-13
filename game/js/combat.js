// combat.js — the damage forecast and strike resolution. The forecast is
// the heart of the game feel: every modifier is named, so a miss always
// explains itself ("forest cover −25%", "flanking +15%").
import { terrainAt, manhattan, canHitFrom } from './board.js';

// An ally of the attacker standing beside the defender = flanking.
export function flankersFor(attacker, defender, units) {
  return units.filter((u) =>
    u.hp > 0 && u.side === attacker.side && u !== attacker &&
    manhattan(u, defender) === 1);
}

// Full forecast for attacker striking defender from (fromX, fromY).
// opts.ignoreCover for Piercing Shot. Returns hit%, damage, crit%, the
// counterattack forecast (or null) and human-readable reasons.
export function forecastAttack(attacker, defender, units, fromX, fromY, opts = {}) {
  const fx = fromX === undefined ? attacker.x : fromX;
  const fy = fromY === undefined ? attacker.y : fromY;
  const reasons = [];
  let hit = attacker.hit;
  reasons.push(attacker.weapon + ' base ' + attacker.hit + '%');

  const defenderGround = terrainAt(defender.x, defender.y);
  if (defenderGround.cover > 0 && manhattan({ x: fx, y: fy }, defender) > 1) {
    if (opts.ignoreCover) {
      reasons.push('Piercing Shot ignores ' + defenderGround.name.toLowerCase() + ' cover');
    } else {
      hit -= defenderGround.cover;
      reasons.push(defenderGround.name + ' cover −' + defenderGround.cover + '%');
    }
  }
  const attackerGround = terrainAt(fx, fy);
  if (attackerGround.highGround && attacker.rangeMax > 1) {
    hit += 10;
    reasons.push('High ground +10% hit, +1 range');
  }
  const flankers = flankersFor(attacker, defender, units);
  let flankBonus = 0;
  if (flankers.length) {
    hit += 15; flankBonus = 2;
    reasons.push('Flanking by ' + flankers[0].name + ' +15% hit, +2 dmg');
  }
  hit = Math.max(5, Math.min(100, hit));

  const damage = Math.max(1, attacker.atk - defender.def + flankBonus);
  const critDamage = damage + Math.ceil(damage / 2);

  // Counterattack: only if the defender survives and can reach back.
  let counter = null;
  const ghost = { ...attacker, x: fx, y: fy };
  if (!opts.noCounter && canHitFrom(defender, defender.x, defender.y, ghost)) {
    let cHit = defender.hit;
    if (attackerGround.cover > 0 && manhattan(defender, ghost) > 1) cHit -= attackerGround.cover;
    counter = {
      hit: Math.max(5, Math.min(100, cHit)),
      damage: Math.max(1, defender.atk - attacker.def),
    };
  }
  return {
    hit, damage, crit: attacker.crit, critDamage, counter, reasons,
    lethal: damage >= defender.hp,
    expected: Math.round((hit / 100) * (damage + (attacker.crit / 100) * (critDamage - damage)) * 10) / 10,
  };
}

// Roll one strike. rng is injected so screenshot staging stays deterministic.
// Returns { outcome: 'hit'|'crit'|'miss', damage, text } — text feeds the log
// and the floating combat feedback.
export function resolveStrike(attacker, defender, forecast, rng) {
  const roll = Math.floor(rng() * 100) + 1;
  if (roll > forecast.hit) {
    return { outcome: 'miss', damage: 0, roll,
      text: attacker.name + ' misses ' + defender.name + ' (rolled ' + roll + ' vs ' + forecast.hit + '% — ' +
        forecast.reasons[forecast.reasons.length - 1] + ')' };
  }
  const critRoll = Math.floor(rng() * 100) + 1;
  const isCrit = critRoll <= forecast.crit;
  const damage = isCrit ? forecast.critDamage : forecast.damage;
  defender.hp = Math.max(0, defender.hp - damage);
  defender.flash = 1;
  return {
    outcome: isCrit ? 'crit' : 'hit', damage, roll,
    text: attacker.name + (isCrit ? ' CRITS ' : ' hits ') + defender.name +
      ' for ' + damage + ' (' + defender.hp + '/' + defender.maxHp + ' HP left)',
  };
}

// Deterministic RNG (mulberry32) so staged screenshots and replays agree.
export function seededRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
