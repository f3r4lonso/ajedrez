const styles = ['dungeon', 'clasico', 'cielo-e-infierno', 'elfos-y-orcos', 'dota-2'];
const storageKey = 'sma_chess_piece_style';
const cache = new Map();

function loadStyle(style) {
  if (!cache.has(style)) {
    const pieces = [...'wb'].flatMap((color) => [...'prnbqk'].map((type) => color + type));
    const images = pieces.map(async (piece) => {
      const image = new Image();
      image.src = new URL(`./assets/pieces/${style}/${piece}.png`, import.meta.url).href;
      try {
        await image.decode();
        return [piece, image];
      } catch {
        return [piece, undefined];
      }
    });
    cache.set(
      style,
      Promise.all(images).then((entries) => new Map(entries)),
    );
  }
  return cache.get(style);
}

export function mountPieceArt(select, onChange = () => {}) {
  let active = new Map();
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
  return (color, type) => active.get(color + type);
}
