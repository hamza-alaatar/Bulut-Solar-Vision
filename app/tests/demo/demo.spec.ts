import { expect, test, type Page } from '@playwright/test';
import { SETTINGS_KEY, bearingGap, openSection, readings, virtualPose } from '../e2e/fixtures';

/** The public demo as GitHub Pages serves it: below a folder, without a device, on any screen. */

const KNOWN_UPSTREAM = 'THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.';
const PAGES = [
  ['overview', 'Solar Farm'],
  ['sensors', 'Light Sensors'],
  ['control', 'Virtual Control'],
  ['analytics', 'Session Analytics'],
  ['configuration/connection', 'Configuration'],
  ['configuration/sensors', 'Configuration'],
  ['configuration/tracking', 'Configuration'],
  ['configuration/view', 'Configuration'],
  ['presentation', 'Presentation'],
] as const;

/** Collects everything a visitor's browser would complain about or send somewhere else. */
function watch(page: Page, baseURL: string | undefined) {
  const problems: string[] = [];
  const origin = new URL(baseURL ?? '').origin;
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type()) && message.text() !== KNOWN_UPSTREAM) problems.push(message.text()); });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
  page.on('response', (response) => { if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`); });
  page.on('request', (request) => { if (!request.url().startsWith(origin) && !/^(data|blob):/.test(request.url())) problems.push(`outside: ${request.url()}`); });
  page.on('websocket', (socket) => problems.push(`WebSocket: ${socket.url()}`));
  return problems;
}

const watts = async (page: Page, id: 'panel' | 'predicted') => Number.parseInt((await page.getByTestId(`power-${id}`).textContent()) ?? '', 10);

test('starts as a simulation, says so, and stays inside its own site', async ({ page, baseURL }) => {
  const problems = watch(page, baseURL);
  await page.goto('./');
  await expect(page).toHaveTitle('Bulut Solar Vision: Interactive Simulation Demo');
  await expect(page.getByTestId('demo-badge')).toContainText('Interactive Simulation Demo');
  await expect(page.getByTestId('source')).toHaveText('SIMULATION');
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.getByAltText('Bulut Solar Vision').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const first = await readings(page);
  await expect.poll(() => readings(page)).not.toEqual(first);

  // Every address works on its own, also after a reload.
  for (const [hash, title] of PAGES) {
    await page.goto(`./#/${hash}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  }
  // A reload in the middle of a request would cancel it, which is not a fault of the site.
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Presentation');
  expect(problems).toEqual([]);
});

test('offers no device connection, not even from settings of the local application', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(([key]) => localStorage.setItem(key, JSON.stringify({ source: 'LIVE', deviceAddress: '192.168.1.50', scenario: 'balanced' })), [SETTINGS_KEY] as const);
  const sockets: string[] = [];
  page.on('websocket', (socket) => sockets.push(socket.url()));
  await page.goto('./#/configuration/connection');
  await page.reload();
  await expect(page.getByTestId('source')).toHaveText('SIMULATION');
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await expect(page.getByRole('main')).toContainText('Local application only');
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /connect/i })).toHaveCount(0);
  expect(sockets).toEqual([]);

  // Even code that tried would be stopped by the policy of the page.
  const refused = await page.evaluate(() => new Promise<string>((resolve) => {
    document.addEventListener('securitypolicyviolation', (event) => resolve(event.effectiveDirective), { once: true });
    try { new WebSocket('ws://192.168.1.50/ws'); } catch { /* Some browsers throw as well. */ }
    setTimeout(() => resolve('allowed'), 2000);
  }));
  expect(refused).toBe('connect-src');
});

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [768, 1024], [844, 390], [667, 375], [1024, 768], [1366, 768], [1920, 1080]] as const) {
  const small = width < 1200;
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: small, isMobile: small, deviceScaleFactor: small ? 2 : 1 });

    test('every page fits, scrolls only down and leaves room for a finger', async ({ page, baseURL }) => {
      test.setTimeout(60_000);
      const problems = watch(page, baseURL);
      await page.goto('./');
      await expect(page.locator('canvas[data-ready]').first()).toBeAttached({ timeout: 20_000 });
      for (const [hash, title] of PAGES) {
        await page.goto(`./#/${hash}`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
        await expect(page.getByTestId('demo-badge')).toBeVisible();
        // The event list only exists once something has happened.
        if (hash === 'analytics') await expect(page.getByTestId('events').locator('li').first()).toBeAttached({ timeout: 15_000 });
        await page.waitForTimeout(400); // The 3D view and the charts take their new size.
        const report = await page.evaluate((available) => {
          const seen = (element: Element) => {
            const { width, height } = element.getBoundingClientRect();
            return width > 1 && height > 1 && !element.closest('.visually-hidden, [data-testid="scene-labels"], [data-testid="virtual-pose"]');
          };
          const name = (element: Element) => (element.getAttribute('aria-label') ?? element.textContent ?? element.tagName).trim().slice(0, 40);
          const main = document.querySelector('main');
          return {
            page: document.documentElement.scrollWidth,
            sideways: main ? main.scrollWidth - main.clientWidth : 0,
            outside: [...document.querySelectorAll('main section, main button, main label, main select, main p, main dd, nav a, header button, header dl > div')].filter((element) => {
              const { left, right } = element.getBoundingClientRect();
              return seen(element) && (left < -1 || right > available + 1);
            }).map(name),
            cut: [...document.querySelectorAll('main p, main dt, main dd, main button, main label, main h2, nav a, header dd, header dt')].filter((element) => seen(element) && element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).display !== 'inline').map(name),
            tiny: [...document.querySelectorAll('nav a, header button, main button, main select, [role="toolbar"] button')].filter((element) => {
              const { width, height } = element.getBoundingClientRect();
              return seen(element) && Math.min(width, height) < 38;
            }).map(name),
          };
        }, width);
        expect(report.page, `${hash}: page`).toBeLessThanOrEqual(width);
        expect(report.sideways, `${hash}: sideways`).toBeLessThanOrEqual(0);
        expect(report.outside, `${hash}: outside`).toEqual([]);
        expect(report.cut, `${hash}: cut`).toEqual([]);
        if (small) expect(report.tiny, `${hash}: tiny`).toEqual([]);
      }
      expect(problems).toEqual([]);
    });
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

  test('a tap changes the light, the farm turns and the power follows', async ({ page }) => {
    await page.goto('./#/control');
    await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('radio', { name: 'Balanced illumination' }).check();
    await page.getByRole('radio', { name: 'Light from right' }).check();
    await expect.poll(async () => Math.abs((await virtualPose(page)).az + 45), { timeout: 15_000 }).toBeLessThanOrEqual(2);
    await page.getByRole('radio', { name: 'Light from left' }).check();
    await expect.poll(async () => Math.abs((await virtualPose(page)).az - 45), { timeout: 15_000 }).toBeLessThanOrEqual(2);

    // 90 degrees is virtual west, seen from the south that the sensors face.
    await page.getByRole('button', { name: 'West', exact: true }).tap();
    await expect.poll(async () => bearingGap((await virtualPose(page)).az + 180, 270), { timeout: 15_000 }).toBeLessThanOrEqual(2);

    await openSection(page, 'Overview');
    await expect.poll(() => watts(page, 'panel')).toBeGreaterThan(50);
    expect(await watts(page, 'predicted')).toBeLessThanOrEqual(await watts(page, 'panel'));
    await page.getByRole('radio', { name: 'Low light' }).check();
    await expect.poll(() => watts(page, 'panel')).toBeLessThan(20);
    await page.getByRole('radio', { name: 'Connection loss' }).check();
    await expect(page.getByTestId('power-panel')).toHaveText('—W', { timeout: 20_000 });
    await expect(page.getByTestId('source')).toHaveText('SIMULATION');
  });

  test('uses the light quality, stops drawing on pages without the farm and starts again', async ({ page }) => {
    await page.goto('./#/configuration/view');
    await expect(page.getByRole('main')).toContainText('Using Light on this device', { timeout: 20_000 });
    await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
    await openSection(page, 'Analytics');
    await expect(page.getByTestId('scene')).toBeHidden();
    await expect(page.getByRole('toolbar', { name: 'Camera views' })).toHaveCount(0);
    // The farm keeps following the light meanwhile.
    await expect(page.getByTestId('comparison-panel')).toContainText(/Panel Power\d+ W/);
    await openSection(page, 'Control');
    await expect(page.getByTestId('scene')).toBeVisible();
    await page.getByRole('button', { name: 'East', exact: true }).tap();
    await expect.poll(async () => bearingGap((await virtualPose(page)).az + 180, 90), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  });

  test('a finger reads the chart, and the cards can be hidden', async ({ page }) => {
    await page.goto('./#/analytics');
    const chart = page.getByRole('region', { name: 'Power comparison' }).locator('.u-over');
    await chart.scrollIntoViewIfNeeded();
    await page.waitForTimeout(4000);
    const box = await chart.boundingBox();
    if (!box) throw new Error('no chart');
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width - 10, y: box.y + box.height / 2 }] });
    const tooltip = page.getByTestId('power-tooltip');
    await expect(tooltip).toContainText(/Panel Power\d+ W/);
    const area = await tooltip.boundingBox();
    expect(area?.x).toBeGreaterThanOrEqual(0);
    expect((area?.x ?? 0) + (area?.width ?? 999)).toBeLessThanOrEqual(390);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(tooltip).toHaveCount(0);

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export samples' }).tap();
    expect((await download).suggestedFilename()).toMatch(/simulation.*\.csv$/i);

    await openSection(page, 'Overview');
    await page.getByRole('button', { name: 'Hide cards' }).tap();
    await expect(page.getByRole('region')).toHaveCount(0);
    await expect.poll(async () => (await page.getByTestId('scene').boundingBox())?.height).toBeGreaterThan(700);
    await page.getByRole('button', { name: 'Show cards' }).tap();
    await expect(page.getByRole('region').first()).toBeVisible();
  });

  test('runs the presentation and comes back', async ({ page }) => {
    await page.goto('./#/presentation');
    await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Enter Presentation' }).tap();
    const presentation = page.getByTestId('presentation');
    await expect(presentation).toContainText('Interactive Simulation Demo');
    await expect(page.getByTestId('source')).toHaveText('SIMULATION');
    const controls = page.getByRole('toolbar', { name: 'Presentation' });
    await controls.getByRole('button', { name: 'Overhead' }).tap();
    await expect(page.getByTestId('readings').locator('dd').first()).toHaveText(/^\d+$/);
    // No part of the presentation leaves the screen, and the controls do not cover the readings.
    const boxes = await Promise.all([controls, page.getByTestId('readings'), page.getByTestId('virtual-pose'), page.getByTestId('tracking-state')].map((part) => part.boundingBox()));
    for (const box of boxes) {
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(390);
      expect((box?.y ?? 0) + (box?.height ?? 999)).toBeLessThanOrEqual(844);
    }
    expect((boxes[0]?.y ?? 999) + (boxes[0]?.height ?? 0)).toBeLessThanOrEqual(boxes[3]?.y ?? 0);
    await controls.getByRole('button', { name: 'Exit Presentation' }).tap();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Presentation');
  });
});

test('draws the farm from above when WebGL is missing, and the drawing follows the light', async ({ page }) => {
  await page.addInitScript(() => {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await page.goto('./#/control');
  await expect(page.getByRole('alert')).toContainText('3D view unavailable');
  const plan = page.getByRole('img', { name: 'The virtual solar farm from above' });
  const angles = () => plan.locator('g[transform^="rotate"]').evaluateAll((arrays) => arrays.map((array) => Number.parseFloat(/rotate\(([-\d.]+)/.exec(array.getAttribute('transform') ?? '')?.[1] ?? 'NaN')));
  await page.getByRole('button', { name: 'East', exact: true }).click();
  await expect.poll(async () => bearingGap((await angles())[0] ?? 0, -90), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  const all = await angles();
  expect(all).toHaveLength(18);
  expect(new Set(all).size).toBe(1);
});
