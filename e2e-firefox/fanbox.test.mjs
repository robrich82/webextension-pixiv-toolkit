import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { closeAll, launch } from './firefox.mjs';

// Cloudflare's cf_clearance is partitioned to fanbox.cc, so the background's post.info request has to add it (#544).

const POST_INFO = 'https://api.fanbox.cc/post.info?postId=60000001';

let firefox;

afterEach(async () => {
  try {
    await firefox?.close();
  } finally {
    firefox = undefined;
    await closeAll();
  }
});

test('post.info carries the cf_clearance partitioned to fanbox.cc', { timeout: 90000 }, async () => {
  firefox = await launch({ fanbox: { '/post.info?postId=60000001': 'fanbox/post-article.json' } });

  const json = await firefox.inExtension(async () => {
    const cookie = { url: 'https://api.fanbox.cc/', domain: '.fanbox.cc', secure: true, sameSite: 'no_restriction' };

    await browser.cookies.set({ ...cookie, name: 'FANBOXSESSID', value: 'session' });
    await browser.cookies.set({
      ...cookie,
      name: 'cf_clearance',
      value: 'clearance',
      partitionKey: { topLevelSite: 'https://fanbox.cc' }
    });

    // As JSON: BiDi stops serializing a value a few levels down.
    return JSON.stringify(
      await browser.runtime.sendMessage({ to: 'ws', action: 'fanbox:postInfo', args: { postId: '60000001' } })
    );
  });

  assert.equal(JSON.parse(json).body?.post?.id, '60000001', json);
  assert.deepEqual(firefox.pixiv.cookies.get(POST_INFO)?.split('; ').sort(), [
    'FANBOXSESSID=session',
    'cf_clearance=clearance'
  ]);
  assert.deepEqual(await firefox.inExtension(() => browser.declarativeNetRequest.getSessionRules()), []);
});
