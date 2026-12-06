import browser from '@/modules/Extension/browser';

/**
 * The manifest's `host_permissions`. Firefox MV3 treats them as optional, so
 * they can be missing on a fresh install (#390); Chrome grants them at install.
 */
export function hostOrigins(): string[] {
  return browser.runtime.getManifest().host_permissions || [];
}

export function hasHostPermissions(): Promise<boolean> {
  return browser.permissions.contains({ origins: hostOrigins() });
}

/**
 * Call it straight from a click handler, before any await: the browser only
 * shows the prompt in response to a user gesture.
 */
export function requestHostPermissions(): Promise<boolean> {
  return browser.permissions.request({ origins: hostOrigins() });
}
