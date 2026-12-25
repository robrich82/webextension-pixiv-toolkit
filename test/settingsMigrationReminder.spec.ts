/**
 * .claude/hooks/settings-migration-reminder.js tells Claude to consider a
 * settings migration after it edits src/config/default.ts.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
const HOOK = path.join(ROOT, '.claude/hooks/settings-migration-reminder.js');

// From the root, as Claude Code runs project hooks, so a relative path resolves into this checkout.
const hook = (input: string) =>
  spawnSync(process.execPath, [HOOK], { input, cwd: ROOT, encoding: 'utf8', timeout: 30000 });
const edit = (filePath: string) => JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: filePath } });

// Another checkout of this repo, which has the hook, and another repo with the same file but no hook.
let checkout: string;
let otherRepo: string;

beforeAll(() => {
  checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-settings-reminder-'));
  fs.mkdirSync(path.join(checkout, '.claude/hooks'), { recursive: true });
  fs.writeFileSync(path.join(checkout, '.claude/hooks/settings-migration-reminder.js'), '');
  otherRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-settings-reminder-'));
});

afterAll(() => {
  fs.rmSync(checkout, { recursive: true, force: true });
  fs.rmSync(otherRepo, { recursive: true, force: true });
});

test.each([
  ['an absolute path', () => path.join(ROOT, 'src/config/default.js')],
  ['a Windows path', () => path.join(checkout, 'src/config/default.js').split('/').join('\\')],
  ['a relative path', () => 'src/config/default.js'],
  ['the defaults in TypeScript', () => path.join(ROOT, 'src/config/default.ts')],
  ['the defaults as an ES module', () => path.join(ROOT, 'src/config/default.mts')]
])('adds the reminder for %s to the defaults', (_, filePath) => {
  const result = hook(edit(filePath()));

  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: expect.stringContaining('add-settings-migration skill')
    }
  });
});

test.each(['src/config/default.js', 'src/config/default.ts'])('names %s in the reminder', file => {
  const result = hook(edit(path.join(ROOT, file)));

  expect(JSON.parse(result.stdout).hookSpecificOutput.additionalContext.startsWith(`${file} changed.`)).toBe(true);
});

test.each([
  ['another file', edit(path.join(ROOT, 'src/config/index.js'))],
  ['another extension', edit(path.join(ROOT, 'src/config/default.json'))],
  ['a name that only ends like it', edit(path.join(ROOT, 'src/config/xdefault.js'))],
  ['the same name elsewhere', edit(path.join(ROOT, 'test/config/default.js'))],
  ['a declaration file for it', edit(path.join(ROOT, 'src/config/default.d.ts'))],
  ['input that is not JSON', 'not json'],
  ['a tool call without a file', JSON.stringify({ tool_input: {} })]
])('stays silent for %s', (_, input) => {
  const result = hook(input);

  expect(result.status).toBe(0);
  expect(result.stdout + result.stderr).toBe('');
});

test('stays silent for the defaults of a repo without this hook', () => {
  const result = hook(edit(path.join(otherRepo, 'src/config/default.js')));

  expect(result.status).toBe(0);
  expect(result.stdout + result.stderr).toBe('');
});
