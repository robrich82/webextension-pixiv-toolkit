// Constants scripts/build.mjs and vite.config.mjs define at build time.

/** The platform scripts/build.mjs is building for. */
declare const PRESET_BROWSER: 'chrome' | 'firefox';

/** Installed versions of the packages on the Third Party page, from scripts/thirdPartyVersions.mjs. */
declare const __THIRD_PARTY_VERSIONS__: Record<string, string>;
