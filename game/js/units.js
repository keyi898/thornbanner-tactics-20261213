// units.js — unit classes, the two rosters, and fresh-battle construction.
// Every class has a distinct silhouette glyph, colour and battlefield job.

export const CLASSES = {
  knight:  { label: 'Knight',      glyph: '♞', color: '#2f7fd0', dark: '#1b4f86', hp: 36, atk: 11, def: 6, move: 4, rangeMin: 1, rangeMax: 1, speed: 6,  hit: 88, crit: 5,
             weapon: 'Oathblade', ability: 'Shield Slam', abilityText: 'Shield Slam: strike + STUN (foe loses next phase).' },
  archer:  { label: 'Archer',      glyph: '➶', color: '#2e9e5b', dark: '#1c6639', hp: 22, atk: 10, def: 2, move: 5, rangeMin: 2, rangeMax: 3, speed: 9,  hit: 86, crit: 12,
             weapon: 'Yew longbow', ability: 'Piercing Shot', abilityText: 'Piercing Shot: ignores forest/hill cover.' },
  mage:    { label: 'Ember Mage',  glyph: '✦', color: '#8e44ad', dark: '#5e2b73', hp: 20, atk: 13, def: 1, move: 4, rangeMin: 1, rangeMax: 2, speed: 7,  hit: 82, crit: 8,
             weapon: 'Cinder staff', ability: 'Ember Nova', abilityText: 'Ember Nova: 9 dmg to every foe in a 3×3 blast.' },
  cleric:  { label: 'Cleric',      glyph: '✚', color: '#e6b93d', dark: '#9a7a1e', hp: 24, atk: 7,  def: 3, move: 4, rangeMin: 1, rangeMax: 1, speed: 8,  hit: 84, crit: 3,
             weapon: 'Dawn mace', ability: 'Mend', abilityText: 'Mend: heal an ally within 3 tiles for 14 HP.' },
  scout:   { label: 'Scout',       glyph: '♟', color: '#16a3a3', dark: '#0d6666', hp: 24, atk: 9,  def: 3, move: 6, rangeMin: 1, rangeMax: 1, speed: 12, hit: 92, crit: 20,
             weapon: 'Twin daggers', ability: 'Shadowstep', abilityText: 'Shadowstep: teleport up to 4 tiles, then still act.' },
  brute:   { label: 'Brute',       glyph: '♜', color: '#c0392b', dark: '#7c2318', hp: 34, atk: 11, def: 4, move: 4, rangeMin: 1, rangeMax: 1, speed: 4,  hit: 80, crit: 6,
             weapon: 'Maul', ability: '—', abilityText: 'Slow, huge, hits like a falling gate.' },
  spear:   { label: 'Spearman',    glyph: '♝', color: '#d35400', dark: '#8a3700', hp: 26, atk: 10, def: 4, move: 5, rangeMin: 1, rangeMax: 1, speed: 7,  hit: 86, crit: 6,
             weapon: 'Boar spear', ability: '—', abilityText: 'Steady line infantry of the warband.' },
  crossbow:{ label: 'Crossbow',    glyph: '➹', color: '#a93226', dark: '#6e2018', hp: 20, atk: 11, def: 2, move: 4, rangeMin: 2, rangeMax: 3, speed: 6,  hit: 84, crit: 10,
             weapon: 'Crossbow', ability: '—', abilityText: 'Deadly from the hill; helpless up close.' },
  cultist: { label: 'Ash Cultist', glyph: '☾', color: '#7d3c98', dark: '#4e2560', hp: 19, atk: 12, def: 1, move: 4, rangeMin: 1, rangeMax: 2, speed: 8,  hit: 80, crit: 8,
             weapon: 'Ash hex', ability: '—', abilityText: 'Burns the vale one hex at a time.' },
  hound:   { label: 'War Hound',   glyph: '♞', color: '#935116', dark: '#5f340c', hp: 18, atk: 8,  def: 2, move: 7, rangeMin: 1, rangeMax: 1, speed: 13, hit: 90, crit: 10,
             weapon: 'Fangs', ability: '—', abilityText: 'Fastest thing on the field. Guard your mage.' },
  captain: { label: 'War Captain', glyph: '♛', color: '#922b21', dark: '#5c1a13', hp: 38, atk: 12, def: 6, move: 5, rangeMin: 1, rangeMax: 1, speed: 9,  hit: 90, crit: 12,
             weapon: 'Vhar\'s axe', ability: '—', abilityText: 'Captain Vhar. Break him and the warband breaks.' },
};

let nextId = 1;
export function makeUnit(classKey, name, side, x, y) {
  const c = CLASSES[classKey];
  return {
    id: nextId++, classKey, name, side, x, y,
    label: c.label, glyph: c.glyph, color: c.color, dark: c.dark,
    hp: c.hp, maxHp: c.hp, atk: c.atk, def: c.def, move: c.move,
    rangeMin: c.rangeMin, rangeMax: c.rangeMax, speed: c.speed,
    hit: c.hit, crit: c.crit, weapon: c.weapon,
    ability: c.ability, abilityText: c.abilityText,
    moved: false, acted: false, cooldown: 0, stunned: false,
    drawX: x, drawY: y, flash: 0, lungeX: 0, lungeY: 0,
  };
}

// The opening deployment: company on the west bank, warband holding the ford.
export function freshRoster() {
  nextId = 1;
  return [
    makeUnit('knight', 'Ser Bram', 'player', 3, 4),
    makeUnit('archer', 'Wren', 'player', 1, 2),
    makeUnit('mage', 'Isolde', 'player', 1, 6),
    makeUnit('cleric', 'Mother Pell', 'player', 2, 4),
    makeUnit('scout', 'Fenn', 'player', 3, 6),
    makeUnit('captain', 'Captain Vhar', 'enemy', 9, 4),
    makeUnit('brute', 'Ghor', 'enemy', 8, 3),
    makeUnit('spear', 'Spearman Ulf', 'enemy', 8, 5),
    makeUnit('spear', 'Spearman Rook', 'enemy', 10, 6),
    makeUnit('crossbow', 'Crossbow Sable', 'enemy', 9, 1),
    makeUnit('cultist', 'Ash Sister', 'enemy', 10, 3),
    makeUnit('hound', 'Fang', 'enemy', 8, 7),
    makeUnit('hound', 'Briar', 'enemy', 9, 7),
  ];
}

export function living(units, side) {
  return units.filter((u) => u.hp > 0 && (!side || u.side === side));
}
// Turn-order strip: fastest first, name breaks ties so it never jitters.
export function initiativeOrder(units) {
  return [...units].sort((a, b) => b.speed - a.speed || a.name.localeCompare(b.name));
}
export function isExhausted(unit) { return unit.moved && unit.acted; }
