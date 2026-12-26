import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite-plus';
import { thirdPartyVersionsDefine } from './scripts/thirdPartyVersions.mts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  // `mise run lint` runs Oxlint over this with --deny-warnings. Oxlint's
  // default rules, except where noted.
  lint: {
    // .gitignore's paths are skipped too. .agents and .cursor are links to .claude.
    ignorePatterns: ['src/statics/lib/**', '.agents/**', '.cursor/**'],
    rules: {
      // Parameters document a method's signature, overrides' included, and a
      // catch binding names what was caught.
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-unused-expressions': ['warn', { allowShortCircuit: true, allowTernary: true }],
      // new Array(n) preallocates on purpose.
      'unicorn/no-new-array': 'off'
    },
    overrides: [
      // Playwright reads a fixture's dependencies from its destructuring, so a
      // fixture with none has to take `{}`.
      { files: ['e2e/**'], rules: { 'no-empty-pattern': 'off' } },
      // Pixiv Comic's own decrypter, kept as close to its minified source as possible.
      { files: ['src/modules/Parser/PixivComic/ImageDecrypteCore.js'], rules: { 'no-unused-expressions': 'off' } }
    ]
  },
  // Oxfmt; `mise run fmt` writes it, and `mise run lint` fails on a file it would change.
  // Code only, not config or prose: JSON indentation varies, and tools rewrite some of it.
  // Indentation and line endings come from .editorconfig.
  fmt: {
    singleQuote: true,
    printWidth: 120,
    trailingComma: 'none',
    arrowParens: 'avoid',
    ignorePatterns: [
      '**/*.{json,jsonc,json5,code-workspace,toml,yml,yaml,md,mdx,markdown}',
      'src/statics/lib/**',
      // Kept close to its minified source, as for lint above.
      'src/modules/Parser/PixivComic/ImageDecrypteCore.js',
      '.agents/**',
      '.cursor/**'
    ]
  },
  plugins: [vue()],
  // scripts/build.mts defines PRESET_BROWSER per platform.
  define: { PRESET_BROWSER: JSON.stringify('chrome'), ...thirdPartyVersionsDefine(here('.')) },
  resolve: {
    // Extensionless .vue imports, as in scripts/build.mts.
    extensions: ['.mjs', '.js', '.mts', '.ts', '.json', '.vue'],
    alias: [
      // Before `@`, which would otherwise claim it.
      { find: /^@\/modules\/Extension\/browser$/, replacement: here('test/doubles/browser.ts') },
      { find: /^@@\//, replacement: here('src/options_page/') },
      { find: /^@\//, replacement: here('src/') },
      // scripts/build.mts reads `locales` from a global.
      { find: /^locales$/, replacement: here('test/doubles/locales.ts') },
      { find: /^vue-virtual-scroller$/, replacement: here('test/doubles/vueVirtualScroller.ts') }
    ]
  },
  test: {
    globals: true,
    // Vuetify's components import their own CSS, which Node can't load, so Vite
    // has to transform it rather than hand it to Node.
    server: { deps: { inline: ['vuetify'] } },
    setupFiles: ['test/setup/extensionGlobals.ts'],
    coverage: {
      enabled: true,
      provider: 'v8',
      include: ['src/**/*.{js,mjs,ts,mts,vue}'],
      exclude: ['src/statics/lib/**', 'src/**/*.d.{ts,mts,cts}'],
      reporter: ['text', 'lcov'],
      // A ratchet: each floor sits just under the measured number. A glob pools
      // its files unless it sets perFile, and every file also counts toward the
      // global numbers. Raise a floor when coverage rises; lower one
      // only with a reason in the PR. See docs/testing.md.
      thresholds: {
        statements: 80,
        branches: 77,
        functions: 80,
        lines: 80,
        'src/modules/Db/**': { statements: 99, branches: 90, functions: 100, lines: 99 },
        'src/options_page/modules/**': { statements: 82, branches: 66, functions: 82, lines: 82 },
        'src/options_page/services/**': { statements: 84, branches: 77, functions: 76, lines: 85 },
        'src/modules/Net/**': { statements: 95, branches: 81, functions: 100, lines: 95 },
        'src/modules/Util/**': { statements: 99, branches: 99, functions: 100, lines: 99 },
        'src/modules/Parser/**': { statements: 92, branches: 85, functions: 85, lines: 92 },
        'src/content_scripts/components/**': { statements: 95, branches: 90, functions: 92, lines: 95 },
        'src/content_scripts/UIApplication.{js,ts}': { statements: 100, branches: 100, functions: 100, lines: 100 },
        // Per file. Options.vue's one branch is a v-if="false", and
        // DiagnosisMessages.vue sits well below the rest, so each has its own floor.
        'src/options_page/components/!(Options|DiagnosisMessages).vue': {
          statements: 90,
          branches: 85,
          functions: 81,
          lines: 90,
          perFile: true
        },
        'src/options_page/components/Options.vue': { statements: 100, branches: 0, functions: 100, lines: 100 },
        'src/options_page/components/DiagnosisMessages.vue': {
          statements: 80,
          branches: 100,
          functions: 62,
          lines: 76
        },
        'src/options_page/Index.vue': { statements: 98, branches: 97, functions: 97, lines: 98 },
        'src/options_page/Downloads.vue': { statements: 83, branches: 86, functions: 87, lines: 84 },
        'src/options_page/components/options/**': { statements: 88, branches: 96, functions: 83, lines: 88 }
      }
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['test/**/*.spec.{js,ts}'],
          exclude: ['test/components/**']
        }
      },
      {
        extends: true,
        test: {
          name: 'components',
          environment: 'jsdom',
          include: ['test/components/**/*.spec.{js,ts}'],
          setupFiles: ['test/setup/jsdomGlobals.ts']
        }
      }
    ]
  }
});
