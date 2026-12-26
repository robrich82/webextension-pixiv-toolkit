export type Platform = 'chrome' | 'firefox';

/** The minimum major version of each browser. */
export type BrowserFloors = Record<Platform, string>;

/** The manifest keys transformManifest reads or writes. */
interface Manifest {
  version?: string;
  version_name?: string;
  minimum_chrome_version?: string;
  background?: { service_worker?: string; scripts?: string[] };
  options_page?: string;
  options_ui?: { page: string; open_in_tab: boolean };
  permissions?: string[];
  optional_permissions?: string[];
  browser_specific_settings?: {
    gecko: {
      id: string;
      update_url: string;
      strict_min_version: string;
      data_collection_permissions: { required: string[] };
    };
  };
}

/**
 * The minimum Chrome and Firefox versions in package.json's browserslist,
 * e.g. `{ chrome: '111', firefox: '115' }`.
 */
export function browserFloors(browserslist: unknown): BrowserFloors {
  if (!Array.isArray(browserslist)) throw new Error('package.json needs a browserslist array');

  const floors: Partial<BrowserFloors> = {};

  for (const query of browserslist) {
    const match = /^(chrome|firefox) >= ([1-9]\d*)$/.exec(query.trim());
    if (!match) throw new Error(`Unsupported browserslist query "${query}": use "chrome >= N" or "firefox >= N"`);
    // browserslist would take the lowest of two, while this would keep the last.
    const browser = match[1] as Platform;
    if (floors[browser]) throw new Error(`browserslist has more than one "${browser}" query`);
    floors[browser] = match[2];
  }

  for (const browser of ['chrome', 'firefox'] as const) {
    if (!floors[browser]) throw new Error(`browserslist has no "${browser} >= N" query`);
  }

  return floors as BrowserFloors;
}

/**
 * src/statics/manifest.json is written for Chrome. Stamps the package version
 * and minimum browser version and, for Firefox, rewrites the keys Firefox
 * handles differently.
 */
export function transformManifest(
  manifest: Manifest,
  { platform, version, floors }: { platform: Platform; version: string; floors: BrowserFloors }
): Manifest {
  const json = structuredClone(manifest);

  json.version = version;

  if (platform !== 'firefox') {
    json.version_name = version;
    json.minimum_chrome_version = floors.chrome;
    return json;
  }

  delete json.version_name;

  // Firefox runs the MV3 background as an event page, not a service worker.
  if (json.background?.service_worker) {
    json.background = { scripts: [json.background.service_worker] };
  }

  /**
   * Firefox needs an explicit add-on id to install a build permanently or to
   * sign it through AMO. `update_url` is the self-hosted update manifest that
   * scripts/release-firefox.mts publishes, so the unlisted build auto-updates.
   * `data_collection_permissions` tells AMO and Firefox 140+ that the add-on
   * collects no data; older Firefox ignores it with a manifest warning.
   */
  json.browser_specific_settings = {
    gecko: {
      id: 'webextension-pixiv-toolkit-fork@robrich82',
      update_url: 'https://github.com/robrich82/webextension-pixiv-toolkit/releases/latest/download/updates.json',
      strict_min_version: `${floors.firefox}.0`,
      data_collection_permissions: { required: ['none'] }
    }
  };

  if (json.options_page) {
    json.options_ui = { page: json.options_page, open_in_tab: true };
    delete json.options_page;
  }

  // Firefox has no `downloads.shelf`.
  if (json.optional_permissions) {
    const supported = json.optional_permissions.filter(p => p !== 'downloads.shelf');
    if (supported.length) json.permissions = [...(json.permissions || []), ...supported];
    delete json.optional_permissions;
  }

  return json;
}
