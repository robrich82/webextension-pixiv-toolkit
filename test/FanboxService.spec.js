/**
 * The background Fanbox service, driven the way the content script's parser
 * drives it: `runtime.sendMessage` into `Application.onMessage`. `fetch` is
 * stubbed; e2e/fanbox.e2e.js and e2e-firefox/fanbox.test.mjs check the cookie
 * a real browser sends.
 */
import browser from './doubles/browser';
import Application from '@/background/Application';
import FanboxService from '@/background/services/FanboxService';
import SettingService from '@/background/services/SettingService';

const POST_INFO = 'https://api.fanbox.cc/post.info?postId=60000001';

const postInfo = () =>
  browser.runtime.sendMessage({ to: 'ws', action: 'fanbox:postInfo', args: { postId: '60000001' } });

const clearance = (value, topLevelSite) => ({
  name: 'cf_clearance',
  value,
  domain: '.fanbox.cc',
  ...(topLevelSite && { partitionKey: { topLevelSite, hasCrossSiteAncestor: false } })
});

const ok = body => new Response(JSON.stringify(body), { status: 200 });

/** A fetch that waits for `release`, so a spec can look at the rules while it's in flight. */
const pendingFetch = () => {
  let release;
  const response = new Promise(resolve => (release = resolve));

  return { fetch: vi.fn(() => response), release: body => release(ok(body)) };
};

const appendedCookies = () =>
  browser.declarativeNetRequest.sessionRules.flatMap(rule =>
    rule.action.requestHeaders.filter(header => header.header === 'cookie').map(header => header.value)
  );

describe('FanboxService', () => {
  beforeEach(() => {
    Application.instance = undefined;
    FanboxService.instance = undefined;
    SettingService.instance = undefined;

    const app = Application.createApp();
    browser.runtime.onMessage.addListener((message, sender, sendResponse) =>
      app.onMessage(message, sender, sendResponse)
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('fetches post.info with the session cookie and adds no rule without a clearance', async () => {
    const fetch = vi.fn(() => Promise.resolve(ok({ body: { id: '60000001' } })));
    vi.stubGlobal('fetch', fetch);

    expect(await postInfo()).toEqual({ body: { id: '60000001' } });
    expect(fetch).toHaveBeenCalledWith(POST_INFO, expect.objectContaining({ credentials: 'include' }));
    expect(browser.declarativeNetRequest.updateSessionRules).not.toHaveBeenCalled();
  });

  test('appends the fanbox.cc-partitioned cf_clearance to background requests while post.info is in flight', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const { fetch, release } = pendingFetch();
    vi.stubGlobal('fetch', fetch);

    const response = postInfo();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());

    expect(browser.declarativeNetRequest.sessionRules).toEqual([
      expect.objectContaining({
        action: {
          type: 'modifyHeaders',
          requestHeaders: [{ header: 'cookie', operation: 'append', value: 'cf_clearance=clear-1' }]
        },
        condition: expect.objectContaining({ urlFilter: '|https://api.fanbox.cc/', tabIds: [-1] })
      })
    ]);

    release({ body: { id: '60000001' } });

    expect(await response).toEqual({ body: { id: '60000001' } });
    expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
  });

  test.each([
    ['partitioned to another site', clearance('elsewhere', 'https://example.com')],
    // The browser sends that one itself.
    ['unpartitioned', clearance('first-party')]
  ])('ignores a cf_clearance %s', async (_, cookie) => {
    browser.cookies.items = [cookie];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(ok({ body: {} })))
    );

    await postInfo();

    expect(browser.declarativeNetRequest.updateSessionRules).not.toHaveBeenCalled();
  });

  test('still fetches when the browser has no partitionKey to look up (Chrome before 119)', async () => {
    browser.cookies.getAll.mockImplementationOnce(() => Promise.reject(new Error('Unexpected property: partitionKey')));
    const fetch = vi.fn(() => Promise.resolve(ok({ body: { id: '60000001' } })));
    vi.stubGlobal('fetch', fetch);

    expect(await postInfo()).toEqual({ body: { id: '60000001' } });
    expect(browser.declarativeNetRequest.updateSessionRules).not.toHaveBeenCalled();
  });

  test('keeps the rule until the last of overlapping requests finishes, with the newest clearance', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const first = pendingFetch();
    const second = pendingFetch();
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(first.fetch).mockImplementationOnce(second.fetch));

    const firstResponse = postInfo();
    await vi.waitFor(() => expect(first.fetch).toHaveBeenCalled());
    browser.cookies.items = [clearance('clear-2', 'https://fanbox.cc')];
    const secondResponse = postInfo();
    await vi.waitFor(() => expect(second.fetch).toHaveBeenCalled());

    expect(appendedCookies()).toEqual(['cf_clearance=clear-2']);

    first.release({ body: { id: '1' } });
    await firstResponse;

    expect(appendedCookies()).toEqual(['cf_clearance=clear-2']);

    second.release({ body: { id: '2' } });
    await secondResponse;

    expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
  });

  test('replaces a rule a restarted service worker left behind', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const { fetch, release } = pendingFetch();
    vi.stubGlobal('fetch', fetch);
    const response = postInfo();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    const [rule] = browser.declarativeNetRequest.sessionRules;
    release({ body: {} });
    await response;

    // Session rules outlive the worker; the count of requests using one doesn't.
    browser.declarativeNetRequest.sessionRules = [rule];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(ok({ body: { id: '60000001' } })))
    );

    expect(await postInfo()).toEqual({ body: { id: '60000001' } });
    expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
  });

  test.each([
    ['the request fails', () => Promise.reject(new TypeError('Failed to fetch')), { error: 'Failed to fetch' }],
    [
      'Cloudflare still answers 403',
      () => Promise.resolve(new Response('', { status: 403 })),
      { error: 'Fanbox api responded with status 403' }
    ]
  ])('reports the error and removes the rule when %s', async (_, fetch, error) => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    vi.stubGlobal('fetch', vi.fn(fetch));

    expect(await postInfo()).toEqual(error);
    expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
  });
});
