import { chromium, expect } from '@playwright/test';
import { BRAKING_MS, goLive, openSection, openTab, test, virtualPose } from './fixtures';

test('live light from each side turns the farm, and equal or unusable light stops it', async ({ page, device }) => {
  test.setTimeout(90_000);
  device.ldr = [640, 640, 640, 640];
  await goLive(page, `127.0.0.1:${device.port}`);
  await openSection(page, 'Overview');
  const state = page.getByTestId('tracking-state');
  await expect(state).toHaveText('Holding position');
  const pose = () => virtualPose(page);
  // The simulated sun has already turned the farm. A new source starts from the front again.
  await expect.poll(pose).toEqual({ az: 0, el: 48 });

  // Azimuth grows clockwise from above. In the default view that is a turn to the left of the screen.
  const steps = [
    { ldr: [780, 420, 780, 420], text: 'Left brighter', axis: 'az', goal: 45 },
    { ldr: [420, 780, 420, 780], text: 'Right brighter', axis: 'az', goal: -45 },
    { ldr: [780, 780, 420, 420], text: 'Top brighter', axis: 'el', goal: 66.5 },
    { ldr: [420, 420, 780, 780], text: 'Bottom brighter', axis: 'el', goal: 26.5 },
  ] as const;
  for (const { ldr, text, axis, goal } of steps) {
    device.ldr = [...ldr];
    await expect(page.getByTestId('readouts')).toContainText(text);
    await expect.poll(async () => Math.abs((await pose())[axis] - goal), { timeout: 15_000 }).toBeLessThanOrEqual(2);
    device.ldr = [640, 640, 640, 640];
    await expect(state).toHaveText('Holding position');
    await page.waitForTimeout(500);
    expect(Math.abs((await pose())[axis] - goal)).toBeLessThanOrEqual(2);
  }

  for (const [ldr, message] of [
    [[1023, 1023, 1023, 1023], 'This is not alignment'],
    [[2, 0, 3, 1], 'Too dark to find a direction'],
    [[780, 420, null, 420], 'No reading from LDR 03'],
  ] as const) {
    device.ldr = [...ldr];
    await expect(page.getByTestId('sensor-notice')).toContainText(message);
    await expect(state).toContainText('On hold');
    await page.waitForTimeout(BRAKING_MS);
    const held = await pose();
    await page.waitForTimeout(700);
    expect(await pose()).toEqual(held);
  }
  expect(device.received).toEqual([]);
});

test('shows the packet rate and explains a lost device', async ({ page, device }) => {
  await goLive(page, `127.0.0.1:${device.port}`);
  await openSection(page, 'Overview');
  const card = page.getByRole('region', { name: 'Live device' });
  await expect.poll(async () => Number(/Frequency([\d.]+) Hz/.exec((await page.getByRole('banner').textContent()) ?? '')?.[1]), { timeout: 10_000 }).toBeGreaterThan(17);
  await device.stop();
  await expect(card).toContainText('Check that the ESP32 has power');
  await expect(card).toContainText('lost');
  await expect(page.getByTestId('source')).toHaveText('LIVE');
});

test('the sensor labels can be given from behind the sensor board', async ({ page, device }) => {
  await goLive(page, `127.0.0.1:${device.port}`);
  await openTab(page, 'Sensors');
  await page.getByLabel(/LDR 01 is at the top left/).selectOption('behind');
  await openSection(page, 'Overview');
  // The same brighter left half now means the farm's own left, which is anticlockwise.
  await expect.poll(async () => (await virtualPose(page)).az, { timeout: 15_000 }).toBeLessThan(-40);
});

/**
 * Chrome and Edge restrict pages that talk to devices on the local network. The
 * test marks the fake device as such a device. The control case proves that the
 * restriction is really active in this browser. A pending permission question
 * would show up as "no answer".
 */
for (const channel of ['chrome', 'msedge']) {
  for (const [name, pageIsPublic, expected] of [
    ['the localhost app reaches a local network device without asking', false, 'data'],
    ['control: a public page is blocked from the same device', true, 'blocked'],
  ] as const) {
    test(`${channel}, ${name}`, async ({ device, baseURL, launchOptions }) => {
      const appPort = new URL(baseURL ?? '').port;
      const spaces = [`127.0.0.1:${device.port}=local`, ...(pageIsPublic ? [`127.0.0.1:${appPort}=public`] : [])];
      const browser = await chromium.launch({
        channel,
        args: [...(launchOptions.args ?? []), `--ip-address-space-overrides=${spaces.join(',')}`],
      });
      try {
        const page = await browser.newPage();
        await page.goto(baseURL ?? '');
        const result = await page.evaluate(
          (url) => new Promise<string>((resolve) => {
            const socket = new WebSocket(url);
            socket.onmessage = () => resolve('data');
            socket.onerror = () => resolve('blocked');
            setTimeout(() => resolve('no answer'), 8000);
          }),
          `ws://127.0.0.1:${device.port}/ws`,
        );
        expect(result).toBe(expected);
      } finally {
        await browser.close();
      }
    });
  }
}
