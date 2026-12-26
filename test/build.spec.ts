/**
 * Runs scripts/build.mts for real, once per platform, into a temp directory
 * and checks the output's shape. The E2E suites load the same build in a browser.
 */
import { mdiAbacus, mdiOpenInNew } from '@mdi/js';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import vm from 'vm';
import { preprocessCSS, resolveConfig } from 'vite-plus';
import {
  UnsafeOutDirError,
  assertSafeOutDir,
  buildTarget,
  cssOptions,
  emptyDir,
  isBuildError,
  viteConfig
} from '../scripts/build.mts';
import { browserFloors } from '../scripts/manifest.mts';
import type { BrowserFloors, Platform } from '../scripts/manifest.mts';
import { compatReports, newerApiUses } from './helpers/bundleApiFloor';

const run = promisify(execFile);
const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts/build.mts');
const { version, browserslist } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const floors = browserFloors(browserslist);

let tmp: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-build-'));
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
});

/** What these read of the manifest: Chrome's keys and Firefox's. */
interface BuiltManifest {
  version: string;
  version_name?: string;
  minimum_chrome_version?: string;
  default_locale: string;
  background: { service_worker?: string; scripts?: string[] };
  action: { default_popup: string; default_icon: string };
  icons: Record<string, string>;
  options_page?: string;
  options_ui?: { page: string };
  browser_specific_settings?: { gecko: { strict_min_version: string } };
  content_scripts: { js: string[]; css: string[] }[];
  web_accessible_resources?: { resources: string[] }[];
  declarative_net_request: { rule_resources: { path: string }[] };
  content_security_policy: { extension_pages: string };
}

/** Every extension-relative path the manifest makes the browser load. */
function manifestPaths(manifest: BuiltManifest): string[] {
  return [
    ...(manifest.background.scripts || [manifest.background.service_worker!]),
    manifest.action.default_popup,
    manifest.action.default_icon,
    manifest.options_page || manifest.options_ui!.page,
    ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap(script => [...script.js, ...script.css]),
    ...(manifest.web_accessible_resources ?? []).flatMap(entry => entry.resources),
    ...manifest.declarative_net_request.rule_resources.map(rule => rule.path),
    `_locales/${manifest.default_locale}/messages.json`
  ];
}

// Uses behind a feature check, which are fine below the floor.
const GUARDED = [
  // Dexie copies Promise.withResolvers only when it exists. Its own minified build ends a comma expression there.
  /(?<![\w$])([\w$]+)\.withResolvers\)?&&\([\w$]+\.withResolvers=\1\.withResolvers\)/g,
  // Vue Router checks for view transitions inline, Vuetify returns early without them.
  /[`'"]startViewTransition[`'"]\s*in\s*document\s*&&\s*document\.startViewTransition\(/g,
  /!document\.startViewTransition\s*\|\|[^]{0,1500}?document\.startViewTransition\(/g,
  // Mediabunny's BufferTarget slices the buffer instead where it can't transfer it.
  /[`'"]transferToFixedLength[`'"]\s*in\s*([\w$.]+)\s*\?\s*\1\.transferToFixedLength\(/g
];
const GUARDED_COMPAT = [/^lib\/dexie\/dexie\.min\.js:\d+ navigator\.userAgentData\(\) /];
// Uses that degrade on the floor, accepted for now. Per file, so a new use elsewhere still fails.
const ACCEPTED: Record<Platform, RegExp[]> = { chrome: [], firefox: [] };

const read = (out: string, file: string) => fs.readFileSync(path.join(out, file), 'utf8');

function fakePreviousBuild(dir: string) {
  fs.mkdirSync(path.join(dir, 'background'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.ptk-build'), '');
}

describe.each(['chrome', 'firefox'] as const)('build for %s', platform => {
  let out: string;
  let manifest: BuiltManifest;

  beforeAll(async () => {
    out = path.join(tmp, platform);
    // An earlier build with a file the new one doesn't emit, which should go.
    fakePreviousBuild(out);
    fs.writeFileSync(path.join(out, 'background/stale.js'), '');

    await run(process.execPath, [SCRIPT, `--platform=${platform}`, `--out-dir=${out}`], { cwd: ROOT });
    manifest = JSON.parse(read(out, 'manifest.json'));
  }, 120000);

  it('writes the transformed manifest', () => {
    expect(manifest.version).toBe(version);

    if (platform === 'firefox') {
      expect(manifest.background).toEqual({ scripts: ['background/background.js'] });
      expect(manifest.options_ui!.page).toBe('options_page/index.html');
      expect(manifest.browser_specific_settings!.gecko.strict_min_version).toBe(`${floors.firefox}.0`);
    } else {
      expect(manifest.background).toEqual({ service_worker: 'background/background.js' });
      expect(manifest.version_name).toBe(version);
      expect(manifest.minimum_chrome_version).toBe(floors.chrome);
    }
  });

  it('empties the output directory first', () => {
    expect(fs.existsSync(path.join(out, 'background/stale.js'))).toBe(false);
  });

  it('marks the output as a build, so a later build may empty it', () => {
    expect(fs.statSync(path.join(out, '.ptk-build')).isFile()).toBe(true);
  });

  it('emits every file the manifest references', () => {
    const missing = manifestPaths(manifest).filter(file => !fs.existsSync(path.join(out, file)));

    expect(missing).toEqual([]);
  });

  it.each(['options_page/index.html', 'options_page/downloads.html', 'popup_page/index.html'])(
    '%s loads one module entry, and every local file it references exists',
    page => {
      const html = read(out, page);
      const refs = [...html.matchAll(/\s(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(ref => !/^https?:/.test(ref));
      const missing = refs.filter(ref => !fs.existsSync(path.join(out, path.dirname(page), ref)));

      expect(html.match(/<script type="module"/g)).toHaveLength(1);
      expect(refs.length).toBeGreaterThan(0);
      expect(missing).toEqual([]);
    }
  );

  it.each(['background/background.js', 'content_scripts/app.js', 'lib/locales.js'])(
    '%s is a classic script, not a module',
    file => {
      // An import or export statement is a SyntaxError outside a module.
      expect(() => new vm.Script(read(out, file))).not.toThrow();
    }
  );

  it('sets PRESET_BROWSER to the platform', () => {
    // src/core/global.ts sets window.$_browser from it.
    const expected = platform === 'firefox' ? 'firefox' : 'default';

    expect(read(out, 'content_scripts/app.js')).toMatch(new RegExp(`\\$_browser\\s*=\\s*["'\`]${expected}["'\`]`));
  });

  it('reads Vue, vue-i18n and the locales from the globals lib/ provides', () => {
    const content = read(out, 'content_scripts/app.js');

    for (const name of ['Vue', 'VueI18n', 'locales']) {
      expect(content).toMatch(new RegExp(`globalThis\\.${name}\\b`));
    }
  });

  it('reads Dexie from its global only in the options pages', () => {
    const options = fs
      .readdirSync(path.join(out, 'options_page/static'))
      .filter(f => f.endsWith('.js'))
      .map(f => read(out, `options_page/static/${f}`))
      .join('\n');

    expect(options).toMatch(/globalThis\.Dexie\b/);
    expect(read(out, 'background/background.js')).not.toMatch(/globalThis\.(Dexie|Vue|VueI18n|locales)\b/);
  });

  // The settings page lists the ugoira codecs from codecs.ts; only the download manager encodes.
  it('leaves Mediabunny out of every chunk the settings page can load', () => {
    /** The chunks a page loads, following static and dynamic imports. */
    const reachable = (page: string) => {
      const dir = path.join(out, path.dirname(page));
      const html = read(out, page);
      const queue = [...html.matchAll(/\s(?:src|href)="(\.\/static\/[^"]+\.js)"/g)].map(m => path.join(dir, m[1]));
      const seen = new Set<string>();

      while (queue.length) {
        const file = queue.shift()!;

        if (!seen.has(file)) {
          seen.add(file);
          const imports = fs.readFileSync(file, 'utf8').matchAll(/["'`](\.\/[\w.-]+\.js)["'`]/g);
          queue.push(...[...imports].map(m => path.join(path.dirname(file), m[1])));
        }
      }

      return [...seen].map(file => fs.readFileSync(file, 'utf8'));
    };
    // A method name minifying keeps, from Mediabunny's output formats.
    const hasMediabunny = (chunks: string[]) => chunks.some(chunk => chunk.includes('getSupportedVideoCodecs'));

    expect(hasMediabunny(reachable('options_page/downloads.html'))).toBe(true);
    expect(hasMediabunny(reachable('options_page/index.html'))).toBe(false);
  });

  it('gives the options pages the Dexie global from the npm package the background bundles', () => {
    const context = vm.createContext({});

    vm.runInContext(read(out, 'lib/dexie/dexie.min.js'), context);

    expect(context.Dexie.semVer).toBe(JSON.parse(read(ROOT, 'node_modules/dexie/package.json')).version);
    expect(fs.existsSync(path.join(out, 'lib/dexie/dexie.min.js.map'))).toBe(true);
  });

  it('gives the download manager the JSZip global from the npm package', () => {
    const context = vm.createContext({});

    vm.runInContext(read(out, 'lib/jszip.min.js'), context);

    expect(context.JSZip.version).toBe(JSON.parse(read(ROOT, 'node_modules/jszip/package.json')).version);
  });

  // OptionsPageLayouts.spec.ts runs against vite.config.ts's define, not this build's.
  it('substitutes the Third Party versions into the options pages', () => {
    const options = fs
      .readdirSync(path.join(out, 'options_page/static'))
      .filter(f => f.endsWith('.js'))
      .map(f => read(out, `options_page/static/${f}`))
      .join('\n');

    expect(options).not.toContain('__THIRD_PARTY_VERSIONS__');
    expect(options).toContain(JSON.parse(read(ROOT, 'node_modules/vuetify/package.json')).version);
  });

  it('compiles the Vue components for production, whatever NODE_ENV the build inherits', () => {
    // The build inherits Vitest's NODE_ENV=test. A dev build embeds each
    // component's absolute source path as `__file`.
    expect(read(out, 'content_scripts/app.js')).not.toContain('__file');
  });

  it("keeps bundled dependencies' license comments", () => {
    expect(read(out, 'background/background.js')).toMatch(/^\/\/!|\/\*!/m);
  });

  it('exposes the locale messages as the `locales` global', () => {
    const context = vm.createContext({});

    vm.runInContext(read(out, 'lib/locales.js'), context);

    expect(Object.keys(context.locales)).toEqual(['localeEn', 'localeZhCN']);
    expect(context.locales.localeEn.extName.message).toEqual(expect.any(String));
  });

  it('ships no WebAssembly, and its pages may not compile any', () => {
    const files = fs.readdirSync(out, { recursive: true, encoding: 'utf8' });

    expect(files.filter(file => file.endsWith('.wasm'))).toEqual([]);
    // Wasm inlined into a bundle ships no .wasm file.
    expect(files.filter(file => file.endsWith('.js') && read(out, file).includes('WebAssembly'))).toEqual([]);
    expect(manifest.content_security_policy.extension_pages).not.toContain('wasm-unsafe-eval');
  });

  // Icons are SVG paths (#128); the @mdi/font webfont added 3.6 MB that nothing drew.
  it('ships no icon font', () => {
    const files = fs.readdirSync(out, { recursive: true, encoding: 'utf8' });

    expect(files.filter(file => /\.(woff2?|ttf|eot|otf)$/.test(file))).toEqual([]);
    expect(files.filter(file => file.endsWith('.css') && /materialdesignicons|\.mdi-/.test(read(out, file)))).toEqual(
      []
    );
  });

  // @mdi/js exports all ~7,400 paths; a bundle that stops tree-shaking it ships them all.
  it('bundles only the @mdi/js icons it uses', () => {
    const scripts = fs
      .readdirSync(out, { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('.js'))
      .map(file => read(out, file));

    expect(scripts.some(src => src.includes(mdiOpenInNew))).toBe(true);
    expect(scripts.some(src => src.includes(mdiAbacus))).toBe(false);
  });

  it('leaves src/statics/remote out of the package', () => {
    expect(fs.existsSync(path.join(out, 'remote'))).toBe(false);
  });

  // The E2E suites run current browsers, so they can't catch this (#347).
  it('uses no listed JS or CSS API newer than the browserslist floor', () => {
    const found = newerApiUses(out, { browser: platform, floor: Number(floors[platform]), guarded: GUARDED });

    expect(found.filter(use => !ACCEPTED[platform].some(pattern => pattern.test(use)))).toEqual([]);
    // An entry that matches nothing would quietly accept a later use.
    expect(ACCEPTED[platform].filter(pattern => !found.some(use => pattern.test(use)))).toEqual([]);
  });

  it('calls no web API or builtin that eslint-plugin-compat finds newer than the floor', async () => {
    const reports = await compatReports(out, { browser: platform, floor: Number(floors[platform]) });

    expect(reports.filter(report => !GUARDED_COMPAT.some(pattern => pattern.test(report)))).toEqual([]);
  }, 60000);
});

it('rejects an unknown platform', async () => {
  await expect(run(process.execPath, [SCRIPT, '--platform=safari'], { cwd: ROOT })).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining('Unknown --platform=safari')
  });
}, 30000);

it('leaves an unrelated --out-dir untouched and fails', async () => {
  const dir = path.join(tmp, 'unrelated');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'keep.txt'), '');

  await expect(run(process.execPath, [SCRIPT, `--out-dir=${dir}`], { cwd: ROOT })).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining('Refusing to build into')
  });
  expect(fs.existsSync(path.join(dir, 'keep.txt'))).toBe(true);
}, 30000);

describe('isBuildError', () => {
  it.each([
    ['a refused output directory', new UnsafeOutDirError('x'), true],
    ["the bundler's", Object.assign(new Error('x'), { errors: [] }), true],
    ["a plugin's", Object.assign(new Error('x'), { plugin: 'vite:css' }), true],
    ['one with a source location', Object.assign(new Error('x'), { loc: {} }), true],
    ['any other error', new Error('x'), false],
    ['a thrown null', null, false],
    ['a thrown object', { plugin: 'vite:css' }, false]
  ])('tells %s', (_name, error, expected) => {
    expect(isBuildError(error)).toBe(expected);
  });
});

describe('buildTarget', () => {
  it("targets the browserslist floors, so Vite lowers syntax to the manifest's minimum versions", () => {
    expect(buildTarget({ chrome: '123', firefox: '456' })).toEqual(['chrome123', 'firefox456']);
  });
});

describe('cssOptions', () => {
  // Through Vite's own CSS pipeline, so a config Vite ignores fails here too.
  const transform = async (css: string, floors: BrowserFloors) => {
    const config = await resolveConfig({ configFile: false, logLevel: 'silent', css: cssOptions(floors) }, 'build');
    return (await preprocessCSS(css, 'test.css', config)).code;
  };
  const css = '.a { mask-image: none; user-select: none; }';

  it('adds the prefixes the floors need', async () => {
    // Chrome has unprefixed mask-image from 120; Firefox has had user-select unprefixed since 69.
    const out = await transform(css, { chrome: '111', firefox: '68' });

    expect(out).toContain('-webkit-mask-image');
    expect(out).toContain('-moz-user-select');
  });

  it('adds none the floors have outgrown', async () => {
    expect(await transform(css, { chrome: '120', firefox: '130' })).not.toMatch(/-(webkit|moz)-/);
  });

  // The production minifier prefixes for build.target anyway, so only an unminified watch build would show it missing.
  it.each([false, true])('is what the build uses, with watch %s', watch => {
    expect(viteConfig({ platform: 'chrome', watch, outDir: tmp, build: {} }).css).toEqual(cssOptions(floors));
  });
});

describe('assertSafeOutDir', () => {
  const refuses = (dir: string) => expect(() => assertSafeOutDir(dir)).toThrow(/Refusing to build into/);
  const accepts = (dir: string) => expect(() => assertSafeOutDir(dir)).not.toThrow();

  it.each(['.', '..', 'src', 'src/statics/x', 'src/..x', 'test', '.git', 'node_modules'])(
    'refuses %s in the repo, which is outside dist/',
    dir => refuses(path.resolve(ROOT, dir))
  );

  it.each(['dist', 'dist/chrome', 'dist/anything'])('accepts %s', dir => accepts(path.resolve(ROOT, dir)));

  describe('outside the repo', () => {
    let base: string;

    beforeEach(() => {
      base = fs.mkdtempSync(path.join(tmp, 'guard-'));
    });

    it('accepts a missing or empty directory', () => {
      accepts(path.join(base, 'missing/nested'));
      accepts(base);
    });

    it('accepts a directory holding only files the OS adds', () => {
      for (const file of ['desktop.ini', 'Thumbs.db', '.DS_Store']) fs.writeFileSync(path.join(base, file), '');
      accepts(base);
    });

    it('accepts an earlier build, even one that stopped partway', () => {
      fs.writeFileSync(path.join(base, '.ptk-build'), '');
      accepts(base);
    });

    it('refuses a directory holding anything else', () => {
      fs.writeFileSync(path.join(base, 'notes.txt'), '');
      refuses(base);
    });

    it('refuses an unrelated extension project laid out like a build', () => {
      fs.mkdirSync(path.join(base, '.git'));
      fs.mkdirSync(path.join(base, 'background'));
      fs.writeFileSync(path.join(base, 'manifest.json'), '{}');
      fs.writeFileSync(path.join(base, 'background/background.js'), '');
      refuses(base);
    });

    it('refuses a directory named like a file the OS adds', () => {
      fs.mkdirSync(path.join(base, 'desktop.ini'));
      fs.writeFileSync(path.join(base, 'desktop.ini/notes.txt'), '');
      refuses(base);
    });

    it('refuses a directory where the build marker is a directory', () => {
      fs.mkdirSync(path.join(base, '.ptk-build'));
      refuses(base);
    });

    it('refuses a file', () => {
      const file = path.join(base, 'file');
      fs.writeFileSync(file, '');
      refuses(file);
    });

    it('refuses a link into the sources', () => {
      const link = path.join(base, 'link');
      fs.symlinkSync(path.join(ROOT, 'src'), link, 'junction');

      refuses(link);
      refuses(path.join(link, 'statics/x'));
    });
  });

  it.each(['src', '.'])('refuses the sources when dist/ is a link to %s', linkTo => {
    const repo = fs.mkdtempSync(path.join(tmp, 'repo-'));
    fs.mkdirSync(path.join(repo, 'src'));
    fs.writeFileSync(path.join(repo, 'src/keep.js'), '');
    fs.symlinkSync(path.join(repo, linkTo), path.join(repo, 'dist'), 'junction');

    for (const dir of ['src', 'src/new', 'dist/new']) {
      expect(() => assertSafeOutDir(path.join(repo, dir), repo)).toThrow(/Refusing to build into/);
    }
  });

  // realpath keeps a UNC path as UNC, so only the directory's identity shows it is the repo.
  const unc =
    process.platform === 'win32' && /^[A-Za-z]:\\/.test(ROOT) ? `\\\\localhost\\${ROOT[0]}$${ROOT.slice(2)}` : null;

  it.skipIf(!unc || !fs.existsSync(unc))('refuses a UNC spelling of a repo directory outside dist/', () => {
    refuses(path.join(unc!, 'src/new'));
    refuses(unc!);
  });
});

describe('emptyDir', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the build marker when a delete fails, so the next build may retry', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'locked-'));
    fakePreviousBuild(dir);
    fs.writeFileSync(path.join(dir, 'locked.js'), '');
    // As when Windows holds a file open. Every other delete goes through.
    const rmSync = fs.rmSync;
    vi.spyOn(fs, 'rmSync').mockImplementation((p, options) => {
      if (path.basename(p as string) === 'locked.js') throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
      rmSync(p, options);
    });

    expect(() => emptyDir(dir)).toThrow('EPERM');
    expect(() => assertSafeOutDir(dir)).not.toThrow();
  });

  it('replaces a marker that is a link instead of writing through it', () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'linked-marker-'));
    const victim = path.join(tmp, `victim-${path.basename(dir)}.txt`);
    fs.writeFileSync(victim, 'keep');
    // A hard link needs no privilege on Windows, unlike a file symlink.
    fs.linkSync(victim, path.join(dir, '.ptk-build'));

    emptyDir(dir);

    expect(fs.readFileSync(victim, 'utf8')).toBe('keep');
    expect(fs.statSync(path.join(dir, '.ptk-build')).isFile()).toBe(true);
  });
});
