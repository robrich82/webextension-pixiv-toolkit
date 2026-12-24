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
const POST = { body: { id: '60000001' } };

const postInfo = (postId = '60000001') =>
  browser.runtime.sendMessage({ to: 'ws', action: 'fanbox:postInfo', args: { postId } });

const clearance = (value: string, topLevelSite?: string) => ({
  name: 'cf_clearance',
  value,
  domain: '.fanbox.cc',
  ...(topLevelSite && { partitionKey: { topLevelSite, hasCrossSiteAncestor: false } })
});

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const forbidden = (headers = {}) => new Response('', { status: 403, headers });
const challenged = () => forbidden({ 'cf-mitigated': 'challenge' });

/** Answer every fetch with `response`, or with POST. */
const stubFetch = (response: () => Promise<Response> = () => Promise.resolve(ok(POST))) => {
  const fetch = vi.fn(response);

  vi.stubGlobal('fetch', fetch);

  return fetch;
};

/** A fetch that waits for `release`, so a spec can look at the rules while it's in flight. */
const pendingFetch = () => {
  let release!: (response: Response) => void;
  const response = new Promise<Response>(resolve => (release = resolve));

  return {
    fetch: vi.fn(() => response),
    release: (body: unknown) => release(body instanceof Response ? body : ok(body))
  };
};

const appendedCookies = () =>
  browser.declarativeNetRequest.sessionRules.flatMap(rule =>
    rule.action.requestHeaders!.filter(header => header.header === 'cookie').map(header => header.value)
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
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // The fake's reset only clears calls, so an override would outlive the spec.
    browser.cookies.getAll.mockReset();
    browser.declarativeNetRequest.updateSessionRules.mockReset();
  });

  test('fetches post.info with credentials and adds no rule without a clearance', async () => {
    const fetch = stubFetch();

    expect(await postInfo()).toEqual(POST);
    expect(fetch).toHaveBeenCalledWith(POST_INFO, expect.objectContaining({ credentials: 'include' }));
    expect(browser.declarativeNetRequest.updateSessionRules).not.toHaveBeenCalledWith(
      expect.objectContaining({ addRules: [expect.anything()] })
    );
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
        condition: {
          urlFilter: '|https://api.fanbox.cc/',
          resourceTypes: ['xmlhttprequest'],
          tabIds: [-1],
          excludedInitiatorDomains: ['fanbox.cc']
        }
      })
    ]);

    release(POST);

    expect(await response).toEqual(POST);
    expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
  });

  test.each([
    ['partitioned to another site', clearance('elsewhere', 'https://example.com')],
    // The browser sends that one itself.
    ['unpartitioned', clearance('first-party')]
  ])('ignores a cf_clearance %s', async (_, cookie) => {
    browser.cookies.items = [cookie];
    stubFetch();

    await postInfo();

    expect(browser.declarativeNetRequest.updateSessionRules).not.toHaveBeenCalledWith(
      expect.objectContaining({ addRules: [expect.anything()] })
    );
  });

  test('still fetches, and says why once, when the browser has no partitionKey to look up (Chrome before 119)', async () => {
    browser.cookies.getAll.mockRejectedValue(new Error('Unexpected property: partitionKey'));
    const fetch = stubFetch();

    expect(await postInfo()).toEqual(POST);
    fetch.mockImplementation(() => Promise.resolve(challenged()));
    expect(await postInfo()).toEqual({
      error:
        'Fanbox api responded with status 403 (Cloudflare challenge, fanbox.cc-partitioned cf_clearance unreadable: Unexpected property: partitionKey)'
    });

    expect(console.warn).toHaveBeenCalledOnce();
    expect(console.warn).toHaveBeenCalledWith("Can't read the fanbox.cc cf_clearance", expect.any(Error));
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

    // It went out with its own clearance, whatever the rule holds by the time it's answered.
    first.release(forbidden());
    expect(await firstResponse).toEqual({ error: 'Fanbox api responded with status 403 (cf_clearance sent)' });

    expect(appendedCookies()).toEqual(['cf_clearance=clear-2']);

    second.release({ body: { id: '2' } });
    await secondResponse;

    expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
  });

  test('leaves an in-flight request’s rule in place for a request without a clearance, and says so', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const first = pendingFetch();
    let appended: unknown[] | undefined;
    const second = vi.fn(() => {
      appended = appendedCookies();
      return Promise.resolve(forbidden());
    });
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(first.fetch).mockImplementationOnce(second));

    const firstResponse = postInfo();
    await vi.waitFor(() => expect(first.fetch).toHaveBeenCalled());
    browser.cookies.items = [];

    expect(await postInfo()).toEqual({
      error:
        'Fanbox api responded with status 403 (no fanbox.cc-partitioned cf_clearance found; another cf_clearance sent)'
    });
    expect(appended).toEqual(['cf_clearance=clear-1']);
    // Finishing didn't count it as the last user of the rule.
    expect(appendedCookies()).toEqual(['cf_clearance=clear-1']);

    first.release(POST);

    expect(await firstResponse).toEqual(POST);
    expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
  });

  test('waits for another request’s rule to apply before saying what went', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const { updateSessionRules } = browser.declarativeNetRequest;
    const update = updateSessionRules.getMockImplementation()!;
    let applyAdd!: () => void;
    updateSessionRules.mockImplementationOnce(
      options => new Promise<void>(resolve => (applyAdd = () => resolve(update(options))))
    );
    const first = pendingFetch();
    // By post, not by call: the second request may fetch first once the add applies.
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => (url.endsWith('=2') ? Promise.resolve(forbidden()) : first.fetch()))
    );

    const firstResponse = postInfo();
    await vi.waitFor(() => expect(applyAdd).toBeDefined());
    browser.cookies.items = [];
    const secondResponse = postInfo('2');
    await vi.waitFor(() => expect(browser.cookies.getAll).toHaveBeenCalledTimes(2));
    // Let the second request get as far as it can while the first's add is pending.
    await new Promise(resolve => setTimeout(resolve));
    applyAdd();

    expect(await secondResponse).toEqual({
      error:
        'Fanbox api responded with status 403 (no fanbox.cc-partitioned cf_clearance found; another cf_clearance sent)'
    });

    first.release(POST);
    await firstResponse;
  });

  test('says its own clearance went when a later request’s rule replaces it before the answer', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const { updateSessionRules } = browser.declarativeNetRequest;
    const update = updateSessionRules.getMockImplementation()!;
    let applyAdd!: () => void;
    updateSessionRules.mockImplementationOnce(
      options => new Promise<void>(resolve => (applyAdd = () => resolve(update(options))))
    );
    const second = pendingFetch();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => (url.endsWith('=2') ? second.fetch() : Promise.resolve(forbidden())))
    );

    const firstResponse = postInfo();
    await vi.waitFor(() => expect(applyAdd).toBeDefined());
    // The cookie rotates while the first request's add is pending, and the second queues its own behind it.
    browser.cookies.items = [clearance('clear-2', 'https://fanbox.cc')];
    const secondResponse = postInfo('2');
    await vi.waitFor(() => expect(browser.cookies.getAll).toHaveBeenCalledTimes(2));
    applyAdd();

    expect(await firstResponse).toEqual({ error: 'Fanbox api responded with status 403 (cf_clearance sent)' });

    second.release(POST);
    expect(await secondResponse).toEqual(POST);
  });

  test('goes without the clearance when the lookup rejects with no error', async () => {
    browser.cookies.getAll.mockRejectedValueOnce(undefined);
    stubFetch(() => Promise.resolve(forbidden()));

    expect(await postInfo()).toEqual({
      error: 'Fanbox api responded with status 403 (fanbox.cc-partitioned cf_clearance unreadable: undefined)'
    });
  });

  describe('a rule a restarted worker left behind', () => {
    // Session rules outlive the worker; the count of requests using one doesn't.
    const leaveRule = async () => {
      browser.cookies.items = [clearance('stale', 'https://fanbox.cc')];
      let rule!: chrome.declarativeNetRequest.Rule;
      stubFetch(() => {
        rule = browser.declarativeNetRequest.sessionRules[0];
        return Promise.resolve(ok(POST));
      });
      await postInfo();
      browser.declarativeNetRequest.sessionRules = [rule];
    };

    test('is replaced by the next clearance', async () => {
      await leaveRule();
      browser.cookies.items = [clearance('fresh', 'https://fanbox.cc')];
      let appended: unknown[] | undefined;
      stubFetch(() => {
        appended = appendedCookies();
        return Promise.resolve(ok(POST));
      });

      expect(await postInfo()).toEqual(POST);
      expect(appended).toEqual(['cf_clearance=fresh']);
      expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
    });

    test('is removed before a request without a clearance', async () => {
      await leaveRule();
      browser.cookies.items = [];
      let appended: unknown[] | undefined;
      stubFetch(() => {
        appended = appendedCookies();
        return Promise.resolve(ok(POST));
      });

      expect(await postInfo()).toEqual(POST);
      expect(appended).toEqual([]);
    });

    test('may still send a stopped worker’s clearance when its rule can’t be removed, and says so', async () => {
      await leaveRule();
      // A fresh worker doesn't know what rule is in place.
      FanboxService.instance = undefined;
      Application.instance!.serviceContainer.clear();
      browser.cookies.items = [];
      browser.declarativeNetRequest.updateSessionRules.mockRejectedValueOnce(new Error('Gone away'));
      stubFetch(() => Promise.resolve(challenged()));

      expect(await postInfo()).toEqual({
        error:
          'Fanbox api responded with status 403 (Cloudflare challenge, no fanbox.cc-partitioned cf_clearance found; another cf_clearance may be sent)'
      });
    });
  });

  test('says which clearance went when the rule can’t be replaced while another request’s is in place', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const first = pendingFetch();
    let appended: unknown[] | undefined;
    const second = vi.fn(() => {
      appended = appendedCookies();
      return Promise.resolve(challenged());
    });
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(first.fetch).mockImplementationOnce(second));

    const firstResponse = postInfo();
    await vi.waitFor(() => expect(first.fetch).toHaveBeenCalled());
    browser.cookies.items = [clearance('clear-2', 'https://fanbox.cc')];
    browser.declarativeNetRequest.updateSessionRules.mockRejectedValueOnce(new Error('Rule quota exceeded'));

    expect(await postInfo()).toEqual({
      error:
        'Fanbox api responded with status 403 (Cloudflare challenge, cf_clearance rule failed; another cf_clearance sent)'
    });
    expect(appended).toEqual(['cf_clearance=clear-1']);

    first.release(POST);
    await firstResponse;
  });

  test('says another request’s clearance went with one whose lookup failed', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const first = pendingFetch();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementationOnce(first.fetch)
        .mockImplementationOnce(() => Promise.resolve(forbidden()))
    );

    const firstResponse = postInfo();
    await vi.waitFor(() => expect(first.fetch).toHaveBeenCalled());
    browser.cookies.getAll.mockRejectedValueOnce(new Error('Gone away'));

    expect(await postInfo()).toEqual({
      error:
        'Fanbox api responded with status 403 (fanbox.cc-partitioned cf_clearance unreadable: Gone away; another cf_clearance sent)'
    });

    first.release(POST);
    await firstResponse;
  });

  test.each([
    ['answers', () => Promise.resolve(ok(POST)), POST],
    [
      'is challenged',
      () => Promise.resolve(challenged()),
      { error: 'Fanbox api responded with status 403 (Cloudflare challenge, cf_clearance rule failed)' }
    ]
  ])(
    'still fetches without the clearance when the rule can’t be added, and says so when the api %s',
    async (_, fetch, result) => {
      // A first request settles the rule, so this one knows none is left.
      stubFetch();
      await postInfo();
      browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
      browser.declarativeNetRequest.updateSessionRules.mockRejectedValueOnce(new Error('Rule quota exceeded'));
      stubFetch(fetch);

      expect(await postInfo()).toEqual(result);
      expect(console.warn).toHaveBeenCalledWith("Can't update the cf_clearance rule", expect.any(Error));
    }
  );

  test('says a rule may be left when the first update a worker makes fails', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    browser.declarativeNetRequest.updateSessionRules.mockRejectedValueOnce(new Error('Rule quota exceeded'));
    stubFetch(() => Promise.resolve(forbidden()));

    expect(await postInfo()).toEqual({
      error: 'Fanbox api responded with status 403 (cf_clearance rule failed; another cf_clearance may be sent)'
    });
  });

  test('keeps a successful response when the rule can’t be removed', async () => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    const { updateSessionRules } = browser.declarativeNetRequest;
    updateSessionRules
      .mockImplementationOnce(updateSessionRules.getMockImplementation()!)
      .mockImplementationOnce(() => Promise.reject(new Error('Gone away')));
    stubFetch();

    expect(await postInfo()).toEqual(POST);
    expect(updateSessionRules).toHaveBeenCalledTimes(2);
  });

  test.each([
    ['the request fails', () => Promise.reject(new TypeError('Failed to fetch')), 'Failed to fetch'],
    [
      'the api answers 403 without a challenge',
      () => Promise.resolve(forbidden()),
      'Fanbox api responded with status 403 (cf_clearance sent)'
    ],
    [
      'Cloudflare still challenges',
      () => Promise.resolve(challenged()),
      'Fanbox api responded with status 403 (Cloudflare challenge, cf_clearance sent)'
    ]
  ])('reports the error and removes the rule when %s', async (_, fetch, error) => {
    browser.cookies.items = [clearance('clear-1', 'https://fanbox.cc')];
    stubFetch(fetch);

    expect(await postInfo()).toEqual({ error });
    expect(browser.declarativeNetRequest.sessionRules).toEqual([]);
  });

  test.each([
    [
      'Cloudflare challenges',
      challenged,
      'Fanbox api responded with status 403 (Cloudflare challenge, no fanbox.cc-partitioned cf_clearance found)'
    ],
    ['the api refuses', forbidden, 'Fanbox api responded with status 403 (no fanbox.cc-partitioned cf_clearance found)']
  ])('says no clearance was found when %s a request without one', async (_, response, error) => {
    stubFetch(() => Promise.resolve(response()));

    expect(await postInfo()).toEqual({ error });
  });
});
