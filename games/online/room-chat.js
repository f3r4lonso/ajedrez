// El panel no conoce las reglas del juego ni las credenciales de los jugadores.
export function mountRoomChat(container, { request, game, room }) {
  const path = `/api/chat/${encodeURIComponent(game)}/${encodeURIComponent(room)}/messages`;
  container.innerHTML = `
    <h2>Chat de la partida</h2>
    <p class="room-chat__empty">Aún no hay mensajes.</p>
    <div class="room-chat__log" role="log" aria-label="Mensajes de la partida" tabindex="0">
      <ol></ol>
    </div>
    <form class="room-chat__form">
      <label class="room-chat__input-label">
        <span>Mensaje</span>
        <input type="text" maxlength="240" required placeholder="Escribe un mensaje" autocomplete="off">
      </label>
      <button type="submit">Enviar</button>
    </form>
    <p class="room-chat__status" role="status"></p>`;
  const find = (sel) => container.querySelector(sel);
  const log = find('div[role="log"]'),
    list = find('ol'),
    form = find('form');
  const input = find('input'),
    send = find('button'),
    feedback = find('[role="status"]');
  let latest = 0,
    closed = false,
    sending = false,
    timer,
    errorSource;
  const say = (text, source) => {
    if (feedback.textContent !== text) feedback.textContent = text;
    errorSource = source;
  };

  function display({ messages }) {
    if (closed) return;
    const lastId = messages.at(-1)?.id ?? 0;
    if (lastId <= latest) return;
    const follow = latest === 0 || log.scrollHeight - log.clientHeight - log.scrollTop < 36;
    const previousTop = log.scrollTop,
      previousHeight = log.scrollHeight;
    const firstId = messages[0].id;
    let removed = false;
    while (list.firstElementChild && Number(list.firstElementChild.dataset.id) < firstId) {
      list.firstElementChild.remove();
      removed = true;
    }
    const prunedHeight = log.scrollHeight;
    for (const message of messages) {
      if (message.id <= latest) continue;
      const row = document.createElement('li');
      row.dataset.id = message.id;
      row.classList.toggle('mine', message.mine);
      const author = document.createElement('strong');
      author.textContent = message.mine ? 'Tú' : message.label;
      const text = document.createElement('span');
      text.textContent = message.text;
      row.append(author, text);
      list.append(row);
    }
    latest = lastId;
    find('.room-chat__empty').hidden = true;
    if (follow) log.scrollTop = log.scrollHeight;
    else if (removed) log.scrollTop = Math.max(0, previousTop - (previousHeight - prunedHeight));
  }

  async function refresh() {
    if (closed) return;
    try {
      display(await request(path));
      if (!closed && errorSource === 'sync') say('');
    } catch (e) {
      if (!closed && errorSource !== 'send')
        say(e.status ? e.message : 'Chat desconectado. Intentando reconectar…', 'sync');
    } finally {
      if (!closed) timer = setTimeout(refresh, document.hidden ? 6000 : 1800);
    }
  }

  form.onsubmit = async (event) => {
    event.preventDefault();
    const draft = input.value,
      text = draft.trim();
    if (closed || sending || !text) return;
    sending = true;
    send.disabled = true;
    say('');
    try {
      display(await request(path, 'POST', { text }));
      if (!closed) {
        if (input.value === draft) input.value = '';
        log.scrollTop = log.scrollHeight;
      }
    } catch (e) {
      if (!closed) say(e.status ? e.message : 'No se pudo confirmar el envío.', 'send');
    } finally {
      sending = false;
      send.disabled = false;
    }
  };
  refresh();

  return () => {
    closed = true;
    clearTimeout(timer);
    form.onsubmit = null;
    container.replaceChildren();
  };
}
