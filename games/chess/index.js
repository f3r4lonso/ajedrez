import { mountBoard, showResult } from './board.js';
import { initAudio, mountLocal } from './game.js';
import { mountOnline } from './online.js';

const $ = (id) => document.getElementById(id);
const board = mountBoard();
const local = mountLocal(board);
const mode = $('game-mode');
const params = new URLSearchParams(location.search);
let online;

function chooseMode() {
  const isOnline = mode.value === 'online';
  $('local-controls').hidden = isOnline;
  $('ai-settings').hidden = isOnline || mode.value === 'pvp';
  $('color-setting').hidden = mode.value !== 'pve';
  showResult(null);
  if (isOnline) {
    local.pause();
    board.orient('w');
    board.render(local.preview());
    online = mountOnline(board, mode, params.get('sala'));
  } else {
    online?.dispose();
    online = null;
    local.prepare();
  }
}

if (params.has('sala') || params.get('modo') === 'online') mode.value = 'online';
mode.addEventListener('change', chooseMode);
document.addEventListener('click', initAudio, { once: true });
chooseMode();
