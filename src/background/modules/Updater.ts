import versionCompare from '@/modules/Util/versionCompare';

/** Each settings migration, by the version it brings settings up to. */
export type Updates = Map<string, () => Promise<void>>;

class Updater {
  currentVersion: string;

  previousVersion: string;

  updates: Updates;

  constructor(currentVersion: string, previousVersion: string, updates: Updates) {
    this.currentVersion = currentVersion;
    this.previousVersion = previousVersion;
    this.updates = updates;
  }

  /**
   * Run every update the previous version hasn't seen yet, in the order the
   * map was built. Sequentially and awaited: the updates share settings
   * storage, so a later one must see what an earlier one wrote, and the
   * caller stamps the new version once this resolves.
   */
  async update(): Promise<void> {
    for (let [version, update] of this.updates) {
      if (versionCompare(this.previousVersion, version) < 0) {
        await update();
      }
    }
  }
}

export default Updater;
