const styles = ['clasico', 'elfos', 'orcos', 'infierno'];
const storageKey = 'sma_chess_board_style';
const cache = new Map();

function loadStyle(style) {
  if (!cache.has(style)) {
    const image = new Image();
    image.src = new URL(`./assets/boards/${style}/board.webp`, import.meta.url).href;
    cache.set(
      style,
      image
        .decode()
        .then(() => image)
        .catch(() => undefined),
    );
  }
  return cache.get(style);
}

export function mountBoardArt(select, onChange = () => {}) {
  let active;
  let revision = 0;
  const activate = async () => {
    const request = ++revision;
    const next = await loadStyle(select.value);
    if (request !== revision) return;
    active = next;
    onChange();
  };

  try {
    const stored = localStorage.getItem(storageKey);
    if (styles.includes(stored)) select.value = stored;
  } catch {
    // The style can still be changed for the current page.
  }
  select.addEventListener('change', () => {
    if (!styles.includes(select.value)) return;
    try {
      localStorage.setItem(storageKey, select.value);
    } catch {
      // Private or sandboxed browsers may block storage.
    }
    void activate();
  });
  void activate();
  return () => active;
}
