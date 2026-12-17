import { once } from 'node:events';
import { test as base, expect } from '@playwright/test';
import { makeChessServer } from '../server/chess.mjs';

const chessPath = '/games/chess/index.html';

const test = base.extend({
  chessOrigin: [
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
});

const fight = (page) => page.getByRole('button', { name: 'Fight' });
const startButton = (page) => page.getByRole('button', { name: 'Empezar partida', exact: true });
const bodyBackground = (page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundImage);

test('la portada muestra el fondo ilustrado y un título accesible', async ({ page }) => {
  await page.goto(chessPath);
  await expect(page).toHaveTitle('Dungeon Chess');
  await expect(page.getByRole('heading', { name: 'Ajedrez' })).toBeAttached();
  expect(await bodyBackground(page)).toContain('dungeon-chess.jpg');
  const loaded = await page.evaluate(() =>
    document.fonts.load('12px "Press Start 2P"').then((faces) => faces.length > 0),
  );
  expect(loaded, 'fuente Press Start 2P local').toBe(true);
});

test('empezar partida retira el fondo y volver a la portada lo restaura', async ({ page }) => {
  await page.goto(chessPath);
  await fight(page).click();
  await page.getByRole('button', { name: 'Empezar partida', exact: true }).click();
  await expect(page.locator('#play-area')).toBeVisible();
  expect(await bodyBackground(page)).toBe('none');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Rendirse' }).click();
  await page.getByRole('button', { name: 'Volver a la portada' }).click();
  await expect(page.locator('#chess-cover')).toBeVisible();
  expect(await bodyBackground(page)).toContain('dungeon-chess.jpg');
});

test('la portada no desborda y sus controles son táctiles', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(chessPath);
  await fight(page).click();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  const box = await page.getByRole('button', { name: 'Empezar partida', exact: true }).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(42);
});

test('al abrir solo se ve el fondo y el botón Fight; Fight despliega el menú', async ({ page }) => {
  await page.goto(chessPath);
  await expect(fight(page)).toBeVisible();
  await expect(startButton(page)).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Modo', exact: true })).toBeHidden();
  await fight(page).click();
  await expect(startButton(page)).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Modo', exact: true })).toBeVisible();
  await expect(fight(page)).toBeHidden();
});

test('los enlaces de invitación abren el menú sin pasar por Fight', async ({ page }) => {
  await page.goto(chessPath + '?modo=online');
  await expect(fight(page)).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Ritmo' })).toBeVisible();
});
