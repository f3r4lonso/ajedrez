/* ============================================================
   Ajedrez - Reglas clasicas + Enroque + Sonido
   ============================================================ */

import { colorNames, say, showResult } from './board.js';

const $ = (id) => document.getElementById(id);
let boardView;

// Niveles de la IA (motor Stockfish). elo = null => fuerza maxima.
//   blunder: probabilidad de jugar una jugada legal al azar (solo Novato).
//   fallbackDepth: profundidad del minimax interno si Stockfish no esta disponible.
const AI_LEVELS = {
  novice: {
    label: 'Novice',
    skill: 0,
    elo: null,
    depth: 1,
    movetime: 0,
    blunder: 0.2,
    fallbackDepth: 1,
  },
  intermediate: {
    label: 'Intermediate',
    skill: 20,
    elo: 1600,
    depth: 0,
    movetime: 250,
    blunder: 0,
    fallbackDepth: 2,
  },
  advanced: {
    label: 'Advanced',
    skill: 20,
    elo: 2200,
    depth: 0,
    movetime: 600,
    blunder: 0,
    fallbackDepth: 2,
  },
  pro: {
    label: 'Professional',
    skill: 20,
    elo: null,
    depth: 0,
    movetime: 1800,
    blunder: 0,
    fallbackDepth: 3,
  },
};
let aiLevel = 'advanced';

const ROWS = 8,
  COLS = 8;
const AI_DEPTH = 2;
const MATE_SCORE = 100000;
const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

let board = []; // null o {player, type, hasMoved}
let turn = 'w';
let selected = null; // {r, c}
let gameOver = false;
let captured = { w: 0, b: 0 };
let lastMove = null;
let audioCtx = null;
let started = false;
let resultMessage = '';

// 'pvp' = 1 vs 1 | 'pve' = 1 vs IA | 'eve' = IA vs IA
let mode = 'pve';
let playerColor = 'w';
const DEFAULT_AI_SPEED_MS = 800;
let aiSpeed = DEFAULT_AI_SPEED_MS;
let aiTimer = null;
let aiThinking = false;

const PROMOTIONS = ['q', 'r', 'b', 'n'];
const WIN_POINTS = 1000;
const CAPTURE_POINTS = 50;
const DRAW_POINTS = 300;

// ============ SONIDO ============
export function initAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!audioCtx) {
    try {
      audioCtx = new Audio();
    } catch {
      return;
    }
  }
  // iOS y algunos navegadores dejan el audio suspendido hasta un toque.
  if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
}

let noiseBuffer;

// One wooden knock: a filtered noise burst (the click) plus a short low body.
function woodKnock(at, level, pitch) {
  if (!noiseBuffer) {
    const length = Math.floor(audioCtx.sampleRate * 0.12);
    noiseBuffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  const click = audioCtx.createBufferSource();
  click.buffer = noiseBuffer;
  const band = audioCtx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = pitch * 9;
  band.Q.value = 1.4;
  const clickGain = audioCtx.createGain();
  clickGain.gain.setValueAtTime(level, at);
  clickGain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
  click.connect(band);
  band.connect(clickGain);
  clickGain.connect(audioCtx.destination);
  click.start(at);
  click.stop(at + 0.06);

  const body = audioCtx.createOscillator();
  const bodyGain = audioCtx.createGain();
  body.type = 'sine';
  body.frequency.setValueAtTime(pitch, at);
  body.frequency.exponentialRampToValueAtTime(pitch * 0.5, at + 0.09);
  bodyGain.gain.setValueAtTime(level * 0.9, at);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, at + 0.11);
  body.connect(bodyGain);
  bodyGain.connect(audioCtx.destination);
  body.start(at);
  body.stop(at + 0.12);
}

export function playSound(type) {
  if (!audioCtx || audioCtx.state !== 'running' || document.hidden) return;
  const t = audioCtx.currentTime;
  if (type === 'capture') {
    // The captured piece gets knocked aside, then the moving piece lands on the board.
    woodKnock(t, 0.32, 150 + Math.random() * 20);
    woodKnock(t + 0.055, 0.5, 190 + Math.random() * 25);
    return;
  }
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  if (type === 'move') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(330, t + 0.1);
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.start(t);
    osc.stop(t + 0.15);
  } else if (type === 'capture') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.linearRampToValueAtTime(150, t + 0.2);
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.start(t);
    osc.stop(t + 0.25);
  } else if (type === 'promote') {
    [520, 650, 780, 1040].forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.connect(g);
      g.connect(audioCtx.destination);
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.1, t + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.2);
      o.start(t + i * 0.08);
      o.stop(t + i * 0.08 + 0.2);
    });
  } else if (type === 'castle') {
    [400, 500, 600].forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.connect(g);
      g.connect(audioCtx.destination);
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.1, t + i * 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.1 + 0.2);
      o.start(t + i * 0.1);
      o.stop(t + i * 0.1 + 0.2);
    });
  } else if (type === 'tick') {
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.start(t);
    osc.stop(t + 0.07);
  } else if (type === 'gameover') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.linearRampToValueAtTime(100, t + 0.6);
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.6);
    osc.start(t);
    osc.stop(t + 0.6);
  }
}

// ============ TABLERO ============
function initBoard() {
  board = [];
  for (let r = 0; r < ROWS; r++) {
    board[r] = [];
    for (let c = 0; c < COLS; c++) board[r][c] = null;
  }

  const setup = [
    { r: 0, c: 0, p: 'b', t: 'r' },
    { r: 0, c: 1, p: 'b', t: 'n' },
    { r: 0, c: 2, p: 'b', t: 'b' },
    { r: 0, c: 3, p: 'b', t: 'q' },
    { r: 0, c: 4, p: 'b', t: 'k' },
    { r: 0, c: 5, p: 'b', t: 'b' },
    { r: 0, c: 6, p: 'b', t: 'n' },
    { r: 0, c: 7, p: 'b', t: 'r' },
    { r: 7, c: 0, p: 'w', t: 'r' },
    { r: 7, c: 1, p: 'w', t: 'n' },
    { r: 7, c: 2, p: 'w', t: 'b' },
    { r: 7, c: 3, p: 'w', t: 'q' },
    { r: 7, c: 4, p: 'w', t: 'k' },
    { r: 7, c: 5, p: 'w', t: 'b' },
    { r: 7, c: 6, p: 'w', t: 'n' },
    { r: 7, c: 7, p: 'w', t: 'r' },
  ];
  setup.forEach((s) => {
    board[s.r][s.c] = { player: s.p, type: s.t, hasMoved: false };
  });
  for (let c = 0; c < 8; c++) {
    board[1][c] = { player: 'b', type: 'p', hasMoved: false };
  }
  for (let c = 0; c < 8; c++) {
    board[6][c] = { player: 'w', type: 'p', hasMoved: false };
  }

  turn = 'w';
  selected = null;
  gameOver = false;
  started = false;
  resultMessage = '';
  captured = { w: 0, b: 0 };
  lastMove = null;
  epTarget = null;
  halfmoveClock = 0;
  positionCounts = {};
  moveHistory = [];
  stopAI();
}

// Estado para en passant y reglas de tablas.
let epTarget = null; // casilla "al paso": { r, c } tras avance doble de peon
let halfmoveClock = 0; // medios movimientos sin captura ni movimiento de peon
let positionCounts = {}; // repeticiones de posicion
let moveHistory = []; // jugadas en notacion UCI (e2e4...) para Stockfish

function uciSq(r, c) {
  return 'abcdefgh'[c] + (8 - r);
}

function inBounds(r, c) {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}
function cellAt(r, c) {
  return inBounds(r, c) ? board[r][c] : null;
}
function isEmpty(r, c) {
  const cell = cellAt(r, c);
  return cell === null;
}
function isEnemy(r, c, player) {
  const cell = cellAt(r, c);
  return cell !== null && cell.player !== player;
}

// ============ MOVIMIENTOS ============
// basicMoves: movimientos geometricos SIN enroque.
// Lo usa isSquareAttacked para evitar recursion infinita.
function basicMoves(piece, r, c) {
  const moves = [];
  const dir = piece.player === 'w' ? -1 : 1;
  const startRow = piece.player === 'w' ? 6 : 1;

  switch (piece.type) {
    case 'p':
      if (isEmpty(r + dir, c)) moves.push({ r: r + dir, c: c });
      if (r === startRow && isEmpty(r + dir, c) && isEmpty(r + dir * 2, c)) {
        moves.push({ r: r + dir * 2, c: c });
      }
      [-1, 1].forEach((dc) => {
        if (isEnemy(r + dir, c + dc, piece.player)) {
          moves.push({ r: r + dir, c: c + dc, capture: true });
        } else if (
          epTarget &&
          epTarget.r === r + dir &&
          epTarget.c === c + dc &&
          isEmpty(r + dir, c + dc) &&
          isEnemy(r, c + dc, piece.player) &&
          cellAt(r, c + dc).type === 'p'
        ) {
          moves.push({ r: r + dir, c: c + dc, capture: true, enPassant: true });
        }
      });
      break;
    case 'r':
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].forEach(([dr, dc]) => {
        for (let i = 1; i < 8; i++) {
          if (!inBounds(r + dr * i, c + dc * i)) break;
          if (isEmpty(r + dr * i, c + dc * i)) moves.push({ r: r + dr * i, c: c + dc * i });
          else {
            if (isEnemy(r + dr * i, c + dc * i, piece.player))
              moves.push({ r: r + dr * i, c: c + dc * i, capture: true });
            break;
          }
        }
      });
      break;
    case 'n':
      [
        [2, 1],
        [2, -1],
        [-2, 1],
        [-2, -1],
        [1, 2],
        [1, -2],
        [-1, 2],
        [-1, -2],
      ].forEach(([dr, dc]) => {
        if (!inBounds(r + dr, c + dc)) return;
        if (isEmpty(r + dr, c + dc)) moves.push({ r: r + dr, c: c + dc });
        else if (isEnemy(r + dr, c + dc, piece.player))
          moves.push({ r: r + dr, c: c + dc, capture: true });
      });
      break;
    case 'b':
      [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ].forEach(([dr, dc]) => {
        for (let i = 1; i < 8; i++) {
          if (!inBounds(r + dr * i, c + dc * i)) break;
          if (isEmpty(r + dr * i, c + dc * i)) moves.push({ r: r + dr * i, c: c + dc * i });
          else {
            if (isEnemy(r + dr * i, c + dc * i, piece.player))
              moves.push({ r: r + dr * i, c: c + dc * i, capture: true });
            break;
          }
        }
      });
      break;
    case 'q':
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ].forEach(([dr, dc]) => {
        for (let i = 1; i < 8; i++) {
          if (!inBounds(r + dr * i, c + dc * i)) break;
          if (isEmpty(r + dr * i, c + dc * i)) moves.push({ r: r + dr * i, c: c + dc * i });
          else {
            if (isEnemy(r + dr * i, c + dc * i, piece.player))
              moves.push({ r: r + dr * i, c: c + dc * i, capture: true });
            break;
          }
        }
      });
      break;
    case 'k':
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ].forEach(([dr, dc]) => {
        if (!inBounds(r + dr, c + dc)) return;
        if (isEmpty(r + dr, c + dc)) moves.push({ r: r + dr, c: c + dc });
        else if (isEnemy(r + dr, c + dc, piece.player))
          moves.push({ r: r + dr, c: c + dc, capture: true });
      });
      break;
  }
  return moves;
}

// getCastleMoves: solo enroque. Llama a isSquareAttacked, que usa basicMoves (sin recursion).
function getCastleMoves(piece, r, c) {
  const moves = [];
  if (piece.hasMoved) return moves;
  const backRank = piece.player === 'w' ? 7 : 0;
  if (r !== backRank) return moves;
  const enemy = piece.player === 'w' ? 'b' : 'w';

  if (piece.type === 'r' && (c === 0 || c === 7)) {
    // Seleccionar torre y tocar el rey amigo (enroque estandar)
    const kingsCol = 4;
    const k = cellAt(backRank, kingsCol);
    if (k && k.player === piece.player && k.type === 'k' && !k.hasMoved) {
      const step = c === 7 ? 1 : -1;
      let clear = true;
      for (let x = kingsCol + step; x !== c; x += step) {
        if (!isEmpty(backRank, x)) {
          clear = false;
          break;
        }
      }
      if (clear) {
        const kingDest = kingsCol + step * 2;
        const rookTo = kingsCol + step;
        const safe = [kingsCol, rookTo, kingDest].every(
          (col) => !isSquareAttacked(backRank, col, enemy),
        );
        if (safe) {
          moves.push({
            r: backRank,
            c: kingsCol,
            castle: 'fromRook',
            rookFrom: { r: backRank, c: c },
            rookTo: { r: backRank, c: rookTo },
            kingTo: { r: backRank, c: kingDest },
          });
        }
      }
    }
  }

  if (piece.type === 'k' && c === 4) {
    // Seleccionar rey y tocar casilla de enroque
    if (isEmpty(backRank, 5) && isEmpty(backRank, 6)) {
      const rook = cellAt(backRank, 7);
      if (
        rook &&
        rook.player === piece.player &&
        rook.type === 'r' &&
        !rook.hasMoved &&
        !isSquareAttacked(backRank, 4, enemy) &&
        !isSquareAttacked(backRank, 5, enemy) &&
        !isSquareAttacked(backRank, 6, enemy)
      ) {
        moves.push({
          r: backRank,
          c: 6,
          castle: 'kingside',
          rookFrom: { r: backRank, c: 7 },
          rookTo: { r: backRank, c: 5 },
        });
      }
    }
    if (isEmpty(backRank, 3) && isEmpty(backRank, 2) && isEmpty(backRank, 1)) {
      const rook = cellAt(backRank, 0);
      if (
        rook &&
        rook.player === piece.player &&
        rook.type === 'r' &&
        !rook.hasMoved &&
        !isSquareAttacked(backRank, 4, enemy) &&
        !isSquareAttacked(backRank, 3, enemy) &&
        !isSquareAttacked(backRank, 2, enemy)
      ) {
        moves.push({
          r: backRank,
          c: 2,
          castle: 'queenside',
          rookFrom: { r: backRank, c: 0 },
          rookTo: { r: backRank, c: 3 },
        });
      }
    }
  }
  return moves;
}

function validMoves(piece, r, c) {
  const moves = basicMoves(piece, r, c).concat(getCastleMoves(piece, r, c));
  // En ajedrez no se captura el rey: la partida termina en jaque mate.
  return moves.filter((m) => {
    if (m.castle) return true;
    const target = cellAt(m.r, m.c);
    return !(target && target.type === 'k');
  });
}

function findKing(player) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[r][c];
      if (cell && cell.player === player && cell.type === 'k') return { r, c };
    }
  }
  return null;
}

// Casillas atacadas por una pieza. No llama a validMoves(): evita recursion
// con el enroque y detecta bien que un peon ataca en diagonal, no hacia adelante.
function attackSquares(piece, r, c) {
  const squares = [];

  if (piece.type === 'p') {
    const dir = piece.player === 'w' ? -1 : 1;
    [-1, 1].forEach((dc) => {
      if (inBounds(r + dir, c + dc)) squares.push({ r: r + dir, c: c + dc });
    });
    return squares;
  }

  if (piece.type === 'n' || piece.type === 'k') {
    const deltas =
      piece.type === 'n'
        ? [
            [2, 1],
            [2, -1],
            [-2, 1],
            [-2, -1],
            [1, 2],
            [1, -2],
            [-1, 2],
            [-1, -2],
          ]
        : [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ];
    deltas.forEach(([dr, dc]) => {
      if (inBounds(r + dr, c + dc)) squares.push({ r: r + dr, c: c + dc });
    });
    return squares;
  }

  let dirs = [];
  if (piece.type === 'r')
    dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
  if (piece.type === 'b')
    dirs = [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
  if (piece.type === 'q')
    dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];

  dirs.forEach(([dr, dc]) => {
    for (let i = 1; i < 8; i++) {
      const rr = r + dr * i;
      const cc = c + dc * i;
      if (!inBounds(rr, cc)) break;
      squares.push({ r: rr, c: cc });
      if (board[rr][cc]) break;
    }
  });
  return squares;
}

function isSquareAttacked(r, c, byPlayer) {
  for (let rr = 0; rr < ROWS; rr++) {
    for (let cc = 0; cc < COLS; cc++) {
      const cell = board[rr][cc];
      if (cell && cell.player === byPlayer) {
        if (attackSquares(cell, rr, cc).some((s) => s.r === r && s.c === c)) return true;
      }
    }
  }
  return false;
}

function kingInCheck(player) {
  const k = findKing(player);
  if (!k) return false;
  return isSquareAttacked(k.r, k.c, player === 'w' ? 'b' : 'w');
}

// Aplica un movimiento solo al tablero. La usan makeMove y la simulacion de la IA.
function applyMoveToBoard(fromR, fromC, toR, toC, move) {
  const piece = board[fromR][fromC];
  epTarget =
    piece.type === 'p' && Math.abs(toR - fromR) === 2 ? { r: (fromR + toR) / 2, c: toC } : null;
  if (move.enPassant) board[fromR][toC] = null;

  if (move.castle) {
    if (move.castle === 'fromRook') {
      const king = board[toR][toC];
      board[move.kingTo.r][move.kingTo.c] = { ...king, hasMoved: true };
      board[toR][toC] = null;
      board[move.rookTo.r][move.rookTo.c] = { ...piece, hasMoved: true };
      board[fromR][fromC] = null;
    } else {
      board[toR][toC] = { ...piece, hasMoved: true };
      board[fromR][fromC] = null;
      const rook = board[move.rookFrom.r][move.rookFrom.c];
      board[move.rookTo.r][move.rookTo.c] = { ...rook, hasMoved: true };
      board[move.rookFrom.r][move.rookFrom.c] = null;
    }
    return;
  }

  board[toR][toC] = { ...piece, hasMoved: true };
  board[fromR][fromC] = null;
  if (piece.type === 'p' && (toR === 0 || toR === ROWS - 1)) {
    board[toR][toC].type = move.promotion || 'q';
  }
}

function undoMoveOnBoard(fromR, fromC, toR, toC, move, piece, target) {
  if (move.castle) {
    if (move.castle === 'fromRook') {
      const king = board[move.kingTo.r][move.kingTo.c];
      board[toR][toC] = { ...king, hasMoved: false };
      board[move.kingTo.r][move.kingTo.c] = null;
      board[fromR][fromC] = { ...piece, hasMoved: false };
      board[move.rookTo.r][move.rookTo.c] = null;
      board[move.rookFrom.r][move.rookFrom.c] = { ...piece, hasMoved: false };
    } else {
      board[fromR][fromC] = { ...piece, hasMoved: false };
      board[toR][toC] = target;
      const rook = board[move.rookTo.r][move.rookTo.c];
      board[move.rookTo.r][move.rookTo.c] = null;
      board[move.rookFrom.r][move.rookFrom.c] = { ...rook, hasMoved: false };
    }
  } else {
    board[fromR][fromC] = piece;
    board[toR][toC] = target;
  }
}

function makeMove(fromR, fromC, toR, toC, move) {
  const piece = board[fromR][fromC];
  const prevEp = epTarget;
  const target = move.enPassant ? board[fromR][toC] : board[toR][toC];
  const isCapture = !move.castle && !!target;
  const isPromotion = piece.type === 'p' && (toR === 0 || toR === ROWS - 1);
  const uci =
    move.castle === 'fromRook'
      ? uciSq(toR, toC) + uciSq(move.kingTo.r, move.kingTo.c)
      : uciSq(fromR, fromC) + uciSq(toR, toC) + (isPromotion ? move.promotion || 'q' : '');

  applyMoveToBoard(fromR, fromC, toR, toC, move);

  if (isCapture || piece.type === 'p') halfmoveClock = 0;
  else halfmoveClock++;
  if (isCapture) captured[target.player === 'w' ? 'b' : 'w']++;
  if (move.castle) playSound('castle');
  else if (isCapture) playSound('capture');
  if (isPromotion) playSound('promote');
  else if (!isCapture && !move.castle) playSound('move');

  lastMove = { from: { r: fromR, c: fromC }, to: { r: toR, c: toC } };
  turn = turn === 'w' ? 'b' : 'w';

  // Si el movimiento deja al propio rey en jaque, es invalido: deshacer
  const mover = turn === 'w' ? 'b' : 'w';
  if (kingInCheck(mover)) {
    epTarget = prevEp;
    if (move.enPassant) {
      board[fromR][fromC] = piece;
      board[toR][toC] = null;
      board[fromR][toC] = target;
    } else undoMoveOnBoard(fromR, fromC, toR, toC, move, piece, target);
    if (isCapture) captured[target.player === 'w' ? 'b' : 'w']--;
    turn = turn === 'w' ? 'b' : 'w';
    return false;
  }

  moveHistory.push(uci);
  checkEnd();
  return true;
}

// ============ IA ============
function opponent(player) {
  return player === 'w' ? 'b' : 'w';
}

function withBoardClone(fn) {
  const original = board;
  const savedEp = epTarget;
  board = board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
  try {
    return fn();
  } finally {
    board = original;
    epTarget = savedEp;
  }
}

function wouldLeaveKingInCheck(fromR, fromC, move, player) {
  return withBoardClone(() => {
    applyMoveToBoard(fromR, fromC, move.r, move.c, move);
    return kingInCheck(player);
  });
}

function legalMovesFor(player) {
  const result = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[r][c];
      if (!cell || cell.player !== player) continue;
      for (const m of validMoves(cell, r, c)) {
        if (wouldLeaveKingInCheck(r, c, m, player)) continue;
        result.push({ from: { r, c }, to: { r: m.r, c: m.c }, move: m });
      }
    }
  }
  return result;
}

function hasAnyLegalMove(player) {
  return legalMovesFor(player).length > 0;
}

function evaluateFor(player) {
  let raw = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      let value = PIECE_VALUES[cell.type] || 0;
      if (cell.type === 'p') {
        value += (cell.player === 'w' ? 6 - r : r - 1) * 8;
      }
      const center = 7 - (Math.abs(r - 3.5) + Math.abs(c - 3.5)) * 2;
      value += center * 2;
      raw += cell.player === 'w' ? value : -value;
    }
  }
  return player === 'w' ? raw : -raw;
}

function movePriority(move) {
  if (move.castle) return 60;
  const target = cellAt(move.r, move.c);
  return target ? PIECE_VALUES[target.type] || 0 : 0;
}

function minimax(depth, alpha, beta, maximizing, aiPlayer) {
  const side = maximizing ? aiPlayer : opponent(aiPlayer);
  if (depth === 0) return evaluateFor(aiPlayer);

  const moves = legalMovesFor(side);
  if (moves.length === 0) {
    if (!kingInCheck(side)) return 0;
    return side === aiPlayer ? -MATE_SCORE + depth : MATE_SCORE - depth;
  }

  if (maximizing) {
    let best = -Infinity;
    for (const cand of moves) {
      const score = withBoardClone(() => {
        applyMoveToBoard(cand.from.r, cand.from.c, cand.to.r, cand.to.c, cand.move);
        return minimax(depth - 1, alpha, beta, false, aiPlayer);
      });
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }

  let best = Infinity;
  for (const cand of moves) {
    const score = withBoardClone(() => {
      applyMoveToBoard(cand.from.r, cand.from.c, cand.to.r, cand.to.c, cand.move);
      return minimax(depth - 1, alpha, beta, true, aiPlayer);
    });
    best = Math.min(best, score);
    beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  return best;
}

// Motor de respaldo (minimax propio) si Stockfish no puede cargarse.
function chooseAIMove(player, depth = AI_DEPTH) {
  const moves = legalMovesFor(player);
  if (moves.length === 0) return null;
  moves.sort((a, b) => movePriority(b.move) - movePriority(a.move));

  let best = moves[0];
  let bestScore = -Infinity;
  for (const cand of moves) {
    const score = withBoardClone(() => {
      applyMoveToBoard(cand.from.r, cand.from.c, cand.to.r, cand.to.c, cand.move);
      return minimax(depth - 1, -Infinity, Infinity, false, player);
    });
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

// Este módulo también se importa en el Worker de respaldo sin montar la UI.
export function evaluateFallback(position, enPassant, player, depth) {
  board = position;
  epTarget = enPassant;
  return chooseAIMove(player, depth);
}

// ============ STOCKFISH (WASM, en un Web Worker) ============
const SF_PATH = '../vendor/stockfish/stockfish-19-lite-single.js';
let sf = null;
let sfFailed = false;
let sfReadyPromise = null;
let sfPending = []; // resolvers de busquedas en curso (una 'bestmove' por cada 'go')
let sfUciOk = null;

function sfFail() {
  if (sfFailed) return;
  sfFailed = true;
  if (sf) {
    try {
      sf.terminate();
    } catch {}
    sf = null;
  }
  sfPending.splice(0).forEach((res) => res(null));
  if (sfUciOk) sfUciOk(false);
}

function initEngine() {
  if (sfReadyPromise) return sfReadyPromise;
  sfReadyPromise = new Promise((resolve) => {
    try {
      sf = new Worker(SF_PATH);
    } catch {
      sfFail();
      resolve(false);
      return;
    }
    let step = 'uci';
    const timer = setTimeout(() => {
      sfFail();
      resolve(false);
    }, 15000);
    sfUciOk = (ok) => {
      clearTimeout(timer);
      resolve(ok);
    };
    sf.onerror = (e) => {
      e.preventDefault();
      sfFail();
      resolve(false);
    };
    sf.onmessage = (ev) => {
      const line = String(ev.data);
      if (line === 'uciok' && step === 'uci') {
        step = 'ready';
        sf.postMessage('setoption name Hash value 32');
        sf.postMessage('isready');
      } else if (line === 'readyok' && step === 'ready') {
        step = 'done';
        clearTimeout(timer);
        resolve(true);
      } else if (line.startsWith('bestmove')) {
        const res = sfPending.shift();
        if (res) res(line.split(/\s+/)[1] || null);
      }
    };
    sf.postMessage('uci');
  });
  return sfReadyPromise;
}

function sfBestMove(level) {
  return new Promise((resolve) => {
    sfPending.push(resolve);
    const L = AI_LEVELS[level];
    sf.postMessage(`setoption name Skill Level value ${L.skill}`);
    sf.postMessage(`setoption name UCI_LimitStrength value ${L.elo ? 'true' : 'false'}`);
    if (L.elo) sf.postMessage(`setoption name UCI_Elo value ${L.elo}`);
    sf.postMessage(
      'position startpos' + (moveHistory.length ? ' moves ' + moveHistory.join(' ') : ''),
    );
    sf.postMessage(L.depth ? `go depth ${L.depth}` : `go movetime ${L.movetime}`);
  });
}

// Traduce 'e2e4' a una jugada legal del juego. null si no coincide.
function uciToLegalMove(uci, player) {
  if (!uci || uci.length < 4 || uci === '(none)') return null;
  const fc = uci.charCodeAt(0) - 97,
    fr = 8 - Number(uci[1]);
  const tc = uci.charCodeAt(2) - 97,
    tr = 8 - Number(uci[3]);
  const move = (
    legalMovesFor(player).find(
      (m) =>
        m.move.castle !== 'fromRook' &&
        m.from.r === fr &&
        m.from.c === fc &&
        m.to.r === tr &&
        m.to.c === tc,
    ) || null
  );
  if (move && PROMOTIONS.includes(uci[4])) move.move.promotion = uci[4];
  return move;
}

let fallbackWorker;
let finishFallback;

function cancelFallback() {
  fallbackWorker?.terminate();
  fallbackWorker = null;
  finishFallback?.(null);
  finishFallback = null;
}

function pickFallback(player, depth) {
  return new Promise((resolve) => {
    // Si todos los Workers están deshabilitados, basta una jugada legal.
    const emergencyMove = () => legalMovesFor(player).find(({ move }) => move.castle !== 'fromRook');
    try {
      fallbackWorker = new Worker(new URL('./fallback-worker.js', import.meta.url), { type: 'module' });
    } catch {
      resolve(emergencyMove());
      return;
    }
    finishFallback = resolve;
    const worker = fallbackWorker;
    const finish = (move) => {
      if (worker !== fallbackWorker) return;
      resolve(move);
      cancelFallback();
    };
    worker.onmessage = ({ data }) => finish(data);
    worker.onerror = (event) => {
      event.preventDefault();
      finish(emergencyMove());
    };
    worker.postMessage({ board, epTarget, player, depth });
  });
}

// Devuelve una jugada {from,to,move} para 'player' segun el nivel elegido.
async function pickAIMove(player, token) {
  const L = AI_LEVELS[aiLevel];
  if (L.blunder && Math.random() < L.blunder) {
    const all = legalMovesFor(player);
    if (all.length) return all[Math.floor(Math.random() * all.length)];
  }
  if (!sfFailed) {
    const ok = await initEngine();
    if (token !== aiToken) return null;
    if (ok && !sfFailed) {
      const uci = await sfBestMove(aiLevel);
      if (token !== aiToken) return null;
      const mv = uciToLegalMove(uci, player);
      if (mv) return mv;
    }
  }
  return pickFallback(player, L.fallbackDepth);
}

function isAITurn() {
  if (!started || gameOver) return false;
  if (mode === 'eve') return true;
  if (mode === 'pve') return turn !== playerColor;
  return false;
}

let aiToken = 0; // se incrementa al cancelar: descarta respuestas de busquedas viejas

function stopAI() {
  aiToken++;
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
  if (aiThinking && sf && sfPending.length) sf.postMessage('stop');
  cancelFallback();
  aiThinking = false;
}

function scheduleAI() {
  stopAI();
  if (document.hidden || !isAITurn()) {
    updateTurnUI();
    return;
  }

  aiThinking = true;
  updateTurnUI();

  const token = aiToken;
  aiTimer = setTimeout(async () => {
    aiTimer = null;
    if (gameOver || !isAITurn()) {
      aiThinking = false;
      updateTurnUI();
      return;
    }

    const move = await pickAIMove(turn, token);
    if (token !== aiToken || gameOver || !isAITurn()) return; // partida reiniciada o cambiada
    if (move) {
      makeMove(move.from.r, move.from.c, move.to.r, move.to.c, move.move);
      selected = null;
    } else {
      const checked = kingInCheck(turn);
      endGame(checked ? opponent(turn) : null, checked ? 'Checkmate.' : 'Draw by stalemate.');
    }

    aiThinking = false;
    updateTurnUI();
    if (!gameOver) scheduleAI();
  }, aiSpeed);
}

function selectCell(square) {
  if (!started || gameOver || isAITurn()) return;
  initAudio();
  const c = 'abcdefgh'.indexOf(square[0]);
  const r = 8 - Number(square[1]);
  const cell = board[r][c];

  if (selected) {
    const from = selected;
    const candidate = legalMovesFor(turn).find(({ from: origin, to }) =>
      origin.r === from.r && origin.c === from.c && to.r === r && to.c === c);
    if (candidate) {
      const commit = (promotion) => {
        makeMove(from.r, from.c, r, c, { ...candidate.move, promotion });
        selected = null;
        scheduleAI();
      };
      if (board[from.r][from.c].type === 'p' && (r === 0 || r === ROWS - 1)) {
        boardView.promote(turn, square, PROMOTIONS, commit);
      } else commit();
      return;
    }
    if (from.r === r && from.c === c) {
      selected = null;
      updateTurnUI();
      return;
    }
  }
  selected = cell?.player === turn ? { r, c } : null;
  updateTurnUI();
}

const toSquare = (position) => position && uciSq(position.r, position.c);

function preview() {
  const pieces = new Map();
  for (const [r, row] of board.entries()) {
    for (const [c, p] of row.entries()) {
      if (p) pieces.set(uciSq(r, c), { color: p.player, type: p.type });
    }
  }
  return { pieces };
}

function updateTurnUI() {
  const playable = started && !gameOver && !isAITurn();
  const moves = playable ? legalMovesFor(turn).map(({ from, to, move }) => ({
    from: toSquare(from),
    to: toSquare(to),
    castle: move.castle === 'kingside' ? 'king' : move.castle === 'queenside' ? 'queen' : undefined,
  })) : [];
  boardView.render({
    ...preview(), playable, turn, moves, selected: toSquare(selected),
    last: lastMove && { from: toSquare(lastMove.from), to: toSquare(lastMove.to) },
    checked: kingInCheck(turn) && toSquare(findKing(turn)),
  });
  const start = $('btn-start');
  const restart = $('btn-restart');
  start.hidden = started;
  restart.hidden = !gameOver;
  $('local-resign').hidden = !started || gameOver;
  if (!started) say('');
  else if (gameOver) say(resultMessage);
  else {
    const thinking = aiThinking ? ` · AI (${AI_LEVELS[aiLevel].label}) thinking…` : '';
    const fallback = sfFailed && mode !== 'pvp' ? ' · Fallback engine' : '';
    say(`Turn: ${colorNames[turn]}${thinking}${fallback}`);
  }
}

function checkEnd() {
  let wk = false,
    bk = false;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[r][c];
      if (cell && cell.type === 'k') {
        if (cell.player === 'w') wk = true;
        else bk = true;
      }
    }
  }
  if (!wk) {
    endGame('b');
    return;
  }
  if (!bk) {
    endGame('w');
    return;
  }

  if (!hasAnyLegalMove(turn)) {
    const checked = kingInCheck(turn);
    endGame(checked ? opponent(turn) : null, checked ? 'Checkmate.' : 'Draw by stalemate.');
    return;
  }

  if (insufficientMaterial()) {
    endGame(null, 'Draw by insufficient material.');
    return;
  }
  if (halfmoveClock >= 100) {
    endGame(null, 'Draw by the fifty-move rule.');
    return;
  }
  const key = positionKey();
  positionCounts[key] = (positionCounts[key] || 0) + 1;
  if (positionCounts[key] >= 3) endGame(null, 'Draw by threefold repetition.');
}

function positionKey() {
  let s = turn + (epTarget ? epTarget.r + '' + epTarget.c : '-');
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = board[r][c];
      s += p ? p.player + p.type + (p.hasMoved ? '1' : '0') : '.';
    }
  }
  return s;
}

function insufficientMaterial() {
  const minors = { w: [], b: [] };
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = board[r][c];
      if (!p || p.type === 'k') continue;
      if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
      minors[p.player].push(p.type);
    }
  }
  const total = minors.w.length + minors.b.length;
  return total <= 1;
}

function resultOutcome(winner) {
  if (!winner) return 'draw';
  // Contra la IA el cartel habla del jugador; en local y en IA vs IA se usa
  // el color ganador, igual que el arte (rey blanco frente a rey oscuro).
  if (mode === 'pve') return winner === playerColor ? 'victory' : 'defeat';
  return winner === 'w' ? 'victory' : 'defeat';
}

function endGame(winner, reason = 'Game over.') {
  gameOver = true;
  stopAI();
  playSound('gameover');
  resultMessage = `${winner ? `${colorNames[winner]} wins!` : 'Draw.'} ${reason}`;
  showResult(resultOutcome(winner));
  updateTurnUI();
  recordScore(winner);
}

// Puntaje: victoria 1000 + 50 por pieza capturada. Tablas 300. IA vs IA no puntua.
function recordScore(winner) {
  if (!window.Scores || mode === 'eve') return;
  if (mode === 'pve' && winner && winner !== playerColor) return;
  const pts = winner ? WIN_POINTS + CAPTURE_POINTS * captured[winner] : DRAW_POINTS;
  const note = mode === 'pve' ? 'vs AI' : '1 vs 1';
  const score = $('chess-score');
  window.Scores.showResult('chess', pts, note, score);
  score.hidden = false;
}

export function mountLocal(view, onStart, onReturn) {
  boardView = view;
  const modeSel = $('game-mode');
  const colorSel = $('player-color');
  const levelSel = $('ai-level');
  const speedSel = $('ai-speed');
  let active = false;
  const clearScore = () => {
    const score = $('chess-score');
    score.hidden = true;
    score.replaceChildren();
  };
  const prepare = () => {
    active = true;
    mode = modeSel.value;
    playerColor = colorSel.value;
    aiSpeed = Number(speedSel.value) || DEFAULT_AI_SPEED_MS;
    aiLevel = levelSel.value;
    boardView.closePromotion();
    showResult(null);
    clearScore();
    initBoard();
    boardView.orient(mode === 'pve' ? playerColor : 'w');
    boardView.onChoose(selectCell);
    updateTurnUI();
  };
  $('btn-start').addEventListener('click', () => {
    if (started || !active) return;
    initAudio();
    started = true;
    onStart();
    scheduleAI();
    document.querySelector('#chessboard [tabindex="0"]').focus({ preventScroll: true });
  });
  $('btn-restart').addEventListener('click', () => {
    prepare();
    onReturn();
    $('btn-start').focus();
  });
  $('local-resign').addEventListener('click', () => {
    if (!active || !started || gameOver || !window.confirm('Do you want to end the game?')) return;
    const resigned = mode === 'pve' ? playerColor : turn;
    endGame(mode === 'eve' ? null : opponent(resigned), 'Resignation.');
  });
  colorSel.addEventListener('change', prepare);
  speedSel.addEventListener('change', () => {
    aiSpeed = Number(speedSel.value) || DEFAULT_AI_SPEED_MS;
    if (aiThinking) scheduleAI();
  });
  levelSel.addEventListener('change', () => {
    aiLevel = levelSel.value;
    if (aiThinking) scheduleAI();
    else if (active) updateTurnUI();
  });
  document.addEventListener('visibilitychange', () => {
    if (!active || !isAITurn()) return;
    if (document.hidden) stopAI();
    else scheduleAI();
  });
  window.Scores?.mountButton('chess', 'Ajedrez');
  initBoard();
  return {
    prepare,
    preview,
    pause() {
      active = false;
      boardView.closePromotion();
      clearScore();
      initBoard();
    },
  };
}
