#!/usr/bin/env node
/**
 * Build, sign, and self-host a Firefox release of this fork.
 *
 * Firefox refuses to auto-update a self-distributed add-on unless the
 * manifest's `browser_specific_settings.gecko.update_url` points at an
 * update manifest (`updates.json`) it can poll, and that manifest has to
 * list a `update_hash` matching whatever signed .xpi it points at. AMO only
 * lets a given (extension id, version) pair be signed once, so this script
 * runs build -> sign -> publish as one step against the version already set
 * in package.json. If an earlier run signed this version but didn't publish
 * it, a rerun publishes that .xpi instead of signing again.
 *
 * Requires WEB_EXT_API_KEY / WEB_EXT_API_SECRET (a Mozilla AMO API
 * key/secret pair, see https://addons.mozilla.org/developers/addon/api/key/)
 * in the environment, and `gh` authenticated against the robrich82 fork.
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

const ROOT = path.resolve(import.meta.dirname, '..');
const REPO = 'robrich82/webextension-pixiv-toolkit';
const EXTENSION_ID = 'webextension-pixiv-toolkit-fork@robrich82';
const ARTIFACTS_DIR = path.join(ROOT, 'web-ext-artifacts');

/** The keys read from a signed .xpi's manifest. One signed before the build set a minimum has no `strict_min_version`. */
interface XpiManifest {
  version?: string;
  browser_specific_settings?: { gecko?: { id?: string; strict_min_version?: string } };
}

/** One version in the `updates.json` Firefox polls. */
interface UpdateEntry {
  version: string;
  update_link: string;
  update_hash: string;
  applications?: { gecko: { strict_min_version: string } };
}

interface UpdateManifest {
  addons: Record<string, { updates: UpdateEntry[] }>;
}

/**
 * How to spawn pnpm without a shell, since shell:true with array args is
 * deprecated (DEP0190). Under pnpm (`pnpm exec`), npm_execpath names the
 * running pnpm (or its `pn` alias): a JS entry, run with node, or a native
 * binary such as mise's pnpm.exe, run directly. Otherwise, as under
 * `mise run`, `pnpm` is looked up on PATH, which on Windows finds pnpm.exe but
 * not a pnpm.cmd shim.
 *
 * The AMO key/secret are never passed as CLI args: web-ext reads
 * WEB_EXT_API_KEY / WEB_EXT_API_SECRET from the inherited environment.
 */
export function pnpmCommand(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): { file: string; prefix: string[] } {
  let execPath = env.npm_execpath;

  if (execPath) {
    let name = path[platform === 'win32' ? 'win32' : 'posix'].basename(execPath);

    if (/^(pn|pnpm)(\.[^.]+)?$/i.test(name)) {
      return /\.[cm]?js$/i.test(name) ? { file: process.execPath, prefix: [execPath] } : { file: execPath, prefix: [] };
    }
  }

  return { file: 'pnpm', prefix: [] };
}

function run(cmd: string, args: string[]) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT });
}

function runCapture(cmd: string, args: string[]) {
  return execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
}

function runPnpm(args: string[]) {
  let { file, prefix } = pnpmCommand();

  console.log(`> pnpm ${args.join(' ')}`);
  execFileSync(file, [...prefix, ...args], { stdio: 'inherit', cwd: ROOT });
}

function requireEnv(name: string) {
  let value = process.env[name];

  if (!value) {
    console.error(`Missing required environment variable ${name}.`);
    console.error('Set it in your own shell (not via this script) before running a release.');
    process.exit(1);
  }

  return value;
}

function sha256(filePath: string) {
  let hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** main() has checked that the key and secret are set. */
function amoAuthHeader() {
  let now = Math.floor(Date.now() / 1000);
  let header = { alg: 'HS256', typ: 'JWT' };
  let payload = { iss: process.env.WEB_EXT_API_KEY, jti: crypto.randomUUID(), iat: now, exp: now + 60 };
  let unsigned = [header, payload].map(part => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  let signature = crypto.createHmac('sha256', process.env.WEB_EXT_API_SECRET!).update(unsigned).digest('base64url');

  return `JWT ${unsigned}.${signature}`;
}

type AmoState = 'present' | 'absent' | 'auth' | 'unknown';

/**
 * 'present', 'absent', 'auth' (credentials rejected), or 'unknown' when AMO
 * couldn't be reached (the same TLS resets that break the sign step).
 */
async function amoVersionState(version: string): Promise<AmoState> {
  // The `v` prefix makes AMO look up a version number rather than an id.
  let url = `https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(EXTENSION_ID)}/versions/v${encodeURIComponent(version)}/`;
  const attempts = 5;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      let response = await fetch(url, {
        headers: { Authorization: amoAuthHeader() },
        signal: AbortSignal.timeout(30000)
      });

      if (response.ok) {
        return 'present';
      }

      if (response.status === 404) {
        return 'absent';
      }

      if (response.status === 401 || response.status === 403) {
        console.log(`AMO rejected the API credentials (${response.status}).`);
        return 'auth';
      }

      console.log(`AMO version check returned ${response.status}.`);
    } catch (error) {
      const { cause, message } = error as Error & { cause?: { code?: string; message?: string } };
      console.log(`AMO version check failed (${cause?.code || cause?.message || message}).`);
    }

    if (attempt < attempts) {
      await sleep(5000);
    }
  }

  return 'unknown';
}

const SIGN_GUIDANCE: Record<AmoState, (version: string) => string[]> = {
  present: version => [
    `AMO already has v${version}, so it can't be signed again.`,
    'Download its signed .xpi from https://addons.mozilla.org/developers/addons once approved,',
    `save it in web-ext-artifacts/ as <name>-${version}.xpi, and rerun this script to publish it.`
  ],
  absent: version => [
    `AMO has no record of v${version}. Rerun once the cause above is fixed.`,
    'If the version was deleted on AMO, it can never be signed again: bump the version instead.'
  ],
  auth: () => ['Check WEB_EXT_API_KEY / WEB_EXT_API_SECRET and the system clock, then rerun.'],
  unknown: version => [
    `Couldn't confirm whether AMO has v${version}.`,
    'If https://addons.mozilla.org/developers/addons lists it, download its signed .xpi once approved,',
    `save it in web-ext-artifacts/ as <name>-${version}.xpi, and rerun. If not, just rerun.`
  ]
};

/**
 * `web-ext sign` makes several HTTPS round trips to addons.mozilla.org and
 * retries none of them, and requests to that API reset the TLS handshake
 * about 1 in 3 times. Once validation passes, web-ext creates the version on
 * AMO before it polls for approval and downloads the signed file, and AMO
 * refuses a second upload of that version. So a failed attempt is retried
 * only if AMO confirms it has no record of the version.
 */
async function sign(version: string) {
  const attempts = 5;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      runPnpm([
        'exec',
        'web-ext',
        'sign',
        '--source-dir',
        'dist/firefox',
        '--artifacts-dir',
        'web-ext-artifacts',
        '--channel',
        'unlisted'
      ]);
      return;
    } catch (error) {
      console.log(
        `\nAttempt ${attempt}/${attempts} failed (${(error as Error).message}). Checking whether AMO already has v${version}...`
      );
      let state = await amoVersionState(version);

      if (state === 'absent' && attempt < attempts) {
        console.log('AMO has no record of it, retrying in 10s...');
        await sleep(10000);
        continue;
      }

      console.error('');
      SIGN_GUIDANCE[state](version).forEach(line => console.error(line));
      throw error;
    }
  }
}

/**
 * A signed .xpi for this version in web-ext-artifacts/, left by a run that
 * failed before publishing or saved there by hand. web-ext and AMO both name
 * it `<something>-<version>.xpi`, and so does this script after renaming.
 */
function findSignedXpi(version: string) {
  if (!fs.existsSync(ARTIFACTS_DIR)) {
    return null;
  }

  let name = fs.readdirSync(ARTIFACTS_DIR).find(name => name.endsWith(`-${version}.xpi`));

  return name ? path.join(ARTIFACTS_DIR, name) : null;
}

/**
 * Refuses a truncated download or an unsigned build. A complete zip ends with
 * an end-of-central-directory record, and that directory names AMO's
 * signature files.
 */
function assertSignedXpi(filePath: string) {
  let bytes = fs.readFileSync(filePath);
  let tail = bytes.subarray(Math.max(0, bytes.length - 65557));
  let complete = tail.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let signed = bytes.includes('META-INF/cose.sig') || bytes.includes('META-INF/mozilla.rsa');

  if (!complete || !signed) {
    console.error(`${path.relative(ROOT, filePath)} is ${complete ? 'not signed' : 'incomplete'}.`);
    console.error('Replace it with the signed .xpi downloaded from AMO, then rerun.');
    process.exit(1);
  }
}

/**
 * The .xpi's own manifest, which may differ from `dist/firefox` when a
 * previously signed .xpi is published.
 */
export function xpiManifest(xpiPath: string): XpiManifest {
  let files = unzipSync(fs.readFileSync(xpiPath), { filter: file => file.name === 'manifest.json' });

  if (!files['manifest.json']) {
    throw new Error(`${path.basename(xpiPath)} has no manifest.json.`);
  }

  return JSON.parse(strFromU8(files['manifest.json']));
}

/**
 * Refuses an .xpi built from another version, such as the wrong AMO download
 * saved under this version's name: its release and update entry would lie.
 */
export function assertXpiVersion(manifest: XpiManifest, version: string, xpiPath: string) {
  if (manifest.version !== version) {
    throw new Error(
      `${path.basename(xpiPath)} is version ${manifest.version}, not ${version}. Replace it with the signed .xpi for ${version}, then rerun.`
    );
  }
}

/**
 * Carries the .xpi manifest's `strict_min_version`. Without it, Firefox offers
 * the update to every version that runs WebExtensions, and below the floor the
 * install then fails on every update check.
 */
export function updateEntry({
  version,
  updateLink,
  hash,
  manifest
}: {
  version: string;
  updateLink: string;
  hash: string;
  manifest: XpiManifest;
}) {
  let entry: UpdateEntry = { version, update_link: updateLink, update_hash: `sha256:${hash}` };
  let strictMinVersion = manifest.browser_specific_settings?.gecko?.strict_min_version;

  if (strictMinVersion) {
    entry.applications = { gecko: { strict_min_version: strictMinVersion } };
  }

  return entry;
}

async function main() {
  // Validated up front so a missing credential fails fast with a clear message.
  requireEnv('WEB_EXT_API_KEY');
  requireEnv('WEB_EXT_API_SECRET');

  let version: string = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

  console.log(`Releasing Firefox build v${version}`);

  let signedPath = findSignedXpi(version);

  if (signedPath) {
    // AMO won't sign this version again, so publish the file that's here.
    console.log(`\nFound ${path.relative(ROOT, signedPath)}, skipping build and sign.`);
  } else {
    fs.rmSync(ARTIFACTS_DIR, { recursive: true, force: true });

    console.log('\n== Build ==');
    run(process.execPath, [path.join('scripts', 'build.mts'), '--platform=firefox']);

    console.log('\n== Sign ==');
    await sign(version);

    signedPath = findSignedXpi(version);

    if (!signedPath) {
      console.error(`web-ext sign did not produce a ${version} .xpi in web-ext-artifacts/.`);
      process.exit(1);
    }
  }

  assertSignedXpi(signedPath);

  let manifest = xpiManifest(signedPath);
  assertXpiVersion(manifest, version, signedPath);

  // web-ext names the file after a hash of the extension id, which means
  // nothing on the release page. Renaming leaves the signature intact.
  let xpiName = `pixiv-toolkit-firefox-${version}.xpi`;
  let xpiPath = path.join(ARTIFACTS_DIR, xpiName);
  fs.renameSync(signedPath, xpiPath);

  let hash = sha256(xpiPath);

  console.log(`\nSigned: ${xpiName}`);
  console.log(`sha256: ${hash}`);

  console.log('\n== Update manifest ==');

  let updateLink = `https://github.com/${REPO}/releases/download/${version}/${xpiName}`;
  let updates: UpdateManifest = { addons: { [EXTENSION_ID]: { updates: [] } } };

  try {
    let existingRaw = runCapture('gh', ['release', 'view', '--repo', REPO, '--json', 'assets']);
    let assets: { name: string }[] = JSON.parse(existingRaw).assets || [];

    if (assets.some(asset => asset.name === 'updates.json')) {
      let tmpFile = path.join(ARTIFACTS_DIR, 'updates.prev.json');
      run('gh', ['release', 'download', '--repo', REPO, '-p', 'updates.json', '-O', tmpFile, '--clobber']);
      updates = JSON.parse(fs.readFileSync(tmpFile, 'utf8'));
    }
  } catch (error) {
    console.log('No existing release/updates.json found, starting fresh.');
  }

  updates.addons[EXTENSION_ID] = updates.addons[EXTENSION_ID] || { updates: [] };
  updates.addons[EXTENSION_ID].updates = updates.addons[EXTENSION_ID].updates.filter(
    entry => entry.version !== version
  );
  updates.addons[EXTENSION_ID].updates.push(updateEntry({ version, updateLink, hash, manifest }));

  let updatesPath = path.join(ARTIFACTS_DIR, 'updates.json');
  fs.writeFileSync(updatesPath, JSON.stringify(updates, null, 2));

  console.log('\n== Publish GitHub release ==');
  run('gh', [
    'release',
    'create',
    version,
    '--repo',
    REPO,
    '--title',
    `v${version}`,
    '--generate-notes',
    xpiPath,
    updatesPath
  ]);

  console.log(
    `\nDone. Firefox will offer this update to anyone running an older signed build with update_url set, next time it checks (or via "Check for Updates" in about:debugging / about:addons).`
  );
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}
