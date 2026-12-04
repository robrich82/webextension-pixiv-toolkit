#!/usr/bin/env node
'use strict';

/**
 * PostToolUse hook: after an Edit/Write to src/config/default.js (or .ts), remind Claude
 * that existing installs may need a settings migration. Never blocks.
 */

const fs = require('fs');
const path = require('path');

/** The reminder for an edit to `file`, the defaults' repo-relative path. */
const reminder = file =>
  [
    `${file} changed. Only fresh installs get these defaults; settings are read raw from storage.local, so existing installs read a new key as undefined and keep their old value for a changed one.`,
    'A renamed, removed, re-typed or re-shaped key stays in storage until a migration rewrites it.',
    'Unless this edit only changes comments, load the add-settings-migration skill and decide whether the change needs a migration or a fallback where the setting is read.'
  ].join(' ');

/** The hook's stdout for one tool call's JSON input; empty unless the defaults were edited. */
function output(input) {
  let filePath;

  try {
    filePath = JSON.parse(input).tool_input.file_path;
  } catch (error) {
    return '';
  }

  let normalized = typeof filePath === 'string' ? filePath.replace(/\\/g, '/') : '';
  let match = /(?:^|\/)(src\/config\/default\.[cm]?[jt]s)$/.exec(normalized);

  // Project hooks fire for files in any repo; only this one's defaults need the reminder.
  if (
    !match ||
    !fs.existsSync(
      path.resolve(normalized.slice(0, -match[1].length) || '.', '.claude/hooks/settings-migration-reminder.js')
    )
  ) {
    return '';
  }

  return JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: reminder(match[1]) }
  });
}

let input = '';

process.stdin.on('data', chunk => {
  input += chunk;
});
process.stdin.on('end', () => process.stdout.write(output(input)));
