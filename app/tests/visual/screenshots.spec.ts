import { expect, type Page } from '@playwright/test';
import { bearingGap, openSection, openWith, test, virtualPose } from '../e2e/fixtures';

/** Captures real browser output for the final report. Reviewed by eye, not compared by pixels. */
const save = (page: Page, name: string) => {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  return page.screenshot({ path: `docs/reports/final/${name}-${width}x${height}.png` });
};

/** Long enough for camera transitions, the fade-in and the lights to settle. */
const settle = (page: Page) => page.waitForTimeout(3000);

async function open(page: Page, settings: Record<string, unknown> = {}, hash = '#/overview') {
  await openWith(page, settings, hash);
  await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
  await settle(page);
}

const facing = (page: Page, azimuth: number) =>
  expect.poll(async () => bearingGap((await virtualPose(page)).az, azimuth), { timeout: 25_000 }).toBeLessThan(9);

for (const [width, height] of [[1920, 1080], [1366, 768]] as const) {
  test(`dashboard at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await open(page, { scenario: 'day' });
    await page.waitForTimeout(22_000); // Around noon, with some history in the charts.
    await save(page, 'overview');
    for (const [section, name] of [['Sensors', 'sensors'], ['Control', 'control'], ['Analytics', 'analytics'], ['Configuration', 'configuration-connection'], ['Presentation', 'presentation-launch']] as const) {
      await openSection(page, section);
      await page.mouse.move(width / 2, 4);
      await settle(page);
      await save(page, name);
    }
    for (const tab of ['sensors', 'tracking', 'view']) {
      await page.goto(`/#/configuration/${tab}`);
      await settle(page);
      await save(page, `configuration-${tab}`);
    }
  });

  test(`presentation at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await open(page, { scenario: 'day' }, '#/presentation');
    await page.waitForTimeout(6000);
    await page.getByRole('button', { name: 'Enter Presentation' }).click();
    await page.waitForTimeout(4300);
    await save(page, 'presentation-opening');
    for (const [key, name] of [['1', 'farm'], ['2', 'panel'], ['3', 'low-angle'], ['4', 'overhead'], ['5', 'sensors']] as const) {
      await page.keyboard.press(key);
      await page.waitForTimeout(5200);
      await save(page, `presentation-${name}`);
    }
    await page.mouse.move(width / 2, height / 2);
    await page.waitForTimeout(700);
    await save(page, 'presentation-controls');
  });
}

for (const [name, azimuth] of [['North', 180], ['East', -90], ['South', 0], ['West', 90]] as const) {
  test(`farm facing ${name}`, async ({ page }) => {
    await open(page, { scenario: 'sun', sunMode: name.toLowerCase() });
    await facing(page, azimuth);
    await settle(page);
    await save(page, `direction-${name.toLowerCase()}`);
    if (Math.abs(azimuth) === 180) {
      await page.getByRole('button', { name: 'Face the panels' }).click();
      await settle(page);
      await save(page, 'direction-north-face-the-panels');
    }
  });
}

test('live view with the test device', async ({ page, device }) => {
  test.setTimeout(60_000);
  device.ldr = [780, 420, 760, 400];
  await open(page, { source: 'LIVE', deviceAddress: `127.0.0.1:${device.port}` });
  await expect.poll(async () => (await virtualPose(page)).az, { timeout: 15_000 }).toBeGreaterThan(40);
  await settle(page);
  await save(page, 'live-test-device');
  await page.keyboard.press('p');
  await page.keyboard.press('1');
  await page.waitForTimeout(5000);
  await save(page, 'live-presentation-test-device');
  await device.stop();
  await page.waitForTimeout(5000);
  await save(page, 'live-presentation-connection-lost-test-device');
  await page.keyboard.press('Escape');
  await settle(page);
  await save(page, 'live-connection-lost-test-device');
});
