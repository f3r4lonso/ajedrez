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

const play = (page) => page.getByRole('button', { name: 'Play chess', exact: true });
const startButton = (page) => page.getByRole('button', { name: 'Start game', exact: true });
const bodyBackground = (page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundImage);

test('la portada separa el título y el botón del arte', async ({ page }) => {
  await page.goto(chessPath);
  await expect(page).toHaveTitle('Dungeon Chess');
  const heading = page.getByRole('heading', { name: 'Dungeon Chess' });
  await expect(heading).toBeVisible();
  expect((await heading.boundingBox()).width).toBeGreaterThan(100);
  await expect(play(page)).toHaveText('Play chess');
  const art = page.locator('.cover-art');
  await expect(art).toBeVisible();
  await expect(art).toHaveAttribute('src', /\/dungeon-cover\.webp$/);
  await expect.poll(() => art.evaluate((image) => image.naturalWidth)).toBe(1024);
  const button = await play(page).boundingBox();
  const illustration = await art.boundingBox();
  expect(button.x + button.width <= illustration.x || button.y + button.height <= illustration.y).toBe(true);
});

test('la partida y el menú usan el fondo de mazmorra según la orientación', async ({ page }) => {
  await page.goto(chessPath);
  await play(page).click();
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(page.locator('#play-area')).toBeVisible();
  const { width, height } = page.viewportSize();
  const scene = width > height ? 'hall.webp' : 'tower.webp';
  expect(await bodyBackground(page)).toContain(scene);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Resign' }).click();
  await page.getByRole('button', { name: 'Back to the title screen' }).click();
  await expect(page.locator('#chess-cover')).toBeVisible();
  expect(await bodyBackground(page)).toContain(scene);
});

test('la portada no desborda y sus controles son táctiles', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(chessPath);
  await play(page).click();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  const box = await page.getByRole('button', { name: 'Start game', exact: true }).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(42);
});

test('Play chess despliega el menú y oculta la portada', async ({ page }) => {
  await page.goto(chessPath);
  await expect(play(page)).toBeVisible();
  await expect(startButton(page)).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Mode', exact: true })).toBeHidden();
  await play(page).click();
  await expect(startButton(page)).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Mode', exact: true })).toBeVisible();
  await expect(play(page)).toBeHidden();
  await expect(page.locator('.cover-art')).toBeHidden();
});

test('los enlaces de invitación abren el menú directamente', async ({ page }) => {
  await page.goto(chessPath + '?modo=online');
  await expect(play(page)).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Time control' })).toBeVisible();
});
