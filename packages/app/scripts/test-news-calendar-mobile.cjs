// From the repo root with bun run dev running (override with BASE_URL):
// npx -y playwright@1.65.1 install chromium
// npx -y -p playwright@1.65.1 -c 'NODE_PATH="$(dirname "$(which playwright)")/.." node packages/app/scripts/test-news-calendar-mobile.cjs'
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium, devices } = require('playwright');

function previousMonth(month) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}

for (const path of ['/news', '/zh/news']) {
  test(`${path} mobile calendar gestures and controls`, { timeout: 90_000 }, async (t) => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({
      ...devices['Pixel 5'],
      baseURL: process.env.BASE_URL || 'http://localhost:3000',
    });
    const session = await page.context().newCDPSession(page);
    await page.goto(path);
    const trigger = page.getByTestId('news-calendar-trigger');
    const calendar = page.getByTestId('news-calendar');
    const grid = calendar.locator('section:visible');
    const day = grid.getByRole('link').first();
    const previous = calendar.getByTestId('news-calendar-previous');
    const next = calendar.getByTestId('news-calendar-next');
    const expectMonth = async (expected) => {
      await calendar.getByTestId(`news-calendar-month-${expected}`).waitFor({ state: 'visible' });
      assert.equal(await grid.count(), 1);
      assert.equal(new URL(page.url()).hash, '', 'drag followed a date link');
    };

    // Send native touch input so Chromium handles scrolling and compatibility clicks.
    const touch = (type, touchPoints) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints });
    async function swipe(target, dx, dy = 0) {
      const box = await target.boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await touch('touchStart', [{ x, y }]);
      for (let i = 1; i <= 6; i++) {
        await touch('touchMove', [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6 }]);
      }
      await touch('touchEnd', []);
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(resolve));
          }),
      );
    }

    await trigger.waitFor();
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    await trigger.tap();
    await calendar.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await calendar.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const dates = page.locator('#news-list time');
    const latest = await dates.first().evaluate((el) => el.dateTime.slice(0, 7));
    const earliest = await dates.last().evaluate((el) => el.dateTime.slice(0, 7));
    await expectMonth(latest);
    const target = await day.boundingBox();
    assert.ok(target.width >= 44 && target.height >= 44, 'date target is smaller than 44px');
    const prior = previousMonth(latest);
    assert.ok(await next.isDisabled());
    await previous.tap();
    await expectMonth(prior);
    await next.tap();
    await expectMonth(latest);

    await swipe(grid, -100);
    await expectMonth(latest);
    await swipe(day, 80);
    await expectMonth(prior);
    await swipe(grid, -100);
    await expectMonth(latest);

    let current = latest;
    while (current > earliest) {
      current = previousMonth(current);
      await previous.click();
      await expectMonth(current);
    }
    await swipe(grid, 100);
    await expectMonth(current);
    assert.ok(await previous.isDisabled());

    const before = await calendar.boundingBox();
    const scrolled = page.evaluate(
      () =>
        new Promise((resolve) => {
          document.addEventListener('scrollend', () => resolve(window.scrollY), { once: true });
        }),
    );
    await swipe(grid, 10, -100);
    const after = await calendar.boundingBox();
    assert.ok(after.y < before.y - 20, 'vertical swipe did not scroll');
    await expectMonth(current);
    await scrolled;
    const href = await day.getAttribute('href');
    await day.tap();
    await page.waitForURL((url) => url.hash === href);
    await calendar.waitFor({ state: 'hidden' });
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
  });
}
