import type defaultSettings from '@/config/default';

/** The defaults, with every key present. */
export type Settings = typeof defaultSettings;

/**
 * The settings `storage.local` holds. Any key can be missing: an install from
 * before it was added lacks it until a migration writes it. A re-typed key can
 * hold its older type until its migration runs.
 */
export type StoredSettings = Omit<Partial<Settings>, 'maxHistoryItems' | 'downloadRelativeLocation'> & {
  /** The settings page stores the field's raw value, a string: coerce it with `Number()`. */
  maxHistoryItems?: number | string;
  /** `null` on an install upgraded from 5.x that never set one (5.x's default). */
  downloadRelativeLocation?: string | null;
  /** Download counters, each added by the first download of its kind; not in the defaults. */
  statComicEpisodeDownloaded?: number;
  statUnkownDownloaded?: number;
  /** The download manager tab the background last opened. Not a setting, and not in the defaults. */
  _download_manager_tab?: { tabId?: number; windowId?: number };
};

/** The running Application's settings, or `fallback` outside the pages that have one. */
interface GetGlobalSettings {
  /** Without a fallback: for code that runs only where an Application has started (the download manager). */
  (): StoredSettings;
  /** `undefined`, not the fallback, in a content script whose settings haven't loaded yet. */
  <T>(fallback: T): StoredSettings | T | undefined;
}

// The casts satisfy both signatures; StoredSettings & T is no wider than StoredSettings | T.
const GlobalSettings: GetGlobalSettings = <T>(fallback?: T) => {
  if (window.$app) {
    return window.$app.settings as StoredSettings & T;
  } else {
    return fallback as StoredSettings & T;
  }
};

export default GlobalSettings;
