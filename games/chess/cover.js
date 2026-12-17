// Despliega el menú de la portada al pulsar Fight. Los enlaces de invitación
// (?sala=… o ?modo=…) abren el menú directamente.
(() => {
  const fight = document.getElementById('fight');
  const menu = document.getElementById('cover-menu');
  const params = new URLSearchParams(location.search);

  function unfold() {
    menu.hidden = false;
    fight.hidden = true;
    fight.setAttribute('aria-expanded', 'true');
    menu.querySelector('[data-cover-mode][aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  fight.addEventListener('click', unfold);
  if (params.has('sala') || params.has('modo')) unfold();
})();
