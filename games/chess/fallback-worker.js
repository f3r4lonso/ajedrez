import { evaluateFallback } from './game.js';

self.onmessage = ({ data }) => {
  self.postMessage(evaluateFallback(data.board, data.epTarget, data.player, data.depth));
};
