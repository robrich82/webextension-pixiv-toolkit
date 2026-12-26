/**
 * scripts/ciChanges.mts decides which CI jobs a pull request runs. These
 * check its rules, that they keep up with what each suite imports and reads,
 * that ci.yml wires each job to its output, and the CLI against a real merge
 * commit like the one CI checks out.
 */
import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { JOBS, jobsFor } from '../scripts/ciChanges.mts';
import type { Job } from '../scripts/ciChanges.mts';

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts/ciChanges.mts');
const TRACKED = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);

/** Every job but `renovate`, which no shared test input feeds. */
const SUITES = JOBS.filter(job => job !== 'renovate');

/** The jobs `jobsFor` turns on, for terse expectations. */
const on = (paths: string[]) =>
  Object.entries(jobsFor(paths))
    .filter(([, run]) => run)
    .map(([job]) => job);

describe('jobsFor', () => {
  test.each([
    ['docs', ['docs/testing.md', 'docs/img/shot.png'], []],
    ['markdown outside src/', ['README.md', '.github/pull_request_template.md'], []],
    ['agent config', ['.claude/settings.local.json', '.cursor/rules/x.mdc', '.agents', '.mcp.json'], []],
    ['the blame ignore list', ['.git-blame-ignore-revs'], []],
    ['.gitignore, which Oxlint follows', ['.gitignore'], ['lint']],
    ['.editorconfig, which Oxfmt follows', ['.editorconfig'], ['lint']],
    ['a skill template', ['.claude/skills/add-settings-migration/template.js'], ['lint']],
    ['a skill helper in TypeScript', ['.claude/skills/x/helper.ts'], ['lint']],
    ['a nested .gitignore, which Oxlint also follows', ['.claude/skills/.gitignore', 'docs/.gitignore'], ['lint']],
    ['Renovate config', ['renovate.json'], ['test', 'renovate']],
    ['nothing', [], []],
    ['a unit test', ['test/NameFormatter.spec.js'], ['test', 'lint', 'typecheck']],
    ['a unit test in TypeScript', ['test/NameFormatter.spec.ts'], ['test', 'lint', 'typecheck']],
    ['markdown among the unit tests', ['test/components/README.md'], ['test', 'lint', 'typecheck']],
    ['the Vite+ config', ['vite.config.ts'], ['test', 'lint', 'typecheck']],
    ['the related-tests hook', ['.claude/hooks/related-tests.js'], ['test', 'lint', 'typecheck']],
    ['another hook', ['.claude/hooks/other.js'], ['test', 'lint', 'typecheck']],
    ['the Claude settings', ['.claude/settings.json'], ['test', 'lint']],
    ['a test fixture', ['test/fixtures/pixiv/illust.json'], SUITES],
    ['the fixtures README', ['test/fixtures/README.md'], SUITES],
    ['a probe helper', ['test/helpers/probeGif.mjs'], SUITES],
    ['a Chromium E2E test', ['e2e/illust.e2e.js'], ['test', 'build', 'e2e_chrome', 'lint', 'typecheck']],
    ['markdown in an E2E suite', ['e2e/README.md'], ['test', 'build', 'e2e_chrome', 'lint', 'typecheck']],
    ['the Playwright config', ['playwright.config.js'], ['test', 'build', 'e2e_chrome', 'lint', 'typecheck']],
    [
      'the Playwright config in TypeScript',
      ['playwright.config.ts'],
      ['test', 'build', 'e2e_chrome', 'lint', 'typecheck']
    ],
    ['the shared pixiv routes', ['e2e/fakePixivRoutes.js'], SUITES],
    ['the fake pixiv proxy both suites use', ['e2e-firefox/fakePixiv.mjs'], SUITES],
    ['the shared pixiv routes in TypeScript', ['e2e/fakePixivRoutes.ts'], SUITES],
    ['the fake pixiv proxy in TypeScript', ['e2e-firefox/fakePixiv.ts'], SUITES],
    ['a Firefox E2E test', ['e2e-firefox/downloads.test.mjs'], ['test', 'build', 'e2e_firefox', 'lint', 'typecheck']],
    [
      'docs plus a Firefox E2E test',
      ['docs/testing.md', 'e2e-firefox/bidi.mjs'],
      ['test', 'build', 'e2e_firefox', 'lint', 'typecheck']
    ],
    ['source', ['src/modules/Util/index.js'], JOBS],
    ['TypeScript source', ['src/modules/Util/index.ts'], JOBS],
    ['a declaration file', ['src/types/build.d.ts'], JOBS],
    ['the TypeScript project tsconfig.json', ['tsconfig.json'], JOBS],
    ['the TypeScript project tsconfig.base.json', ['tsconfig.base.json'], JOBS],
    ['the TypeScript project tsconfig.app.json', ['tsconfig.app.json'], JOBS],
    ['the TypeScript project tsconfig.worker.json', ['tsconfig.worker.json'], JOBS],
    ['the TypeScript project tsconfig.test.json', ['tsconfig.test.json'], JOBS],
    ['the TypeScript project tsconfig.test-worker.json', ['tsconfig.test-worker.json'], JOBS],
    ['the TypeScript project tsconfig.e2e.json', ['tsconfig.e2e.json'], JOBS],
    ['the TypeScript project tsconfig.node.json', ['tsconfig.node.json'], JOBS],
    ['the vue-tsc wrapper', ['scripts/vue-tsc.mts'], JOBS],
    ['shipped markdown', ['src/statics/help.md'], JOBS],
    ['a name that only starts like docs', ['docs-gen/build.js', '.claude-plugin/x.js'], JOBS],
    ['the rules themselves', ['scripts/ciChanges.mts'], JOBS],
    ['the CI workflow', ['.github/workflows/ci.yml'], JOBS],
    ['the setup action', ['.github/actions/setup/action.yml'], JOBS],
    ['the lockfile', ['pnpm-lock.yaml'], JOBS],
    ['a path no rule knows', ['newdir/thing.js'], JOBS]
  ])('%s', (_, paths, expected) => {
    expect(on(paths)).toEqual(expected);
  });
});

/** A repo-relative path, forward slashes. */
const relative = (absolute: string) => path.relative(ROOT, absolute).split(path.sep).join('/');

/**
 * Tracked files at `target`: the file itself, an import without its extension, a `.js` import of
 * the `.ts` file beside it, or everything under a directory.
 */
function trackedAt(target: string) {
  const file = [
    ...['', '.js', '.mjs', '.cjs', '.ts', '.mts', '.cts'].map(ext => target + ext),
    target.replace(/\.([cm]?)js$/, '.$1ts')
  ].find(candidate => TRACKED.includes(candidate));
  return file ? [file] : TRACKED.filter(tracked => tracked.startsWith(`${target}/`));
}

/**
 * Tracked files `file` references: relative string literals (a template
 * literal up to its first `${`), and path.join/path.resolve from __dirname
 * (its leading literal arguments). A reference that names nothing falls back to
 * its directory when it may be a prefix of the real path.
 */
function referencedBy(file: string) {
  const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const refs: [absolute: string, prefix: boolean][] = [];
  for (const [, quote, spec, end] of source.matchAll(/(['"`])(\.\.?\/[^'"`\n]*?)(['"`]|\$\{)/g)) {
    if (end === quote || end === '${') refs.push([path.resolve(ROOT, path.dirname(file), spec), end === '${']);
  }
  for (const [, args] of source.matchAll(
    /path\.(?:join|resolve)\(\s*(?:__dirname|import\.meta\.dirname)((?:\s*,\s*(['"])[^'"\n]*\2)*)/g
  )) {
    const segments = [...args.matchAll(/(['"])([^'"\n]*)\1/g)].map(([, , segment]) => segment);
    refs.push([path.resolve(ROOT, path.dirname(file), ...segments), true]);
  }
  return refs.flatMap(([absolute, prefix]) => {
    const target = relative(absolute);
    if (target.startsWith('..') || target.startsWith('dist/') || target === 'dist') return [];
    const found = trackedAt(target);
    return found.length || !prefix ? found : trackedAt(relative(path.dirname(absolute)));
  });
}

/** Every tracked file reachable from `start`, following references through JS and TS files. */
function reachableFrom(start: string[]) {
  const seen = new Set<string>();
  const queue = [...start];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (/\.[cm]?[jt]s$/.test(file)) queue.push(...referencedBy(file));
  }
  return [...seen];
}

describe.each<[name: string, job: Job, roots: string[], expected: string[]]>([
  [
    'the Chromium E2E suite',
    'e2e_chrome',
    ['e2e/', 'playwright.config.js'],
    ['test/helpers/probeGif.mjs', 'test/fixtures/', 'e2e-firefox/fakePixiv.mjs']
  ],
  [
    'the Firefox E2E suite',
    'e2e_firefox',
    ['e2e-firefox/'],
    ['e2e/fakePixivRoutes.js', 'test/helpers/probeVideo.mjs', 'test/fixtures/']
  ],
  ['the unit suite', 'test', ['test/', 'vite.config.ts'], ['src/', 'scripts/ciChanges.mts']]
])('%s', (_, job, roots, expected) => {
  const start = TRACKED.filter(file =>
    roots.some(root => (root.endsWith('/') ? file.startsWith(root) : file === root))
  );
  const reached = reachableFrom(start);

  // A renamed root would otherwise drop out of `start` without failing anything.
  test('starts from roots that exist', () => {
    expect(roots.filter(root => !root.endsWith('/') && !TRACKED.includes(root))).toEqual([]);
  });

  test('finds the files it is known to reach', () => {
    for (const prefix of expected) expect(reached.some(file => file.startsWith(prefix))).toBe(true);
  });

  test(`a change to anything it reaches runs ${job}`, () => {
    expect(reached.filter(file => !jobsFor([file])[job])).toEqual([]);
  });
});

// Oxfmt 0.79's code types; vite.config.ts skips its config and prose ones.
const CHECKED = /\.([cm]?[jt]sx?|vue|s?css|less|x?html?|graphql|gql|hbs|handlebars)$/;

test.each([
  'docs/a.js',
  'docs/x/a.vue',
  'docs/a.css',
  '.claude/skills/x/a.less',
  '.claude/skills/x/a.htm',
  '.claude/skills/x/a.xhtml',
  '.claude/skills/x/q.graphql',
  '.claude/skills/x/t.hbs'
])('%s, which Oxlint or Oxfmt checks, runs lint', file => {
  expect(CHECKED.test(file)).toBe(true);
  expect(jobsFor([file]).lint).toBe(true);
});

test('a change to any file Oxlint or Oxfmt checks runs lint', () => {
  const linted = TRACKED.filter(file => CHECKED.test(file));

  expect(linted.length).toBeGreaterThan(0);
  expect(linted.filter(file => !jobsFor([file]).lint)).toEqual([]);
});

interface TsConfig {
  references?: { path: string }[];
  files?: string[];
  include?: string[];
  exclude?: string[];
  compilerOptions?: { paths?: Record<string, string[]> };
}

/** A tsconfig file, without the line comments JSON doesn't allow. */
const tsconfig = (file: string): TsConfig =>
  JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^\s*\/\/.*$/gm, ''));

describe('the type check', () => {
  const projects = tsconfig('tsconfig.json').references!.map(({ path: file }) => ({ file, ...tsconfig(file) }));
  const projectsOf = (file: string) =>
    projects.filter(
      ({ include = [], exclude = [] }) =>
        include.some(glob => path.posix.matchesGlob(file, glob)) &&
        !exclude.some(glob => path.posix.matchesGlob(file, glob))
    );
  const inProject = (file: string) => projectsOf(file).length > 0;

  // inProject reads each project's own include, so one inherited through extends, or a `./`-prefixed or
  // bare-directory entry that tsc reads differently, would leave it matching nothing.
  test.each(projects.map(project => [project.file, project] as const))(
    '%s names its own include globs',
    (_, project) => {
      expect(project.files).toBeUndefined();
      expect(project.include?.length).toBeGreaterThan(0);
      expect(project.include!.filter(glob => !TRACKED.some(file => path.posix.matchesGlob(file, glob)))).toEqual([]);
    }
  );

  // Minified files aside: tsc's wildcards skip them, and matchesGlob doesn't know to.
  const code = TRACKED.filter(
    file => /\.[cm]?[jt]sx?$/.test(file) && !file.endsWith('.min.js') && !/^(\.claude|src\/statics)\//.test(file)
  );

  test('covers every tracked script outside .claude and src/statics', () => {
    expect(code.length).toBeGreaterThan(0);
    expect(code.filter(file => !inProject(file))).toEqual([]);
  });

  // Each runtime's globals hold only if a file has one project; src/types declares them for several.
  test('puts each tracked script outside src/types in one project', () => {
    expect(code.filter(file => !file.startsWith('src/types/') && projectsOf(file).length > 1)).toEqual([]);
  });

  test('gives every project that has aliases the same ones', () => {
    const aliased = projects.filter(({ compilerOptions }) => compilerOptions?.paths);

    expect(aliased.map(({ file }) => file)).toEqual(
      expect.arrayContaining(['./tsconfig.app.json', './tsconfig.test.json'])
    );
    for (const { compilerOptions } of aliased)
      expect(compilerOptions!.paths).toEqual(aliased[0].compilerOptions!.paths);
  });

  test('a change to any file it reads runs typecheck', () => {
    const tooling = /^(tsconfig[^/]*\.json|scripts\/vue-tsc\.mts|package\.json|pnpm-lock\.yaml|mise\.(toml|lock))$/;
    // Through imports, a project also reads files outside it, such as the hook a spec imports.
    const read = reachableFrom(TRACKED.filter(inProject)).filter(
      file => tooling.test(file) || /\.([cm]?[jt]sx?|vue|json)$/.test(file)
    );

    expect(read).toEqual(
      expect.arrayContaining([
        'src/types/globals.d.ts',
        'test/ciChanges.spec.ts',
        'test/ugoiraGifWorker.spec.ts',
        'scripts/ciChanges.mts',
        'e2e/fixtures.js',
        'vite.config.ts',
        '.claude/hooks/related-tests.js'
      ])
    );
    expect([...read, ...TRACKED.filter(file => tooling.test(file))].filter(file => !jobsFor([file]).typecheck)).toEqual(
      []
    );
  });
});

describe('ci.yml', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8').replace(/\r\n/g, '\n');
  // A job's key line: `  name:`, maybe quoted, maybe with a trailing comment.
  const KEY = / {2}['"]?([\w-]+)['"]?:[ \t]*(?:#.*)?$/;
  const jobs = Object.fromEntries(
    workflow
      .split('\njobs:\n')[1]
      .split(new RegExp(`\\n(?=${KEY.source.slice(0, -1)}\\n)`))
      .filter(block => new RegExp(`^${KEY.source}`, 'm').test(block))
      .map(block => [block.match(new RegExp(`^${KEY.source}`, 'm'))![1], block])
  );
  const needs = (id: string) => {
    const [, list] = jobs[id].match(/^ {4}needs: (.+)$/m) ?? [];
    return list
      ? list
          .replace(/[[\]]/g, '')
          .split(',')
          .map(name => name.trim())
      : [];
  };

  test('the changes job outputs every job, in order', () => {
    const outputs = [...jobs.changes.matchAll(/^ {6}(\w+): \$\{\{ steps\.changes\.outputs\.(\w+) \}\}$/gm)];
    expect(outputs.map(([, name]) => name)).toEqual(JOBS);
    expect(outputs.every(([, name, output]) => name === output)).toBe(true);
  });

  test.each(JOBS)('%s runs unless its output is exactly false', job => {
    const id = job.replace('_', '-');
    expect(needs(id)).toContain('changes');
    expect(jobs[id]).toMatch(new RegExp(`^ {4}if: needs\\.changes\\.outputs\\.${job} != 'false'$`, 'm'));
  });

  test('the typecheck job runs the typecheck task', () => {
    expect(jobs.typecheck).toMatch(/^ {8}run: mise run typecheck$/m);
  });

  test('the renovate job validates renovate.json strictly', () => {
    expect(jobs.renovate).toMatch(/^ {8}run: jq empty renovate\.json$/m);
    expect(jobs.renovate).toMatch(/renovate-config-validator --strict 2>&1 \| tee "\$RUNNER_TEMP\/validator\.log"$/m);
  });

  // The validator exits 0 when it falls back from RE2 to JS RegExp.
  test('the renovate job fails on the RE2 fallback, and on a validator failure tee would hide', () => {
    expect(jobs.renovate).toMatch(/- name: Validate renovate\.json\n {8}shell: bash\n/);
    expect(jobs.renovate).toMatch(
      /grep -F 'RE2 not usable' "\$RUNNER_TEMP\/validator\.log" \|\| rc=\$\?; test "\$rc" -eq 1$/m
    );
  });

  // Renovate bumps the validator image through this custom manager, which fails silently.
  test("renovate.json's custom manager finds the pinned validator image in ci.yml", () => {
    const { customManagers } = JSON.parse(fs.readFileSync(path.join(ROOT, 'renovate.json'), 'utf8'));
    const manager = customManagers.find(({ matchStrings }: { matchStrings: string[] }) =>
      matchStrings.some(s => s.includes('renovatebot/renovate'))
    );
    const pattern = new RegExp(manager.managerFilePatterns[0].slice(1, -1));
    expect(pattern.test('.github/workflows/ci.yml')).toBe(true);
    const matches = [...workflow.matchAll(new RegExp(manager.matchStrings[0], 'g'))];
    expect(matches).toHaveLength(1);
    expect(matches[0].groups).toMatchObject({
      depName: 'ghcr.io/renovatebot/renovate',
      currentValue: expect.stringMatching(/^\d+\.\d+\.\d+$/),
      currentDigest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/)
    });
  });

  test('the E2E jobs need build, whose artifacts they test', () => {
    expect(needs('e2e-chrome')).toContain('build');
    expect(needs('e2e-firefox')).toContain('build');
  });

  test('the ci gate needs every other job', () => {
    expect(needs('ci').sort()).toEqual(
      Object.keys(jobs)
        .filter(id => id !== 'ci')
        .sort()
    );
  });

  test('the ci gate always runs, on every result', () => {
    expect(jobs.ci).toMatch(/^ {4}if: always\(\)$/m);
    expect(jobs.ci).toMatch(/^ {10}RESULTS: \$\{\{ join\(needs\.\*\.result, ' '\) \}\}$/m);
  });

  const hasSh = spawnSync('sh', ['-c', 'true']).status === 0;
  test.skipIf(!hasSh).each([
    ['success skipped skipped skipped success', 0],
    ['success skipped skipped skipped skipped', 0],
    ['success success failure skipped skipped', 1],
    ['success success success cancelled success', 1],
    ['failure skipped skipped skipped skipped', 1]
  ])('the gate given "%s" exits %i', (results, status) => {
    const [, script] = jobs.ci.match(/run: \|\n((?: {10}.*\n?)+)/)!;
    const gate = spawnSync('sh', ['-ec', script.replace(/^ {10}/gm, '')], {
      env: { ...process.env, RESULTS: results }
    });
    expect(gate.status).toBe(status);
  });
});

describe('the CLI', () => {
  let repo: string;
  // Without GIT_DIR and the like, which a git hook running the tests would
  // pass on, so these commands stay inside the temp repo.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=ci',
        '-c',
        'user.email=ci@example.invalid',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'core.hooksPath=/dev/null',
        ...args
      ],
      { cwd: repo, env, encoding: 'utf8', stdio: 'pipe' }
    );
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), text);
  };
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo, env, encoding: 'utf8' });

  /** Commit `change` on a branch, move main on with a src/ change, and merge the branch like a PR merge ref. */
  function mergePullRequest(change: () => void) {
    write('src/index.js', '1');
    write('docs/a.md', '1');
    git('add', '-A');
    git('commit', '-m', 'base');
    git('checkout', '-q', '-b', 'pr');
    change();
    git('add', '-A');
    git('commit', '-m', 'pr');
    git('checkout', '-q', 'main');
    write('src/index.js', '2');
    git('commit', '-am', 'main moves on');
    git('merge', '--no-ff', '-m', 'merge', 'pr');
  }

  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-ci-changes-'));
    git('init', '-q', '-b', 'main');
  });

  afterEach(() => {
    fs.rmSync(repo, { recursive: true, force: true, maxRetries: 3 });
  });

  test('a docs-only pull request runs nothing, whatever the base branch changed', () => {
    mergePullRequest(() => write('docs/a.md', '2'));
    expect(run().stdout).toBe(
      'test=false\nbuild=false\ne2e_chrome=false\ne2e_firefox=false\nlint=false\ntypecheck=false\nrenovate=false\n'
    );
  });

  test('several files, one with spaces and accents in its name, combine their jobs', () => {
    mergePullRequest(() => {
      write('docs/a b é.md', '1');
      write('e2e-firefox/x.mjs', '1');
    });
    expect(run().stdout).toBe(
      'test=true\nbuild=true\ne2e_chrome=false\ne2e_firefox=true\nlint=true\ntypecheck=true\nrenovate=false\n'
    );
  });

  test('moving a source file into docs/ runs everything', () => {
    mergePullRequest(() => git('mv', 'src/index.js', 'docs/index.js'));
    expect(run().stdout).toBe(
      'test=true\nbuild=true\ne2e_chrome=true\ne2e_firefox=true\nlint=true\ntypecheck=true\nrenovate=true\n'
    );
  });

  test('--all runs everything without looking at git', () => {
    expect(run('--all').stdout).toBe(
      'test=true\nbuild=true\ne2e_chrome=true\ne2e_firefox=true\nlint=true\ntypecheck=true\nrenovate=true\n'
    );
  });

  test('runs everything when HEAD is not a merge commit', () => {
    write('docs/a.md', '1');
    git('add', '-A');
    git('commit', '-m', 'base');
    write('docs/a.md', '2');
    git('commit', '-am', 'docs only, but not a merge');
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      'test=true\nbuild=true\ne2e_chrome=true\ne2e_firefox=true\nlint=true\ntypecheck=true\nrenovate=true\n'
    );
    expect(result.stderr).toMatch(/not a merge commit/);
  });
});
