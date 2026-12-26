/* ============================================================
   Tetromino definitions, SRS rotation + wall kicks, 7-bag RNG
   ============================================================ */
const PIECE_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

const BASE_SHAPES = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
};

function rotateCW(m) {
  const n = m.length;
  return m.map((row, r) => row.map((_, c) => m[n - 1 - c][r]));
}

/* SHAPES[type][rotation] = matrix */
const SHAPES = {};
for (const t of PIECE_TYPES) {
  const states = [BASE_SHAPES[t]];
  for (let i = 1; i < 4; i++) states.push(rotateCW(states[i - 1]));
  SHAPES[t] = states;
}

/* SRS kick data (x right, y UP as in the guideline) */
const KICKS_JLSTZ = {
  '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]]
};
const KICKS_I = {
  '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]]
};
function getKicks(type, from, to) {
  if (type === 'O') return [[0, 0]];
  const table = type === 'I' ? KICKS_I : KICKS_JLSTZ;
  // convert to screen coords (y down)
  return table[from + '>' + to].map(([x, y]) => [x, -y]);
}

/* 7-bag randomiser: every piece appears once per 7 */
class Bag {
  constructor() { this.queue = []; }
  refill() {
    const b = PIECE_TYPES.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    this.queue.push(...b);
  }
  next() { if (this.queue.length < 8) this.refill(); return this.queue.shift(); }
  peek(n) { while (this.queue.length < n + 1) this.refill(); return this.queue.slice(0, n); }
}

/* Draws a piece centred into a small preview canvas area */
function drawMiniPiece(ctx, type, cx, cy, cell, color, alpha = 1, style = 'solid') {
  const m = SHAPES[type][0];
  let minX = 9, maxX = -1, minY = 9, maxY = -1;
  m.forEach((row, y) => row.forEach((v, x) => { if (v) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); } }));
  const w = (maxX - minX + 1) * cell, h = (maxY - minY + 1) * cell;
  m.forEach((row, y) => row.forEach((v, x) => {
    if (v) Sprites.draw(ctx, color, cx - w / 2 + (x - minX) * cell, cy - h / 2 + (y - minY) * cell, cell, style, alpha);
  }));
}
