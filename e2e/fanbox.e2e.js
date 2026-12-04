const { test: base, expect } = require('./fixtures');

// Cloudflare's cf_clearance is partitioned to fanbox.cc, so the background's post.info request has to add it (#544).

const POST_INFO = 'https://api.fanbox.cc/post.info?postId=60000001';
// What Cloudflare answers a request it challenges.
const CHALLENGE = { status: 403, contentType: 'text/html', body: '', headers: { 'cf-mitigated': 'challenge' } };

const test = base.extend({
  fakeSite: async ({}, use) => {
    const { startFakePixiv, FANBOX_COOKIES } = await import('../e2e-firefox/fakePixiv.mjs');
    const site = await startFakePixiv({
      fanbox: {
        '/post.info?postId=60000001': 'fanbox/post-article.json',
        '/post.info?postId=60000002': CHALLENGE
      },
      fanboxCookies: FANBOX_COOKIES
    });

    await use(site);
    await site.close();
  }
});

test('post.info carries the cf_clearance a fanbox.cc page set Partitioned', async ({
  context,
  serviceWorker,
  fakeSite
}) => {
  // The page's own response sets the cookies, the way Cloudflare's does after a challenge.
  const fanbox = await context.newPage();
  await fanbox.goto('https://www.fanbox.cc/');

  // Partitioned, or the browser would send it and the test would pass without the fix.
  const clearances = partitionKey =>
    serviceWorker.evaluate(
      partitionKey => chrome.cookies.getAll({ url: 'https://api.fanbox.cc', name: 'cf_clearance', partitionKey }),
      partitionKey
    );
  expect(await clearances(undefined)).toEqual([]);
  expect(await clearances({})).toEqual([
    expect.objectContaining({ partitionKey: expect.objectContaining({ topLevelSite: 'https://fanbox.cc' }) })
  ]);

  // The service worker can't message itself, so ask from an extension page as the content script would.
  const page = await context.newPage();
  await page.goto(new URL('/manifest.json', serviceWorker.url()).href);
  const postInfo = postId =>
    page.evaluate(
      postId => chrome.runtime.sendMessage({ to: 'ws', action: 'fanbox:postInfo', args: { postId } }),
      postId
    );
  const response = await postInfo('60000001');

  expect(response.body?.post?.id, JSON.stringify(response)).toBe('60000001');
  expect(fakeSite.cookies.get(POST_INFO)?.split('; ').sort()).toEqual([
    'FANBOXSESSID=session',
    'cf_clearance=clearance'
  ]);
  // The background can read Cloudflare's marker.
  expect(await postInfo('60000002')).toEqual({
    error: 'Fanbox api responded with status 403 (Cloudflare challenge, cf_clearance sent)'
  });
  expect(await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getSessionRules())).toEqual([]);
});
