import { mountRoomChat } from '../online/room-chat.js';
import { mountBoardArt } from './board-art.js';
import { mountPieceArt } from './piece-art.js';

(() => {
  const $ = (id) => document.getElementById(id);
  const status = $('online-status'),
    error = $('online-error'),
    enter = $('enter');
  const initialId = new URLSearchParams(location.search).get('sala');
  const names = { w: 'Blancas', b: 'Negras' };
  const pieces = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  const pieceNames = { k: 'rey', q: 'dama', r: 'torre', b: 'alfil', n: 'caballo', p: 'peón' };
  const pieceImage = mountPieceArt($('piece-style'), draw);
  const boardArt = mountBoardArt($('board-style'), applyBoardArt);
  const resultArt = $('online-result');
  const RESULT_ART = {
    victory: new URL('./assets/results/victory.webp', import.meta.url).href,
    defeat: new URL('./assets/results/defeat.webp', import.meta.url).href,
  };
  for (const source of Object.values(RESULT_ART)) {
    const image = new Image();
    image.src = source;
  }
  let room,
    player,
    selected,
    busy = false,
    offline = false,
    polling = false,
    storageFailed = false;
  const buttons = new Map(),
    files = [...'abcdefgh'],
    ranks = [...'87654321'];
  const key = (id) => `sma_chess_room_${id}`;
  const storage = {
    get(id) {
      try {
        return localStorage.getItem(key(id));
      } catch {
        return null;
      }
    },
    set(id, token) {
      try {
        localStorage.setItem(key(id), token);
      } catch {
        storageFailed = true;
      }
    },
  };
  const roomPath = (id) => `/api/chess/rooms/${id}`;
  const say = (text) => {
    if (status.textContent !== text) status.textContent = text;
  };
  function showError(text = '') {
    error.textContent = text;
    error.hidden = !text;
  }

  function applyBoardArt() {
    const image = boardArt();
    const value = image ? `url("${image.src}")` : '';
    for (const { button } of buttons.values()) button.style.backgroundImage = value;
  }

  async function api(path, method = 'GET', data = {}, credential = player) {
    const headers = credential ? { Authorization: `Bearer ${credential}` } : {};
    if (method === 'POST') headers['Content-Type'] = 'application/json';
    const response = await fetch(path, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || !json) {
      const e = new Error(json?.error || 'No se encontró el servidor de Ajedrez online.');
      e.status = response.status;
      throw e;
    }
    return json;
  }

  function accept(data) {
    if (room && data.room.version < room.version) return;
    if (!room || data.room.version !== room.version) {
      room = data.room;
      selected = null;
    }
    offline = false;
    draw();
  }

  function start(data, credential) {
    player = data.token || credential;
    if (player) storage.set(data.room.id, player);
    const invite = new URL('online.html', location.href);
    invite.searchParams.set('sala', data.room.id);
    history.replaceState(null, '', invite);
    $('invite-link').value = invite.href;
    const white = data.room.color === 'w';
    const orderedRanks = white ? ranks : [...ranks].reverse();
    const orderedFiles = white ? files : [...files].reverse();
    for (const [r, rank] of orderedRanks.entries()) {
      for (const [c, file] of orderedFiles.entries()) {
        const square = file + rank,
          button = document.createElement('button');
        button.type = 'button';
        button.className = `square${(r + c) % 2 ? ' dark' : ''}`;
        button.style.backgroundPosition = `${(files.indexOf(file) / 7) * 100}% ${(ranks.indexOf(rank) / 7) * 100}%`;
        button.onclick = () => choose(square);
        const piece = document.createElement('span');
        piece.setAttribute('aria-hidden', 'true');
        const artwork = document.createElement('img');
        artwork.alt = '';
        artwork.draggable = false;
        artwork.hidden = true;
        const coordinate = document.createElement('small');
        coordinate.textContent = square;
        coordinate.setAttribute('aria-hidden', 'true');
        button.append(piece, artwork, coordinate);
        $('chessboard').append(button);
        buttons.set(square, { button, piece, artwork });
      }
    }
    $('lobby').hidden = true;
    $('online-game').hidden = false;
    applyBoardArt();
    accept(data);
    mountRoomChat($('chess-chat'), { request: api, game: 'chess', room: room.id });
    setTimeout(sync, 900);
  }

  const current = new Map();
  function draw() {
    if (!room) return;
    current.clear();
    room.fen
      .split(' ')[0]
      .split('/')
      .forEach((row, i) => {
        let column = 0;
        for (const code of row) {
          if (/\d/.test(code)) column += Number(code);
          else
            current.set(files[column++] + ranks[i], {
              color: code === code.toUpperCase() ? 'w' : 'b',
              type: code.toLowerCase(),
            });
        }
      });
    const playable = room.ready && !room.result && !busy && !offline && room.color === room.turn;
    for (const [square, { button, piece, artwork }] of buttons) {
      const p = current.get(square);
      const image = p && pieceImage(p.color, p.type);
      if (image && artwork.src !== image.src) artwork.src = image.src;
      if (!image && artwork.hasAttribute('src')) artwork.removeAttribute('src');
      artwork.hidden = !image;
      piece.textContent = p && !image ? pieces[p.type] : '';
      piece.className = p?.color === 'w' ? 'piece-white' : '';
      button.classList.toggle('last', square === room.last?.from || square === room.last?.to);
      button.classList.toggle('selected', square === selected);
      button.setAttribute(
        'aria-label',
        p ? `${square}: ${pieceNames[p.type]} (${names[p.color]})` : `${square}: vacía`,
      );
      button.setAttribute(
        'aria-disabled',
        String(!playable || (!selected && p?.color !== room.color)),
      );
    }
    $('invitation').hidden = room.ready;
    $('resign').disabled = !room.ready || !!room.result || busy || offline;
    $('fresh').hidden = !room.result;
    if (room.result) {
      if (room.result.winner) {
        const won = room.result.winner === room.color;
        const source = won ? RESULT_ART.victory : RESULT_ART.defeat;
        if (resultArt.src !== source) resultArt.src = source;
        resultArt.alt = won ? 'Victoria' : 'Derrota';
        resultArt.hidden = false;
      } else {
        resultArt.hidden = true;
        resultArt.removeAttribute('src');
      }
      say(
        `${room.result.winner ? `Ganan ${names[room.result.winner].toLowerCase()}` : 'Tablas'}: ${room.result.reason}.`,
      );
    } else {
      resultArt.hidden = true;
      resultArt.removeAttribute('src');
      if (offline) say('Se perdió la conexión. Intentando recuperar la partida…');
      else if (!room.ready)
        say('Eres Blancas. Comparte el enlace; la partida empieza cuando entre tu rival.');
      else
        say(
          `Eres ${names[room.color]}. ${room.turn === room.color ? 'Es tu turno.' : `Turno de ${names[room.turn]}.`}${room.last ? ` Última jugada: ${room.last.san}.` : ''}`,
        );
    }
  }

  async function sync() {
    if (!room || room.result || polling) return;
    polling = true;
    try {
      accept(await api(roomPath(room.id)));
    } catch {
      offline = true;
      draw();
    } finally {
      polling = false;
      if (!room.result) setTimeout(sync, offline ? 2300 : 900);
    }
  }

  async function action(path, data) {
    busy = true;
    showError();
    draw();
    try {
      accept(await api(`${roomPath(room.id)}/${path}`, 'POST', { ...data, version: room.version }));
    } catch (e) {
      showError(
        e.status
          ? e.message
          : 'No se pudo confirmar la acción. Comprueba el tablero antes de repetirla.',
      );
      if (!e.status) offline = true;
    } finally {
      busy = false;
      draw();
    }
  }

  function choose(square) {
    if (busy || offline || !room.ready || room.result || room.turn !== room.color) return;
    if (square === selected) {
      selected = null;
      draw();
      return;
    }
    if (current.get(square)?.color === room.color) {
      selected = square;
      showError();
      draw();
      return;
    }
    if (!selected) return;
    const promotion =
      current.get(selected)?.type === 'p' && square[1] === (room.color === 'w' ? '8' : '1')
        ? $('promotion').value
        : undefined;
    action('moves', { from: selected, to: square, promotion });
  }

  $('resign').onclick = () => {
    if (
      !busy &&
      !offline &&
      room?.ready &&
      !room.result &&
      window.confirm('¿Quieres rendirte y finalizar la partida?')
    )
      action('resign', {});
  };
  $('copy').onclick = async () => {
    const link = $('invite-link');
    try {
      await navigator.clipboard.writeText(link.value);
      $('copy').textContent = 'Enlace copiado';
    } catch {
      link.focus();
      link.select();
      showError('Copia el enlace seleccionado y envíaselo a tu rival.');
    }
  };
  enter.onclick = async () => {
    enter.disabled = true;
    showError();
    try {
      const data = initialId
        ? await api(`${roomPath(initialId)}/join`, 'POST')
        : await api('/api/chess/rooms', 'POST');
      start(data);
      if (storageFailed)
        showError('Tu navegador no permite guardar el asiento. Mantén esta pestaña abierta.');
    } catch (e) {
      showError(e.message === 'Failed to fetch' ? 'No se pudo conectar al servidor.' : e.message);
      enter.disabled = false;
    }
  };

  async function init() {
    if (initialId !== null && !/^[\w-]{16}$/.test(initialId)) {
      say('El enlace de invitación no es válido.');
      return;
    }
    enter.textContent = initialId ? 'Entrar a la partida' : 'Crear sala privada';
    const credential = initialId && storage.get(initialId);
    if (credential) {
      try {
        start(await api(roomPath(initialId), 'GET', {}, credential), credential);
        return;
      } catch (e) {
        if (e.status !== 401) {
          say('No se pudo recuperar el asiento.');
          showError(e.message);
          enter.textContent = 'Reintentar';
          enter.onclick = () => location.reload();
          enter.disabled = false;
          return;
        }
      }
    }
    say(
      initialId
        ? 'Te invitaron a jugar. Entra para ocupar el asiento de Negras.'
        : 'Crea una sala y envía el enlace a tu rival.',
    );
    enter.disabled = false;
  }
  init();
})();
