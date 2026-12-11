// docs/pdf/source.html → artifacts/출시전검_학술제_결과물.pdf (Noto Sans KR 또는 맑은 고딕 필요)
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + path.join(__dirname, 'source.html'), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: path.join(__dirname, '../../artifacts/출시전검_학술제_결과물.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
  await browser.close();
})();
