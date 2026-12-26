import { expect, type Page } from '@playwright/test';
import { goLive, openSection, openTab, openWith, test } from './fixtures';

const shown = (page: Page, id: 'panel' | 'predicted') => page.getByTestId(`power-${id}`);
const watts = async (page: Page, id: 'panel' | 'predicted') => Number.parseInt((await shown(page, id).textContent()) ?? '', 10);
/** The value the documented formula gives for four equal or different raw readings. */
const expected = (ldr: readonly (number | null)[], rating = 400) => {
  const light = ldr.reduce<number>((sum, value) => sum + (value ?? NaN), 0) / 4 / 1023;
  return { panel: rating * light, predicted: rating * light * (1 - 0.005 * 31.25 * light) };
};

async function expectPower(page: Page, ldr: readonly (number | null)[], rating = 400) {
  const { panel, predicted } = expected(ldr, rating);
  await expect.poll(async () => Math.abs((await watts(page, 'panel')) - panel)).toBeLessThanOrEqual(1);
  await expect.poll(async () => Math.abs((await watts(page, 'predicted')) - predicted)).toBeLessThanOrEqual(1);
}

test('the power cards follow a live device, react to darkness and saturation, and empty when it goes silent', async ({ page, device }) => {
  test.setTimeout(60_000);
  device.ldr = [780, 420, 760, 400];
  await openWith(page, { scenario: 'balanced' });
  await goLive(page, `127.0.0.1:${device.port}`);
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await openSection(page, 'Overview');
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  await expect(page.getByRole('region', { name: 'Panel Power' })).toContainText('Calculated Output');
  await expect(page.getByRole('region', { name: 'Predicted Power' })).toContainText('Mathematical Prediction');
  await expectPower(page, device.ldr);

  device.ldr = [0, 0, 0, 0];
  await expect(shown(page, 'panel')).toHaveText('0W');
  await expect(shown(page, 'predicted')).toHaveText('0W');

  device.ldr = [1023, 1023, 1023, 1023];
  await expect(shown(page, 'panel')).toHaveText('400W');
  await expect(shown(page, 'predicted')).toHaveText('338W');
  await expect(page.getByRole('region', { name: 'Panel Power' })).toContainText('Sensor at its limit');

  device.silence();
  for (const id of ['panel', 'predicted'] as const) await expect(shown(page, id)).toHaveText('—W');
  await expect(page.getByRole('region', { name: 'Predicted Power' })).toContainText('No current data');
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  // The browser only listens, also with the power model.
  expect(device.received).toEqual([]);
});

test('a new rating changes both estimates and survives a reload', async ({ page, device }) => {
  device.ldr = [600, 600, 600, 600];
  await openWith(page, { source: 'LIVE', deviceAddress: `127.0.0.1:${device.port}` });
  await expectPower(page, device.ldr);
  await openSection(page, 'Configuration');
  await openTab(page, 'Tracking');
  await page.getByLabel('Rated power').fill('550');
  await openSection(page, 'Overview');
  await expectPower(page, device.ldr, 550);
  await page.reload();
  await expectPower(page, device.ldr, 550);
  await openSection(page, 'Analytics');
  await expect(page.getByTestId('power-facts')).toContainText('550 W');
});

test('the comparison chart draws both series, explains a point and counts the data stream', async ({ page }) => {
  await openWith(page, { scenario: 'day' }, '#/analytics');
  const facts = page.getByTestId('power-facts');
  await expect(facts).toContainText('Relative light intensity');
  await expect(facts).toContainText(/Power difference\d+ W/);
  await expect(page.getByTestId('comparison-panel')).toContainText(/Panel Power\d+ W/);
  await expect(page.getByTestId('comparison-predicted')).toContainText(/Predicted Power\d+ W/);

  await page.waitForTimeout(4000);
  const chart = page.getByRole('region', { name: 'Power comparison' }).locator('.u-over');
  const box = await chart.boundingBox();
  if (!box) throw new Error('no chart');
  await page.mouse.move(box.x + box.width - 14, box.y + box.height / 2);
  await expect(page.getByTestId('power-tooltip')).toContainText(/Panel Power\d+ WPredicted Power\d+ WDifference\d+ W/);
  await page.mouse.move(box.x + box.width / 2, 4);
  await expect(page.getByTestId('power-tooltip')).toHaveCount(0);

  const stream = page.getByTestId('data-stream');
  await expect(stream).toContainText('4 of 4');
  await expect(stream).toContainText('Theoretical');
  // Both counters come from the same summary, so four values belong to every packet.
  const [packets = 0, values = 0] = (await stream.locator('strong').allTextContents()).map((text) => Number(text.replaceAll(',', '')));
  expect(packets).toBeGreaterThan(50);
  expect(values).toBe(packets * 4);
});

test('simulated power stays marked as a simulation and disappears with the simulated connection', async ({ page }) => {
  await openWith(page, { scenario: 'balanced' });
  await expect(shown(page, 'panel')).toHaveText(/^\d+W$/);
  await expect(page.getByTestId('source')).toHaveText('SIMULATION');
  await page.getByRole('radio', { name: 'Connection loss' }).check();
  await expect(shown(page, 'panel')).toHaveText('—W', { timeout: 20_000 });
  await expect(page.getByTestId('source')).toHaveText('SIMULATION');
});
