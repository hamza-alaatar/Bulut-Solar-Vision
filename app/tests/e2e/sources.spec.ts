import { expect } from '@playwright/test';
import { goLive, openSection, openWith, readings, test } from './fixtures';

test('the address of the real ESP32 is filled in and stays editable', async ({ page }) => {
  // Only a look at the form. Tests never open a connection to the real board.
  await page.goto('/#/configuration/connection');
  await expect(page.getByLabel('ESP32 IP address')).toHaveValue('192.168.1.106');
  await expect(page.getByLabel('ESP32 IP address')).toBeEditable();
  await expect(page.getByTestId('source')).toHaveText('SIMULATION');
});

test('live without an answer shows no readings and does not fall back to simulation', async ({ page }) => {
  await openWith(page, { deviceAddress: '127.0.0.1:9' }, '#/configuration/connection');
  await page.getByRole('radio', { name: /Live device/ }).check();
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  await expect(page.getByTestId('connection')).toHaveText('Reconnecting');
  await openSection(page, 'Overview');
  expect(await readings(page)).toEqual(['—', '—', '—', '—']);
});

test('rejects a bad address and keeps the saved one', async ({ page }) => {
  await page.goto('/#/configuration/connection');
  await page.getByLabel('ESP32 IP address').fill('300.1.1.1');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('Enter an IPv4 address or a host name')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('ESP32 IP address')).toHaveValue('192.168.1.106');
  await expect(page.getByTestId('source')).toHaveText('SIMULATION');
});

test('reads a device over a real WebSocket, rejects bad packets and never sends anything', async ({ page, device }) => {
  await goLive(page, `127.0.0.1:${device.port}`);
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await expect(page.getByText('TEST DEVICE')).toBeVisible();
  await expect(page.getByTestId('connection-detail')).not.toContainText('Simulated');

  device.sendRaw('not json');
  device.sendRaw(device.packet().replace(/"ldr":\[[^\]]*\]/, '"ldr":[5000,1,1,1]'));
  const diagnostics = page.getByTestId('diagnostics');
  await expect(diagnostics).toContainText('Rejected packets2');
  await expect(diagnostics).toContainText('Firmwaretest-0.1.0');
  await expect(diagnostics).toContainText('Lost packets0');

  await openSection(page, 'Overview');
  expect(await readings(page)).toEqual(['850', '320', '790', '310']);
  await expect(page.getByTestId('readouts')).toContainText('Left brighter');
  expect(device.received).toEqual([]);
});

test('goes stale, reconnects after a device restart and stays LIVE throughout', async ({ page, device }) => {
  const port = device.port;
  await goLive(page, `127.0.0.1:${port}`);
  const connection = page.getByTestId('connection');
  await expect(connection).toHaveText('Connected');

  device.silence();
  await expect(connection).toHaveText('Stale data');
  await openSection(page, 'Overview');
  await expect(page.getByTestId('sensor-array')).toHaveAttribute('data-outdated', 'true');
  expect(await readings(page)).toEqual(['850', '320', '790', '310']);

  await device.stop();
  await expect(connection).toHaveText('Reconnecting');
  await expect(page.getByTestId('source')).toHaveText('LIVE');

  device.boot = 'test-device-2';
  device.ldr = [100, 200, null, 400];
  await device.start(port);
  await expect(connection).toHaveText('Connected', { timeout: 12_000 });
  expect(await readings(page)).toEqual(['100', '200', '—', '400']);
  await openSection(page, 'Configuration');
  await expect(page.getByTestId('diagnostics')).toContainText('Device restarts1');
  await expect(page.getByTestId('source')).toHaveText('LIVE');
});

test('remembers the source, address and scenario after a reload', async ({ page, device }) => {
  await goLive(page, `127.0.0.1:${device.port}`);
  await page.reload();
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  await expect(page.getByLabel('ESP32 IP address')).toHaveValue(`127.0.0.1:${device.port}`);
  await expect(page.getByTestId('connection')).toHaveText('Connected');
});

test('simulated connection loss stays labelled as simulation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Connection loss' }).check();
  const connection = page.getByTestId('connection');
  for (const state of ['Connected', 'Stale data', 'Reconnecting', 'Connected']) {
    await expect(connection).toHaveText(state);
    await expect(page.getByTestId('source')).toHaveText('SIMULATION');
  }
});

test('Disconnect closes the link, stays LIVE and Connect opens it again', async ({ page, device }) => {
  await goLive(page, `127.0.0.1:${device.port}`);
  const connection = page.getByTestId('connection');
  await expect(connection).toHaveText('Connected');
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(connection).toHaveText('Disconnected');
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  await openSection(page, 'Overview');
  await expect(page.getByRole('region', { name: 'Live device' })).toContainText('Press Connect to receive readings again');
  await expect(page.getByTestId('tracking-state')).toHaveText('On hold, no current data');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(connection).toHaveText('Connected');
  expect(device.received).toEqual([]);
});

test('one covered or lit sensor is named on the Sensors page', async ({ page, device }) => {
  device.ldr = [640, 640, 640, 640];
  await openWith(page, { source: 'LIVE', deviceAddress: `127.0.0.1:${device.port}` }, '#/sensors');
  await expect(page.getByTestId('signal-checks')).toContainText('All four present');
  await expect(page.getByTestId('sensor-notice')).toHaveCount(0);
  device.ldr = [640, 640, 90, 640];
  await expect(page.getByTestId('sensor-notice')).toHaveText('LDR 03 is much darker than the others. Is it covered?');
  await expect(page.getByTestId('ldr-3')).toHaveText('90');
  device.ldr = [640, 1000, 640, 640];
  await expect(page.getByTestId('sensor-notice')).toHaveText('LDR 02 is lit more than the others.');
  device.ldr = [6, 4, 8, 5];
  await expect(page.getByTestId('signal-checks')).toContainText('Too dark to track');
});

test('relative calibration evens out four unequal sensors and can be cleared', async ({ page, device }) => {
  device.ldr = [40, 60, 50, 45];
  await openWith(page, { source: 'LIVE', deviceAddress: `127.0.0.1:${device.port}` }, '#/sensors');
  await expect(page.getByTestId('ldr-1')).toHaveText('40');
  const card = page.getByRole('region', { name: 'Relative calibration' });
  await card.getByRole('button', { name: 'Record dark' }).click();
  await expect(card).toContainText('Recorded from the live device');
  device.ldr = [800, 600, 700, 750];
  await expect(page.getByTestId('ldr-1')).toHaveText('800');
  await expect(page.getByRole('region', { name: 'Balance' })).toContainText('Left brighter');
  await card.getByRole('button', { name: 'Record reference' }).click();
  await expect(card.getByText('100%')).toHaveCount(4);
  await expect(page.getByRole('region', { name: 'Balance' }).getByText('Even light')).toHaveCount(2);
  // The raw readings stay untouched.
  expect(await readings(page)).toEqual(['800', '600', '700', '750']);
  await card.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByRole('region', { name: 'Balance' })).toContainText('Left brighter');
});
