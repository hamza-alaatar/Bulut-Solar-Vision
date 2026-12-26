import { expect, test, type Page } from '@playwright/test';
import { bearingGap, openSection, openTab, openWith, readings, virtualPose } from './fixtures';

const labels = (page: Page) => page.getByTestId('scene-labels');
const chip = (page: Page, id: string) => labels(page).getByText(id, { exact: true });

/** Waits until a visible label has not moved for three looks, so the camera is still. */
async function settledPlace(page: Page, id: string) {
  let last = { x: NaN, y: NaN };
  let still = 0;
  await expect(chip(page, id)).toHaveAttribute('data-visible', 'true', { timeout: 25_000 });
  await expect.poll(async () => {
    const box = await chip(page, id).boundingBox();
    still = box !== null && Math.hypot(box.x - last.x, box.y - last.y) < 0.5 ? still + 1 : 0;
    last = { x: box?.x ?? NaN, y: box?.y ?? NaN };
    return still;
  }, { intervals: [400], timeout: 12_000 }).toBeGreaterThanOrEqual(2);
  return last;
}

test('camera views move the camera and Reset view restores the overview', async ({ page }) => {
  test.setTimeout(60_000);
  await openWith(page, { trackerLabels: 'all', scenario: 'balanced' });
  const toolbar = page.getByRole('toolbar', { name: 'Camera views' });
  const start = await settledPlace(page, 'T-10');
  const distance = async () => {
    const box = await chip(page, 'T-10').boundingBox();
    return box ? Math.hypot(box.x - start.x, box.y - start.y) : NaN;
  };
  const expectRestored = async () => {
    await expect.poll(distance, { timeout: 12_000 }).toBeLessThan(2);
    await page.waitForTimeout(1000);
    expect(await distance()).toBeLessThan(2);
  };

  for (const name of ['Low-angle industrial view', 'Tracker detail', 'Top view']) {
    await toolbar.getByRole('button', { name }).click();
    await expect(toolbar.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  }
  await expect.poll(distance).toBeGreaterThan(30);
  await toolbar.getByRole('button', { name: 'Reset view' }).click();
  await expectRestored();

  await page.mouse.move(1000, 200);
  await page.mouse.down();
  await page.mouse.move(1200, 240, { steps: 6 });
  await page.mouse.up();
  await expect(toolbar.getByRole('button', { name: 'Farm overview' })).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(distance).toBeGreaterThan(30);
  await toolbar.getByRole('button', { name: 'Reset view' }).click();
  await expectRestored();
});

test('a clicked tracker can be focused', async ({ page }) => {
  test.setTimeout(60_000);
  await openWith(page, { trackerLabels: 'all', scenario: 'balanced' });
  const place = await settledPlace(page, 'T-09');
  await expect(page.getByRole('button', { name: /^Focus: click a tracker/ })).toBeDisabled();
  // The name stands below the panels.
  await page.mouse.click(place.x + 16, place.y - 30);
  const focus = page.getByRole('button', { name: 'Focus on T-09' });
  await focus.click();
  await expect(focus).toHaveAttribute('aria-pressed', 'true');
});

test('the camera stays still while the farm turns, unless it is told to follow', async ({ page }) => {
  test.setTimeout(60_000);
  await openWith(page, { scenario: 'balanced' });
  // Its label is fixed to the ground, so it moves only when the camera does.
  const mark = 'Virtual compass';
  const before = await settledPlace(page, mark);
  await page.getByRole('radio', { name: 'Moving light' }).check();
  await page.getByRole('radio', { name: 'West', exact: true }).check();
  await expect.poll(async () => bearingGap((await virtualPose(page)).az, 90), { timeout: 20_000 }).toBeLessThan(9);
  const after = await settledPlace(page, mark);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1);

  await openSection(page, 'Configuration');
  await openTab(page, '3D view');
  await page.getByRole('switch', { name: /Camera follows the panels/ }).check();
  await openSection(page, 'Overview');
  await expect.poll(async () => {
    const box = await chip(page, mark).boundingBox();
    return box ? Math.hypot(box.x - before.x, box.y - before.y) : 0;
  }, { timeout: 15_000 }).toBeGreaterThan(100);
});

test('tracker names appear only on demand, so they do not cover the panels', async ({ page }) => {
  await page.goto('/');
  await expect(labels(page)).toContainText('Sensor station');
  await expect(labels(page).getByText(/^T-\d+$/)).toHaveCount(0);
});

test('the sensor station shows the same four readings as the sensor card', async ({ page }) => {
  await openWith(page, { scenario: 'left' }, '#/sensors');
  await expect(labels(page)).toContainText('LDR 04');
  await expect.poll(async () => {
    const [texts, values] = await Promise.all([labels(page).innerText(), readings(page)]);
    return values.every((value) => texts.includes(value ?? '?'));
  }).toBe(true);
});

test('unusable or missing simulated data puts tracking on hold', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Sensor saturation' }).check();
  await expect(page.getByTestId('tracking-state')).toHaveText('On hold, sensors saturated');
  await page.getByRole('radio', { name: 'Connection loss' }).check();
  await expect(page.getByTestId('tracking-state')).toHaveText('On hold, no current data', { timeout: 20_000 });
});

test('the simulated sun leads the farm to the four virtual directions', async ({ page }) => {
  test.setTimeout(60_000);
  await openWith(page, { scenario: 'balanced' });
  const direction = page.getByRole('region', { name: 'Direction' });
  await expect(direction).toContainText('Estimated light');
  await expect(direction).toContainText('Not placed');
  await page.getByRole('radio', { name: 'Moving light' }).check();
  await expect(direction).not.toContainText('Not placed');
  for (const [name, azimuth] of [['East', -90], ['South', 0], ['West', 90], ['North', 180]] as const) {
    await page.getByRole('radio', { name, exact: true }).check();
    await expect.poll(async () => bearingGap((await virtualPose(page)).az, azimuth), { timeout: 20_000 }).toBeLessThan(9);
    // The letter next to the angle says the same.
    await expect(page.getByTestId('virtual-pose').locator('dd').first()).toContainText(new RegExp(`${name.charAt(0)}`));
  }
});

test('Manual View turns the farm to every direction, ignores the sensors and hands back to Follow Light', async ({ page }) => {
  test.setTimeout(60_000);
  await openWith(page, { scenario: 'left' }, '#/control');
  await expect.poll(async () => Math.abs((await virtualPose(page)).az - 45), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  await page.getByRole('radio', { name: 'Manual View' }).check();
  await expect(page.getByTestId('control-note')).toContainText('Simulated readings keep arriving but do not move the farm');
  // Nothing jumps: manual control starts from the orientation on the screen.
  await page.waitForTimeout(600);
  expect(Math.abs((await virtualPose(page)).az - 45)).toBeLessThanOrEqual(2);

  await page.getByLabel('Animation speed').fill('90');
  for (const [name, azimuth] of [['South', 0], ['West', 90], ['North', 180], ['East', -90]] as const) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect.poll(async () => bearingGap((await virtualPose(page)).az, azimuth), { timeout: 15_000 }).toBeLessThanOrEqual(1);
  }
  await page.getByLabel('Virtual elevation').fill('70');
  await expect.poll(async () => (await virtualPose(page)).el).toBe(70);
  await page.getByRole('button', { name: 'Reset orientation' }).click();
  await expect.poll(() => virtualPose(page)).toEqual({ az: 0, el: 48 });

  await page.getByRole('radio', { name: 'Follow Light' }).check();
  await expect.poll(async () => Math.abs((await virtualPose(page)).az - 45), { timeout: 15_000 }).toBeLessThanOrEqual(2);
});

test('sensitivity and virtual limits change where the farm stops', async ({ page }) => {
  await openWith(page, { scenario: 'left' }, '#/control');
  const azimuth = async () => (await virtualPose(page)).az;
  await expect.poll(async () => Math.abs((await azimuth()) - 45), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  await page.getByLabel('Tracking sensitivity').fill('2');
  await expect.poll(async () => Math.abs((await azimuth()) - 90), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  await openSection(page, 'Configuration');
  await openTab(page, 'Tracking');
  await page.getByLabel('Azimuth limit').fill('30');
  await openSection(page, 'Overview');
  await expect.poll(azimuth, { timeout: 15_000 }).toBe(30);
  await expect(page.getByTestId('tracking-state')).toHaveText('At the virtual limit');
});

test('farm size and rendering quality change at once and are remembered', async ({ page }) => {
  await openWith(page, { trackerLabels: 'all' }, '#/configuration/view');
  await expect(chip(page, 'T-18')).toHaveCount(1);
  for (const quality of ['ultra', 'high', 'balanced']) {
    await page.getByLabel('Rendering quality').selectOption(quality);
    await expect(page.getByTestId('graphics-diagnostics')).toContainText(/Draw calls\d+/);
  }
  await page.getByLabel('Farm size').selectOption('standard');
  await expect(chip(page, 'T-12')).toHaveCount(1);
  await expect(chip(page, 'T-13')).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Farm size')).toHaveValue('standard');
  await expect(page.getByLabel('Rendering quality')).toHaveValue('balanced');
  await expect(chip(page, 'T-12')).toHaveCount(1);
  await expect(chip(page, 'T-13')).toHaveCount(0);
});
