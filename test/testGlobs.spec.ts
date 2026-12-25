/**
 * vite.config.mjs, playwright.config.js and mise.toml's Firefox E2E task pick their files by glob,
 * and a file no glob matches is skipped without failing anything. These check that every spec,
 * E2E test and source file in the checkout is picked up, and that every coverage threshold still
 * covers a file. Node's glob matcher stands in for Vitest's picomatch; they agree on every glob here.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import playwright from '../playwright.config.js';
import { viteConfig } from '../scripts/build.mjs';
import viteOptions from '../vite.config.mjs';

/** The parts of the Vite config read here, which its own type leaves optional. */
const config = viteOptions as unknown as {
  resolve: { extensions: string[] };
  test: {
    projects: { test: { name: string; include: string[]; exclude?: string[] } }[];
    coverage: { include: string[]; exclude: string[]; thresholds: Record<string, unknown> };
  };
};

const ROOT = path.resolve(__dirname, '..');
// Untracked files too, so a spec written but not yet added is checked locally.
const FILES = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  cwd: ROOT,
  encoding: 'utf8'
})
  .split('\0')
  .filter(file => file && fs.existsSync(path.join(ROOT, file)));

const matches = (file: string, globs: string[] = []) => globs.some(glob => path.posix.matchesGlob(file, glob));

/** The files whose paths match `pattern`, failing rather than leaving a test.each empty. */
function filesLike(pattern: RegExp) {
  const found = FILES.filter(file => pattern.test(file));
  if (!found.length) throw new Error(`No file matches ${pattern}`);
  return found;
}

/** The Vitest project that runs `file`, if any. */
const projectFor = (file: string) =>
  config.test.projects.find(({ test }) => matches(file, test.include) && !matches(file, test.exclude))?.test.name;

/** Whether Playwright runs `file`. */
const playwrightRuns = (file: string) =>
  file.startsWith(`${path.posix.normalize(playwright.testDir!)}/`) &&
  path.posix.matchesGlob(file, playwright.testMatch as string);

/** The glob `mise run test:e2e:firefox` passes to `node --test`. */
const firefoxGlob = (() => {
  const task = fs
    .readFileSync(path.join(ROOT, 'mise.toml'), 'utf8')
    .match(/^\[tasks\."test:e2e:firefox"\]\n(?:(?!\[).*\n)*?run = 'node --test[^"\n]*"([^"]+)"/m);
  if (!task)
    throw new Error('No `run = \'node --test ... "<glob>"\'` line under [tasks."test:e2e:firefox"] in mise.toml');
  return task[1];
})();

/** Whether Vitest, Playwright or the Firefox suite runs `file`. */
const anyRunnerRuns = (file: string) =>
  Boolean(projectFor(file)) || playwrightRuns(file) || path.posix.matchesGlob(file, firefoxGlob);

// Catches a test named for the wrong runner (`test/x.test.ts`, `e2e/x.spec.ts`), which no runner picks up.
describe('every test file', () => {
  test.each(filesLike(/(^|\/)[^/]+\.(spec|test|e2e)\.[cm]?[jt]sx?$/))('runs %s', file => {
    expect(anyRunnerRuns(file)).toBe(true);
  });

  test.each(['test/x.test.ts', 'e2e/x.spec.ts', 'e2e/x.test.ts', 'e2e-firefox/x.spec.mjs'])('misses %s', file => {
    expect(anyRunnerRuns(file)).toBe(false);
  });
});

/** Whether `file` counts toward coverage. */
const covered = (file: string) =>
  matches(file, config.test.coverage.include) && !matches(file, config.test.coverage.exclude);

describe('Vitest', () => {
  test.each(filesLike(/^test\/.*\.spec\.[cm]?[jt]s$/))('runs %s', file => {
    expect(projectFor(file)).toBeDefined();
  });

  test.each([
    ['test/x.spec.js', 'unit'],
    ['test/x.spec.ts', 'unit'],
    ['test/components/x.spec.js', 'components'],
    ['test/components/x.spec.ts', 'components']
  ])('runs %s in %s', (file, project) => {
    expect(projectFor(file)).toBe(project);
  });
});

describe('Playwright', () => {
  test.each(filesLike(/^e2e\/.*\.e2e\.[cm]?[jt]s$/))('runs %s', file => {
    expect(playwrightRuns(file)).toBe(true);
  });

  test.each(['e2e/x.e2e.js', 'e2e/x.e2e.ts'])('runs %s', file => {
    expect(playwrightRuns(file)).toBe(true);
  });
});

describe('Firefox E2E', () => {
  test.each(filesLike(/^e2e-firefox\/.*\.test\.[cm]?[jt]s$/))('runs %s', file => {
    expect(path.posix.matchesGlob(file, firefoxGlob)).toBe(true);
  });

  test.each([
    ['e2e-firefox/x.test.mjs', true],
    ['e2e-firefox/x.test.ts', true],
    ['e2e-firefox/firefox.mjs', false]
  ])('runs %s: %s', (file, expected) => {
    expect(path.posix.matchesGlob(file, firefoxGlob)).toBe(expected);
  });
});

describe('coverage', () => {
  const sources = filesLike(/^src\/(?!statics\/).*\.([cm]?[jt]s|vue)$/).filter(file => !/\.d\.[cm]?ts$/.test(file));

  test.each(sources)('counts %s', file => {
    expect(covered(file)).toBe(true);
  });

  test.each([
    ['src/x.js', true],
    ['src/x.mjs', true],
    ['src/x.ts', true],
    ['src/x.mts', true],
    ['src/x.vue', true],
    ['src/x.d.ts', false],
    ['src/x.d.mts', false],
    ['src/statics/lib/x.js', false]
  ])('counts %s: %s', (file, expected) => {
    expect(covered(file)).toBe(expected);
  });

  // A floor whose glob matches nothing passes without measuring anything.
  test.each(Object.keys(config.test.coverage.thresholds).filter(key => key.includes('/')))('%s covers a file', glob => {
    expect(sources.filter(file => covered(file) && path.posix.matchesGlob(file, glob))).not.toEqual([]);
  });
});

// Tests resolve extensionless imports as the build does, TypeScript included.
test('resolves the same extensions as the build', () => {
  const build = viteConfig({ platform: 'chrome', watch: false, outDir: 'dist/chrome', build: {} });

  expect(config.resolve.extensions).toEqual(build.resolve.extensions);
  expect(build.resolve.extensions).toEqual(expect.arrayContaining(['.ts', '.mts']));
});
