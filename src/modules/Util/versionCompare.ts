interface VersionCompareOptions {
  /** Compare parts as strings, allowing a letter suffix such as `1a`. String order, so `10` sorts before `9`. */
  lexicographical?: boolean;
  /** Pad the shorter version with zeros, so `1.0` equals `1.0.0`. */
  zeroExtend?: boolean;
}

/** 1 when `v1` is newer, -1 when older, 0 when equal, NaN when either isn't a version. */
var versionCompare = function (v1: string, v2: string, options?: VersionCompareOptions): number {
  var lexicographical = options && options.lexicographical,
    zeroExtend = options && options.zeroExtend,
    v1parts: (string | number)[] = v1.split('.'),
    v2parts: (string | number)[] = v2.split('.');

  function isValidPart(x: string | number): boolean {
    return (lexicographical ? /^\d+[A-Za-z]*$/ : /^\d+$/).test(x as string);
  }

  if (!v1parts.every(isValidPart) || !v2parts.every(isValidPart)) {
    return NaN;
  }

  if (zeroExtend) {
    while (v1parts.length < v2parts.length) v1parts.push('0');
    while (v2parts.length < v1parts.length) v2parts.push('0');
  }

  if (!lexicographical) {
    v1parts = v1parts.map(Number);
    v2parts = v2parts.map(Number);
  }

  for (var i = 0; i < v1parts.length; ++i) {
    if (v2parts.length == i) {
      return 1;
    }

    if (v1parts[i] == v2parts[i]) {
      continue;
    } else if (v1parts[i] > v2parts[i]) {
      return 1;
    } else {
      return -1;
    }
  }

  if (v1parts.length != v2parts.length) {
    return -1;
  }

  return 0;
};

export default versionCompare;
