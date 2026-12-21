import Db from '@/modules/Db/Db';

/**
 * The errors the background recorded, oldest first, one line each. Read from
 * the shared Dexie database, so it works without the download manager open.
 */
export async function trackedErrorLines(): Promise<string[]> {
  const items = await Db.getDb().trackedErrorRepo().getItems();

  return items.map(({ error, created_at }) => {
    // An Error, as IndexedDB cloned it, keeps its name and message.
    const message =
      error && (error as Error).message !== undefined
        ? `${(error as Error).name}: ${(error as Error).message}`
        : String(error);

    // An invalid date would make toISOString() throw and lose the whole list.
    const time = new Date(created_at);

    return Number.isNaN(time.getTime()) ? message : `${time.toISOString()} ${message}`;
  });
}
