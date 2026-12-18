import { mountBoardArt } from './board-art.js';
import { mountPieceArt } from './piece-art.js';

const $ = (id) => document.getElementById(id);
export const colorNames = { w: 'White', b: 'Black' };
const glyphs = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const pieceNames = { k: 'King', q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight', p: 'Pawn' };
const FILES = 'abcdefgh';
const RANKS = '87654321';
const RESULT_ART = {
  draw: new URL('./assets/results/draw.webp', import.meta.url).href,
  victory: new URL('./assets/results/victory.webp', import.meta.url).href,
  defeat: new URL('./assets/results/defeat.webp', import.meta.url).href,
};

export function say(text) {
  const status = $('online-status');
  if (status.textContent !== text) status.textContent = text;
}

export function showResult(outcome) {
  const poster = $('chess-result');
  const image = $('result-art');
  if (!outcome) {
    poster.hidden = true;
    image.removeAttribute('src');
    return;
  }
  // Repeated online updates must not reopen an already dismissed result.
  if (image.src === RESULT_ART[outcome]) return;
  image.src = RESULT_ART[outcome];
  image.alt = outcome[0].toUpperCase() + outcome.slice(1);
  poster.hidden = false;
}

const START_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };

// Pieces missing from the board for one color. A promotion adds an extra
// piece, so it is credited against the pawn that disappeared.
function lostPieces(pieces, color) {
  const have = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  for (const piece of pieces.values()) if (piece.color === color && piece.type !== 'k') have[piece.type]++;
  const promoted = [...'nbrq'].reduce((sum, type) => sum + Math.max(0, have[type] - START_COUNT[type]), 0);
  const lost = {};
  for (const type of 'pnbrq') lost[type] = Math.max(0, START_COUNT[type] - have[type]);
  lost.p = Math.max(0, lost.p - promoted);
  return lost;
}

const materialValue = (lost) => Object.entries(lost).reduce((sum, [type, n]) => sum + VALUE[type] * n, 0);

export function fenPieces(fen) {
  const pieces = new Map();
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let c = 0;
    for (const code of row) {
      if (code >= '1' && code <= '8') c += Number(code);
      else pieces.set(FILES[c++] + RANKS[r], {
        color: code === code.toUpperCase() ? 'w' : 'b',
        type: code.toLowerCase(),
      });
    }
  });
  return pieces;
}

export function mountBoard() {
  const root = $('chessboard');
  $('dismiss-result').addEventListener('click', () => {
    $('chess-result').hidden = true;
    root.querySelector('[tabindex="0"]').focus({ preventScroll: true });
  });
  mountBoardArt($('board-style'), (url) => {
    if (url) root.style.setProperty('--board-art', `url("${url}")`);
    else root.style.removeProperty('--board-art');
    root.classList.toggle('has-board-art', Boolean(url));
  });
  const dialog = $('promotion');
  const options = $('promotion-options');
  const cells = new Map();
  let ordered = [];
  let orientation;
  let active;
  let view;
  let pending;
  let onChoose = () => {};
  const pieceImage = mountPieceArt($('piece-style'), () => {
    if (view) render(view);
    if (pending) paintPromotion();
  });
  for (const url of Object.values(RESULT_ART)) new Image().src = url;

  // Appearance: the dialog mirrors the (hidden) title-screen selects, which keep
  // owning the stored preference and the art loading.
  for (const [copyId, sourceId] of [['appearance-pieces', 'piece-style'], ['appearance-board', 'board-style']]) {
    const copy = $(copyId);
    const source = $(sourceId);
    copy.replaceChildren(...[...source.options].map((o) => new Option(o.textContent, o.value)));
    copy.addEventListener('change', () => {
      source.value = copy.value;
      source.dispatchEvent(new Event('change'));
    });
  }
  $('open-appearance').addEventListener('click', () => {
    $('appearance-pieces').value = $('piece-style').value;
    $('appearance-board').value = $('board-style').value;
    $('appearance').showModal();
  });

  const capturedKeys = { w: '', b: '' };
  function paintCaptured(pieces) {
    const lost = { w: lostPieces(pieces, 'w'), b: lostPieces(pieces, 'b') };
    const lead = materialValue(lost.b) - materialValue(lost.w);
    for (const taker of ['w', 'b']) {
      const victim = taker === 'w' ? 'b' : 'w';
      const group = $(`captured-by-${taker}`);
      const names = [];
      const sprites = [];
      for (const type of 'qrbnp') {
        const count = lost[victim][type];
        if (count) names.push(`${count} ${pieceNames[type]}${count > 1 ? 's' : ''}`);
        for (let i = 0; i < count; i++) sprites.push(type);
      }
      group.setAttribute('aria-label', `Captured by ${colorNames[taker]}: ${names.join(', ') || 'nothing'}`);
      const advantage = (taker === 'w' ? lead : -lead);
      group.querySelector('.cap-adv').textContent = advantage > 0 ? `+${advantage}` : '';
      const key = sprites.map((type) => `${type}${pieceImage(victim, type)?.src ?? ''}`).join('|');
      if (key === capturedKeys[taker]) continue;
      capturedKeys[taker] = key;
      group.querySelector('.cap-list').replaceChildren(...sprites.map((type) => {
        const art = pieceImage(victim, type);
        if (!art) {
          const glyph = document.createElement('span');
          glyph.textContent = glyphs[type];
          glyph.className = victim === 'w' ? 'piece-white' : '';
          return glyph;
        }
        const image = document.createElement('img');
        image.src = art.src;
        image.alt = '';
        image.draggable = false;
        return image;
      }));
    }
  }

  function makeArt() {
    const piece = document.createElement('span');
    piece.setAttribute('aria-hidden', 'true');
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    image.hidden = true;
    return { piece, image };
  }

  function paintArt({ piece, image }, p) {
    const art = p && pieceImage(p.color, p.type);
    if (art && image.src !== art.src) image.src = art.src;
    if (!art && image.hasAttribute('src')) image.removeAttribute('src');
    image.hidden = !art;
    piece.textContent = p && !art ? glyphs[p.type] : '';
    piece.className = p?.color === 'w' ? 'piece-white' : '';
  }

  function setActive(square, focus = false) {
    if (active) cells.get(active).button.tabIndex = -1;
    active = square;
    const { button } = cells.get(square);
    button.tabIndex = 0;
    if (focus) button.focus();
  }

  for (const rank of RANKS) {
    for (const file of FILES) {
      const square = file + rank;
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.dataset.square = square;
      button.className = `square${(FILES.indexOf(file) + RANKS.indexOf(rank)) % 2 ? ' dark' : ''}`;
      const x = (FILES.indexOf(file) / 7) * 100;
      const y = (RANKS.indexOf(rank) / 7) * 100;
      button.style.backgroundPosition = `${x}% ${y}%`;
      const art = makeArt();
      const coordinate = document.createElement('small');
      coordinate.textContent = square;
      coordinate.setAttribute('aria-hidden', 'true');
      const castle = document.createElement('span');
      castle.className = 'castle-marker';
      castle.textContent = '!';
      castle.hidden = true;
      castle.setAttribute('aria-hidden', 'true');
      button.append(art.piece, art.image, coordinate, castle);
      button.addEventListener('focus', () => setActive(square));
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-disabled') !== 'true') onChoose(square);
      });
      cells.set(square, { button, ...art, castle });
    }
  }

  function orient(color) {
    if (color === orientation) return;
    orientation = color;
    ordered = [...cells.keys()];
    if (color === 'b') ordered.reverse();
    root.replaceChildren(...ordered.map((square) => cells.get(square).button));
    setActive(color === 'w' ? 'e2' : 'e7');
  }
  orient('w');

  const arrows = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
  root.addEventListener('keydown', (event) => {
    const offset = arrows[event.key];
    const current = ordered.indexOf(event.target.dataset.square);
    if (!offset || current === -1) return;
    event.preventDefault();
    const row = Math.floor(current / 8) + offset[0];
    const col = current % 8 + offset[1];
    if (row >= 0 && row < 8 && col >= 0 && col < 8) setActive(ordered[row * 8 + col], true);
  });

  function render(next) {
    view = next;
    const { pieces, selected, last, moves = [], playable = false, turn, checked } = next;
    const targets = new Set();
    const castleTargets = new Set();
    const castleSquares = new Set();
    for (const move of moves) {
      if (move.from === selected) {
        targets.add(move.to);
        if (move.castle) castleTargets.add(move.to);
      }
      if (move.castle && playable) {
        castleSquares.add(move.from);
        castleSquares.add(`${move.castle === 'king' ? 'h' : 'a'}${move.from[1]}`);
      }
    }
    for (const [square, cell] of cells) {
      const { button, castle } = cell;
      const p = pieces.get(square);
      const canCastle = castleSquares.has(square);
      const isTarget = targets.has(square);
      paintArt(cell, p);
      castle.hidden = !canCastle;
      button.classList.toggle('last', square === last?.from || square === last?.to);
      button.classList.toggle('selected', square === selected);
      button.classList.toggle('target', isTarget);
      button.classList.toggle('castle-target', castleTargets.has(square));
      button.classList.toggle('checked', square === checked);
      const label = p ? `${pieceNames[p.type]} (${colorNames[p.color]})` : 'empty';
      const detail = canCastle ? ', castling available' : square === checked ? ', in check' : '';
      button.setAttribute('aria-label', `${square}: ${label}${detail}${isTarget ? ', legal destination' : ''}`);
      button.setAttribute('aria-pressed', String(square === selected));
      button.setAttribute('aria-disabled', String(!playable || (!selected && p?.color !== turn)));
    }
    paintCaptured(pieces);
  }

  function paintPromotion() {
    for (const [type, art] of pending.art) paintArt(art, { color: pending.color, type });
  }

  function closePromotion(choice) {
    if (!pending) return;
    const { callback, destination } = pending;
    pending = null;
    dialog.close();
    if (choice) setActive(destination, true);
    if (choice) callback(choice);
  }

  function promote(color, destination, types, callback) {
    if (pending) return;
    const art = new Map();
    pending = { callback, destination, color, art };
    options.replaceChildren();
    for (const type of types) {
      const button = document.createElement('button');
      button.type = 'button';
      const sprite = makeArt();
      art.set(type, sprite);
      button.append(sprite.piece, sprite.image, pieceNames[type]);
      button.addEventListener('click', () => closePromotion(type));
      options.append(button);
    }
    paintPromotion();
    dialog.showModal();
  }

  $('cancel-promotion').addEventListener('click', () => closePromotion());
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closePromotion();
  });

  return { orient, render, promote, closePromotion, onChoose: (handler) => { onChoose = handler; } };
}
