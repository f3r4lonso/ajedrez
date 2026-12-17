import { mountBoard, showResult } from './board.js';
import { initAudio, mountLocal } from './game.js';
import { mountOnline } from './online.js';

const $ = (id) => document.getElementById(id);
const board = mountBoard();
const mode = $('game-mode');
const params = new URLSearchParams(location.search);
const shortcuts = document.querySelectorAll('[data-cover-mode]');
const local = mountLocal(board, () => showMatch(true), () => showMatch(false));
let online;

function showMatch(active) {
  $('chess-cover').hidden = active;
  $('play-area').hidden = !active;
  $('local-match-controls').hidden = mode.value === 'online';
  document.body.classList.toggle('in-match', active);
  if (active) window.scrollTo(0, 0);
}

function lockModes(locked) {
  mode.disabled = locked;
  for (const button of shortcuts) button.disabled = locked;
}

function chooseMode() {
  const isOnline = mode.value === 'online';
  showMatch(false);
  for (const button of shortcuts) {
    button.setAttribute('aria-pressed', String(mode.value === button.dataset.coverMode));
  }
  $('local-controls').hidden = isOnline;
  $('ai-settings').hidden = isOnline || mode.value === 'pvp';
  $('color-setting').hidden = mode.value !== 'pve';
  showResult(null);
  if (isOnline) {
    local.pause();
    board.orient('w');
    board.render(local.preview());
    online = mountOnline(board, params.get('sala'), () => showMatch(true), lockModes);
  } else {
    online?.dispose();
    online = null;
    local.prepare();
  }
}

if (params.has('sala') || params.get('modo') === 'online') mode.value = 'online';
mode.addEventListener('change', chooseMode);
for (const button of shortcuts) {
  button.addEventListener('click', () => {
    if (mode.disabled || mode.value === button.dataset.coverMode) return;
    mode.value = button.dataset.coverMode;
    chooseMode();
  });
}
document.addEventListener('click', initAudio, { once: true });
chooseMode();
