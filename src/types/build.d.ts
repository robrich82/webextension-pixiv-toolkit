// Constants scripts/build.mts and vite.config.ts define at build time.

/** The platform scripts/build.mts is building for. */
declare const PRESET_BROWSER: 'chrome' | 'firefox';

/** Installed versions of the packages on the Third Party page, from scripts/thirdPartyVersions.mts. */
declare const __THIRD_PARTY_VERSIONS__: Record<string, string>;
