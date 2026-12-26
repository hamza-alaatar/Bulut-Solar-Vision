import { expect, test } from '@playwright/test';
import { openSection, openWith } from './fixtures';

/** Comes from React Three Fiber 9.8.2 itself and is harmless until three.js removes the class. */
const KNOWN_UPSTREAM = 'THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.';

test('starts offline, clearly as a simulation, with four changing readings', async ({ page, baseURL }) => {
  const problems: string[] = [];
  const external: string[] = [];
  page.on('console', (message) => { if (['error', 'warning', 'info'].includes(message.type()) && message.text() !== KNOWN_UPSTREAM) problems.push(message.text()); });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => { if (!request.url().startsWith(baseURL ?? '') && !/^(data|blob):/.test(request.url())) external.push(request.url()); });

  await page.goto('/');
  await expect(page).toHaveTitle('Bulut Solar Vision');
  await expect(page.getByAltText('Bulut Solar Vision')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Solar Farm');
  await expect(page.getByTestId('source')).toHaveText('SIMULATION');
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await expect(page.getByTestId('connection-detail')).toContainText('Simulated device');
  await expect(page.getByTestId('scene').locator('canvas').first()).toBeVisible();

  for (let i = 1; i <= 4; i += 1) {
    const reading = page.getByTestId(`ldr-${i}`);
    await expect(reading).toHaveText(/^\d{1,4}$/);
    const first = await reading.textContent();
    await expect(reading).not.toHaveText(first ?? '');
  }
  expect(external).toEqual([]);
  expect(problems).toEqual([]);
});

test('every section opens and keeps the same 3D canvas', async ({ page }) => {
  await page.goto('/');
  const canvas = page.getByTestId('scene').locator('canvas').first();
  await canvas.evaluate((element) => { element.dataset.marker = 'original'; });
  for (const [name, title] of [['Sensors', 'Light Sensors'], ['Control', 'Virtual Control'], ['Analytics', 'Session Analytics'], ['Configuration', 'Configuration'], ['Presentation', 'Presentation'], ['Overview', 'Solar Farm']] as const) {
    await openSection(page, name);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByTestId('source')).toBeVisible();
    await expect(canvas).toHaveAttribute('data-marker', 'original');
  }
});

const NARROW = { width: 1366, height: 768 };

for (const [width, height] of [[NARROW.width, NARROW.height], [1920, 1080], [2560, 1440]] as const) {
  test(`cards stay on screen and do not overlap at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    for (const [hash, settings, ready] of [
      ['overview', { scenario: 'balanced' }, 'Holding position'],
      ['overview', { scenario: 'saturation' }, 'This is not alignment'],
      ['overview', { scenario: 'day' }, 'Facing the estimated light'],
      ['overview', { scenario: 'obstruction' }, 'Is it covered?'],
      ['overview', { source: 'LIVE', deviceAddress: '127.0.0.1:9' }, 'refused the connection'],
      ['sensors', { scenario: 'saturation' }, 'This is not alignment'],
      ['control', { controlMode: 'manual' }, 'Manual View is on'],
      ['control', { scenario: 'shading' }, 'Light height'],
      ['analytics', { scenario: 'connection-loss' }, 'Relative illumination'],
      ['configuration/connection', {}, 'Device connection guide'],
      ['configuration/connection', { source: 'LIVE', deviceAddress: '127.0.0.1:9' }, 'Accepted packets'],
      ['configuration/sensors', { scenario: 'saturation' }, 'This is not alignment'],
      ['configuration/tracking', {}, 'Virtual angle limits'],
      ['configuration/view', {}, 'Triangles'],
      ['presentation', {}, 'Previous or next shot'],
    ] as const) {
      await openWith(page, settings, `#/${hash}`);
      await expect(page.getByText(ready).first()).toBeVisible();
      // Everything that covers the scene: cards, rail, title, status bar and camera buttons.
      const boxes = await page.locator('[data-covers-scene]').evaluateAll((elements) => elements.map((element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { name: element.getAttribute('aria-label') ?? element.textContent?.slice(0, 24) ?? '', left, top, right, bottom, clipped: [element, ...element.querySelectorAll('p, dt, dd, li, label, button, h2, div')]
          .filter((node) => node.clientWidth > 0 && getComputedStyle(node).clipPath === 'none' && node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent?.slice(0, 40)) };
      }));
      expect(boxes.length, hash).toBeGreaterThanOrEqual(5);
      for (const box of boxes) {
        expect(box, `${hash}: ${box.name}`).toMatchObject({ clipped: [] });
        expect(box.right, `${hash}: ${box.name} right`).toBeLessThanOrEqual(width);
        expect(box.bottom, `${hash}: ${box.name} bottom`).toBeLessThanOrEqual(height);
        for (const other of boxes) {
          if (other === box) continue;
          const overlap = box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom;
          expect(overlap, `${hash}: ${box.name} over ${other.name}`).toBe(false);
        }
      }
    }
  });
}

test('the cards can be hidden, and the farm then uses the whole window', async ({ page }) => {
  await page.goto('/');
  const cards = page.getByRole('region');
  await expect(cards.first()).toBeVisible();
  await page.getByRole('button', { name: 'Hide cards' }).click();
  await expect(cards).toHaveCount(0);
  await expect(page.getByTestId('source')).toBeVisible();
  await page.getByRole('button', { name: 'Show cards' }).click();
  await expect(cards.first()).toBeVisible();
});

test('values appear at once when the computer asks for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWith(page, { scenario: 'balanced' });
  await expect(page.getByTestId('virtual-pose')).toContainText('48°');
  const running = await page.evaluate(() => document.getAnimations().filter((animation) => {
    const { duration } = animation.effect?.getTiming() ?? {};
    return animation.playState === 'running' && typeof duration === 'number' && duration > 1;
  }).length);
  expect(running).toBe(0);
});
