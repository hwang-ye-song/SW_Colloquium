'use strict';
// 공개 웹앱에서 가상 일기 앱으로 "AI 단서 선택 → 수정 프롬프트 복사 → 수정 후 재점검 → 비교"를 실행하고 화면을 찍습니다.
// 사용: node docs/pdf/capture-ai-loop.cjs docs/pdf/shots  (실제 AI 호출 2회)
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || '.';
const URL = process.env.APP_URL || 'https://chulsi-jeongeom.vercel.app/';
(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new globalThis.URL(URL).origin });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(URL);
  await page.click('[data-start-example]');
  await page.click('#ai-check');
  await page.waitForSelector('#ai-section:not([hidden])', { timeout: 240000 });
  const first = await page.evaluate(() => [...document.querySelectorAll('.ai-finding')].map(c => c.querySelector('.location').textContent + ' ' + c.querySelector('h4').textContent));
  console.log('1차:', await page.textContent('#ai-summary'));
  first.forEach(x => console.log('  ', x));
  const cards = page.locator('.ai-finding');
  const count = await cards.count();
  let pickedAny = false;
  for (let i = 0; i < count; i++) {
    const text = await cards.nth(i).textContent();
    if (text.includes('외부 전송')) { await cards.nth(i).locator('input').check(); pickedAny = true; }
  }
  if (!pickedAny) throw new Error('외부 전송 단서가 없어 고를 수 없습니다');
  await page.click('#ai-copy');
  console.log('--- 복사한 프롬프트 ---\n' + await page.evaluate(() => navigator.clipboard.readText()) + '\n---');
  await page.locator('#ai-section').screenshot({ path: path.join(out, 'ai-pick.png') });
  await page.click('#example-after');
  await page.click('#ai-check');
  await page.waitForSelector('#ai-compare:not([hidden])', { timeout: 240000 });
  console.log('2차:', await page.textContent('#ai-summary'));
  console.log('비교:', (await page.textContent('#ai-compare')).replace(/\s+/g, ' '));
  await page.locator('#ai-section').screenshot({ path: path.join(out, 'ai-compare.png') });
  console.log('오류:', errors);
  await browser.close();
})();
