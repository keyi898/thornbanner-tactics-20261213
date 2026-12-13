// board.js — the Cinder Vale map: terrain table, grid queries, movement
// ranges (Dijkstra over terrain costs) and line-of-sight for ranged shots.

export const COLS = 12;
export const ROWS = 9;
export const TILE = 72; // canvas pixels per tile: 12*72=864, 9*72=648

// Terrain rules in one place so combat, AI and rendering all agree.
// cover: hit% penalty for a defender standing here. blocksShot: ruins stop arrows.
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, cover: 0, passable: true },
  'f': { name: 'Forest', cost: 2, cover: 25, passable: true },
  'h': { name: 'Hill', cost: 2, cover: 10, passable: true, highGround: true },
  '~': { name: 'River', cost: 99, cover: 0, passable: false },
  '=': { name: 'Ford', cost: 2, cover: 0, passable: true },
  '#': { name: 'Ruin wall', cost: 99, cover: 0, passable: false, blocksShot: true },
  'r': { name: 'Old road', cost: 1, cover: 0, passable: true },
};

// Hand-drawn map: a river splits the vale, one ford in the middle, forest
// flanks, hills for archers, ruins guarding the far bank. Player west, foe east.
const MAP_ROWS = [
  '..f....~..f.',
  '.f..h..~.h..',
  '....f..~..#.',
  '..#....~....',
  '.r.rrrr=rrr.',
  '....f..~....',
  '..h....~.f#.',
  '.f...f.~....',
  '..f....~..h.',
];

export function terrainAt(x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return TERRAIN['#'];
  return TERRAIN[MAP_ROWS[y][x]];
}
export function terrainChar(x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return '#';
  return MAP_ROWS[y][x];
}
export function inBounds(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS; }
export function manhattan(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
export function tileKey(x, y) { return x + ',' + y; }

// Living unit standing on a tile, or null. Corpses do not block.
export function unitAt(units, x, y) {
  return units.find((u) => u.hp > 0 && u.x === x && u.y === y) || null;
}

// Every tile a unit can end its move on, with the cheapest path cost and a
// parent pointer for drawing the route. Allies may be passed through but not
// stopped on; foes block entirely. This is the blue overlay.
export function reachableTiles(unit, units) {
  const dist = new Map();
  const parent = new Map();
  const start = tileKey(unit.x, unit.y);
  dist.set(start, 0);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > dist.get(tileKey(cur.x, cur.y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const ground = terrainAt(nx, ny);
      if (!ground.passable) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue; // foe blocks
      const nextCost = cur.cost + ground.cost;
      if (nextCost > unit.move) continue;
      const key = tileKey(nx, ny);
      if (dist.has(key) && dist.get(key) <= nextCost) continue;
      dist.set(key, nextCost);
      parent.set(key, tileKey(cur.x, cur.y));
      queue.push({ x: nx, y: ny, cost: nextCost });
    }
  }
  // Stopping on an occupied tile is illegal even if passing through is fine.
  for (const key of [...dist.keys()]) {
    const [x, y] = key.split(',').map(Number);
    const occupant = unitAt(units, x, y);
    if (occupant && occupant !== unit) dist.delete(key);
  }
  return { dist, parent };
}

// Rebuild the tile-by-tile route from a reachableTiles parent map.
export function pathTo(reach, unit, x, y) {
  const path = [];
  let key = tileKey(x, y);
  const start = tileKey(unit.x, unit.y);
  while (key && key !== start) {
    const [px, py] = key.split(',').map(Number);
    path.unshift({ x: px, y: py });
    key = reach.parent.get(key);
  }
  path.unshift({ x: unit.x, y: unit.y });
  return path;
}

// Bresenham line between tile centres; a ruin wall strictly between the two
// tiles blocks the shot. Adjacent (melee) attacks are never blocked.
export function hasLineOfSight(from, to) {
  if (manhattan(from, to) <= 1) return true;
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - from.x), dy = Math.abs(to.y - from.y);
  const sx = from.x < to.x ? 1 : -1, sy = from.y < to.y ? 1 : -1;
  let err = dx - dy, guard = 0;
  while (!(x === to.x && y === to.y) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === to.x && y === to.y) break;
    if (terrainAt(x, y).blocksShot) return false;
  }
  return true;
}

// Weapon reach from a tile: hills stretch ranged weapons by one.
export function weaponRangeAt(unit, x, y) {
  const bonus = unit.rangeMax > 1 && terrainAt(x, y).highGround ? 1 : 0;
  return { min: unit.rangeMin, max: unit.rangeMax + bonus };
}
export function canHitFrom(unit, fromX, fromY, target) {
  const d = Math.abs(fromX - target.x) + Math.abs(fromY - target.y);
  const range = weaponRangeAt(unit, fromX, fromY);
  if (d < range.min || d > range.max) return false;
  return hasLineOfSight({ x: fromX, y: fromY }, target);
}

// Tiles threatened by a unit standing where it is (the red danger overlay).
export function threatenedTiles(unit, units) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (canHitFrom(unit, unit.x, unit.y, { x, y })) tiles.push({ x, y });
  }
  return tiles;
}
