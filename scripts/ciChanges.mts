/**
 * Decides which CI jobs a pull request needs from the files it changes, and
 * prints them as `job=true|false` lines for $GITHUB_OUTPUT. A path no rule
 * matches runs every job, so a new directory can't silently skip CI.
 * test/ciChanges.spec.ts checks the rules against what the suites import and
 * read. Runs on the runner's own Node, before any install: no dependencies.
 *
 *   node scripts/ciChanges.mts         # jobs for HEAD^1..HEAD
 *   node scripts/ciChanges.mts --all   # every job
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const JOBS = ['test', 'build', 'e2e_chrome', 'e2e_firefox', 'lint', 'typecheck', 'renovate'] as const;
export type Job = (typeof JOBS)[number];

const E2E: Job[] = ['e2e_chrome', 'e2e_firefox'];

// [pattern, jobs whose inputs it is]; the first match wins. Oxlint checks
// every JS, TS and Vue file that a .gitignore and the Vite+ config don't
// exclude, and Oxfmt those and its other code types (CSS, HTML and so on),
// so each rule matching one includes lint. Likewise typecheck for every file a
// tsconfig project includes or imports: src, test, e2e, e2e-firefox, scripts,
// the configs and the hooks the specs import.
const RULES: [pattern: RegExp, jobs: Job[]][] = [
  // Shared by the unit specs and the E2E suites. Some helpers are unit-only,
  // which over-runs E2E rather than risk skipping it.
  [/^test\/(fixtures|helpers)\//, ['test', ...E2E, 'lint', 'typecheck']],
  // The E2E suites, which test/ciChanges.spec.ts also reads. The Firefox
  // harness serves pixiv through the Chromium suite's routes, and the Chromium
  // suite proxies through the Firefox harness's fake pixiv.
  [/^(e2e\/fakePixivRoutes|e2e-firefox\/fakePixiv)\.[cm]?[jt]s$/, ['test', ...E2E, 'lint', 'typecheck']],
  [/^(e2e\/|playwright\.config\.[cm]?[jt]s$)/, ['test', 'e2e_chrome', 'lint', 'typecheck']],
  [/^e2e-firefox\//, ['test', 'e2e_firefox', 'lint', 'typecheck']],
  [/^(test\/|vite\.config\.[cm]?[jt]s$)/, ['test', 'lint', 'typecheck']],
  // Hooks, which specs such as test/relatedTestsHook.spec.ts import and run (so
  // tsc reads them too), and the settings that register them (test/noMcpRelease.spec.ts).
  [/^\.claude\/hooks\//, ['test', 'lint', 'typecheck']],
  [/^\.claude\/settings\.json$/, ['test', 'lint']],
  // Skill templates and any code under docs, and the .gitignore files both
  // follow. .cursor and .agents link to .claude, and aren't checked again.
  [/^(docs|\.claude)\/.*\.([cm]?[jt]sx?|vue|s?css|less|x?html?|graphql|gql|hbs|handlebars)$/, ['lint']],
  [/^(docs|\.claude)\/(.*\/)?\.gitignore$/, ['lint']],
  // Read by people and agents only. Markdown under src/ can ship, so it isn't here.
  [/^(docs|\.claude|\.cursor|\.agents)(\/|$)/, []],
  [/^(?!src\/).*\.md$/, []],
  // Oxfmt takes indentation and line endings from .editorconfig.
  [/^\.(gitignore|editorconfig)$/, ['lint']],
  // tsconfig*.json falls through to every job: Vite reads it when it transforms TypeScript.
  [/^(\.mcp\.json|\.git-blame-ignore-revs)$/, []],
  // test/ciChanges.spec.ts reads its custom manager.
  [/^renovate\.json$/, ['test', 'renovate']]
];

/** Which jobs the changed `paths` (repo-relative, forward slashes) need. */
export function jobsFor(paths: string[]) {
  const needed = new Set<Job>();
  for (const file of paths) {
    const rule = RULES.find(([pattern]) => pattern.test(file));
    for (const job of rule ? rule[1] : JOBS) needed.add(job);
  }
  // The E2E jobs test the build job's artifacts.
  if (E2E.some(job => needed.has(job))) needed.add('build');
  return Object.fromEntries(JOBS.map(job => [job, needed.has(job)])) as Record<Job, boolean>;
}

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

/** Whether HEAD is a merge commit, so that HEAD^1 is the base branch. */
function headIsMerge() {
  try {
    git('rev-parse', '--verify', '--quiet', 'HEAD^2');
    return true;
  } catch {
    return false;
  }
}

// A pull request checks out a merge commit whose first parent is the base
// branch, so HEAD^1..HEAD is everything the PR changes. --no-renames lists a
// moved file's old path too, so moving a file out of src/ still counts as code.
function changedFiles() {
  return git('diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD').split('\0').filter(Boolean);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const every = Object.fromEntries(JOBS.map(job => [job, true]));
  let jobs;
  if (process.argv.includes('--all')) {
    jobs = every;
  } else if (!headIsMerge()) {
    console.error('HEAD is not a merge commit, so every job runs.');
    jobs = every;
  } else {
    const files = changedFiles();
    console.error(`Changed files:\n${files.join('\n')}`);
    jobs = jobsFor(files);
  }
  for (const [job, run] of Object.entries(jobs)) console.log(`${job}=${run}`);
}
