/**
 * .claude/hooks/related-tests.js runs the specs related to each file Claude
 * edits. `vitest related` follows imports only, so the hook names the specs
 * that read their inputs with fs. These check that table and run the hook.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { READ_BY, relatedArgs } from '../.claude/hooks/related-tests.js';

const ROOT = path.resolve(__dirname, '..');
const HOOK = path.join(ROOT, '.claude/hooks/related-tests.js');

describe('relatedArgs', () => {
  test.each([
    [
      'source',
      'src/modules/Util/index.js',
      [
        'src/modules/Util/index.js',
        'test/i18nKeys.spec.ts',
        'test/components/vuetifyRegistration.spec.ts',
        'test/components/iconAliases.spec.ts',
        'test/testGlobs.spec.ts'
      ]
    ],
    [
      'TypeScript source',
      'src/modules/Util/index.ts',
      [
        'src/modules/Util/index.ts',
        'test/i18nKeys.spec.ts',
        'test/components/vuetifyRegistration.spec.ts',
        'test/components/iconAliases.spec.ts',
        'test/testGlobs.spec.ts'
      ]
    ],
    [
      'a declaration file',
      'src/types/globals.d.ts',
      [
        'src/types/globals.d.ts',
        'test/i18nKeys.spec.ts',
        'test/components/vuetifyRegistration.spec.ts',
        'test/components/iconAliases.spec.ts',
        'test/testGlobs.spec.ts'
      ]
    ],
    [
      'a component',
      'src/popup_page/App.vue',
      [
        'src/popup_page/App.vue',
        'test/i18nKeys.spec.ts',
        'test/components/vuetifyRegistration.spec.ts',
        'test/components/iconAliases.spec.ts',
        'test/testGlobs.spec.ts'
      ]
    ],
    ['an imported JSON file', 'src/statics/histories.json', ['src/statics/histories.json']],
    ['a spec', 'test/NameFormatter.spec.js', ['test/NameFormatter.spec.js', 'test/testGlobs.spec.ts']],
    ['a TypeScript spec', 'test/NameFormatter.spec.ts', ['test/NameFormatter.spec.ts', 'test/testGlobs.spec.ts']],
    ['a fixture', 'test/fixtures/pixiv/illust.json', ['test/fixtures/pixiv/illust.json']],
    ['a script', 'scripts/ciChanges.mjs', ['scripts/ciChanges.mjs']],
    ['a TypeScript script', 'scripts/build.ts', ['scripts/build.ts']],
    [
      'a locale',
      'src/statics/_locales/zh_CN/messages.json',
      ['src/statics/_locales/zh_CN/messages.json', 'test/i18nKeys.spec.ts']
    ],
    ['a change history', 'src/statics/HISTORY_en-US', ['test/components/ChangeLog.spec.ts']],
    ['a tsconfig project', 'tsconfig.test-worker.json', ['test/ciChanges.spec.ts']],
    [
      'the manifest',
      'src/statics/manifest.json',
      ['src/statics/manifest.json', 'test/manifest.spec.ts', 'test/releaseFirefox.spec.ts']
    ],
    [
      'package.json',
      'package.json',
      [
        'test/components/ChangeLog.spec.ts',
        'test/engines.spec.ts',
        'test/manifest.spec.ts',
        'test/onlyPnpm.spec.ts',
        'test/toolchainPins.spec.ts'
      ]
    ],
    ['the script onlyPnpm spawns', 'scripts/only-pnpm.js', ['scripts/only-pnpm.js', 'test/onlyPnpm.spec.ts']],
    ['the pnpm lockfile', 'pnpm-lock.yaml', ['test/engines.spec.ts', 'test/toolchainPins.spec.ts']],
    ['the pnpm workspace', 'pnpm-workspace.yaml', ['test/toolchainPins.spec.ts']],
    [
      'the mise config',
      'mise.toml',
      ['test/miseTasks.spec.ts', 'test/testGlobs.spec.ts', 'test/toolchainPins.spec.ts']
    ],
    ['the Vite+ config', 'vite.config.mjs', ['test/testGlobs.spec.ts']],
    ['the Playwright config', 'playwright.config.js', ['test/testGlobs.spec.ts']],
    ['the mise lockfile', 'mise.lock', ['test/toolchainPins.spec.ts']],
    ['the CI workflow', '.github/workflows/ci.yml', ['test/ciChanges.spec.ts']],
    ['an E2E test', 'e2e/illust.e2e.js', ['test/ciChanges.spec.ts', 'test/testGlobs.spec.ts']],
    ['an E2E helper', 'e2e/fakePixivRoutes.js', ['test/ciChanges.spec.ts']],
    ['a Firefox E2E test', 'e2e-firefox/downloads.test.mjs', ['test/ciChanges.spec.ts', 'test/testGlobs.spec.ts']],
    ['the Vite+ config in TypeScript', 'vite.config.ts', ['test/testGlobs.spec.ts']],
    ['this hook', '.claude/hooks/related-tests.js', ['test/relatedTestsHook.spec.ts']],
    [
      'the settings reminder hook',
      '.claude/hooks/settings-migration-reminder.js',
      ['test/settingsMigrationReminder.spec.ts']
    ],
    ['docs', 'docs/testing.md', []],
    ['markdown under test/', 'test/fixtures/README.md', []],
    ['the MCP release guard', '.claude/hooks/no-mcp-release.js', ['test/noMcpRelease.spec.ts']],
    ['the Claude settings', '.claude/settings.json', ['test/noMcpRelease.spec.ts']],
    ['agent config', '.claude/agents/cross-browser-reviewer.md', []]
  ])('%s', (_, file, expected) => {
    expect(relatedArgs(file)).toEqual(expected);
  });
});

test.each([...new Set((READ_BY as [RegExp, string[]][]).flatMap(([, specs]) => specs))])('%s exists', spec => {
  expect(fs.existsSync(path.join(ROOT, spec))).toBe(true);
});

describe('the hook', () => {
  const hook = (input: string) => spawnSync(process.execPath, [HOOK], { input, encoding: 'utf8', timeout: 60000 });
  const edit = (file: string) => JSON.stringify({ tool_input: { file_path: path.join(ROOT, file) } });

  test.each([
    ['input that is not JSON', 'not json'],
    ['a tool call without a file', JSON.stringify({ tool_input: {} })],
    ['a file no spec depends on', edit('docs/testing.md')],
    [
      'a file outside any checkout',
      JSON.stringify({ tool_input: { file_path: path.join(path.parse(ROOT).root, 'nowhere.js') } })
    ]
  ])('does nothing for %s', (_, input) => {
    const result = hook(input);

    expect(result.status).toBe(0);
    expect(result.stdout + result.stderr).toBe('');
  });
});

/** Marks `root` as a checkout of this repo, which the hook requires before it runs anything. */
function withHook(root: string) {
  fs.mkdirSync(path.join(root, '.claude/hooks'), { recursive: true });
  fs.writeFileSync(path.join(root, '.claude/hooks/related-tests.js'), '');
}

/** Writes a stub Vitest package into `dir` under `root`. */
function stubVitest(root: string, dir: string, script: string) {
  fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(
    path.join(root, dir, 'package.json'),
    JSON.stringify({ name: 'vitest', bin: { vitest: './vitest.mjs' } })
  );
  fs.writeFileSync(path.join(root, dir, 'vitest.mjs'), script);
}

// pnpm's layout: node_modules/vite-plus links to its real path, beside its own vitest.
const VITE_PLUS_STORE = 'node_modules/.pnpm/vite-plus@1.0.0/node_modules';

/** Lays out a Vite+ checkout's node_modules as pnpm does, with `script` as its Vitest. */
function vitePlusCheckout(root: string, script: string) {
  fs.mkdirSync(path.join(root, VITE_PLUS_STORE, 'vite-plus'), { recursive: true });
  stubVitest(root, `${VITE_PLUS_STORE}/vitest`, script);
  fs.symlinkSync(path.join(root, VITE_PLUS_STORE, 'vite-plus'), path.join(root, 'node_modules/vite-plus'), 'junction');
}

// A checkout whose Vitest is a stub that records its arguments, and fails when told to.
// A Vite+ checkout runs the Vitest that vite-plus depends on; an older one, its own.
describe.each([
  ['a Vite+ checkout', 'vite.config.mjs', vitePlusCheckout],
  ['a Vite+ checkout with a TypeScript config', 'vite.config.ts', vitePlusCheckout],
  ['a Vite+ checkout with an .mts config', 'vite.config.mts', vitePlusCheckout],
  ['a Vite+ checkout with a .js config', 'vite.config.js', vitePlusCheckout],
  ['a Vite+ checkout with a .cts config', 'vite.config.cts', vitePlusCheckout],
  [
    'a checkout from before Vite+',
    'vitest.config.mjs',
    (root: string, script: string) => stubVitest(root, 'node_modules/vitest', script)
  ]
])('the hook on %s', (_, config, install) => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-related-tests-'));
    fs.writeFileSync(path.join(root, config), '');
    withHook(root);
    install(
      root,
      `
      import fs from 'node:fs';
      fs.writeFileSync('argv.json', JSON.stringify(process.argv.slice(2)));
      if (fs.existsSync('fail')) {
        console.log('FAIL test/i18nKeys.spec.ts');
        process.exit(1);
      }
    `
    );
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  const hook = (file: string) =>
    spawnSync(process.execPath, [HOOK], {
      input: JSON.stringify({ tool_input: { file_path: path.join(root, file) } }),
      encoding: 'utf8',
      timeout: 30000
    });
  const argv = () => JSON.parse(fs.readFileSync(path.join(root, 'argv.json'), 'utf8'));

  test('passes the file and the specs that read it to vitest related', () => {
    const result = hook('src/statics/_locales/en/messages.json');

    expect(result.status).toBe(0);
    expect(argv()).toEqual([
      'related',
      'src/statics/_locales/en/messages.json',
      'test/i18nKeys.spec.ts',
      '--run',
      '--coverage.enabled=false',
      '--passWithNoTests'
    ]);
  });

  test('passes only the specs for a file Vitest cannot trace', () => {
    hook('src/statics/HISTORY_en-US');

    expect(argv().slice(0, 2)).toEqual(['related', 'test/components/ChangeLog.spec.ts']);
  });

  test('exits 2 with the output when a spec fails', () => {
    fs.writeFileSync(path.join(root, 'fail'), '');
    const result = hook('src/statics/HISTORY_en-US');

    expect(result.status).toBe(2);
    expect(result.stderr.trim()).toMatch(
      /^Related Vitest specs failed for src\/statics\/HISTORY_en-US:\nFAIL test\/i18nKeys\.spec\.ts$/
    );
  });

  test('skips, and says so, before pnpm install', () => {
    fs.rmSync(path.join(root, 'node_modules'), { recursive: true });
    const result = hook('src/statics/HISTORY_en-US');

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).systemMessage).toMatch(
      /^related-tests: skipped, no node_modules in .* \(run pnpm install\)$/
    );
  });
});

// After a pull brings in Vite+ but before `pnpm install`, the old Vitest can't load vite.config.mjs.
test('the hook skips a Vite+ checkout whose node_modules predates Vite+', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-related-tests-'));

  try {
    fs.writeFileSync(path.join(root, 'vite.config.mjs'), '');
    withHook(root);
    stubVitest(root, 'node_modules/vitest', `require('fs').writeFileSync('ran', ''); process.exit(1);`);
    const result = spawnSync(process.execPath, [HOOK], {
      input: JSON.stringify({ tool_input: { file_path: path.join(root, 'src/statics/HISTORY_en-US') } }),
      encoding: 'utf8',
      timeout: 30000
    });

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).systemMessage).toMatch(
      /^related-tests: skipped, no node_modules in .* \(run pnpm install\)$/
    );
    expect(fs.existsSync(path.join(root, 'ran'))).toBe(false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// Project hooks fire for every edit in the session, including files in other repos.
test('the hook leaves alone a repo with a vite.config but without this hook', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-related-tests-'));

  try {
    fs.writeFileSync(path.join(root, 'vite.config.ts'), '');
    vitePlusCheckout(root, `import fs from 'node:fs'; fs.writeFileSync('ran', ''); process.exit(1);`);
    const result = spawnSync(process.execPath, [HOOK], {
      input: JSON.stringify({ tool_input: { file_path: path.join(root, 'src/index.ts') } }),
      encoding: 'utf8',
      timeout: 30000
    });

    expect(result.status).toBe(0);
    expect(result.stdout + result.stderr).toBe('');
    expect(fs.existsSync(path.join(root, 'ran'))).toBe(false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
