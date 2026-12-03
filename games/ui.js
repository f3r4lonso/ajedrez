// Accesibilidad ligera compartida: no modifica reglas ni controles de cada juego.
document.body.dataset.smaUi = 'true';

document.querySelectorAll('canvas').forEach((canvas, index) => {
  if (!canvas.hasAttribute('aria-label')) {
    const title = document.title.split('|')[0].trim() || 'Juego';
    canvas.setAttribute(
      'aria-label',
      index ? `${title}, tablero ${index + 1}` : `Tablero de ${title}`,
    );
  }
});

['#status', '#turn-text', '#ai-status', '#score-val', '#time-val', '#lives-val'].forEach(
  (selector) => {
    document.querySelectorAll(selector).forEach((element) => {
      if (!element.hasAttribute('aria-live')) element.setAttribute('aria-live', 'polite');
    });
  },
);
