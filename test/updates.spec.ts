/**
 * The wiring around the settings migrations: which of them `Updater` decides
 * to run for a given version pair, and what `Application.onInstalled` does
 * either side of that.
 *
 * The individual migrations are covered in their own specs; the fakes here
 * stand in for them so a failure points at the gate rather than at what a
 * migration wrote.
 */
import browser from './doubles/browser';
import Application from '../src/background/Application';
import SettingService from '../src/background/services/SettingService';
import Updater, { type Updates } from '../src/background/modules/Updater';
import updates from '../src/background/updates';
import versionCompare from '../src/modules/Util/versionCompare';
import manifest from '../src/statics/manifest.json';

beforeEach(() => {
  Application.instance = undefined;
  SettingService.instance = undefined;

  Application.createApp();
});

/**
 * A map of stand-in migrations that record the order they ran in.
 */
function fakeUpdates(...versions: string[]) {
  const ran: string[] = [];
  const map: Updates = new Map();

  versions.forEach(version => {
    map.set(version, async () => {
      await browser._fake.flush();

      ran.push(version);
    });
  });

  return { map, ran };
}

describe('Updater', () => {
  test('runs the updates newer than the version installed', async () => {
    const { map, ran } = fakeUpdates('6.0.0', '6.4.3');

    await new Updater('6.4.3', '5.5.3', map).update();

    expect(ran).toEqual(['6.0.0', '6.4.3']);
  });

  test('skips the updates the installed version has already seen', async () => {
    const { map, ran } = fakeUpdates('6.0.0', '6.4.3');

    await new Updater('6.4.3', '6.2.0', map).update();

    expect(ran).toEqual(['6.4.3']);
  });

  test('runs nothing when the installed version is already current', async () => {
    const { map, ran } = fakeUpdates('6.0.0', '6.4.3');

    await new Updater('6.4.3', '6.4.3', map).update();

    expect(ran).toEqual([]);
  });

  test('waits for each update before starting the next', async () => {
    /**
     * The migrations share settings storage, so a later one has to see what
     * an earlier one wrote. `update()` used to dispatch them through
     * `forEach(async ...)`, which awaited nothing and resolved before any of
     * them had finished — the `flush()` inside each fake is what catches
     * that.
     */
    const { map, ran } = fakeUpdates('6.0.0', '6.4.3');

    await new Updater('6.4.3', '5.5.3', map).update();

    expect(ran).toEqual(['6.0.0', '6.4.3']);
  });
});

describe('the registered updates', () => {
  test('are keyed in ascending version order', () => {
    const versions = Array.from(updates().keys());

    expect(versions).toEqual([...versions].sort(versionCompare));
  });

  test('are all callable', () => {
    Array.from(updates().values()).forEach(update => {
      expect(typeof update).toBe('function');
    });
  });
});

describe('Application.onInstalled', () => {
  type InstallReason = Parameters<Application['onInstalled']>[0]['reason'];

  interface InstallOptions {
    reason: InstallReason;
    manifestVersion: string;
    /** What storage holds, settings that have since been removed included. */
    settings: Record<string, unknown>;
    hostPermissions?: string[];
  }

  const install = ({ reason, manifestVersion, settings, hostPermissions }: InstallOptions) => {
    browser._fake.setManifest({ version: manifestVersion, manifest_version: 3, host_permissions: hostPermissions });

    return browser.storage.local.set(settings).then(() => Application.app().onInstalled({ reason }));
  };

  test('seeds the defaults on a fresh install', async () => {
    await install({ reason: 'install', manifestVersion: '6.4.3', settings: {} });

    expect(browser.storage.local.items.illustRenameRule).toBe('{id}_{title}');
    expect(browser.action.badge.text).toBe('NEW');
  });

  test('stamps the installed version after updating', async () => {
    await install({ reason: 'install', manifestVersion: '6.4.3', settings: { version: '5.5.3' } });

    /**
     * `update6_0_0` writes '6.0.0'. Nothing else would move it on, so
     * without this stamp every later extension update would re-run anything
     * keyed above 6.0.0.
     */
    expect(browser.storage.local.items.version).toBe('6.4.3');
  });

  test('runs the migrations before stamping the version', async () => {
    await install({
      reason: 'install',
      manifestVersion: '6.4.3',
      settings: {
        version: '5.5.3',
        illustrationRelativeLocation: 'illust',
        illustrationRenameFormat: '{id}_{title}',
        illustrationImageRenameFormat: 'p{pageNum}'
      }
    });

    expect(browser.storage.local.items.illustRenameRule).toBe('illust/{id}_{title}/p{pageNum}');
    expect(browser.storage.local.items.version).toBe('6.4.3');
  });

  test('does nothing when the installed version is not newer', async () => {
    await install({
      reason: 'update',
      manifestVersion: '6.4.3',
      settings: {
        version: '6.4.3',
        illustRenameRule: 'mine/{id}'
      }
    });

    expect(browser.storage.local.items.illustRenameRule).toBe('mine/{id}');
    expect(browser.action.badge.text).toBe('');
  });

  test('ignores reasons other than install and update', async () => {
    await install({ reason: 'chrome_update', manifestVersion: '6.4.3', settings: { version: '5.5.3' } });

    expect(browser.storage.local.items.version).toBe('5.5.3');
  });

  describe('without site access', () => {
    const installWithOrigins = (reason: InstallReason, granted: string[], settings = {}) => {
      browser._fake.state.grantedPermissions.origins = granted;

      return install({ reason, manifestVersion: '6.4.3', settings, hostPermissions: manifest.host_permissions });
    };

    test('opens the options page on a fresh install with an origin missing', async () => {
      await installWithOrigins('install', manifest.host_permissions.slice(1));

      expect(browser.permissions.contains).toHaveBeenCalledWith({ origins: manifest.host_permissions });
      expect(browser.runtime.openOptionsPage).toHaveBeenCalledTimes(1);
    });

    test('does not open it on a fresh install with every origin granted', async () => {
      await installWithOrigins('install', manifest.host_permissions.slice());

      expect(browser.runtime.openOptionsPage).not.toHaveBeenCalled();
    });

    test('does not open it on an update', async () => {
      await installWithOrigins('update', [], { version: '5.5.3' });

      expect(browser.runtime.openOptionsPage).not.toHaveBeenCalled();
    });
  });
});
