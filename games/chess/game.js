/* ============================================================
   Ajedrez - Reglas clasicas + Enroque + Sonido
   ============================================================ */

import { mountBoardArt } from './board-art.js';
import { mountPieceArt } from './piece-art.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const boardImage = mountBoardArt(document.getElementById('board-style'));
const pieceImage = mountPieceArt(document.getElementById('piece-style'));
const capWEl = document.getElementById('cap-w');
const capBEl = document.getElementById('cap-b');
const turnText = document.getElementById('turn-text');
const turnBadge = document.getElementById('turn-badge');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayMsg = document.getElementById('overlay-msg');
const overlayArt = document.getElementById('overlay-art');
const btnRestart = document.getElementById('btn-restart');
const RESULT_ART = {
  victory: new URL('./assets/results/victory.webp', import.meta.url).href,
  defeat: new URL('./assets/results/defeat.webp', import.meta.url).href,
};
// Precarga los carteles para que aparezcan sin parpadeo al terminar.
for (const source of Object.values(RESULT_ART)) {
  const image = new Image();
  image.src = source;
}
const modeSel = document.getElementById('game-mode');
const speedSel = document.getElementById('ai-speed');
const colorSel = document.getElementById('player-color');
const levelSel = document.getElementById('ai-level');

// Niveles de la IA (motor Stockfish). elo = null => fuerza maxima.
//   blunder: probabilidad de jugar una jugada legal al azar (solo Novato).
//   fallbackDepth: profundidad del minimax interno si Stockfish no esta disponible.
const AI_LEVELS = {
  novice: {
    label: 'Novato',
    skill: 0,
    elo: null,
    depth: 1,
    movetime: 0,
    blunder: 0.2,
    fallbackDepth: 1,
  },
  intermediate: {
    label: 'Intermedio',
    skill: 20,
    elo: 1600,
    depth: 0,
    movetime: 250,
    blunder: 0,
    fallbackDepth: 2,
  },
  advanced: {
    label: 'Avanzado',
    skill: 20,
    elo: 2200,
    depth: 0,
    movetime: 600,
    blunder: 0,
    fallbackDepth: 2,
  },
  pro: {
    label: 'Profesional',
    skill: 20,
    elo: null,
    depth: 0,
    movetime: 1800,
    blunder: 0,
    fallbackDepth: 3,
  },
};
let aiLevel = 'advanced';

const TILE = 70;
const ROWS = 8,
  COLS = 8;
const AI_DEPTH = 2;
const MATE_SCORE = 100000;
const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

const C_LIGHT = '#f0d9b5';
const C_DARK = '#b58863';
const C_SELECT = 'rgba(0, 217, 255, 0.35)';
const C_MOVE = 'rgba(0, 217, 255, 0.2)';
const C_LAST = 'rgba(255, 193, 7, 0.3)';
const C_CHECK = 'rgba(255, 71, 87, 0.25)';
const C_CASTLE = 'rgba(0, 255, 150, 0.25)';

let board = []; // null o {player, type, hasMoved}
let turn = 'w';
let selected = null; // {r, c}
let gameOver = false;
let captured = { w: 0, b: 0 };
let lastMove = null;
let audioCtx = null;

// 'pvp' = 1 vs 1 | 'pve' = 1 vs IA | 'eve' = IA vs IA
let mode = 'pve';
let playerColor = 'w';
let aiSpeed = 800;
let aiTimer = null;
let aiThinking = false;

const UNICODE = {
  w: { p: '♙', r: '♖', n: '♘', b: '♗', q: '♕', k: '♔' },
  b: { p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚' },
};

// ============ SONIDO ============
function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  // iOS y algunos navegadores dejan el audio suspendido hasta un toque.
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playSound(type) {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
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
  captured = { w: 0, b: 0 };
  lastMove = null;
  epTarget = null;
  halfmoveClock = 0;
  positionCounts = {};
  moveHistory = [];
  stopAI();
  capWEl.textContent = '0';
  capBEl.textContent = '0';
  updateTurnUI();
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
    board[toR][toC].type = 'q';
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
      : uciSq(fromR, fromC) + uciSq(toR, toC) + (isPromotion ? 'q' : '');

  applyMoveToBoard(fromR, fromC, toR, toC, move);

  if (isCapture || piece.type === 'p') halfmoveClock = 0;
  else halfmoveClock++;
  if (isCapture) captured[target.player === 'w' ? 'b' : 'w']++;
  if (move.castle) playSound('castle');
  else if (isCapture) playSound('capture');
  if (isPromotion) playSound('promote');
  else if (!isCapture && !move.castle) playSound('move');

  capWEl.textContent = captured.w;
  capBEl.textContent = captured.b;
  lastMove = { from: { r: fromR, c: fromC }, to: { r: toR, c: toC } };
  turn = turn === 'w' ? 'b' : 'w';
  updateTurnUI();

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
    capWEl.textContent = captured.w;
    capBEl.textContent = captured.b;
    turn = turn === 'w' ? 'b' : 'w';
    updateTurnUI();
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

// ============ STOCKFISH (WASM, en un Web Worker) ============
const SF_PATH = '../vendor/stockfish/stockfish-19-lite-single.js';
let sf = null;
let sfFailed = false;
let sfReadyPromise = null;
let sfPending = []; // resolvers de busquedas en curso (una 'bestmove' por cada 'go')
let sfUciOk = null;

function sfFail(reason) {
  if (sfFailed) return;
  sfFailed = true;
  console.warn('Stockfish no disponible, uso el motor basico:', reason);
  if (sf) {
    try {
      sf.terminate();
    } catch (_) {}
    sf = null;
  }
  sfPending.splice(0).forEach((res) => res(null));
  if (sfUciOk) sfUciOk(false);
  updateTurnUI();
}

function initEngine() {
  if (sfReadyPromise) return sfReadyPromise;
  sfReadyPromise = new Promise((resolve) => {
    try {
      sf = new Worker(SF_PATH);
    } catch (e) {
      sfFail(e && e.message);
      resolve(false);
      return;
    }
    let step = 'uci';
    const timer = setTimeout(() => {
      sfFail('tiempo de carga agotado');
      resolve(false);
    }, 15000);
    sfUciOk = (ok) => {
      clearTimeout(timer);
      resolve(ok);
    };
    sf.onerror = (e) => {
      sfFail(e && e.message);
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
  return (
    legalMovesFor(player).find(
      (m) =>
        m.move.castle !== 'fromRook' &&
        m.from.r === fr &&
        m.from.c === fc &&
        m.to.r === tr &&
        m.to.c === tc,
    ) || null
  );
}

// Devuelve una jugada {from,to,move} para 'player' segun el nivel elegido.
async function pickAIMove(player) {
  const L = AI_LEVELS[aiLevel];
  if (L.blunder && Math.random() < L.blunder) {
    const all = legalMovesFor(player);
    if (all.length) return all[Math.floor(Math.random() * all.length)];
  }
  if (!sfFailed) {
    const ok = await initEngine();
    if (ok && !sfFailed) {
      const uci = await sfBestMove(aiLevel);
      const mv = uciToLegalMove(uci, player);
      if (mv) return mv;
      if (uci) console.warn('Jugada de Stockfish no reconocida:', uci);
    }
  }
  return chooseAIMove(player, L.fallbackDepth);
}

function isAITurn() {
  if (gameOver) return false;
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
  aiThinking = false;
}

function scheduleAI() {
  stopAI();
  if (!isAITurn()) {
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

    const move = await pickAIMove(turn);
    if (token !== aiToken || gameOver || !isAITurn()) return; // partida reiniciada o cambiada
    if (move) {
      makeMove(move.from.r, move.from.c, move.to.r, move.to.c, move.move);
      selected = null;
    } else {
      const checked = kingInCheck(turn);
      endGame(checked ? opponent(turn) : null, checked ? 'Jaque mate.' : 'Tablas por ahogado.');
    }

    aiThinking = false;
    updateTurnUI();
    if (!gameOver) scheduleAI();
  }, aiSpeed);
}

function selectCell(r, c) {
  if (gameOver || isAITurn()) return;
  initAudio();

  const cell = board[r][c];

  if (selected) {
    const piece = board[selected.r][selected.c];
    const moves = validMoves(piece, selected.r, selected.c);
    const mv = moves.find((m) => m.r === r && m.c === c);
    if (mv) {
      const ok = makeMove(selected.r, selected.c, r, c, mv);
      selected = null;
      if (ok) scheduleAI();
      return;
    }
    // Cambiar seleccion a otra pieza propia
    if (cell && cell.player === turn) {
      selected = { r, c };
    } else {
      selected = null;
    }
    return;
  }

  if (cell && cell.player === turn) {
    selected = { r, c };
  }
}

function updateTurnUI() {
  turnText.textContent = turn === 'w' ? 'Turno: Blancas' : 'Turno: Negras';
  const base = turn === 'w' ? 'BLANCAS JUGAN' : 'NEGRAS JUGAN';
  const lvl = AI_LEVELS[aiLevel].label.toUpperCase();
  turnBadge.textContent = aiThinking ? `${base} · IA (${lvl}) PENSANDO...` : base;
  if (sfFailed && mode !== 'pvp')
    turnBadge.textContent += ' · MOTOR BASICO (abre con servidor local)';
  turnBadge.style.background = turn === 'w' ? 'rgba(0, 217, 255, 0.1)' : 'rgba(255, 71, 87, 0.1)';
  turnBadge.style.borderColor = turn === 'w' ? 'var(--accent)' : 'var(--danger)';
  turnBadge.style.color = turn === 'w' ? 'var(--accent)' : 'var(--danger)';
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
    endGame(checked ? opponent(turn) : null, checked ? 'Jaque mate.' : 'Tablas por ahogado.');
    return;
  }

  if (insufficientMaterial()) {
    endGame(null, 'Tablas por material insuficiente.');
    return;
  }
  if (halfmoveClock >= 100) {
    endGame(null, 'Tablas por la regla de 50 movimientos.');
    return;
  }
  const key = positionKey();
  positionCounts[key] = (positionCounts[key] || 0) + 1;
  if (positionCounts[key] >= 3) endGame(null, 'Tablas por triple repeticion.');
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
  if (!winner) return null;
  // Contra la IA el cartel habla del jugador; en local y en IA vs IA se usa
  // el color ganador, igual que el arte (rey blanco frente a rey oscuro).
  if (mode === 'pve') return winner === playerColor ? 'victory' : 'defeat';
  return winner === 'w' ? 'victory' : 'defeat';
}

function endGame(winner, reason = 'Fin de la partida.') {
  gameOver = true;
  stopAI();
  playSound('gameover');
  overlayTitle.textContent = winner
    ? winner === 'w'
      ? '¡Blancas ganan!'
      : '¡Negras ganan!'
    : 'Tablas';
  overlayTitle.style.color =
    winner === 'w' ? 'var(--accent)' : winner === 'b' ? 'var(--danger)' : 'var(--text)';
  const outcome = resultOutcome(winner);
  if (outcome) {
    overlayArt.src = RESULT_ART[outcome];
    overlayArt.alt = outcome === 'victory' ? 'Victoria' : 'Derrota';
    overlayArt.hidden = false;
    overlay.classList.add('has-art');
  } else {
    overlayArt.hidden = true;
    overlayArt.removeAttribute('src');
    overlay.classList.remove('has-art');
  }
  overlayMsg.textContent = reason;
  overlay.classList.add('show');
  updateTurnUI();
  recordScore(winner);
}

// Puntaje: victoria 1000 + 50 por pieza capturada. Tablas 300. IA vs IA no puntua.
function recordScore(winner) {
  if (!window.Scores || mode === 'eve') return;
  if (mode === 'pve' && winner && winner !== playerColor) return;
  const pts = winner ? 1000 + 50 * captured[winner] : 300;
  const note = mode === 'pve' ? 'vs IA' : '1 vs 1';
  Scores.showResult('chess', pts, note);
}

if (window.Scores) Scores.mountButton('chess', 'Ajedrez');

// ============ DIBUJO ============
function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const art = boardImage();
  if (art) {
    ctx.drawImage(art, 0, 0, canvas.width, canvas.height);
  } else {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const isLight = (r + c) % 2 === 0;
        ctx.fillStyle = isLight ? C_LIGHT : C_DARK;
        ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      }
    }
  }

  const checkedKing = kingInCheck(turn) ? findKing(turn) : null;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (selected && selected.r === r && selected.c === c) {
        ctx.fillStyle = C_SELECT;
        ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      }
      if (
        lastMove &&
        ((lastMove.from.r === r && lastMove.from.c === c) ||
          (lastMove.to.r === r && lastMove.to.c === c))
      ) {
        ctx.fillStyle = C_LAST;
        ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      }
      if (selected) {
        const piece = board[selected.r][selected.c];
        const moves = validMoves(piece, selected.r, selected.c);
        const found = moves.find((m) => m.r === r && m.c === c);
        if (found) {
          ctx.fillStyle = found.castle ? C_CASTLE : C_MOVE;
          ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
        }
      }
      const k = checkedKing;
      if (k && k.r === r && k.c === c) {
        ctx.fillStyle = C_CHECK;
        ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      }
    }
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const sel = selected && selected.r === r && selected.c === c;
      drawPiece(c * TILE + TILE / 2, r * TILE + TILE / 2, cell, sel);
    }
  }
}

function drawPiece(x, y, cell, sel) {
  const image = pieceImage(cell.player, cell.type);
  if (image) {
    ctx.drawImage(image, x - TILE / 2, y - TILE / 2, TILE, TILE);
    return;
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  const grad = ctx.createRadialGradient(-7, -7, 2, 0, 0, 24);
  grad.addColorStop(0, cell.player === 'w' ? '#fff' : '#333');
  grad.addColorStop(1, cell.player === 'w' ? '#ddd' : '#000');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = cell.player === 'w' ? '#e8e8e8' : '#444';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (sel) {
    ctx.strokeStyle = 'var(--accent)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = cell.player === 'w' ? '#222' : '#e8e8e8';
  ctx.font = 'bold 22px Courier New';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(UNICODE[cell.player][cell.type], 0, 2);

  ctx.restore();
}

// ============ EVENTOS ============
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (gameOver) return;
  const rect = canvas.getBoundingClientRect();
  const sx = canvas.width / rect.width;
  const sy = canvas.height / rect.height;
  const x = (e.clientX - rect.left) * sx;
  const y = (e.clientY - rect.top) * sy;
  const c = Math.floor(x / TILE);
  const r = Math.floor(y / TILE);
  selectCell(r, c);
});

btnRestart.addEventListener('click', () => {
  overlay.classList.remove('show', 'has-art');
  overlayArt.hidden = true;
  overlayArt.removeAttribute('src');
  initBoard();
  scheduleAI();
});

modeSel.addEventListener('change', () => {
  mode = modeSel.value;
  colorSel.disabled = mode !== 'pve';
  initBoard();
  scheduleAI();
});

speedSel.addEventListener('change', () => {
  aiSpeed = Number(speedSel.value) || aiSpeed;
  if (aiThinking) scheduleAI();
});

levelSel.addEventListener('change', () => {
  aiLevel = levelSel.value in AI_LEVELS ? levelSel.value : aiLevel;
  updateTurnUI();
});

colorSel.addEventListener('change', () => {
  playerColor = colorSel.value;
  initBoard();
  scheduleAI();
});

function loop() {
  draw();
  requestAnimationFrame(loop);
}

mode = modeSel.value || mode;
aiSpeed = Number(speedSel.value) || aiSpeed;
playerColor = colorSel.value || playerColor;
aiLevel = levelSel.value in AI_LEVELS ? levelSel.value : aiLevel;
colorSel.disabled = mode !== 'pve';
initBoard();
scheduleAI();
loop();
