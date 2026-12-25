/**
 * The checks build.spec.ts runs on the real build, here on small fixtures so
 * each is seen to fail.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { compatReports, newerApiUses, versionAdded } from './helpers/bundleApiFloor';

const DEXIE_GUARD = /(?<![\w$])([\w$]+)\.withResolvers\)?&&\([\w$]+\.withResolvers=\1\.withResolvers\)/g;
const MEDIABUNNY_GUARD = /[`'"]transferToFixedLength[`'"]\s*in\s*([\w$.]+)\s*\?\s*\1\.transferToFixedLength\(/g;

let out: string;

beforeEach(() => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'ptk-api-floor-'));
});

afterEach(() => {
  fs.rmSync(out, { recursive: true, force: true });
});

function write(file: string, content: string) {
  fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
  fs.writeFileSync(path.join(out, file), content);
}

describe('versionAdded', () => {
  it('reads the version from browser-compat-data', () => {
    expect(versionAdded('javascript.builtins.Array.toSorted', 'chrome')).toBe(110);
  });

  it('skips a partial implementation', () => {
    // Chrome 112 shipped nesting without the relaxed syntax, 120 in full.
    expect(versionAdded('css.selectors.nesting', 'chrome')).toBe(120);
  });

  it('counts a callable web-API static from its earliest partial version', () => {
    // Chrome 103-123 aborted with the wrong error type, but the method was there.
    expect(versionAdded('api.AbortSignal.timeout_static', 'chrome')).toBe(103);
  });

  it('is Infinity where the browser has no support', () => {
    expect(versionAdded('css.properties.interpolate-size', 'firefox')).toBe(Infinity);
  });

  it('refuses a feature browser-compat-data does not have', () => {
    expect(() => versionAdded('javascript.builtins.Array.nope', 'chrome')).toThrow(
      'has no javascript.builtins.Array.nope'
    );
  });
});

describe('newerApiUses', () => {
  it('reports a prototype method and a CSS feature newer than the floor', () => {
    write('options_page/static/a.js', 'export const b = a.toSorted((x, y) => x - y);');
    write('options_page/static/a.css', '.a:not(:has(.b)){color:red}');

    expect(newerApiUses(out, { browser: 'firefox', floor: 109 })).toEqual([
      'options_page/static/a.js: javascript.builtins.Array.toSorted (needs firefox 115)',
      'options_page/static/a.css: css.selectors.has (needs firefox 121)'
    ]);
  });

  it('passes once the floor supports them', () => {
    write('a.js', 'a.toSorted();');
    write('a.css', '.a:has(.b){color:red}');

    expect(newerApiUses(out, { browser: 'firefox', floor: 121 })).toEqual([]);
  });

  it.each([
    'j.withResolvers&&(F.withResolvers=j.withResolvers);',
    // Dexie's minified build, where the check ends a comma expression.
    'K=(f(),Ae.withResolvers)&&(K.withResolvers=Ae.withResolvers);'
  ])('leaves out guarded uses: %s', source => {
    write('a.js', source);

    expect(newerApiUses(out, { browser: 'firefox', floor: 115, guarded: [DEXIE_GUARD] })).toEqual([]);
  });

  it('reports a web-API static', () => {
    write('a.mjs', 'URL.canParse(u);');

    expect(newerApiUses(out, { browser: 'chrome', floor: 111 })).toEqual([
      'a.mjs: api.URL.canParse_static (needs chrome 120)'
    ]);
  });

  it('reports a v-flag regex that Vite lowered to a RegExp call', () => {
    write('a.js', 'const r=new RegExp("[\\\\p{L}--(a)]","v"),s=new RegExp("a","gu");f(x,"v");');

    expect(newerApiUses(out, { browser: 'chrome', floor: 111 })).toEqual([
      'a.js: javascript.builtins.RegExp.unicodeSets (needs chrome 112)'
    ]);
  });

  it('reports a listed web-API instance method', () => {
    write('a.js', 'document.startViewTransition(()=>u());el.showPopover();');

    expect(newerApiUses(out, { browser: 'firefox', floor: 128 })).toEqual([
      'a.js: api.Document.startViewTransition (needs firefox 144)'
    ]);
    expect(newerApiUses(out, { browser: 'chrome', floor: 111 })).toEqual([
      'a.js: api.HTMLElement.showPopover (needs chrome 114)'
    ]);
  });

  it('reports a selector in a JS string', () => {
    write('a.js', 'el.querySelectorAll("details:not(:has(> summary))");');

    expect(newerApiUses(out, { browser: 'firefox', floor: 115 })).toEqual([
      'a.js: css.selectors.has (needs firefox 121)'
    ]);
  });

  it('does not read a base64 data URI as the lh unit', () => {
    write('a.css', '.a{background:url(data:image/png;base64,AAA9lh+/x9lh=);margin-top:calc(1lh / 2)}');
    write('b.css', '.b{background:url(data:image/png;base64,AAA9lh+/x9lh=)}');

    expect(newerApiUses(out, { browser: 'firefox', floor: 115 })).toEqual([
      'a.css: css.types.length.lh (needs firefox 120)'
    ]);
  });

  it("leaves out Mediabunny's guarded transferToFixedLength", () => {
    write(
      'a.js',
      'this.buffer=`transferToFixedLength`in this._buffer?this._buffer.transferToFixedLength(this._max):this._buffer.slice(0,this._max)'
    );

    expect(newerApiUses(out, { browser: 'chrome', floor: 111, guarded: [MEDIABUNNY_GUARD] })).toEqual([]);
  });

  it.each([
    'b=a.transferToFixedLength(n)',
    // Checked on one buffer, called on another.
    'b="transferToFixedLength"in a?c.transferToFixedLength(n):a.slice(0,n)'
  ])('reports an unguarded transferToFixedLength: %s', source => {
    write('a.js', source);

    expect(newerApiUses(out, { browser: 'chrome', floor: 111, guarded: [MEDIABUNNY_GUARD] })).toEqual([
      'a.js: javascript.builtins.ArrayBuffer.transfer (needs chrome 114)'
    ]);
  });

  it('still reports an unguarded use next to a guarded one', () => {
    write('a.js', '$j.withResolvers&&(F.withResolvers=$j.withResolvers);Promise.withResolvers();');

    expect(newerApiUses(out, { browser: 'chrome', floor: 111, guarded: [DEXIE_GUARD] })).toEqual([
      'a.js: javascript.builtins.Promise.withResolvers (needs chrome 119)'
    ]);
  });
});

describe('compatReports', () => {
  it('reports a builtin newer than the floor, in a classic script and a module', async () => {
    write('background/background.js', 'Object.hasOwn({}, "a");');
    write('options_page/static/a.js', 'export const c = structuredClone({});');

    expect((await compatReports(out, { browser: 'chrome', floor: 88 })).sort()).toEqual([
      'background/background.js:1 Object.hasOwn() is not supported in Chrome 88',
      'options_page/static/a.js:1 structuredClone is not supported in Chrome 88'
    ]);
  }, 30000);

  it("ignores a file's own eslint-disable comment", async () => {
    write('lib/vendor.js', '/* eslint-disable */\nObject.hasOwn({}, "a");');

    expect(await compatReports(out, { browser: 'chrome', floor: 88 })).toEqual([
      'lib/vendor.js:2 Object.hasOwn() is not supported in Chrome 88'
    ]);
  }, 30000);

  it('reports syntax newer than ES2023, which vendor files skip lowering for', async () => {
    // The regex v flag needs Chrome 112 and Firefox 116.
    write('lib/vendor.js', 'const re = /[\\p{L}--[a-z]]/v;');

    expect(await compatReports(out, { browser: 'chrome', floor: 111 })).toEqual([
      expect.stringMatching(/^lib\/vendor\.js:1 Parsing error/)
    ]);
  }, 30000);

  it('reports a file it cannot parse', async () => {
    write('a.js', 'let = = 1;');

    expect(await compatReports(out, { browser: 'chrome', floor: 111 })).toEqual([
      expect.stringMatching(/^a\.js:1 Parsing error/)
    ]);
  }, 30000);

  it('passes code the floor supports', async () => {
    write('a.js', 'Object.hasOwn({}, "a");');

    expect(await compatReports(out, { browser: 'chrome', floor: 111 })).toEqual([]);
  }, 30000);
});
