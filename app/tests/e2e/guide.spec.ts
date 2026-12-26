import { expect } from '@playwright/test';
import { goLive, test } from './fixtures';

test('the connection page guides from the first step to live readings and explains problems', async ({ page, device }) => {
  await page.goto('/#/configuration/connection');
  const guide = page.getByRole('region', { name: 'Device connection guide' });
  await expect(guide.getByRole('listitem')).toHaveCount(5);
  await expect(guide).toContainText('115200 baud');
  await expect(guide).toContainText('The router can change it');
  const { port } = device;
  await goLive(page, `127.0.0.1:${port}`);
  await expect(guide).toContainText('Readings arrive');
  await expect(page.getByTestId('link-advice')).toHaveCount(0);

  await device.stop();
  await expect(page.getByTestId('link-advice')).toContainText(`Connection to 127.0.0.1:${port} lost`);
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  await page.reload();
  await expect(page.getByTestId('link-advice')).toContainText('refused the connection');
  await device.start(port);
  await expect(page.getByTestId('link-advice')).toHaveCount(0, { timeout: 12_000 });
  await expect(guide).toContainText('Readings arrive');
});
