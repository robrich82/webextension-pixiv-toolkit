import browser from '@/modules/Extension/browser';
import AbstractService from './AbstractService';

const API_ORIGIN = 'https://api.fanbox.cc';

/** Cloudflare's clearance, which it sets `Partitioned` to the site the challenge was solved on (#544). */
const CLEARANCE_COOKIE = 'cf_clearance';
const CLEARANCE_SITE = 'https://fanbox.cc';

/** The session rule that adds the clearance. Session rules outlive a worker restart, so it's replaced, never just added. */
const CLEARANCE_RULE_ID = 544;

/**
 * Append `cf_clearance=<value>` to the background's own requests to the api.
 * @param {string} value
 */
const clearanceRule = value => ({
  id: CLEARANCE_RULE_ID,
  action: {
    type: 'modifyHeaders',
    requestHeaders: [{ header: 'cookie', operation: 'append', value: `${CLEARANCE_COOKIE}=${value}` }]
  },
  condition: {
    urlFilter: `|${API_ORIGIN}/`,
    resourceTypes: ['xmlhttprequest'],
    // Requests outside a tab, except fanbox.cc's own worker's, which carry the cookie already.
    tabIds: [-1],
    excludedInitiatorDomains: ['fanbox.cc']
  }
});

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
 * session cookie so supporter-only posts resolve. It doesn't carry Cloudflare's
 * partitioned `cf_clearance`, which `withClearance()` adds (#544).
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
      // Chrome before 119 can't read partitioned cookies: the request goes without one, as it did before #544.
      console.warn(`Can't read the fanbox.cc ${CLEARANCE_COOKIE}`, error);

      return undefined;
    }
  }

  /**
   * Put the clearance rule in place for `clearance`, or remove it. A failure only
   * costs the request its clearance, so it's logged, not thrown.
   * @param {string} [clearance]
   * @returns {Promise<boolean>} Whether the rule is in place
   */
  async setClearanceRule(clearance) {
    try {
      await browser.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [CLEARANCE_RULE_ID],
        addRules: clearance ? [clearanceRule(clearance)] : []
      });

      return Boolean(clearance);
    } catch (error) {
      console.warn(`Can't update the ${CLEARANCE_COOKIE} rule`, error);

      return false;
    }
  }

  /**
   * Run `request` with `clearance` appended to the background's api requests, so
   * a user Cloudflare challenges isn't answered with 403.
   * @param {string} [clearance]
   * @param {() => Promise<Response>} request
   * @returns {Promise<{ response: Response, sent: boolean }>} `sent`: whether the rule was in place
   */
  async withClearance(clearance, request) {
    if (!clearance) {
      // A worker that stopped mid-request can leave the rule, with a clearance that has since gone.
      if (this.clearanceUsers === 0) {
        await this.setClearanceRule(undefined);
      }

      return { response: await request(), sent: false };
    }

    this.clearanceUsers++;

    try {
      let sent = await this.setClearanceRule(clearance);

      return { response: await request(), sent };
    } finally {
      if (--this.clearanceUsers === 0) {
        await this.setClearanceRule(undefined);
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
      let clearance = await this.partitionedClearance();
      let { response, sent } = await this.withClearance(clearance, () =>
        fetch(`${API_ORIGIN}/post.info?postId=${postId}`, {
          method: 'GET',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json'
          }
        })
      );

      if (!response.ok) {
        // Cloudflare marks a challenge; say whether the clearance went along, for #544 reports.
        let challenge = response.headers.get('cf-mitigated');
        let detail = challenge
          ? ` (Cloudflare ${challenge}, ${sent ? `${CLEARANCE_COOKIE} sent` : `no fanbox.cc ${CLEARANCE_COOKIE} sent`})`
          : '';

        return { error: `Fanbox api responded with status ${response.status}${detail}` };
      }

      return await response.json();
    } catch (error) {
      return { error: error.message || String(error) };
    }
  }
}

export default FanboxService;
