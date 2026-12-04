const { test: base, expect } = require('./fixtures');

// Cloudflare's cf_clearance is partitioned to fanbox.cc, so the background's post.info request has to add it (#544).

const POST_INFO = 'https://api.fanbox.cc/post.info?postId=60000001';

const test = base.extend({
  fakeSite: async ({}, use) => {
    const { startFakePixiv } = await import('../e2e-firefox/fakePixiv.mjs');
    const site = await startFakePixiv({ fanbox: { '/post.info?postId=60000001': 'fanbox/post-article.json' } });

    await use(site);
    await site.close();
  }
});

test('post.info carries the cf_clearance partitioned to fanbox.cc', async ({ context, serviceWorker, fakeSite }) => {
  await serviceWorker.evaluate(async () => {
    const cookie = { url: 'https://api.fanbox.cc/', domain: '.fanbox.cc', secure: true, sameSite: 'no_restriction' };

    await chrome.cookies.set({ ...cookie, name: 'FANBOXSESSID', value: 'session' });
    await chrome.cookies.set({
      ...cookie,
      name: 'cf_clearance',
      value: 'clearance',
      partitionKey: { topLevelSite: 'https://fanbox.cc' }
    });
  });

  // The service worker can't message itself, so ask from an extension page as the content script would.
  const page = await context.newPage();
  await page.goto(new URL('/manifest.json', serviceWorker.url()).href);
  const response = await page.evaluate(() =>
    chrome.runtime.sendMessage({ to: 'ws', action: 'fanbox:postInfo', args: { postId: '60000001' } })
  );

  expect(response.body?.post?.id, JSON.stringify(response)).toBe('60000001');
  expect(fakeSite.cookies.get(POST_INFO)?.split('; ').sort()).toEqual([
    'FANBOXSESSID=session',
    'cf_clearance=clearance'
  ]);
  expect(await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getSessionRules())).toEqual([]);
});
