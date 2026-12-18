import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { copy, supportLinks } from '../src/client/config/support';

const sizes = [[320, 568], [390, 844], [768, 1024], [1366, 768], [1920, 1080]];
const { github, donation } = supportLinks();

test('project support in the production bundle', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--disable-webgl'] });
  t.after(() => browser.close());
  for (const [width, height] of sizes) {
    for (const colorScheme of ['light', 'dark'] as const) {
      await t.test(`${width}×${height} ${colorScheme}`, async t => {
        const mobile = width < 1024;
        const context = await browser.newContext({ viewport: { width, height }, colorScheme,
          isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
        t.after(() => context.close());
        context.setDefaultTimeout(5000);
        const requests: string[] = [];
        const errors: string[] = [];
        // Serve only local build files and a catalog fixture. No tokens or live external requests.
        await context.route('**/*', route => {
          const { origin, pathname, href } = new URL(route.request().url());
          if (pathname.endsWith('/api/quakes')) {
            return route.fulfill({ json: { features: [], metadata: { generated: 1 } },
              headers: { 'Access-Control-Allow-Origin': '*' } });
          }
          if (origin === 'https://app.test') {
            const asset = pathname.match(/(?:^|\/)(assets\/[\w.-]+|favicon\.svg)$/);
            return route.fulfill({ path: 'dist/' + (asset?.[1] ?? 'index.html') });
          }
          requests.push(href);
          return route.fulfill({ contentType: 'text/html', body: 'Intercepted' });
        });
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(error.message));
        await page.goto('https://app.test/');
        const menu = page.getByRole('button', { name: 'Toggle sidebar' });
        if (mobile) await menu.tap();
        const footer = page.locator('.project-support');
        const open = footer.getByRole('button', { name: copy.support });
        const dialog = page.getByRole('dialog', { name: copy.title });
        await open.waitFor();
        assert.equal(await dialog.count(), 0);
        assert.equal(await page.locator('html.dark').count(), Number(colorScheme === 'dark'));
        assert.equal(await footer.getByRole('link', { name: copy.star }).getAttribute('href'), github);
        const map = page.locator('.map-pane');
        const initial = await map.boundingBox();
        const targetsFit = () => page.locator('.support-action:visible').evaluateAll(nodes =>
          nodes.length > 0 && nodes.every(el => {
            const box = el.getBoundingClientRect();
            return box.width >= 44 && box.height >= 44 && box.bottom <= innerHeight &&
              box.top >= 0 && box.left >= 0 && box.right <= innerWidth;
          }));
        assert.ok(await targetsFit());
        await open.press('Enter');
        await dialog.waitFor();
        assert.ok(await dialog.getByText(copy.discover).isVisible());
        assert.ok(await dialog.getByText(copy.contribute).isVisible());
        assert.equal(await dialog.evaluate(d => d.scrollHeight <= d.clientHeight), true);
        assert.equal(await dialog.locator(':focus').getAttribute('aria-label'), copy.close);
        for (const [name, url] of [[copy.star, github], [copy.support, donation]] as const) {
          await page.keyboard.press('Tab');
          const link = dialog.getByRole('link', { name });
          assert.ok(await link.evaluate(el => el === document.activeElement));
          assert.equal(await link.getAttribute('href'), url);
          assert.equal(await link.getAttribute('target'), '_blank');
          assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
        }
        assert.ok(await targetsFit());
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.ok(await open.evaluate(el => el === document.activeElement));
        await open.click();
        await context.setOffline(true);
        await dialog.getByText(copy.offline).waitFor();
        assert.equal(await page.locator('.support-action[href]').count(), 0);
        await context.setOffline(false);
        await dialog.locator('a[href]').first().waitFor();
        assert.equal(await page.locator('.support-action[href]').count(), 3);
        assert.deepEqual(requests, []);
        assert.equal(context.pages().length, 1);

        // Even an intentional click stays inside the intercepted browser context.
        for (const link of await dialog.getByRole('link').all()) {
          const tab = context.waitForEvent('page');
          await link.click();
          const next = await tab;
          assert.equal(await next.evaluate(() => window.opener), null);
          await next.close();
        }
        await dialog.getByRole('button', { name: copy.dismiss }).click();
        assert.deepEqual(requests, [github, donation]);
        assert.deepEqual(await map.boundingBox(), initial);
        await page.evaluate(() => {
          document.documentElement.dir = 'rtl';
          document.documentElement.style.fontSize = '200%';
        });
        await open.click();
        assert.ok(await dialog.evaluate(d => getComputedStyle(d).direction === 'rtl' &&
          d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth));
        await dialog.getByRole('button', { name: copy.close }).click();
        await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
        const hour = page.getByRole('button', { name: /Past Hour/ });
        await hour.click();
        if (mobile) {
          assert.equal(await menu.getAttribute('aria-expanded'), 'false');
        } else {
          assert.equal(await hour.getAttribute('aria-pressed'), 'true');
          await open.click();
          await page.setViewportSize({ width: 390, height: 844 });
          assert.ok(await dialog.isVisible());
          await page.keyboard.press('Escape');
          await page.waitForSelector('[aria-controls="map-controls"]:focus');
        }
        assert.deepEqual(errors, []);
      });
    }
  }
});
