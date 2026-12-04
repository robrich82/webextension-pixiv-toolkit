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
   * Requests in flight that asked for the clearance rule; the last one out removes it.
   * @type {number}
   */
  clearanceUsers = 0;

  /** Whether a failed clearance lookup was logged: it fails the same way every time. */
  lookupFailureLogged = false;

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
   * @throws When the browser can't look up partitioned cookies
   */
  async partitionedClearance() {
    let cookies = await browser.cookies.getAll({ url: API_ORIGIN, name: CLEARANCE_COOKIE, partitionKey: {} });

    return cookies.find(cookie => cookie.partitionKey?.topLevelSite === CLEARANCE_SITE)?.value;
  }

  /**
   * Replace the clearance rule with one for `clearance`, or remove it. The update
   * is atomic, so a failure leaves the previous rule, if any, in place; it's
   * logged, not thrown.
   * @param {string} [clearance]
   * @returns {Promise<boolean>} Whether the update was applied
   */
  async setClearanceRule(clearance) {
    try {
      await browser.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [CLEARANCE_RULE_ID],
        addRules: clearance ? [clearanceRule(clearance)] : []
      });

      return true;
    } catch (error) {
      console.warn(`Can't update the ${CLEARANCE_COOKIE} rule`, error);

      return false;
    }
  }

  /**
   * Run `request` with the fanbox.cc clearance appended to the background's api
   * requests, so a user Cloudflare challenges isn't answered with 403.
   * @param {() => Promise<Response>} request
   * @returns {Promise<{ response: Response, clearance: string }>} `clearance`: what became of it, for an error message
   */
  async withClearance(request) {
    let clearance;
    let unreadable = false;

    try {
      clearance = await this.partitionedClearance();
    } catch (error) {
      // Chrome before 119, Firefox with first-party isolation, or any other lookup failure: go without, as before #544.
      unreadable = true;

      if (!this.lookupFailureLogged) {
        this.lookupFailureLogged = true;
        console.warn(`Can't read the fanbox.cc ${CLEARANCE_COOKIE}`, error);
      }
    }

    if (!clearance) {
      let borrowed = this.clearanceUsers > 0;

      // An in-flight request's rule stays: removing it would cost that request its clearance. With none in
      // flight, a rule here was left by a worker that stopped mid-request, with a clearance that may since have gone.
      if (!borrowed) {
        await this.setClearanceRule(undefined);
      }

      let state = unreadable
        ? `fanbox.cc ${CLEARANCE_COOKIE} unreadable`
        : `no fanbox.cc ${CLEARANCE_COOKIE} found${borrowed ? `, another request's sent` : ''}`;

      return { response: await request(), clearance: state };
    }

    this.clearanceUsers++;

    try {
      let state = (await this.setClearanceRule(clearance))
        ? `${CLEARANCE_COOKIE} sent`
        : `${CLEARANCE_COOKIE} rule failed`;

      return { response: await request(), clearance: state };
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
      let { response, clearance } = await this.withClearance(() =>
        fetch(`${API_ORIGIN}/post.info?postId=${postId}`, {
          method: 'GET',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json'
          }
        })
      );

      if (!response.ok) {
        // Cloudflare marks a challenge, which the clearance should have answered.
        let challenge = response.headers.get('cf-mitigated');
        let detail = challenge ? `Cloudflare ${challenge}, ${clearance}` : clearance;

        return { error: `Fanbox api responded with status ${response.status} (${detail})` };
      }

      return await response.json();
    } catch (error) {
      return { error: error.message || String(error) };
    }
  }
}

export default FanboxService;
