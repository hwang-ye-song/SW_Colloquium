const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectSite, parseTarget, isPrivateAddress, sameSite } = require('./dist/api/fetch-site.js');
const { analyzeExtra } = require('./dist/extra.js');

// 가짜 인터넷: 주소별 응답과 DNS를 정해 둡니다.
function fakeNet(pages, dnsMap = {}) {
  const requested = [];
  return {
    requested,
    lookup: async host => [{ address: dnsMap[host] || '93.184.216.34', family: 4 }],
    fetch: async (url, options) => {
      requested.push({ url, method: options.method || 'GET' });
      const page = pages[url];
      if (!page) return new Response('not found', { status: 404 });
      if (page.redirect) return new Response(null, { status: 302, headers: { location: page.redirect } });
      return new Response(page.body, { status: 200, headers: { 'content-type': page.type || 'application/javascript' } });
    },
  };
}

test('address checks block private networks, odd ports and IP literals', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.0.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  assert.equal(isPrivateAddress('93.184.216.34'), false);
  assert.throws(() => parseTarget('http://127.0.0.1/'), /도메인/);
  assert.throws(() => parseTarget('https://example.com:8443/'), /포트/);
  assert.throws(() => parseTarget('https://user:pw@example.com/'), /계정/);
  assert.equal(parseTarget('example.com').href, 'https://example.com/');
  const net = fakeNet({}, { 'evil.example': '10.0.0.5' });
  await assert.rejects(collectSite('https://evil.example/', net), /공개 인터넷/);
  assert.equal(net.requested.length, 0, 'no request is sent to a private address');
});

test('a redirect to a private address is refused', async () => {
  const net = fakeNet({ 'https://shop.example/': { redirect: 'https://inside.example/' } }, { 'inside.example': '192.168.1.10' });
  await assert.rejects(collectSite('https://shop.example/', net), /공개 인터넷/);
});

test('collects the page and same-site scripts with plain GET, skips other sites, follows one chunk level', async () => {
  const html = [
    '<html><head>',
    '<script type="module" src="/assets/index-a1.js"></script>',
    '<link rel="modulepreload" href="https://cdn.shop.example/assets/vendor-b2.js">',
    '<script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>',
    '<script>window.__CONFIG__ = { apiBase: "/api" };</script>',
    '</head><body><form><input name="email"></form></body></html>',
  ].join('\n');
  const net = fakeNet({
    'https://shop.example/': { body: html, type: 'text/html' },
    'https://shop.example/assets/index-a1.js': { body: 'import("./admin-c3.js");const k=import.meta;' },
    'https://cdn.shop.example/assets/vendor-b2.js': { body: 'export const x = 1;' },
    'https://shop.example/assets/admin-c3.js': { body: 'const supabase = createClient(u, "sb_secret_N0tAR3alK3yJustF0rT3sts");' },
  });
  const result = await collectSite('shop.example', net);
  assert.deepEqual(result.files.map(file => file.path), [
    'shop.example/index.html', 'shop.example/assets/index-a1.js', 'cdn.shop.example/assets/vendor-b2.js', 'shop.example/assets/admin-c3.js',
  ]);
  assert.equal(result.skipped.otherSite, 1);
  assert.ok(net.requested.every(item => item.method === 'GET'));
  assert.ok(!net.requested.some(item => item.url.includes('googletagmanager')));
  const report = analyzeExtra(result.files, { site: true });
  assert.equal(report.counts.secretBrowser, 1, 'site files count as browser-delivered');
  assert.equal(report.counts.open, null, 'open-access check is not judged without server code');
});

test('same-site rule accepts www and subdomains only', () => {
  assert.equal(sameSite('cdn.shop.example', 'www.shop.example'), true);
  assert.equal(sameSite('shop.example', 'www.shop.example'), true);
  assert.equal(sameSite('other.example', 'shop.example'), false);
  assert.equal(sameSite('evilshop.example', 'shop.example'), false);
});

test('duplicate script links are fetched once and HTML fallback responses are skipped', async () => {
  const net = fakeNet({
    'https://shop.example/': { type: 'text/html', body: '<script src="/app.js"></script><script src="/app.js#again"></script><script src="/missing.js"></script>' },
    'https://shop.example/app.js': { body: 'const ready = true;' },
    'https://shop.example/missing.js': { type: 'text/html', body: '<h1>Not found</h1>' },
  });
  const result = await collectSite('shop.example', net);
  assert.deepEqual(net.requested.map(request => request.url), [
    'https://shop.example/', 'https://shop.example/app.js', 'https://shop.example/missing.js',
  ]);
  assert.deepEqual(result.files.map(file => file.path), ['shop.example/index.html', 'shop.example/app.js']);
  assert.equal(result.skipped.failed, 1);
});
