import browser from '@/modules/Extension/browser';
import AbstractService from './AbstractService';

const API_ORIGIN = 'https://api.fanbox.cc';

/**
 * Cloudflare sets `cf_clearance` `Partitioned`, keyed to the site the challenge
 * was solved on, so a background request (the extension's own partition) doesn't
 * carry it (#544).
 */
const CLEARANCE_COOKIE = 'cf_clearance';
const CLEARANCE_SITE = 'https://fanbox.cc';

/**
 * The session rule that appends the clearance to the background's api requests.
 * Session rules outlive a service-worker restart, so it is always replaced, never added.
 */
const CLEARANCE_RULE_ID = 544;

/**
 * @class Fanbox service
 *
 * Fanbox serves its posts on `www.fanbox.cc` / `<creator>.fanbox.cc` but exposes
 * its data through `api.fanbox.cc`. A credentialed request from the content
 * script to that api is cross-origin, so it depends on the response carrying the
 * right `Access-Control-Allow-Origin` / `Access-Control-Allow-Credentials`
 * headers. Under manifest v2 those headers were rewritten by the (now removed)
 * blocking webRequest handler; manifest v3 can't rewrite them for a credentialed
 * request, which broke Fanbox (see issues #268 and #334).
 *
 * Fetching from the background service worker sidesteps the problem entirely:
 * requests made here run with the extension's host permissions and aren't
 * subject to page CORS, while `credentials: 'include'` still carries the Fanbox
 * session cookie so supporter-only posts resolve.
 */
class FanboxService extends AbstractService {
  /**
   * @type {FanboxService}
   */
  static instance;

  /**
   * Requests in flight with the clearance rule in place; the last one out removes it.
   * @type {number}
   */
  clearanceUsers = 0;

  /**
   * @returns {FanboxService}
   */
  static getService() {
    if (!FanboxService.instance) {
      FanboxService.instance = new FanboxService();
    }

    return FanboxService.instance;
  }

  /**
   * The `cf_clearance` Cloudflare gave the browser on fanbox.cc, if any.
   * @returns {Promise<string|undefined>}
   */
  async partitionedClearance() {
    try {
      let cookies = await browser.cookies.getAll({ url: API_ORIGIN, name: CLEARANCE_COOKIE, partitionKey: {} });

      return cookies.find(cookie => cookie.partitionKey?.topLevelSite === CLEARANCE_SITE)?.value;
    } catch (error) {
      // Chrome before 119 has no `partitionKey`, and without CHIPS the browser sends the cookie itself.
      return undefined;
    }
  }

  /**
   * Run `request` with the fanbox.cc `cf_clearance` appended to the background's
   * api requests, so a user Cloudflare challenges isn't answered with 403.
   * @template T
   * @param {() => Promise<T>} request
   * @returns {Promise<T>}
   */
  async withClearance(request) {
    let clearance = await this.partitionedClearance();

    if (!clearance) {
      return request();
    }

    this.clearanceUsers++;

    try {
      await browser.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [CLEARANCE_RULE_ID],
        addRules: [
          {
            id: CLEARANCE_RULE_ID,
            action: {
              type: 'modifyHeaders',
              requestHeaders: [{ header: 'cookie', operation: 'append', value: `${CLEARANCE_COOKIE}=${clearance}` }]
            },
            condition: {
              urlFilter: `|${API_ORIGIN}/`,
              resourceTypes: ['xmlhttprequest'],
              // -1: requests made outside a tab, which keeps the page's own api calls untouched.
              tabIds: [-1]
            }
          }
        ]
      });

      return await request();
    } finally {
      if (--this.clearanceUsers === 0) {
        await browser.declarativeNetRequest.updateSessionRules({ removeRuleIds: [CLEARANCE_RULE_ID] });
      }
    }
  }

  /**
   * Fetch a post's context data from the Fanbox api.
   * @param {{ postId: string }} param0
   * @returns {Promise<object>} The parsed api response, or an `{ error }` object
   */
  async postInfo({ postId }) {
    try {
      let response = await this.withClearance(() =>
        fetch(`${API_ORIGIN}/post.info?postId=${postId}`, {
          method: 'GET',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json'
          }
        })
      );

      if (!response.ok) {
        return { error: `Fanbox api responded with status ${response.status}` };
      }

      return await response.json();
    } catch (error) {
      return { error: error.message || String(error) };
    }
  }
}

export default FanboxService;
