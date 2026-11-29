/**
 * vite.config.mjs and playwright.config.js pick spec and coverage files by glob, and a file no
 * glob matches is skipped without failing anything. These check that every tracked spec, E2E test
 * and source file is picked up, and that every coverage threshold still covers a file.
 * Node's glob matcher stands in for Vitest's picomatch; they agree on every glob here.
 */
import { execFileSync } from 'child_process';
import path from 'path';
import playwright from '../playwright.config.js';
import config from '../vite.config.mjs';

const ROOT = path.resolve(__dirname, '..');
const TRACKED = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);

const matches = (file, globs = []) => globs.some(glob => path.posix.matchesGlob(file, glob));

/** The Vitest project that runs `file`, if any. */
const projectFor = file =>
  config.test.projects.find(({ test }) => matches(file, test.include) && !matches(file, test.exclude))?.test.name;

/** Whether Playwright runs `file`. */
const playwrightRuns = file =>
  file.startsWith(`${path.posix.normalize(playwright.testDir)}/`) && path.posix.matchesGlob(file, playwright.testMatch);

/** Whether `file` counts toward coverage. */
const covered = file => matches(file, config.test.coverage.include) && !matches(file, config.test.coverage.exclude);

describe('Vitest', () => {
  test.each(TRACKED.filter(file => /^test\/.*\.spec\.[cm]?[jt]s$/.test(file)))('runs %s', file => {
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
  test.each(TRACKED.filter(file => /^e2e\/.*\.e2e\.[cm]?[jt]s$/.test(file)))('runs %s', file => {
    expect(playwrightRuns(file)).toBe(true);
  });

  test.each(['e2e/x.e2e.js', 'e2e/x.e2e.ts'])('runs %s', file => {
    expect(playwrightRuns(file)).toBe(true);
  });
});

describe('coverage', () => {
  const sources = TRACKED.filter(
    file => /^src\/(?!statics\/).*\.([cm]?[jt]s|vue)$/.test(file) && !/\.d\.[cm]?ts$/.test(file)
  );

  test.each(sources)('counts %s', file => {
    expect(covered(file)).toBe(true);
  });

  test.each([
    ['src/x.js', true],
    ['src/x.ts', true],
    ['src/x.vue', true],
    ['src/x.d.ts', false],
    ['src/statics/lib/x.js', false]
  ])('counts %s: %s', (file, expected) => {
    expect(covered(file)).toBe(expected);
  });

  // A floor whose glob matches nothing passes without measuring anything.
  test.each(Object.keys(config.test.coverage.thresholds).filter(key => key.includes('/')))('%s covers a file', glob => {
    expect(sources.filter(file => covered(file) && path.posix.matchesGlob(file, glob))).not.toEqual([]);
  });
});
