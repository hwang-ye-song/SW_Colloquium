// AI 심층 점검 화면 캡처: 공개 사이트에서 가입 예시 폴더를 점검한 뒤 AI 점검을 실행합니다.
// 사용: node docs/pdf/capture-ai.cjs docs/pdf/shots  (실제 AI 호출 1회)
const path = require('path');
const { chromium } = require('playwright');
const out = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1320, height: 900 }, deviceScaleFactor: 2 });
  page.on('dialog', dialog => dialog.accept());
  await page.goto(process.env.SITE || 'https://chulsi-jeongeom.vercel.app/', { waitUntil: 'networkidle' });
  await page.setInputFiles('#folder-input', path.join(__dirname, '../examples/signup-alias'));
  await page.waitForFunction(() => !document.getElementById('scan').disabled);
  await page.click('#scan');
  await page.waitForSelector('#report:not([hidden])');
  const rule = await page.textContent('#result-summary');
  await page.click('#ai-check');
  await page.waitForSelector('#ai-section:not([hidden])', { timeout: 90000 });
  const ai = await page.textContent('#ai-summary');
  await page.evaluate(() => { [...document.querySelectorAll('#ai-findings .finding')].slice(4).forEach(card => card.remove()); document.querySelector('#ai-section .preview-note').remove(); });
  await page.locator('#ai-section').screenshot({ path: `${out}/ai.png` });
  console.log(JSON.stringify({ rule, ai, files: await page.locator('#file-list').innerText() }));
  await browser.close();
})();
