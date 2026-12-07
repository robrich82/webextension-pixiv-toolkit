import { app } from '../Application';

/**
 * Update to X.Y.Z
 *
 * <What this does to stored settings, and why it is safe for installs that
 * never had the old value.> An existing `newKey` wins over `oldKey`.
 */
export default async () => {
  let settingService = app().getService('setting');
  let { oldKey, newKey } = await settingService.getSetting(['oldKey', 'newKey']);

  // oldKey reads as unknown once it has left the defaults: narrow it to the type newKey holds.
  if (typeof oldKey === 'string' && newKey === undefined) {
    await settingService.updateSettings({ newKey: oldKey });
  }

  await settingService.removeSettings('oldKey');

  console.log(`update patched, target: X.Y.Z`);
};
