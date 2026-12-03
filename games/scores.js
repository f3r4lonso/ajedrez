// Puntajes y tabla de posiciones compartidos por los juegos clasicos.
// Se guardan en este dispositivo (localStorage). No hay servidor.
(function () {
  const PREFIX = 'sma_scores_v1_';
  const NAME_KEY = 'sma_player_name';
  const MAX_KEEP = 50;

  function safeGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  function safeSet(key, val) {
    try {
      localStorage.setItem(key, val);
      return true;
    } catch (e) {
      return false;
    }
  }

  function load(game) {
    try {
      const arr = JSON.parse(safeGet(PREFIX + game) || '[]');
      return Array.isArray(arr) ? arr.filter((e) => e && typeof e.score === 'number') : [];
    } catch (e) {
      return [];
    }
  }

  function sorted(list) {
    return list.slice().sort((a, b) => b.score - a.score || a.date - b.date);
  }

  function top(game, n) {
    return sorted(load(game)).slice(0, n || 10);
  }

  function add(game, name, score, note) {
    const clean =
      String(name || '')
        .trim()
        .slice(0, 14) || 'Anonimo';
    const entry = {
      name: clean,
      score: Math.max(0, Math.round(score)),
      note: note || '',
      date: Date.now(),
    };
    const list = sorted(load(game).concat(entry)).slice(0, MAX_KEEP);
    safeSet(PREFIX + game, JSON.stringify(list));
    safeSet(NAME_KEY, clean);
    return entry;
  }

  function best(game) {
    const t = top(game, 1);
    return t.length ? t[0].score : 0;
  }

  function clear(game) {
    try {
      localStorage.removeItem(PREFIX + game);
    } catch (e) {}
  }

  function injectStyle() {
    if (document.getElementById('scores-style')) return;
    const s = document.createElement('style');
    s.id = 'scores-style';
    s.textContent = `
      .sc-box { width: min(92vw, 360px); margin: 0 auto 16px; text-align: center; font-family: 'Space Mono', monospace; color: var(--text, #eee); }
      .sc-box .sc-score { font-size: 0.8rem; color: var(--text-muted, #aaa); margin-bottom: 8px; }
      .sc-box .sc-score b { color: var(--accent, #00d9ff); font-size: 1.1rem; }
      .sc-form { display: flex; gap: 6px; justify-content: center; margin-bottom: 10px; }
      .sc-form input { flex: 1 1 auto; min-width: 0; padding: 10px 12px; font: 16px 'Space Mono', monospace; background: rgba(255,255,255,0.06); border: 1px solid var(--border, #333); border-radius: 8px; color: inherit; }
      .sc-form button { padding: 10px 14px !important; font-size: 0.8rem !important; }
      .sc-table { width: 100%; border-collapse: collapse; font-size: 0.75rem; }
      .sc-table th { color: var(--text-muted, #aaa); font-weight: 400; text-transform: uppercase; letter-spacing: 1px; font-size: 0.6rem; padding: 4px; }
      .sc-table td { padding: 5px 4px; border-top: 1px solid rgba(255,255,255,0.06); }
      .sc-table td:first-child { width: 28px; color: var(--text-muted, #aaa); }
      .sc-table td.sc-n { text-align: left; overflow: hidden; text-overflow: ellipsis; max-width: 120px; white-space: nowrap; }
      .sc-table td.sc-s { text-align: right; font-weight: 700; color: var(--accent, #00d9ff); }
      .sc-table td.sc-note { color: var(--text-muted, #aaa); font-size: 0.6rem; text-align: right; }
      .sc-table tr.sc-me td { background: rgba(0,217,255,0.12); }
      .sc-empty { color: var(--text-muted, #aaa); font-size: 0.75rem; padding: 10px; }
      .sc-fab { position: fixed; right: 10px; bottom: 10px; z-index: 40; padding: 8px 12px !important; font-size: 0.75rem !important; border-radius: 20px !important; opacity: 0.9; }
      .sc-modal { position: fixed; inset: 0; z-index: 200; background: rgba(5,5,8,0.92); display: none; align-items: center; justify-content: center; overflow-y: auto; padding: 16px; }
      .sc-modal.show { display: flex; }
      .sc-modal .sc-inner { width: min(94vw, 380px); max-height: 100%; overflow-y: auto; text-align: center; }
      .sc-modal h2 { font-family: 'Space Mono', monospace; color: var(--accent, #00d9ff); margin: 0 0 12px; font-size: 1.2rem; }
      .sc-modal .sc-actions { display: flex; gap: 8px; justify-content: center; margin-top: 14px; }
      .sc-modal .sc-actions button { padding: 10px 18px; font-size: 0.8rem; }
    `;
    document.head.appendChild(s);
  }

  function table(game, highlight, limit) {
    const rows = top(game, limit || 10);
    const wrap = document.createElement('div');
    if (!rows.length) {
      wrap.className = 'sc-empty';
      wrap.textContent = 'Aun no hay puntajes. Se el primero.';
      return wrap;
    }
    const t = document.createElement('table');
    t.className = 'sc-table';
    t.innerHTML =
      '<thead><tr><th>#</th><th style="text-align:left">Jugador</th><th style="text-align:right">Puntos</th><th></th></tr></thead>';
    const tb = document.createElement('tbody');
    rows.forEach((e, i) => {
      const tr = document.createElement('tr');
      if (highlight && e.date === highlight.date && e.name === highlight.name)
        tr.className = 'sc-me';
      const c1 = document.createElement('td');
      c1.textContent = i + 1;
      const c2 = document.createElement('td');
      c2.className = 'sc-n';
      c2.textContent = e.name;
      const c3 = document.createElement('td');
      c3.className = 's sc-s';
      c3.className = 'sc-s';
      c3.textContent = e.score;
      const c4 = document.createElement('td');
      c4.className = 'sc-note';
      c4.textContent = e.note || '';
      tr.append(c1, c2, c3, c4);
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    wrap.appendChild(t);
    return wrap;
  }

  // Muestra puntaje + formulario de nombre + tabla dentro del overlay de fin de partida.
  function showResult(game, score, note) {
    injectStyle();
    const overlay = document.getElementById('overlay');
    if (!overlay) return;
    const old = overlay.querySelector('.sc-box');
    if (old) old.remove();
    const box = document.createElement('div');
    box.className = 'sc-box';
    const info = document.createElement('div');
    info.className = 'sc-score';
    info.innerHTML = 'Tu puntaje: <b></b>';
    info.querySelector('b').textContent = Math.round(score);
    box.appendChild(info);

    const form = document.createElement('div');
    form.className = 'sc-form';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 14;
    input.placeholder = 'Tu nombre';
    input.value = safeGet(NAME_KEY) || '';
    input.setAttribute('aria-label', 'Tu nombre');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Guardar';
    form.append(input, btn);
    box.appendChild(form);

    const holder = document.createElement('div');
    holder.appendChild(table(game, null, 5));
    box.appendChild(holder);

    let saved = false;
    function save() {
      if (saved) return;
      saved = true;
      const entry = add(game, input.value, score, note);
      form.remove();
      info.innerHTML = 'Guardado. Tu puntaje: <b></b>';
      info.querySelector('b').textContent = entry.score;
      holder.innerHTML = '';
      holder.appendChild(table(game, entry, 5));
    }
    btn.addEventListener('click', save);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') save();
    });

    const firstBtn = overlay.querySelector('button');
    if (firstBtn) overlay.insertBefore(box, firstBtn);
    else overlay.appendChild(box);
    overlay.style.overflowY = 'auto';
  }

  // Boton flotante con el ranking completo (top 10).
  function mountButton(game, title) {
    injectStyle();
    const modal = document.createElement('div');
    modal.className = 'sc-modal';
    const inner = document.createElement('div');
    inner.className = 'sc-inner';
    modal.appendChild(inner);

    function open() {
      inner.innerHTML = '';
      const h = document.createElement('h2');
      h.textContent = 'Ranking - ' + (title || game);
      inner.appendChild(h);
      inner.appendChild(table(game, null, 10));
      const actions = document.createElement('div');
      actions.className = 'sc-actions';
      const close = document.createElement('button');
      close.textContent = 'Cerrar';
      close.addEventListener('click', () => modal.classList.remove('show'));
      const reset = document.createElement('button');
      reset.textContent = 'Borrar';
      reset.addEventListener('click', () => {
        if (window.confirm('Borrar todos los puntajes de este juego en este dispositivo?')) {
          clear(game);
          open();
        }
      });
      actions.append(close, reset);
      inner.appendChild(actions);
      modal.classList.add('show');
    }

    const fab = document.createElement('button');
    fab.className = 'sc-fab';
    fab.type = 'button';
    fab.textContent = 'Ranking';
    fab.addEventListener('click', open);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('show');
    });
    document.body.append(fab, modal);
  }

  window.Scores = { add, top, best, clear, showResult, mountButton };
})();
