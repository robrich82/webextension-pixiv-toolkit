/** An entry as the `histories` table stores it. */
export interface HistoryEntry {
  uid: string;
  title: string;
  url: string;
  /** Absent for a work without one (Fanbox, say); `null` in Fanbox entries saved before 6.4.7. */
  cover?: string | null;
  userName: string | undefined;
  type: string;
  /**
   * Truthy when the work is R-18. Saved as the site gives it: pixiv's
   * `xRestrict` (0, 1 or 2), a boolean from Fanbox, absent for Pixiv Comic.
   * Imported entries are converted to a boolean.
   */
  r?: boolean | number;
  /** Unix seconds. */
  visited_at: number;
  /** Unix seconds; absent until the work is downloaded. */
  downloaded_at?: number;
}

/** A visit or download to record. A download arrives without `visited_at`, and HistoryRepo fills it in. */
export type HistorySaveItem =
  | HistoryEntry
  | (Omit<HistoryEntry, 'visited_at'> & { visited_at?: undefined; downloaded_at: number });

/** An entry from an export file or the backup, not yet checked: any JSON object with a title. */
type RawEntry = Record<string, unknown> & { title: string };

/**
 * v5 stored pixiv's `illustType`: 0 illust, 1 manga, 2 ugoira.
 */
const LEGACY_ILLUST_TYPES = ['pixiv_illust', 'pixiv_manga', 'pixiv_ugoira'];

/**
 * The History page renders these as links and images, so anything else (a
 * `javascript:` URL in a hand-edited file, say) is refused.
 */
const isWebUrl = (value: unknown): value is string => typeof value === 'string' && /^https?:\/\//i.test(value);

/**
 * Unix seconds. v5 sometimes stored milliseconds, and its own reader kept the
 * first ten digits, so this does the same.
 */
const toSeconds = (value: unknown): number | undefined => {
  if (value === undefined || value === null || !/^[1-9]\d*$/.test(String(value))) {
    return undefined;
  }

  return parseInt(String(value).substring(0, 10), 10);
};

const optionalString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

function fromCurrent(raw: RawEntry & { uid: string }): HistoryEntry | null {
  let visited_at = toSeconds(raw.visited_at);
  let downloaded_at = toSeconds(raw.downloaded_at);

  if (!raw.uid || !isWebUrl(raw.url) || !(visited_at || downloaded_at)) {
    return null;
  }

  let item: HistoryEntry = {
    uid: raw.uid,
    title: raw.title,
    url: raw.url,
    cover: isWebUrl(raw.cover) ? raw.cover : '',
    userName: optionalString(raw.userName),
    type: optionalString(raw.type) || '',
    r: !!raw.r,
    visited_at: (visited_at || downloaded_at)!
  };

  if (downloaded_at) {
    item.downloaded_at = downloaded_at;
  }

  return item;
}

function fromLegacy(raw: RawEntry): HistoryEntry | null {
  let id = raw.id === undefined || raw.id === null ? '' : String(raw.id);
  let visited_at = toSeconds(raw.viewed_at);

  if (!/^N?\d+$/.test(id) || !visited_at) {
    return null;
  }

  let numericId = id.replace(/^N/, '');
  let isNovel = !!raw.isNovel || id.startsWith('N');
  let cover = isNovel ? raw.image : raw.images && (raw.images as { thumb?: unknown }).thumb;

  return {
    uid: (isNovel ? 'pixiv_novel:' : 'pixiv_illust:') + numericId,
    title: raw.title,
    url: isNovel
      ? `https://www.pixiv.net/novel/show.php?id=${numericId}`
      : `https://www.pixiv.net/artworks/${numericId}`,
    cover: isWebUrl(cover) ? cover : '',
    userName: optionalString(raw.userName),
    type: isNovel ? 'pixiv_novel' : LEGACY_ILLUST_TYPES[raw.type as number] || 'pixiv_illust',
    r: !!raw.r,
    visited_at
  };
}

/**
 * Converts an entry from an export file or the history backup into the shape
 * the `histories` table stores, or returns null when it isn't a usable
 * history entry. Takes both the current shape (`uid`, `visited_at`) and the
 * v5 shape that the PouchDB store and `historyBackup` hold (`id`,
 * `viewed_at`, `images.thumb`).
 */
export function toHistoryItem(raw: unknown): HistoryEntry | null {
  if (!raw || typeof raw !== 'object' || typeof (raw as RawEntry).title !== 'string') {
    return null;
  }

  return typeof (raw as RawEntry).uid === 'string'
    ? fromCurrent(raw as RawEntry & { uid: string })
    : fromLegacy(raw as RawEntry);
}
