const { chromium } = require('playwright');
const out = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1320, height: 900 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto('http://127.0.0.1:8765/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // 1. hero
  const introBox = await page.locator('.intro').boundingBox();
  await page.screenshot({ path: `${out}/hero.png`, clip: { x: 0, y: 0, width: 1320, height: Math.ceil(introBox.y + introBox.height) } });
  // 2. four demo steps
  const steps = ['input', 'findings', 'fix', 'compare'];
  for (const [i, s] of steps.entries()) {
    await page.click(`[data-demo-step="${s}"]`);
    if (s === 'fix') await page.evaluate(() => { document.getElementById('demo-copy-status').textContent = ''; });
    await page.locator('.example-preview').screenshot({ path: `${out}/step${i + 1}.png` });
  }
  // 3. before results
  await page.click('[data-start-example]');
  await page.waitForSelector('#report:not([hidden])');
  const clipTo = async (file, bottomSel) => {
    await page.locator('#results').scrollIntoViewIfNeeded();
    const top = await page.locator('#results').boundingBox();
    const bot = await page.locator(bottomSel).boundingBox();
    await page.setViewportSize({ width: 1320, height: Math.ceil(bot.y + bot.height - top.y + 40) });
    await page.evaluate(y => window.scrollTo(0, y), await page.evaluate(() => document.getElementById('results').getBoundingClientRect().top + scrollY));
    const t = await page.locator('#results').boundingBox();
    const b = await page.locator(bottomSel).boundingBox();
    await page.screenshot({ path: `${out}/${file}`, clip: { x: t.x, y: t.y, width: t.width, height: b.y + b.height - t.y + 24 } });
    await page.setViewportSize({ width: 1320, height: 900 });
  };
  await clipTo('before.png', '.flow-section');
  const beforeText = await page.locator('#result-summary').textContent();
  // 4. after results compared to before baseline
  await page.click('#example-after');
  await page.waitForTimeout(200);
  await clipTo('after.png', '#comparison');
  const afterText = await page.locator('#result-summary').textContent();
  const delta = await page.locator('#comparison').innerText();
  console.log(JSON.stringify({ beforeText, afterText, delta, errors }, null, 1));
  // mobile + desktop docs screenshots
  await page.goto('http://127.0.0.1:8765/', { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${out}/desktop.png` });
  await browser.close();
})();
