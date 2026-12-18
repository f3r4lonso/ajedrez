(() => {
  const intro = document.getElementById('cover-intro');
  const menu = document.getElementById('cover-menu');
  const params = new URLSearchParams(location.search);

  function unfold() {
    menu.hidden = false;
    intro.hidden = true;
    menu.querySelector('[data-cover-mode][aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  document.getElementById('cover-play').addEventListener('click', unfold);
  if (params.has('sala') || params.has('modo')) unfold();
})();
