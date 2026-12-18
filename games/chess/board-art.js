const styles = ['dungeon', 'crypt', 'frost', 'magma', 'verde', 'clasico', 'elfos', 'orcos', 'infierno'];
const storageKey = 'sma_chess_board_style';
const cache = new Map();

function loadStyle(style) {
  if (!cache.has(style)) {
    const image = new Image();
    image.src = new URL(`./assets/boards/${style}/board.webp`, import.meta.url).href;
    cache.set(
      style,
      image.decode().then(() => image.src, () => undefined),
    );
  }
  return cache.get(style);
}

export function mountBoardArt(select, apply) {
  let revision = 0;
  async function activate() {
    const request = ++revision;
    const style = select.value;
    const next = style === 'verde' ? undefined : await loadStyle(style);
    if (request === revision) apply(next);
  }

  try {
    const stored = localStorage.getItem(storageKey);
    if (styles.includes(stored)) select.value = stored;
  } catch {
    // Board styles still work when storage is disabled.
  }
  select.addEventListener('change', () => {
    if (!styles.includes(select.value)) return;
    try {
      localStorage.setItem(storageKey, select.value);
    } catch {
      // The selection can still change for this page.
    }
    void activate();
  });
  void activate();
}
