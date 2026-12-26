import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { bearingGap, goLive, openSection, openWith, test, trackingWord, virtualPose } from './fixtures';

async function exported(page: Page, button: string): Promise<{ name: string; rows: string[][]; separator: string }> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  const text = await readFile(await download.path(), 'utf8');
  const separator = text.includes(';') ? ';' : ',';
  return { name: download.suggestedFilename(), separator, rows: text.replace(/^\uFEFF/, '').trimEnd().split('\r\n').map((line) => line.split(separator)) };
}

const stat = (page: Page, label: string) => page.getByTestId('session-summary').locator('div', { hasText: label }).first().locator('dd');

test('exports the recorded session as CSV that says SIMULATION in every row', async ({ page }) => {
  await openWith(page, { scenario: 'balanced' }, '#/control');
  await page.getByRole('radio', { name: 'Light from left' }).check();
  await expect.poll(async () => bearingGap((await virtualPose(page)).az, 45), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  await page.waitForTimeout(500);
  await openSection(page, 'Analytics');
  await expect(page.getByRole('region', { name: 'Simulated session' })).toBeVisible();
  await expect(stat(page, 'Connection')).toContainText('100.0%');
  await expect(stat(page, 'Response time')).toContainText('Median of 1 turn');
  await expect(page.getByTestId('events')).toContainText('Faced the light from');

  const { name, rows, separator } = await exported(page, 'Export samples');
  expect(name).toMatch(/^bulut-solar-vision_simulation_samples_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.csv$/);
  expect(separator).toBe(',');
  const [header = [], ...samples] = rows;
  expect(samples.length).toBeGreaterThan(40);
  expect(samples.every((row) => row.length === header.length)).toBe(true);
  const column = (title: string) => samples.map((row) => row[header.indexOf(title)] ?? '');
  expect(new Set(column('source'))).toEqual(new Set(['SIMULATION']));
  const sequence = column('sequence').map(Number);
  expect(sequence.every((value, i) => i === 0 || value > (sequence[i - 1] as number))).toBe(true);
  for (const channel of [1, 2, 3, 4]) expect(column(`ldr${channel}_adc`).every((value) => Number(value) >= 0 && Number(value) <= 1023)).toBe(true);
  expect(Math.abs(Number(column('virtual_azimuth_deg').at(-1)) - 225)).toBeLessThan(3);
  expect(header.join()).not.toMatch(/watt|kwh|volt|lux|efficiency/i);

  // Excel with Turkish number formats needs semicolons and decimal commas.
  await page.getByRole('radio', { name: /^Decimal comma/ }).check();
  const events = await exported(page, 'Export events');
  expect(events.separator).toBe(';');
  expect(events.name).toContain('_simulation_events_');
  expect(events.rows.some((row) => row.includes('response') && /^\d+(,\d+)?$/.test(row[1] ?? ''))).toBe(true);

  await page.getByRole('button', { name: 'Clear' }).click();
  await page.getByRole('button', { name: /Clear/ }).click();
  await expect(stat(page, 'Session duration')).toContainText(/^0:0\d/);
});

test('a live session starts empty, counts real gaps and never contains simulated rows', async ({ page, device }) => {
  await openWith(page, { scenario: 'left' });
  await page.waitForTimeout(1000);
  device.ldr = [1023, 1023, 1023, 1023];
  await goLive(page, `127.0.0.1:${device.port}`);
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await openSection(page, 'Analytics');
  await expect(page.getByRole('region', { name: 'Live session' })).toBeVisible();
  await expect(page.getByTestId('events')).toContainText('Saturation');
  device.ldr = [6, 4, 8, 5];
  await expect(page.getByTestId('events')).toContainText('Low light');
  await page.waitForTimeout(500);
  const { name, rows } = await exported(page, 'Export samples');
  expect(name).toContain('_live_samples_');
  const [header = [], ...samples] = rows;
  expect(new Set(samples.map((row) => row[header.indexOf('source')]))).toEqual(new Set(['LIVE']));
  expect(new Set(samples.map((row) => row[header.indexOf('ldr1_adc')]))).toEqual(new Set(['1023', '6']));

  device.silence();
  await expect(page.getByTestId('events')).toContainText('Connection', { timeout: 10_000 });
  await expect(stat(page, 'Connection')).not.toContainText('100.0%');
  expect(device.received).toEqual([]);
});

test('every simulation scenario runs, stays marked as a simulation and has the expected effect', async ({ page }) => {
  test.setTimeout(90_000);
  await openWith(page, { scenario: 'balanced' }, '#/control');
  await page.getByLabel('Animation speed').fill('90');
  const word = trackingWord(page);
  await expect(page.getByRole('radiogroup', { name: /Simulation scenario|Light on one side/ }).getByRole('radio')).toHaveCount(13);
  const turnsTo = (azimuth: number) => expect.poll(async () => bearingGap((await virtualPose(page)).az, azimuth), { timeout: 12_000 }).toBeLessThanOrEqual(6);
  for (const [name, effect] of [
    ['Light from left', () => turnsTo(45)],
    ['Light from right', () => turnsTo(-45)],
    ['Light from above', () => expect.poll(async () => (await virtualPose(page)).el, { timeout: 12_000 }).toBeGreaterThan(62)],
    ['Light from below', () => expect.poll(async () => (await virtualPose(page)).el, { timeout: 12_000 }).toBeLessThan(32)],
    ['Low light', () => expect(word).toHaveText('On hold')],
    ['Balanced illumination', () => expect(word).toHaveText('Holding')],
    ['Sensor saturation', () => expect(word).toHaveText('On hold')],
    ['Sunrise to sunset', () => expect.poll(async () => (await virtualPose(page)).az, { timeout: 12_000 }).toBeLessThan(-30)],
    ['Passing clouds', () => expect(page.getByTestId('light-direction')).toContainText('high')],
    // The light stands still in the south. Shade or a covered sensor turns the farm away from it.
    ['Partial shading', () => expect.poll(async () => Math.abs((await virtualPose(page)).az), { timeout: 20_000 }).toBeGreaterThan(15)],
    ['One sensor covered', () => expect.poll(async () => Math.abs((await virtualPose(page)).az), { timeout: 12_000 }).toBeGreaterThan(15)],
    ['Moving light', () => expect(word).toHaveText(/Following|Aligned/)],
    ['Connection loss', () => expect(page.getByTestId('connection')).toHaveText('Reconnecting', { timeout: 20_000 })],
  ] as const) {
    await page.getByRole('radio', { name, exact: true }).check();
    await effect();
    await expect(page.getByTestId('source')).toHaveText('SIMULATION');
  }
});

test('dragging the light on the compass and on the gauge turns the farm to it', async ({ page }) => {
  test.setTimeout(45_000);
  await openWith(page, { scenario: 'balanced' }, '#/control');
  await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
  const compass = await page.getByTestId('light-compass').boundingBox();
  const west = await page.getByRole('region', { name: 'Direction' }).locator('svg text', { hasText: /^W$/ }).boundingBox();
  if (!compass || !west) throw new Error('The compass is missing');
  const centre = { x: compass.x + compass.width / 2, y: compass.y + compass.height / 2 };
  await page.mouse.move(centre.x, centre.y - 30);
  await page.mouse.down();
  await page.mouse.move(west.x + west.width / 2, west.y + west.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('radio', { name: 'Moving light' })).toBeChecked();
  await expect.poll(async () => bearingGap((await virtualPose(page)).az, 90), { timeout: 15_000 }).toBeLessThan(9);

  const gauge = await page.getByTestId('light-gauge').boundingBox();
  if (!gauge) throw new Error('The gauge is missing');
  // Low above the horizon.
  await page.mouse.click(gauge.x + gauge.width * 0.85, gauge.y + gauge.height * 0.72);
  await expect.poll(async () => (await virtualPose(page)).el, { timeout: 15_000 }).toBeLessThan(35);

  // A real device decides about its light itself.
  await openWith(page, { source: 'LIVE' }, '#/control');
  await expect(page.getByRole('region', { name: 'Direction' })).toContainText('Virtual, not geographic');
  await expect(page.getByTestId('light-compass')).toHaveCount(0);
});
