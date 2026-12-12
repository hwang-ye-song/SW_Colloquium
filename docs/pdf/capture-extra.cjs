// 추가 점검(유료 기능 · 데모 무료) 화면 캡처. AI 호출 없음.
// 사용: dist 폴더를 http://localhost:8765 로 띄운 뒤 node docs/pdf/capture-extra.cjs
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(process.env.URL || 'http://localhost:8765/');
  await page.click('[data-start-example]');
  await page.click('#extra-shop');
  const section = page.locator('#extra-section');
  await section.screenshot({ path: path.join(__dirname, 'shots/extra-before.jpg'), type: 'jpeg', quality: 85 });
  await section.screenshot({ path: path.join(__dirname, '../screenshots/extra-checks.png') });
  await page.click('#shop-after');
  await section.screenshot({ path: path.join(__dirname, 'shots/extra-after.jpg'), type: 'jpeg', quality: 85 });
  await browser.close();
})();
