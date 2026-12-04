import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { FANBOX_COOKIES } from './fakePixiv.mjs';
import { closeAll, launch } from './firefox.mjs';

// Cloudflare's cf_clearance is partitioned to fanbox.cc, so the background's post.info request has to add it (#544).

const POST_INFO = 'https://api.fanbox.cc/post.info?postId=60000001';
// What Cloudflare answers a request it challenges.
const CHALLENGE = { status: 403, contentType: 'text/html', body: '', headers: { 'cf-mitigated': 'challenge' } };

let firefox;

afterEach(async () => {
  try {
    await firefox?.close();
  } finally {
    firefox = undefined;
    await closeAll();
  }
});

test('post.info carries the cf_clearance a fanbox.cc page set Partitioned', { timeout: 90000 }, async () => {
  firefox = await launch({
    fanbox: {
      '/post.info?postId=60000001': 'fanbox/post-article.json',
      '/post.info?postId=60000002': CHALLENGE
    },
    fanboxCookies: FANBOX_COOKIES
  });
  // The page's own response sets the cookies, the way Cloudflare's does after a challenge.
  await firefox.bidi.openTab('https://www.fanbox.cc/');

  // Partitioned, or the browser would send it and the test would pass without the fix.
  const unpartitioned = await firefox.inExtension(
    async () => (await browser.cookies.getAll({ url: 'https://api.fanbox.cc', name: 'cf_clearance' })).length
  );
  const partitions = await firefox.inExtension(async () =>
    (await browser.cookies.getAll({ url: 'https://api.fanbox.cc', name: 'cf_clearance', partitionKey: {} })).map(
      cookie => cookie.partitionKey?.topLevelSite ?? null
    )
  );
  assert.equal(unpartitioned, 0);
  assert.deepEqual(partitions, ['https://fanbox.cc']);

  // As JSON: BiDi stops serializing a value a few levels down.
  const postInfo = async postId =>
    JSON.parse(
      await firefox.inExtension(
        async postId =>
          JSON.stringify(await browser.runtime.sendMessage({ to: 'ws', action: 'fanbox:postInfo', args: { postId } })),
        postId
      )
    );
  const response = await postInfo('60000001');

  assert.equal(response.body?.post?.id, '60000001', JSON.stringify(response));
  assert.deepEqual(firefox.pixiv.cookies.get(POST_INFO)?.split('; ').sort(), [
    'FANBOXSESSID=session',
    'cf_clearance=clearance'
  ]);
  // The background can read Cloudflare's marker.
  assert.deepEqual(await postInfo('60000002'), {
    error: 'Fanbox api responded with status 403 (Cloudflare challenge, cf_clearance sent)'
  });
  assert.deepEqual(await firefox.inExtension(() => browser.declarativeNetRequest.getSessionRules()), []);
});
