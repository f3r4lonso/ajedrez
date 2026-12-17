# Portada Dungeon Chess Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Portada y menú inicial con la ilustración *Dungeon Chess*, sin alterar la pantalla de partida.

**Architecture:** Un `cover.css` nuevo, cargado después de `online.css`, acotado a la portada con `body.on-cover` y `#chess-cover`. Una clase en `<body>` (activada por defecto en el HTML y retirada por `index.js` al empezar la partida) controla el fondo a pantalla completa. No se cambian IDs ni lógica.

**Tech Stack:** HTML/CSS estático, Node 24 (`node --test`), Playwright (e2e existente).

**Spec:** `docs/superpowers/specs/2026-12-17-portada-dungeon-chess-design.md`

## Global Constraints

- `online.css` no se modifica.
- Fuente Press Start 2P servida desde `games/chess/assets/cover/` (sin Google Fonts), solo botones y etiquetas; los `<select>` mantienen fuente legible.
- Imagen en `games/chess/assets/cover/dungeon-chess.jpg`, sin recomprimir (origen: `C:\Users\falon\Desktop\morry\arte\chess\Gemini_Generated_Image.jpeg`).
- Panel ~520 px, piedra oscura semitransparente; "Empezar partida" en naranja antorcha.
- `<title>` = "Dungeon Chess"; `<h1>` visible solo para lectores de pantalla.
- Se conservan foco visible, contraste, textos e IDs actuales.

## Review Focus

- Al empezar partida (local u online) el fondo ilustrado desaparece y la pantalla queda como antes.
- Al volver a la portada (`Volver a la portada`) el fondo reaparece.
- Entrada directa por enlace de invitación (`?modo=online`/sala): no queda el fondo tras la portada oculta.
- Móvil estrecho (360 px): sin desbordamiento horizontal; botones con objetivo táctil ≥ 42 px.
- `prefers-reduced-motion`: sin animaciones en la portada.

---

### Task 1: Recursos y estilos de portada

**Files:**
- Create: `games/chess/assets/cover/dungeon-chess.jpg`, `games/chess/assets/cover/PressStart2P.woff2` (+ `OFL.txt` de la licencia), `games/chess/cover.css`
- Modify: `games/chess/index.html:6-9,12-15` (title, enlace a `cover.css`, `<body class="on-cover">`, `<h1 class="sr-only">`)
- Modify: `games/chess/index.js:9-16` (alternar `document.body.classList.toggle('on-cover', !active)` junto a `$('chess-cover').hidden = active`)
- Test: `tests/cover.spec.mjs` (Playwright; revisar `tests/playwright.config.mjs` para la URL base)

**Interfaces:**
- Produces: clase `on-cover` en `<body>` ⇔ portada visible; clase `.sr-only` definida en `cover.css`.

- [ ] **Step 1: Escribir el test e2e que falla** en `tests/cover.spec.mjs`:
  - `portada muestra fondo y título accesible`: en 1280×800 `body` tiene clase `on-cover`, `getComputedStyle(body).backgroundImage` contiene `dungeon-chess.jpg`, `document.title === 'Dungeon Chess'`, y `getByRole('heading',{name:'Ajedrez'})` existe.
  - `empezar partida retira el fondo`: tras pulsar `#btn-start`, `body` no tiene `on-cover` y `backgroundImage === 'none'`.
  - `sin desbordamiento en móvil`: viewport 360×740, `document.documentElement.scrollWidth <= 360`, y `#btn-start` mide ≥ 42 px de alto.
  - `entrada por sala no deja fondo`: abrir `index.html?modo=online`-equivalente que oculte la portada (ver `index.js`/`online.js`) y comprobar `body` sin `on-cover`.
- [ ] **Step 2: Ejecutar y ver que falla:** `npx playwright test -c tests/playwright.config.mjs cover` → FAIL (sin clase ni imagen).
- [ ] **Step 3: Copiar recursos.** Imagen desde la ruta de origen; descargar Press Start 2P woff2 (fontsource `@fontsource/press-start-2p`, archivo latin-400 woff2) y su licencia OFL a `assets/cover/`.
- [ ] **Step 4: Implementar `cover.css`.** `@font-face` local con `font-display: swap`; `body.on-cover` con fondo `url(assets/cover/dungeon-chess.jpg) center top / cover no-repeat fixed` más capa de oscurecimiento inferior; `#chess-cover` como panel (ancho `min(520px,100%)`, margen superior ~ 38vh en escritorio para dejar libre el título de la imagen, fondo `rgb(20 18 22 / 82%)`, borde 4px estilo pixel, sin radios); `.cover-modes button` y `#btn-start`/`#enter`/`#copy` con Press Start 2P pequeña; `#btn-start` naranja `#f08a24` con texto oscuro; `.sr-only`; en `@media (max-width: 600px)` panel a ancho completo y `background-position: 50% 30%`; `@media (prefers-reduced-motion)` sin transiciones. Todo selector prefijado con `#chess-cover` o `body.on-cover`.
- [ ] **Step 5: Editar `index.html` e `index.js`** como indica la lista de Files (sin tocar IDs).
- [ ] **Step 6: Ejecutar tests:** `npm test` y `npx playwright test -c tests/playwright.config.mjs` → todos PASS, incluidos los e2e previos.
- [ ] **Step 7: Verificación visual.** Con el servidor en marcha, capturar portada en 1280×800 y 360×740 (herramienta de navegador) y comprobar: título de la imagen libre, panel legible, selectores utilizables; revisar también la pantalla de partida sin cambios.
- [ ] **Step 8: Commit**

```bash
git add games/chess docs tests
git commit -m "feat: portada Dungeon Chess con fondo ilustrado y menú rediseñado"
```
