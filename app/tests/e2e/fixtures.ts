import { test as base, type Page } from '@playwright/test';
import { FakeDevice } from '../../../tools/fake-device.mjs';

export const test = base.extend<{ device: FakeDevice }>({
  // eslint-disable-next-line no-empty-pattern
  device: async ({}, use) => {
    const device = new FakeDevice();
    await device.start();
    await use(device);
    await device.stop();
  },
});

export const SETTINGS_KEY = 'bulut-solar-vision/settings/v1';

/** Opens a page with stored settings, as after an earlier visit. */
export async function openWith(page: Page, settings: Record<string, unknown>, hash = '#/overview') {
  await page.goto('/');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [SETTINGS_KEY, JSON.stringify(settings)] as const);
  await page.goto(`/${hash}`);
  await page.reload();
}

export async function goLive(page: Page, address: string) {
  await page.goto('/#/configuration/connection');
  await page.getByLabel('ESP32 IP address').fill(address);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
}

export const openSection = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
export const openTab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Configuration' }).getByRole('link', { name, exact: true }).click();

export const readings = (page: Page) => Promise.all([1, 2, 3, 4].map((i) => page.getByTestId(`ldr-${i}`).textContent()));

/** The shown farm brakes smoothly: it needs about half a second to reach the orientation it then keeps. */
export const BRAKING_MS = 1000;

/** The shown orientation. `az` counts from straight ahead of the sensors, which is virtual south. */
export async function virtualPose(page: Page): Promise<{ az: number; el: number }> {
  const [az, el] = await page.getByTestId('virtual-pose').locator('dd').allTextContents();
  return { az: Number.parseFloat(az ?? '') - 180, el: Number.parseFloat(el ?? '') };
}

/** The word for the tracking state in the status bar, which every page shows. */
export const trackingWord = (page: Page) => page.getByRole('banner').getByTestId('tracking-word');

/** Smallest angle between two bearings. */
export const bearingGap = (a: number, b: number): number => Math.abs((((a - b + 540) % 360) + 360) % 360 - 180);
