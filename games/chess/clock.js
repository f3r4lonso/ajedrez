const SECOND_MS = 1000;
const TICK_WINDOW_MS = 10 * SECOND_MS;

export function isNewSnapshot(previous, next) {
  if (!previous || next.version > previous.version) return true;
  return next.version === previous.version &&
    (next.clock?.asOfMs ?? 0) >= (previous.clock?.asOfMs ?? 0);
}

export function remainingMs(clock, color, elapsedMs) {
  const initial = color === 'w' ? clock.whiteMs : clock.blackMs;
  return Math.max(0, initial - (clock.activeColor === color ? Math.max(0, elapsedMs) : 0));
}

export function formatTime(ms) {
  const seconds = Math.ceil(ms / SECOND_MS);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function tickSecond(ms) {
  return ms > 0 && ms <= TICK_WINDOW_MS ? Math.ceil(ms / SECOND_MS) : null;
}
