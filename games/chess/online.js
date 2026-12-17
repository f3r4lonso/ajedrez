import { mountRoomChat } from '../online/room-chat.js';
import { colorNames, fenPieces, say, showResult } from './board.js';
import { isNewSnapshot, formatTime, remainingMs, tickSecond } from './clock.js';
import { initAudio, playSound } from './game.js';

const $ = (id) => document.getElementById(id);
const roomPath = (id) => `/api/chess/rooms/${id}`;
const key = (id) => `sma_chess_room_${id}`;
const MUTE_KEY = 'sma_chess_clock_muted';
const POLL_MS = 900;
const RETRY_MS = 2300;
const REQUEST_TIMEOUT_MS = 6000;

function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function connectionError(error) {
  return error.status ? error.message : 'No se pudo conectar al servidor.';
}

export function mountOnline(board, initialId, onStart, lockModes) {
  const enter = $('enter');
  const clockEl = $('chess-clock');
  const preset = $('clock-preset');
  const mute = $('mute-clock');
  const clockLabels = { w: $('clock-w'), b: $('clock-b') };
  const clockValues = { w: clockLabels.w.querySelector('b'), b: clockLabels.b.querySelector('b') };
  const events = new AbortController();
  const listen = (target, name, fn) => target.addEventListener(name, fn, { signal: events.signal });
  let room;
  let player;
  let pieces;
  let selected;
  let busy = false;
  let offline = false;
  let polling = false;
  let timer;
  let frame;
  let receivedAt;
  let requestNumber = 0;
  let lastSuccess = 0;
  let lastTick = Infinity;
  let chatCleanup;
  let muted = stored(MUTE_KEY) === '1';

  function showError(text = '') {
    const error = $('online-error');
    error.textContent = text;
    error.hidden = !text;
  }

  async function api(path, method = 'GET', data = {}, credential = player) {
    const headers = credential ? { Authorization: `Bearer ${credential}` } : {};
    if (method === 'POST') headers['Content-Type'] = 'application/json';
    // Safari iOS anterior a 17.4 no combina señales con AbortSignal.any.
    const request = new AbortController();
    const abort = () => request.abort();
    if (events.signal.aborted) abort();
    else events.signal.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(path, {
        method,
        headers,
        body: method === 'POST' ? JSON.stringify(data) : undefined,
        signal: request.signal,
        cache: 'no-store',
      });
      const json = await response.json().catch((error) => {
        if (request.signal.aborted) throw error;
        return null;
      });
      if (!response.ok || !json) {
        const error = new Error(json?.error || 'No se encontró el servidor de Ajedrez online.');
        error.status = response.status;
        error.body = json;
        throw error;
      }
      return json;
    } finally {
      clearTimeout(timeout);
      events.signal.removeEventListener('abort', abort);
    }
  }

  function displayMute() {
    mute.setAttribute('aria-pressed', String(muted));
  }

  function drawClock(now = performance.now()) {
    const clock = room?.clock;
    clockEl.hidden = !clock;
    if (!clock) return;
    if (preset.textContent !== clock.preset) preset.textContent = clock.preset;
    for (const color of ['w', 'b']) {
      const ms = remainingMs(clock, color, room.result || !room.ready ? 0 : now - receivedAt);
      const active = color === clock.activeColor && !room.result && room.ready;
      const second = active ? tickSecond(ms) : null;
      clockLabels[color].classList.toggle('active', active);
      clockLabels[color].classList.toggle('urgent', second !== null);
      const display = formatTime(ms);
      if (clockValues[color].textContent !== display) clockValues[color].textContent = display;
      if (color === room.color && second !== null && second < lastTick && !busy && !offline && !document.hidden) {
        lastTick = second;
        if (!muted) playSound('tick');
      }
    }
  }

  function clockFrame(now) {
    frame = undefined;
    drawClock(now);
    scheduleClock();
  }

  function scheduleClock() {
    if (frame === undefined && room?.clock?.activeColor && room.ready && !room.result && !document.hidden)
      frame = requestAnimationFrame(clockFrame);
  }

  function playable() {
    return room?.ready && !room.result && !busy && !offline && room.color === room.turn;
  }

  function draw() {
    if (!room) return;
    if (room.ready && !chatCleanup) {
      onStart();
      $('online-controls').hidden = false;
      $('chess-chat').hidden = false;
      chatCleanup = mountRoomChat($('chess-chat'), { request: api, game: 'chess', room: room.id });
      document.querySelector('#chessboard [tabindex="0"]').focus({ preventScroll: true });
    }
    const moves = playable() ? room.legalMoves ?? [] : [];
    board.render({
      pieces,
      selected,
      playable: playable(),
      moves,
      turn: room.turn,
      last: room.last,
      checked: /[+#]$/.test(room.last?.san ?? '') ?
        [...pieces].find(([, p]) => p.type === 'k' && p.color === room.turn)?.[0] : undefined,
    });
    $('invitation').hidden = room.ready;
    $('resign').disabled = !room.ready || !!room.result || busy || offline;
    $('resign').hidden = Boolean(room.result);
    $('fresh').hidden = !room.result;
    if (room.result) {
      const { winner, reason } = room.result;
      showResult(winner ? (winner === room.color ? 'victory' : 'defeat') : null);
      say(`${winner ? `Ganan ${colorNames[winner].toLowerCase()}` : 'Tablas'}: ${reason}.`);
    } else if (offline) {
      say('Se perdió la conexión. Intentando recuperar la partida…');
    } else if (!room.ready) {
      say('Eres Blancas. Comparte el enlace; la partida empieza cuando entre tu rival.');
    } else {
      const turnText = room.turn === room.color ? 'Es tu turno.' : `Turno de ${colorNames[room.turn]}.`;
      say(`Eres ${colorNames[room.color]}. ${turnText}${room.last ? ` Última jugada: ${room.last.san}.` : ''}`);
    }
  }

  function moveSound(san) {
    if (san.startsWith('O-O')) return 'castle';
    if (san.includes('=')) return 'promote';
    return san.includes('x') ? 'capture' : 'move';
  }

  function accept({ room: next }, sequence) {
    const now = performance.now();
    if (events.signal.aborted || !isNewSnapshot(room, next)) return;
    lastSuccess = Math.max(lastSuccess, sequence);
    const previous = room;
    const changed = !previous || next.version !== previous.version;
    const reconnecting = offline;
    // Un sello idéntico no rejuvenece la estimación si dos respuestas se cruzan.
    if (changed || next.clock?.asOfMs !== previous?.clock?.asOfMs) receivedAt = now;
    room = next;
    offline = false;
    if (changed) {
      selected = null;
      lastTick = Infinity;
      board.closePromotion();
      pieces = fenPieces(room.fen);
      if (previous && room.fen !== previous.fen && room.last) playSound(moveSound(room.last.san));
      if (previous && room.result && !previous.result) playSound('gameover');
    }
    if (changed || reconnecting) draw();
    drawClock(now);
    scheduleClock();
  }

  function start(data, credential, sequence) {
    if (events.signal.aborted) return;
    player = data.token || credential;
    if (player) {
      try {
        localStorage.setItem(key(data.room.id), player);
      } catch {
        showError('Tu navegador no permite guardar el asiento. Mantén esta pestaña abierta.');
      }
    }
    const invite = new URL('index.html', location.href);
    invite.searchParams.set('sala', data.room.id);
    history.replaceState(null, '', invite);
    $('invite-link').value = invite.href;
    $('lobby').hidden = true;
    lockModes(true);
    board.orient(data.room.color);
    board.onChoose(choose);
    accept(data, sequence);
    if (!room.ready) $('copy').focus();
    scheduleSync();
  }

  function scheduleSync() {
    clearTimeout(timer);
    if (!room?.result && !events.signal.aborted && !document.hidden)
      timer = setTimeout(sync, offline ? RETRY_MS : POLL_MS);
  }

  async function sync() {
    if (!room || room.result || polling || events.signal.aborted || document.hidden) return;
    polling = true;
    const sequence = ++requestNumber;
    try {
      accept(await api(roomPath(room.id)), sequence);
    } catch {
      if (!events.signal.aborted && !room.result && sequence > lastSuccess) {
        offline = true;
        board.closePromotion();
        draw();
      }
    } finally {
      polling = false;
      scheduleSync();
    }
  }

  async function action(path, data) {
    busy = true;
    showError();
    draw();
    const sequence = ++requestNumber;
    try {
      accept(await api(`${roomPath(room.id)}/${path}`, 'POST', { ...data, version: room.version }), sequence);
    } catch (error) {
      if (events.signal.aborted) return;
      if (error.status === 409 && error.body?.code === 'TIMEOUT' && error.body.room) {
        accept(error.body, sequence);
        return;
      }
      showError(error.status ? error.message :
        'No se pudo confirmar la acción. Comprueba el tablero antes de repetirla.');
      if (!error.status && sequence > lastSuccess) offline = true;
      void sync();
    } finally {
      busy = false;
      if (!events.signal.aborted) draw();
    }
  }

  function choose(square) {
    if (!playable()) return;
    initAudio();
    const choices = (room.legalMoves ?? []).filter(({ from, to }) => from === selected && to === square);
    if (choices.length) {
      const from = selected;
      const version = room.version;
      const commit = (promotion) => {
        if (playable() && room.version === version) void action('moves', { from, to: square, promotion });
      };
      if (choices.some(({ promotion }) => promotion)) {
        const available = ['q', 'r', 'b', 'n'].filter((type) =>
          choices.some(({ promotion }) => promotion === type));
        board.promote(room.color, square, available, commit);
      } else commit();
      return;
    }
    selected = square !== selected && pieces.get(square)?.color === room.color ? square : null;
    showError();
    draw();
  }

  listen($('resign'), 'click', () => {
    if (!busy && !offline && room?.ready && !room.result && window.confirm('¿Quieres rendirte y finalizar la partida?'))
      void action('resign', {});
  });
  listen($('copy'), 'click', async () => {
    const link = $('invite-link');
    try {
      await navigator.clipboard.writeText(link.value);
      $('copy').textContent = 'Enlace copiado';
    } catch {
      link.focus();
      link.select();
      showError('Copia el enlace seleccionado y envíaselo a tu rival.');
    }
  });
  listen(mute, 'click', () => {
    initAudio();
    muted = !muted;
    displayMute();
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // La preferencia se mantiene en esta pestaña.
    }
  });
  listen(document, 'visibilitychange', () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = undefined;
    if (!document.hidden && room) {
      void sync();
      scheduleClock();
    }
  });

  listen(enter, 'click', async () => {
    initAudio();
    enter.disabled = true;
    lockModes(true);
    showError();
    try {
      const timeControl = $('time-control').value;
      const sequence = ++requestNumber;
      const data = initialId
        ? await api(`${roomPath(initialId)}/join`, 'POST')
        : await api('/api/chess/rooms', 'POST', timeControl ? { timeControl } : {});
      start(data, undefined, sequence);
    } catch (error) {
      showError(connectionError(error));
      enter.disabled = false;
      lockModes(false);
    }
  });

  async function init() {
    board.onChoose(() => {});
    $('lobby').hidden = false;
    $('copy').textContent = 'Copiar enlace';
    $('time-control-label').hidden = initialId !== null;
    enter.textContent = initialId ? 'Entrar a la partida' : 'Crear sala privada';
    enter.disabled = true;
    if (initialId !== null && !/^[\w-]{16}$/.test(initialId)) {
      say('El enlace de invitación no es válido.');
      return;
    }
    const credential = initialId && stored(key(initialId));
    if (credential) {
      say('Recuperando tu asiento…');
      lockModes(true);
      try {
        const sequence = ++requestNumber;
        start(await api(roomPath(initialId), 'GET', {}, credential), credential, sequence);
        return;
      } catch (error) {
        lockModes(false);
        if (error.status !== 401) {
          say('No se pudo recuperar el asiento.');
          showError(connectionError(error));
          enter.hidden = true;
          const retry = document.createElement('a');
          retry.href = location.href;
          retry.textContent = 'Reintentar';
          $('lobby').append(retry);
          events.signal.addEventListener('abort', () => {
            retry.remove();
            enter.hidden = false;
          }, { once: true });
          return;
        }
      }
    }
    say(initialId ? 'Te invitaron a jugar. Entra para ocupar el asiento de Negras.' :
      'Crea una sala y envía el enlace a tu rival.');
    enter.disabled = false;
  }

  displayMute();
  void init();
  return {
    dispose() {
      events.abort();
      chatCleanup?.();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      board.closePromotion();
      showError();
      for (const element of [$('lobby'), $('invitation'), $('online-controls'), $('chess-chat'), clockEl])
        element.hidden = true;
    },
  };
}
