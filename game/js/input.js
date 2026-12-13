// input.js — mouse + keyboard. Translates raw events into board intents
// (hover tile, click tile, cursor move, confirm, cancel, end phase) that
// main.js interprets; no game rules live here.
import { COLS, ROWS, TILE } from './board.js';

export function tileFromEvent(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width, scaleY = canvas.height / rect.height;
  const x = Math.floor(((event.clientX - rect.left) * scaleX) / TILE);
  const y = Math.floor(((event.clientY - rect.top) * scaleY) / TILE);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}

export function bindInput(canvas, handlers) {
  canvas.addEventListener('mousemove', (e) => handlers.onHover(tileFromEvent(canvas, e)));
  canvas.addEventListener('mouseleave', () => handlers.onHover(null));
  canvas.addEventListener('click', (e) => {
    canvas.focus();
    const tile = tileFromEvent(canvas, e);
    if (tile) handlers.onTile(tile);
  });
  canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); handlers.onCancel(); });

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    const moves = {
      arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
      arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    };
    if (moves[key]) { e.preventDefault(); handlers.onCursorMove(moves[key][0], moves[key][1]); }
    else if (key === 'enter') { e.preventDefault(); handlers.onConfirm(); }
    else if (key === 'escape') handlers.onCancel();
    else if (key === 'e') handlers.onEndPhase();
    else if (key === ' ') { e.preventDefault(); handlers.onWait(); }
    else if (key === 'h') handlers.onHelp();
    else if (key === 'tab') { e.preventDefault(); handlers.onCycleUnit(); }
  });
}
