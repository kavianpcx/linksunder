import { expect, test } from '@playwright/test';
import type { UpdateState } from '../../shared/updates';

for (const screen of [
  { width: 1200, height: 800, direction: 'ltr' },
  { width: 360, height: 420, direction: 'rtl' },
] as const) {
  test(`compact desktop updater keeps controls reachable (${screen.direction})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await page.addInitScript(({ direction }) => {
      const fixture: UpdateState = {
        status: 'downloading',
        supported: true,
        currentVersion: '0.5.3',
        latestVersion: '0.5.4',
        message: 'Downloading',
        releaseNotes: 'یادداشت نسخه / Release notes\n' + 'Long release notes. '.repeat(60),
        progress: {
          percent: 40,
          transferred: 4 * 1024 * 1024,
          total: 10 * 1024 * 1024,
          bytesPerSecond: 1024 * 1024,
        },
      };
      let state = fixture;
      let notify: ((value: UpdateState) => void) | undefined;
      const update = (patch: Partial<UpdateState>) => {
        state = { ...state, ...patch };
        notify?.(state);
        return state;
      };
      const bridge = {
        isMaximized: async () => false,
        onWindowState: () => () => {},
        getUpdateState: async () => state,
        onUpdateState: (listener: (value: UpdateState) => void) => {
          notify = listener;
          return () => { notify = undefined; };
        },
        pauseUpdateDownload: async () => update({ status: 'paused', resumeVerified: true }),
        downloadUpdate: async () => update({ status: 'downloading' }),
        cancelUpdateDownload: async () => update({ status: 'cancelled' }),
      };
      Object.defineProperty(window, 'linksunderDesktop', { configurable: true, value: bridge });
      const setDirection = () => { document.documentElement.dir = direction; };
      if (document.documentElement) setDirection();
      else document.addEventListener('DOMContentLoaded', setDirection, { once: true });
    }, screen);
    await page.goto('/');
    const panel = page.getByRole('region', { name: 'Software update' });
    await expect(panel.getByRole('status')).toContainText('40.0%');
    await expect(panel.getByRole('status')).toContainText('6.0 MB remaining');
    await expect(panel.getByRole('progressbar')).toHaveAttribute('value', '40');

    const bounds = await panel.boundingBox();
    expect(bounds).not.toBeNull();
    if (!bounds) throw new Error('Missing update panel');
    expect(bounds.width).toBeLessThanOrEqual(230);
    expect(bounds.y).toBeGreaterThanOrEqual(36);
    expect(bounds.y).toBeLessThan(72);
    expect(bounds.y + bounds.height).toBeLessThan(screen.height / 2);
    const endGap = screen.direction === 'rtl' ? bounds.x : screen.width - bounds.x - bounds.width;
    // Chromium can reserve a scrollbar gutter outside the fixed positioning area.
    expect(endGap).toBeGreaterThanOrEqual(13);
    expect(endGap).toBeLessThanOrEqual(30);
    expect(await panel.evaluate((element) => getComputedStyle(element).insetInlineEnd)).toBe('14px');
    await page.screenshot({ path: testInfo.outputPath('compact-updater.png') });

    await panel.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Paused');
    await panel.getByRole('button', { name: 'Resume', exact: true }).click();
    await expect(panel.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();

    await panel.getByRole('button', { name: 'Details', exact: true }).click();
    await panel.getByText('Release notes', { exact: true }).click();
    await expect(panel.getByText('یادداشت نسخه / Release notes', { exact: false })).toBeVisible();
    const expanded = await panel.boundingBox();
    expect(expanded).not.toBeNull();
    if (!expanded) throw new Error('Missing expanded update panel');
    expect(expanded.y + expanded.height).toBeLessThanOrEqual(screen.height - 14);
    await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(panel).toBeHidden();
  });
}
