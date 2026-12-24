import NameFormatter from '../src/modules/Util/NameFormatter';

const format = (rule: string | undefined, context: object = {}, fallback?: string | number) =>
  NameFormatter.getFormatter({ context }).format(rule, fallback);

describe('meta placeholders', () => {
  test('substitutes a placeholder from the context', () => {
    expect(format('{id}', { illustId: '12345' })).toBe('12345');
  });

  test('substitutes several placeholders in one rule', () => {
    expect(format('{id}_{title}', { illustId: '12345', illustTitle: 'sunset' })).toBe('12345_sunset');
  });

  test('leaves an unknown placeholder verbatim', () => {
    expect(format('{nope}', { illustId: '12345' })).toBe('{nope}');
  });

  test.each(['constructor', 'toString', 'hasOwnProperty', 'valueOf'])(
    'leaves {%s}, an Object.prototype member, verbatim instead of throwing',
    name => {
      expect(format(`{${name}}`, { illustId: '12345' })).toBe(`{${name}}`);
    }
  );

  test('leaves a known placeholder verbatim when the context lacks it', () => {
    expect(format('{title}', { illustId: '12345' })).toBe('{title}');
  });

  test('coerces a numeric context value to a string', () => {
    expect(format('{id}', { illustId: 12345 })).toBe('12345');
  });

  test('a zero value is substituted, not treated as absent', () => {
    expect(format('p{pageNum}', { pageNum: 0 })).toBe('p0');
  });

  test('falls back through possibleKeys in order', () => {
    // `illustId` is checked before `id`, so it wins when both are present.
    expect(format('{id}', { illustId: 'first', id: 'second' })).toBe('first');
  });

  test('uses a later possibleKey when the earlier one is absent', () => {
    expect(format('{id}', { postId: 'fanbox-1' })).toBe('fanbox-1');
  });

  test('does not re-expand a placeholder that came from a meta value', () => {
    // A work title containing "{id}" must survive as literal text. The offset
    // bookkeeping in format() exists for this case.
    expect(format('{title}_{id}', { illustTitle: '{id}', illustId: '99' })).toBe('{id}_99');
  });
});

describe('illegal characters', () => {
  test.each([
    ['less than', 'a<b'],
    ['greater than', 'a>b'],
    ['colon', 'a:b'],
    ['double quote', 'a"b'],
    ['pipe', 'a|b'],
    ['question mark', 'a?b'],
    ['asterisk', 'a*b'],
    ['at sign', 'a@b'],
    ['hash', 'a#b'],
    ['dollar', 'a$b'],
    ['ampersand', 'a&b'],
    ['single quote', "a'b"]
  ])('replaces %s with an underscore', (_name, title) => {
    expect(format('{title}', { illustTitle: title })).toBe('a_b');
  });

  test('replaces every occurrence, not just the first', () => {
    expect(format('{title}', { illustTitle: 'a:b:c:d' })).toBe('a_b_c_d');
  });

  test('replaces a zero width space with a regular space', () => {
    expect(format('{title}', { illustTitle: 'a​b' })).toBe('a b');
  });

  test('a slash inside a meta value becomes an underscore, not a directory', () => {
    // The rule is split on separators *before* substitution, so a slash
    // arriving via a work title cannot escape into a parent directory.
    expect(format('{title}', { illustTitle: '../../etc/passwd' })).toBe('.._.._etc_passwd');
  });

  test('strips trailing dots from a title', () => {
    // Windows (and Chrome's downloads API on any OS) rejects a filename
    // ending in a dot or space, failing the save with no visible error.
    expect(format('{title}', { illustTitle: 'クリスマスのJ〇ちゃん達は...' })).toBe('クリスマスのJ〇ちゃん達は');
  });

  test('strips trailing whitespace from a title', () => {
    expect(format('{title}', { illustTitle: 'sunset  ' })).toBe('sunset');
  });

  test('strips a mix of trailing dots and whitespace', () => {
    expect(format('{title}', { illustTitle: 'sunset. . ' })).toBe('sunset');
  });

  test('a title of only dots falls back like any other empty segment', () => {
    expect(format('{title}', { illustTitle: '...' })).toBe('undefined');
  });

  test('strips emoji that Firefox rejects as an illegal download filename', () => {
    expect(format('{title}', { illustTitle: 'サンプルタイトルです👯‍♀️🐰💛' })).toBe('サンプルタイトルです');
  });

  test('strips a standalone variation selector left after removing an emoji', () => {
    expect(format('{title}', { illustTitle: 'a❤️b' })).toBe('ab');
  });
});

describe('directory rules', () => {
  test('keeps a separator that is part of the rule', () => {
    expect(format('{author}/{id}', { userName: 'artist', illustId: '12345' })).toBe('artist/12345');
  });

  test('normalises a backslash separator to a forward slash', () => {
    expect(format('{author}\\{id}', { userName: 'artist', illustId: '12345' })).toBe('artist/12345');
  });

  test('collapses repeated separators', () => {
    expect(format('a//b')).toBe('a/b');
  });

  test('drops a leading separator', () => {
    expect(format('/a/b')).toBe('a/b');
  });

  test('truncates each path segment to 200 characters', () => {
    const long = 'x'.repeat(250);

    expect(format('{title}/{id}', { illustTitle: long, illustId: '1' })).toBe('x'.repeat(200) + '/1');
  });
});

describe('fallback', () => {
  test('returns the fallback when the rule is empty', () => {
    expect(format('', {}, 'fallback.jpg')).toBe('fallback.jpg');
  });

  test('returns the fallback when the rule is undefined', () => {
    expect(format(undefined, {}, 'fallback.jpg')).toBe('fallback.jpg');
  });

  test('replaces illegal characters in the fallback, "/" included', () => {
    expect(format('', {}, '1_A/B: C?')).toBe('1_A_B_ C_');
  });

  test('applies the filename rules to the fallback, as to a formatted name', () => {
    expect(format('', {}, '1_Title\u{1F600}...')).toBe('1_Title');
  });

  test('accepts a numeric fallback, as a Pixiv Comic episode id is', () => {
    expect(format('', {}, 12345)).toBe('12345');
  });

  test('truncates the fallback to 200 characters', () => {
    expect(format('', {}, 'x'.repeat(250))).toBe('x'.repeat(200));
  });

  test('a fallback that sanitises to nothing becomes a timestamped name', () => {
    expect(format('', {}, '...')).toMatch(/^file_\d+$/);
  });

  test('returns an empty string when there is no rule and no fallback', () => {
    expect(format('')).toBe('');
  });

  test('a segment that formats to nothing becomes "undefined"', () => {
    expect(format('{title}/{id}', { illustTitle: '', illustId: '1' })).toBe('undefined/1');
  });

  test('a rule of only separators falls back to a timestamped name', () => {
    // Every segment is filtered out before substitution, so this reaches the
    // last-resort branch. It used to interpolate `Date.now` without calling
    // it, producing "file_function now() { [native code] }".
    const before = Date.now();
    const result = format('/');
    const after = Date.now();

    expect(result).toMatch(/^file_\d+$/);

    const stamp = Number(result.slice('file_'.length));
    expect(stamp).toBeGreaterThanOrEqual(before);
    expect(stamp).toBeLessThanOrEqual(after);
  });
});
