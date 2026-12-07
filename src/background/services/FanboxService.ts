import browser from '@/modules/Extension/browser';
import AbstractService from './AbstractService';
import type { FanboxPostInfoResponse } from '@/modules/Parser/Fanbox/PostParser';

const API_ORIGIN = 'https://api.fanbox.cc';

/** Cloudflare's clearance, which it sets `Partitioned` to the site the challenge was solved on (#544). */
const CLEARANCE_COOKIE = 'cf_clearance';
const CLEARANCE_SITE = 'https://fanbox.cc';

/** The session rule that adds the clearance. Session rules outlive a worker restart, so it's replaced, never just added. */
const CLEARANCE_RULE_ID = 544;

/**
 * Append `cf_clearance=<value>` to the background's own requests to the api.
 */
const clearanceRule = (value: string): chrome.declarativeNetRequest.Rule => ({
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
  static instance: FanboxService | undefined;

  /**
   * Requests in flight that asked for the clearance rule; the last one out removes it.
   */
  clearanceUsers = 0;

  /**
   * The clearance the rule appends: null for no rule, undefined until an update
   * succeeds, since a worker that stopped mid-request can have left one.
   */
  ruleClearance: string | null | undefined = undefined;

  /** The rule updates, chained so they apply, and set `ruleClearance`, in the order they were asked for. */
  ruleUpdates: Promise<void> = Promise.resolve();

  /** Whether a failed lookup was warned about: it usually fails the same way every time, and a non-ok response's error repeats the reason. */
  lookupFailureLogged = false;

  static getService(): FanboxService {
    if (!FanboxService.instance) {
      FanboxService.instance = new FanboxService();
    }

    return FanboxService.instance;
  }

  /**
   * The `cf_clearance` Cloudflare gave the browser on fanbox.cc, if any.
   * @throws When the browser can't look up partitioned cookies
   */
  async partitionedClearance(): Promise<string | undefined> {
    let cookies = await browser.cookies.getAll({ url: API_ORIGIN, name: CLEARANCE_COOKIE, partitionKey: {} });

    return cookies.find(cookie => cookie.partitionKey?.topLevelSite === CLEARANCE_SITE)?.value;
  }

  /**
   * Replace the clearance rule with one for `clearance`, or remove it, after the
   * updates already asked for. The update is atomic, so a failure leaves the
   * previous rule, if any, in place, and `ruleClearance` as it was; it's logged, not thrown.
   */
  setClearanceRule(clearance: string | undefined): Promise<void> {
    this.ruleUpdates = this.ruleUpdates.then(async () => {
      try {
        await browser.declarativeNetRequest.updateSessionRules({
          removeRuleIds: [CLEARANCE_RULE_ID],
          addRules: clearance ? [clearanceRule(clearance)] : []
        });

        this.ruleClearance = clearance || null;
      } catch (error) {
        console.warn(`Can't update the ${CLEARANCE_COOKIE} rule`, error);
      }
    });

    return this.ruleUpdates;
  }

  /**
   * Run `request`, with the fanbox.cc clearance appended to the background's api
   * requests when there is one, so a user Cloudflare challenges isn't answered with 403.
   * @returns `clearance`: what the request carried, or why not, for an error message
   */
  async withClearance(request: () => Promise<Response>): Promise<{ response: Response; clearance: string }> {
    let clearance: string | undefined;
    let lookup = `no fanbox.cc-partitioned ${CLEARANCE_COOKIE} found`;

    try {
      clearance = await this.partitionedClearance();
    } catch (error) {
      // Chrome before 119, Firefox with first-party isolation, or any other lookup failure: go without, as before #544.
      lookup = `fanbox.cc-partitioned ${CLEARANCE_COOKIE} unreadable: ${(error as Error | undefined)?.message || error}`;

      if (!this.lookupFailureLogged) {
        this.lookupFailureLogged = true;
        console.warn(`Can't read the fanbox.cc ${CLEARANCE_COOKIE}`, error);
      }
    }

    if (clearance) {
      this.clearanceUsers++;
      await this.setClearanceRule(clearance);
    } else if (this.clearanceUsers === 0) {
      // A rule with none in flight was left by a worker that stopped mid-request, with a clearance that may since have
      // gone. An in-flight request's rule stays: removing it would cost that request its clearance.
      await this.setClearanceRule(undefined);
    }

    try {
      // Without a clearance, the rule is whatever the updates asked for so far leave; with one, it's this request's
      // own, just applied, unless a later request has replaced it before this one goes out.
      if (!clearance) {
        await this.ruleUpdates;
      }

      let state = this.clearanceState(clearance, lookup);

      return { response: await request(), clearance: state };
    } finally {
      if (clearance && --this.clearanceUsers === 0) {
        await this.setClearanceRule(undefined);
      }
    }
  }

  /**
   * What a request about to go out carries, from the rule in place now rather than
   * from what it asked for: a failed update leaves the previous rule.
   * @param clearance The request's own clearance
   * @param lookup Why it has none; unused when it has one
   */
  clearanceState(clearance: string | undefined, lookup: string): string {
    let rule = this.ruleClearance;

    if (clearance && rule === clearance) {
      return `${CLEARANCE_COOKIE} sent`;
    }

    let own = clearance ? `${CLEARANCE_COOKIE} rule failed` : lookup;

    if (rule === null) {
      return own;
    }

    return `${own}; another ${CLEARANCE_COOKIE} ${rule === undefined ? 'may be sent' : 'sent'}`;
  }

  /**
   * Fetch a post's context data from the Fanbox api.
   * @returns The parsed api response, or an `{ error }` object
   */
  async postInfo({ postId }: { postId: string }): Promise<FanboxPostInfoResponse> {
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
      // fetch's or json()'s rejection, an Error.
      return { error: (error as Error).message || String(error) };
    }
  }
}

export default FanboxService;
