import { once } from 'node:events';
import { test as base, expect } from '@playwright/test';
import { makeChessServer } from '../server/chess.mjs';

const chessPath = '/games/chess/index.html';
const legacyPath = '/games/chess/online.html';
const roomsPath = '/api/chess/rooms';

const test = base.extend({
  chessOrigin: [
    // Playwright exige destructurar el primer argumento de una fixture, aunque no dependa de otra.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const server = await makeChessServer({ dbPath: ':memory:' });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      try {
        await use(`http://127.0.0.1:${server.address().port}`);
      } finally {
        const closed = once(server, 'close');
        server.close();
        server.closeAllConnections();
        await closed;
      }
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ chessOrigin }, use) => use(chessOrigin),
  monitor: [
    async ({ page }, use) => {
      const messages = [];
      function monitor(target) {
        target.on('pageerror', (error) => messages.push(error.message));
        target.on('console', (message) => {
          if (['error', 'warning'].includes(message.type())) messages.push(message.text());
        });
      }
      monitor(page);
      await use(monitor);
      expect(messages, 'errores y advertencias del navegador').toEqual([]);
    },
    { auto: true },
  ],
});

const board = (page) => page.getByRole('group', { name: 'Chessboard' });
const cell = (page, square) =>
  board(page).getByRole('button', { name: new RegExp(`^${square}:`, 'i') });
const unfold = (page) => page.getByRole('button', { name: 'Play chess', exact: true }).click();
const mode = (page) => page.getByRole('combobox', { name: 'Mode', exact: true });
const startButton = (page) => page.getByRole('button', { name: 'Start game', exact: true });
const pieces = (page) => page.getByRole('combobox', { name: 'Piece style', exact: true });
const maps = (page) => page.getByRole('combobox', { name: 'Board style', exact: true });
const timers = (page) => page.getByRole('timer');

async function expectPawnMoved(page) {
  await expect(cell(page, 'e2')).toHaveAccessibleName(/empty/i);
  await expect(cell(page, 'e4')).toHaveAccessibleName(/pawn.*white/i);
}

async function assertBoardLayout(page, minimumWidth) {
  const grid = board(page);
  await expect(grid).toHaveCount(1);
  await expect(grid.getByRole('button')).toHaveCount(64);
  const viewport = page.viewportSize();
  const box = await grid.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(minimumWidth);
  expect(Math.abs(box.width - box.height)).toBeLessThan(3);
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  for (const control of [mode(page), pieces(page), maps(page), startButton(page)]) {
    await expect(control).toBeHidden();
  }
}

test('tablero común grande, controles utilizables y arte Dungeon por defecto', async ({
  page,
  isMobile,
}) => {
  await page.goto(chessPath);
  await unfold(page);
  await mode(page).selectOption({ label: '1 vs 1 local' });
  await expect(pieces(page).locator('option:checked')).toHaveText('Dungeon');
  await expect(maps(page)).toHaveValue('dungeon');
  await startButton(page).click();
  await expect(cell(page, 'e2')).toHaveCSS('background-image', /boards\/dungeon\/board\.webp/);
  const sprite = cell(page, 'e2').locator('img');
  await expect(sprite).toHaveAttribute('src', /\/pieces\/dungeon\/wp\.png$/);
  await expect.poll(() => sprite.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  await assertBoardLayout(page, isMobile ? page.viewportSize().width - 48 : 541);

  const originalBoard = await board(page).elementHandle();
  if (isMobile) {
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width: height, height: width });
    await assertBoardLayout(page, Math.floor(width * 0.68));
  }

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Resign' }).click();
  await page.getByRole('button', { name: 'Back to the title screen' }).click();
  await page.getByRole('button', { name: 'Vs a friend' }).click();
  await expect(board(page)).toBeHidden();
  await expect(page.getByRole('button', { name: /create private room/i })).toBeEnabled();
  expect(
    await page
      .getByRole('group', { name: 'Chessboard', includeHidden: true })
      .evaluate((element, original) => element === original, originalBoard),
  ).toBe(true);
});

test('fondo negro y configuración de mapas aplicada al entrar a la partida', async ({ page }) => {
  await page.goto(chessPath);
  await unfold(page);
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await mode(page).selectOption('pvp');
  for (const style of ['crypt', 'frost', 'magma', 'clasico', 'elfos', 'orcos', 'infierno']) {
    await maps(page).selectOption(style);
    await expect(page.locator('[data-square="e2"]')).toHaveCSS(
      'background-image',
      new RegExp(`/boards/${style}/board\\.webp`),
    );
  }
  await page.reload();
  await unfold(page);
  await expect(maps(page)).toHaveValue('infierno');
  await mode(page).selectOption('pvp');
  await startButton(page).click();
  await expect(cell(page, 'e2')).toHaveCSS('background-image', /\/boards\/infierno\/board\.webp/);
});

test('la portada configura y la partida oculta los menús', async ({ page }) => {
  await page.goto(chessPath);
  await unfold(page);
  const ai = page.getByRole('button', { name: 'Vs the AI' });
  const friend = page.getByRole('button', { name: 'Vs a friend' });
  await expect(ai).toBeVisible();
  await expect(friend).toBeVisible();
  await expect(board(page)).toBeHidden();
  await friend.click();
  await expect(page.getByRole('combobox', { name: 'Time control' })).toBeVisible();
  await ai.click();
  await expect(page.getByRole('combobox', { name: 'Your color' })).toBeVisible();
  await startButton(page).click();
  await expect(board(page)).toBeVisible();
  await expect(pieces(page)).toBeHidden();
  await expect(maps(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Resign' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Game chat' })).toBeHidden();
});

test('las tablas por repetición muestran el cartel Draw', async ({ page }) => {
  await page.goto(chessPath);
  await unfold(page);
  await mode(page).selectOption('pvp');
  await startButton(page).click();
  for (const square of ['g1', 'f3', 'g8', 'f6']) {
    await cell(page, square).click();
  }
  for (let round = 0; round < 2; round++) {
    for (const square of ['f3', 'g1', 'f6', 'g8', 'g1', 'f3', 'g8', 'f6']) {
      await cell(page, square).click();
    }
  }
  await expect(page.getByRole('img', { name: 'Draw' })).toBeVisible();
  await expect.poll(() => page.locator('#result-art').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
});

test('el cartel se superpone al tablero y se puede ocultar para ver la última jugada', async ({ page }) => {
  await page.goto(chessPath);
  await unfold(page);
  await mode(page).selectOption('pvp');
  await startButton(page).click();
  for (const square of ['f2', 'f3', 'e7', 'e5', 'g2', 'g4', 'd8', 'h4']) {
    await cell(page, square).click();
  }
  const poster = page.locator('#chess-result');
  await expect(poster).toBeVisible();
  const overlay = await poster.boundingBox();
  const grid = await board(page).boundingBox();
  expect(overlay).toEqual(grid);
  await poster.getByRole('button', { name: 'View board' }).click();
  await expect(poster).toBeHidden();
  await expect(cell(page, 'h4')).toHaveAccessibleName(/queen.*black/i);
  await expect(cell(page, 'h4')).toHaveClass(/\blast\b/);
  await expect(cell(page, 'd8')).toHaveClass(/\blast\b/);
});

test('local ignora un intento de mover hasta Empezar partida', async ({ page, isMobile }) => {
  await page.goto(chessPath);
  await unfold(page);
  await mode(page).selectOption({ label: '1 vs 1 local' });
  await expect(startButton(page)).toBeVisible();
  await expect(board(page)).toBeHidden();

  await startButton(page).click();
  if (isMobile) {
    await cell(page, 'e2').tap();
    await cell(page, 'e4').tap();
  } else {
    await cell(page, 'e2').press('Enter');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(cell(page, 'e4')).toBeFocused();
    await page.keyboard.press('Space');
  }
  await expectPawnMoved(page);
});

for (const aiMode of ['1 vs AI', 'AI vs AI']) {
  test(`${aiMode} no mueve antes de Empezar partida`, async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(() => {
      // Doble UCI determinista: se ejercitan la programación de IA y su aplicación al tablero,
      // no el motor WASM. Las respuestas llegan por microtarea y no dependen del reloj real.
      const NativeWorker = globalThis.Worker;
      globalThis.__chessSearches = 0;
      globalThis.Worker = class {
        constructor(url, options) {
          if (!String(url).includes('stockfish')) return new NativeWorker(url, options);
        }
        postMessage(command) {
          let data;
          if (command === 'uci') data = 'uciok';
          if (command === 'isready') data = 'readyok';
          if (String(command).startsWith('go ') && ++globalThis.__chessSearches === 1) {
            data = 'bestmove e2e4';
          }
          if (data) queueMicrotask(() => this.onmessage?.(new MessageEvent('message', { data })));
        }
        terminate() {}
      };
    });
    await page.goto(chessPath);
    await unfold(page);
    await mode(page).selectOption({ label: aiMode });
    if (aiMode === '1 vs AI') {
      await page.getByRole('combobox', { name: 'Your color' }).selectOption({ label: 'Black' });
    }
    await expect(startButton(page)).toBeVisible();
    await page.clock.runFor(4_000);
    expect(await page.evaluate(() => globalThis.__chessSearches)).toBe(0);
    await expect(board(page)).toBeHidden();

    await startButton(page).click();
    await page.clock.runFor(4_000);
    await expectPawnMoved(page);
  });
}

async function clickForRoom(page, control, path, status) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) => new URL(res.url()).pathname === path && res.request().method() === 'POST',
      { timeout: 8_000 },
    ),
    control.click({ timeout: 7_000 }),
  ]);
  expect(response.status(), `POST ${path}`).toBe(status);
  return (await response.json()).room;
}

const enter = (page) => page.getByRole('button', { name: /join the game/i });

test('una invitación online.html antigua termina en el tablero común conservando sala', async ({
  page,
  request,
}) => {
  const response = await request.post(roomsPath, { data: {} });
  expect(response.status()).toBe(201);
  const { room } = await response.json();
  await page.goto(`${legacyPath}?sala=${room.id}`);
  await expect(page).toHaveURL(
    (url) => url.pathname === chessPath && url.searchParams.get('sala') === room.id,
  );
  const joined = await clickForRoom(page, enter(page), `${roomsPath}/${room.id}/join`, 200);
  expect(joined).toMatchObject({ id: room.id, color: 'b', ready: true });
  await expect(board(page).getByRole('button')).toHaveCount(64);
});

for (const preset of ['', '3+2']) {
  test(`dos contextos online ${preset ? `con reloj ${preset}` : 'sin reloj'} sincronizan e2–e4`, async ({
    page: white,
    browser,
    baseURL,
    monitor,
  }, testInfo) => {
    const blackContext = await browser.newContext({ ...testInfo.project.use, baseURL });
    try {
      const black = await blackContext.newPage();
      monitor(black);
      await white.goto(chessPath);
      await unfold(white);
      await mode(white).selectOption({ label: '1 vs 1 by link' });
      await white
        .getByRole('combobox', { name: 'Time control' })
        .selectOption({ label: preset || 'No clock' });
      const created = await clickForRoom(
        white,
        white.getByRole('button', { name: /create private room/i }),
        roomsPath,
        201,
      );
      expect(created).toMatchObject({ ready: false, color: 'w' });
      if (preset) {
        expect(created.clock).toMatchObject({
          preset,
          activeColor: null,
          whiteMs: 180_000,
          blackMs: 180_000,
        });
      } else {
        expect(created.clock).toBeNull();
      }
      await expect(board(white)).toBeHidden();
      const invite = await white
        .getByRole('textbox', { name: /link for your opponent/i })
        .inputValue();
      expect(new URL(invite).searchParams.get('sala')).toBe(created.id);
      await black.goto(invite);
      const joined = await clickForRoom(
        black,
        enter(black),
        `${roomsPath}/${created.id}/join`,
        200,
      );
      expect(joined).toMatchObject({ id: created.id, ready: true, color: 'b' });
      await expect(cell(white, 'e2')).toBeEnabled();
      await expect(cell(black, 'e7')).toBeDisabled();
      for (const tab of [white, black]) {
        await expect(tab.getByRole('region', { name: 'Game chat' })).toBeVisible();
        await expect(pieces(tab)).toBeHidden();
      }
      if (preset) {
        expect(joined.clock).toMatchObject({
          preset,
          activeColor: 'w',
          asOfMs: expect.any(Number),
        });
        for (const tab of [white, black]) {
          await expect(timers(tab)).toHaveCount(2);
          await expect(timers(tab).first()).toHaveText(/^2:\d\d$/);
          await expect(timers(tab).last()).toHaveText('3:00');
        }
      } else {
        expect(joined.clock).toBeNull();
        for (const tab of [white, black]) await expect(timers(tab)).toHaveCount(0);
      }

      await cell(white, 'e2').click();
      const moved = await clickForRoom(
        white,
        cell(white, 'e4'),
        `${roomsPath}/${created.id}/moves`,
        200,
      );
      expect(moved).toMatchObject({ last: { from: 'e2', to: 'e4' }, turn: 'b' });
      if (preset) expect(moved.clock).toMatchObject({ preset, activeColor: 'b' });
      else expect(moved.clock).toBeNull();
      await expectPawnMoved(white);
      await expectPawnMoved(black);
      await expect(cell(black, 'e7')).toBeEnabled();
      await expect(cell(white, 'd2')).toBeDisabled();
      if (preset) {
        for (const tab of [white, black]) await expect(timers(tab).last()).toHaveText(/^2:\d\d$/);
        await expect(timers(black).first()).toHaveText(await timers(white).first().textContent());
      }
      await black.reload();
      await expectPawnMoved(black);
      await expect(cell(black, 'e7')).toBeEnabled();
      await expect(timers(black)).toHaveCount(preset ? 2 : 0);
    } finally {
      await blackContext.close();
    }
  });
}

async function startLocalPvp(page) {
  await page.goto(chessPath);
  await unfold(page);
  await mode(page).selectOption('pvp');
  await startButton(page).click();
}

async function playMoves(page, squares) {
  for (const square of squares) await cell(page, square).click();
}

test('las piezas comidas aparecen junto al tablero de quien las capturó', async ({ page }) => {
  await startLocalPvp(page);
  const byWhite = page.getByRole('group', { name: /^Captured by White/ });
  const byBlack = page.getByRole('group', { name: /^Captured by Black/ });
  await expect(byWhite).toHaveAccessibleName('Captured by White: nothing');
  await playMoves(page, ['e2', 'e4', 'd7', 'd5', 'e4', 'd5', 'd8', 'd5']);
  await expect(byWhite).toHaveAccessibleName('Captured by White: 1 Pawn');
  await expect(byBlack).toHaveAccessibleName('Captured by Black: 1 Pawn');
  await expect(byWhite.locator('.cap-list img')).toHaveCount(1);
  await expect(byWhite.locator('.cap-adv')).toHaveText('');
  const tray = await page.locator('#captured').boundingBox();
  const grid = await board(page).boundingBox();
  const { width } = page.viewportSize();
  if (width >= 820) expect(tray.x).toBeGreaterThanOrEqual(grid.x + grid.width - 1);
  else expect(tray.y).toBeGreaterThanOrEqual(grid.y + grid.height - 1);
});

test('piezas y tablero se cambian desde la partida sin perderla', async ({ page }) => {
  await startLocalPvp(page);
  await playMoves(page, ['e2', 'e4']);
  await page.getByRole('button', { name: 'Appearance' }).click();
  const dialog = page.getByRole('dialog', { name: 'Appearance' });
  await dialog.getByRole('combobox', { name: 'Pieces' }).selectOption('clasico');
  await dialog.getByRole('combobox', { name: 'Board' }).selectOption('crypt');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  await expect(cell(page, 'e4').locator('img')).toHaveAttribute('src', /\/pieces\/clasico\/wp\.png$/);
  await expect(cell(page, 'e4')).toHaveCSS('background-image', /boards\/crypt\/board\.webp/);
  await expect(cell(page, 'e4')).toHaveAccessibleName(/pawn.*white/i);
  expect(await page.evaluate(() => localStorage.getItem('sma_chess_piece_style'))).toBe('clasico');
});

test('capturar suena a madera: dos golpes de ruido y ningún tono cuadrado', async ({ page }) => {
  await page.addInitScript(() => {
    window.__sfx = { noise: 0, square: 0 };
    const param = () => ({
      setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0,
    });
    const node = (kind) => ({
      connect() {}, stop() {}, frequency: param(), gain: param(), Q: param(), type: '',
      start() { if (kind === 'noise') window.__sfx.noise++; },
      set oscType(v) { if (v === 'square') window.__sfx.square++; },
    });
    window.AudioContext = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 44100; this.destination = {}; }
      resume() { return Promise.resolve(); }
      createOscillator() {
        const osc = node('osc');
        return new Proxy(osc, { set(target, key, value) { if (key === 'type' && value === 'square') window.__sfx.square++; target[key] = value; return true; } });
      }
      createGain() { return node('gain'); }
      createBufferSource() { return node('noise'); }
      createBiquadFilter() { return node('filter'); }
      createBuffer(_c, length) { return { getChannelData: () => new Float32Array(length) }; }
    };
  });
  await startLocalPvp(page);
  await playMoves(page, ['e2', 'e4', 'd7', 'd5']);
  expect(await page.evaluate(() => window.__sfx.noise)).toBe(0);
  await playMoves(page, ['e4', 'd5']);
  expect(await page.evaluate(() => window.__sfx)).toEqual({ noise: 2, square: 0 });
});
