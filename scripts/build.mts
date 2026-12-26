#!/usr/bin/env node
/**
 * Builds the extension into dist/<platform>/ with one vite.build() per target.
 *
 *   node scripts/build.mts [--platform=chrome|firefox] [--watch] [--out-dir=<dir>]
 *
 * --watch builds unminified with inline source maps and rebuilds on change.
 * What copyStatics() writes (src/statics, lib/ vendor files, manifest.json) is
 * written once, so restart it after editing those.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import vue from '@vitejs/plugin-vue';
import { build } from 'vite-plus';
import type { BuildOptions, CSSOptions, InlineConfig, Plugin, Rolldown } from 'vite-plus';
import { browserFloors, transformManifest } from './manifest.mts';
import type { BrowserFloors, Platform } from './manifest.mts';
import { thirdPartyVersionsDefine } from './thirdPartyVersions.mts';

const root = fileURLToPath(new URL('..', import.meta.url));
const fromRoot = (p: string) => path.join(root, p);
const pkg = JSON.parse(fs.readFileSync(fromRoot('package.json'), 'utf8'));
const floors = browserFloors(pkg.browserslist);

/**
 * The pages and the manifest's content_scripts load these from lib/ as classic
 * <script>s, so bundles read the global instead of bundling a second copy.
 * The background and locales targets have no page to load them into.
 */
const SHARED_GLOBALS = { vue: 'Vue', 'vue-i18n': 'VueI18n', locales: 'locales' };

function globalExternals(globals: Record<string, string>): Plugin {
  const prefix = '\0global-external:';

  return {
    name: 'global-externals',
    enforce: 'pre',
    resolveId(id) {
      if (Object.hasOwn(globals, id)) return prefix + id;
    },
    load(id) {
      // CommonJS, so named imports (`import { createApp } from 'vue'`) read
      // the global's properties without listing them here.
      if (id.startsWith(prefix)) return `module.exports = globalThis.${globals[id.slice(prefix.length)]};`;
    }
  };
}

/** What one vite.build() makes. */
interface Target {
  /** Imports to read from a global instead of bundling. */
  globals?: Record<string, string>;
  root?: string;
  outDir: string;
  /** viteConfig() spreads `output`, so it can't be an array. */
  build: Omit<BuildOptions, 'outDir' | 'rollupOptions' | 'rolldownOptions'> & {
    rolldownOptions?: Omit<Rolldown.RolldownOptions, 'output'> & { output?: Rolldown.OutputOptions };
  };
}

// Exported for its spec.
export function viteConfig({
  platform,
  watch,
  globals = SHARED_GLOBALS,
  root: viteRoot = root,
  outDir,
  build: buildOptions
}: Target & { platform: Platform; watch: boolean }) {
  const rolldownOptions = buildOptions.rolldownOptions || {};

  return {
    configFile: false,
    envDir: false,
    root: viteRoot,
    base: './',
    publicDir: false,
    mode: watch ? 'development' : 'production',
    logLevel: 'warn',
    plugins: [globalExternals(globals), vue()],
    define: {
      PRESET_BROWSER: JSON.stringify(platform),
      'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production'),
      // Compile-time flags read by bundled dependencies; Vue itself is the global build.
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
      // @vuetify/v0 reads this at module load, and there is no `process` here.
      'process.env.VITE_LOGGER_ENABLED': 'undefined',
      ...thirdPartyVersionsDefine(root)
    },
    resolve: {
      alias: { '@@': fromRoot('src/options_page'), '@': fromRoot('src') },
      extensions: ['.mjs', '.js', '.mts', '.ts', '.json', '.vue']
    },
    css: cssOptions(floors),
    build: {
      outDir,
      emptyOutDir: false,
      target: buildTarget(floors),
      assetsInlineLimit: 10000,
      assetsDir: 'static',
      minify: !watch,
      sourcemap: watch ? 'inline' : false,
      reportCompressedSize: false,
      // Extension pages load from disk, so a download-size budget means nothing.
      chunkSizeWarningLimit: Infinity,
      watch: watch ? {} : null,
      ...buildOptions,
      rolldownOptions: {
        ...rolldownOptions,
        // Minifying drops bundled dependencies' license banners otherwise.
        output: { ...rolldownOptions.output, comments: { legal: true } }
      }
    }
  } satisfies InlineConfig;
}

// One classic script and at most one stylesheet, `static/css/<name>.css`.
function iife(entry: string, fileName: string): Target['build'] {
  return {
    cssCodeSplit: false,
    rolldownOptions: {
      input: entry,
      output: {
        format: 'iife',
        entryFileNames: fileName,
        assetFileNames: info =>
          info.names.some(n => n.endsWith('.css'))
            ? `static/css/${path.basename(fileName, '.js')}.css`
            : 'static/[name]-[hash][extname]'
      }
    }
  };
}

function targets(out: string): (Target & { name: string })[] {
  return [
    {
      name: 'locales',
      globals: {},
      outDir: path.join(out, 'lib'),
      // Library mode, so the entry's default export becomes the `locales` global.
      build: {
        lib: {
          entry: fromRoot('src/modules/Locales.ts'),
          formats: ['iife'],
          name: 'locales',
          fileName: () => 'locales.js'
        }
      }
    },
    {
      name: 'background',
      globals: {},
      outDir: path.join(out, 'background'),
      build: iife(fromRoot('src/background/Bootstrap.ts'), 'background.js')
    },
    {
      name: 'content script',
      outDir: path.join(out, 'content_scripts'),
      build: iife(fromRoot('src/content_scripts/main.ts'), 'app.js')
    },
    {
      name: 'options pages',
      globals: { ...SHARED_GLOBALS, dexie: 'Dexie' },
      root: fromRoot('src/options_page'),
      outDir: path.join(out, 'options_page'),
      build: {
        rolldownOptions: {
          input: {
            index: fromRoot('src/options_page/index.html'),
            downloads: fromRoot('src/options_page/downloads.html')
          }
        }
      }
    },
    {
      name: 'popup',
      root: fromRoot('src/popup_page'),
      outDir: path.join(out, 'popup_page'),
      build: { rolldownOptions: { input: fromRoot('src/popup_page/index.html') } }
    }
  ];
}

const isWithin = (parent: string, child: string) => {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};

// Follows links in the existing part of the path, so a junction to src/ is seen as src/.
function realPath(p: string) {
  const missing: string[] = [];
  while (!fs.existsSync(p) && path.dirname(p) !== p) {
    missing.unshift(path.basename(p));
    p = path.dirname(p);
  }
  return path.join(fs.realpathSync.native(p), ...missing);
}

// Identifies a directory however it is spelled; realpath keeps a UNC path (\\localhost\C$\…) as UNC.
function dirId(p: string) {
  const { dev, ino } = fs.statSync(p, { bigint: true });
  return ino ? `${dev}:${ino}` : null;
}

// The ids of p and its ancestors that exist.
const ancestorIds = (p: string) => {
  const ids: (string | null)[] = [];
  for (let dir = p; ; dir = path.dirname(dir)) {
    if (fs.existsSync(dir)) ids.push(dirId(dir));
    if (path.dirname(dir) === dir) return ids.filter(Boolean);
  }
};

// Written before anything is emptied and never removed, so only a directory this script built
// counts as an earlier build, even one that stopped partway.
const BUILD_MARKER = '.ptk-build';
// Files the OS drops into any folder it shows.
const OS_FILES = new Set(['desktop.ini', 'Thumbs.db', '.DS_Store']);

const isEmpty = (dir: string) =>
  fs.readdirSync(dir, { withFileTypes: true }).every(e => e.isFile() && OS_FILES.has(e.name));
const isPreviousBuild = (dir: string) =>
  fs.lstatSync(path.join(dir, BUILD_MARKER), { throwIfNoEntry: false })?.isFile();
const isDisposable = (dir: string) =>
  !fs.existsSync(dir) || (fs.statSync(dir).isDirectory() && (isEmpty(dir) || isPreviousBuild(dir)));

/** Vite's build.target for the browserslist floors. */
export function buildTarget(floors: BrowserFloors) {
  return [`chrome${floors.chrome}`, `firefox${floors.firefox}`];
}

/**
 * Vite's css options: Lightning CSS adds the vendor prefixes the floors need.
 * Its targets must be given, since Vite's default is its own baseline. Each is
 * `major << 16`, the encoding lightningcss's `browserslistToTargets` returns.
 */
export function cssOptions(floors: BrowserFloors) {
  const targets = { chrome: Number(floors.chrome) << 16, firefox: Number(floors.firefox) << 16 };
  return { transformer: 'lightningcss', lightningcss: { targets } } satisfies CSSOptions;
}

export class UnsafeOutDirError extends Error {}

/**
 * Whether `error`'s message is enough to print. A bundler error's already names the file and
 * shows the code, and its stack is the bundler's.
 */
export function isBuildError(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  const { errors, plugin, loc } = error as Error & { errors?: unknown; plugin?: unknown; loc?: unknown };
  return Boolean(error instanceof UnsafeOutDirError || errors || plugin || loc);
}

/**
 * The output directory is emptied first. Inside the repo only dist/ qualifies;
 * elsewhere only a missing or empty directory, or an earlier build.
 */
export function assertSafeOutDir(out: string, repoRoot = root) {
  const target = realPath(out);
  const repo = fs.realpathSync.native(repoRoot);
  const dist = path.join(repo, 'dist');
  const targetIds = ancestorIds(target);
  const has = (ids: (string | null)[], dir: string) => fs.existsSync(dir) && ids.includes(dirId(dir));
  // A dist/ link's id is whatever it points at, src/ or the repo itself.
  const distIsLink = fs.lstatSync(dist, { throwIfNoEntry: false })?.isSymbolicLink();

  const inRepo = isWithin(repo, target) || has(targetIds, repo);
  const holdsRepo = isWithin(target, repo) || has(ancestorIds(repo), target);
  const safe = inRepo
    ? isWithin(dist, target) || (!distIsLink && has(targetIds, dist))
    : !holdsRepo && isDisposable(target);

  if (!safe) {
    throw new UnsafeOutDirError(
      `Refusing to build into ${out}: it is emptied first. Use dist/, or an empty directory or earlier build outside the repo.`
    );
  }
}

// Exported for its spec: a failed delete must leave the marker, so the next build can retry.
export function emptyDir(dir: string) {
  const marker = path.join(dir, BUILD_MARKER);
  fs.mkdirSync(dir, { recursive: true });
  // Replaced, not rewritten, so a link planted there doesn't truncate what it points at.
  fs.rmSync(marker, { force: true });
  fs.writeFileSync(marker, '');
  for (const entry of fs.readdirSync(dir)) {
    if (entry !== BUILD_MARKER) fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
  }
}

function copyStatics(platform: Platform, out: string) {
  const statics = fromRoot('src/statics');

  fs.cpSync(statics, out, {
    recursive: true,
    // manifest.json is written below; remote/ is linked from GitHub, not packaged.
    filter: src => {
      const rel = path.relative(statics, src);
      return rel !== 'manifest.json' && rel.split(path.sep)[0] !== 'remote';
    }
  });

  fs.copyFileSync(fromRoot('node_modules/vue/dist/vue.global.prod.js'), path.join(out, 'lib/vue.global.prod.js'));
  fs.copyFileSync(
    fromRoot('node_modules/vue-i18n/dist/vue-i18n.global.prod.js'),
    path.join(out, 'lib/vue-i18n.global.prod.js')
  );

  // The same Dexie the background bundles, so both sides open the database with one version.
  const dexieOut = path.join(out, 'lib/dexie');
  fs.mkdirSync(dexieOut, { recursive: true });
  for (const file of ['dexie.min.js', 'dexie.min.js.map']) {
    fs.copyFileSync(fromRoot(`node_modules/dexie/dist/${file}`), path.join(dexieOut, file));
  }

  fs.copyFileSync(fromRoot('node_modules/jszip/dist/jszip.min.js'), path.join(out, 'lib/jszip.min.js'));

  const manifest = JSON.parse(fs.readFileSync(path.join(statics, 'manifest.json'), 'utf8'));
  const json = transformManifest(manifest, { platform, version: pkg.version, floors });
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(json));
}

// In watch mode build() returns as soon as the watcher starts. Resolves false if the first build failed.
function firstBuild(watcher: Rolldown.RolldownWatcher) {
  return new Promise<boolean>(resolve => {
    const onEvent = (event: Rolldown.RolldownWatcherEvent) => {
      if (event.code === 'END' || event.code === 'ERROR') {
        watcher.off('event', onEvent);
        resolve(event.code === 'END');
      }
    };
    watcher.on('event', onEvent);
  });
}

/** Returns the output directory and, in watch mode, the targets whose first build failed. */
export async function buildExtension({
  platform = 'chrome',
  watch = false,
  outDir
}: { platform?: Platform; watch?: boolean; outDir?: string } = {}) {
  const out = path.resolve(outDir || fromRoot(`dist/${platform}`));
  const failed: string[] = [];

  assertSafeOutDir(out);

  // Vite and @vitejs/plugin-vue decide dev or production from NODE_ENV, not `mode`,
  // so an inherited value (Vitest sets `test`) would change the build. This sets it
  // for the whole calling process.
  process.env.NODE_ENV = watch ? 'development' : 'production';

  emptyDir(out);
  copyStatics(platform, out);

  for (const { name, ...target } of targets(out)) {
    const result = await build(viteConfig({ platform, watch, ...target }));
    if (watch && !(await firstBuild(result as Rolldown.RolldownWatcher))) failed.push(name);
  }

  return { out, failed };
}

if (import.meta.main) {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      platform: { type: 'string', default: 'chrome' },
      watch: { type: 'boolean', default: false },
      'out-dir': { type: 'string' }
    }
  });

  if (values.platform !== 'chrome' && values.platform !== 'firefox') {
    console.error(`Unknown --platform=${values.platform}; expected chrome or firefox.`);
    process.exit(1);
  }

  const started = Date.now();
  let result;

  try {
    result = await buildExtension({ platform: values.platform, watch: values.watch, outDir: values['out-dir'] });
  } catch (error) {
    console.error(isBuildError(error) ? error.message : error);
    process.exit(1);
  }

  const into = path.relative(process.cwd(), result.out) || '.';

  if (result.failed.length) {
    console.error(`First build failed for: ${result.failed.join(', ')}. Watching for changes.`);
  } else {
    console.log(
      `Built ${values.platform} into ${into} in ${Date.now() - started} ms${values.watch ? '; watching for changes' : ''}.`
    );
  }
}
