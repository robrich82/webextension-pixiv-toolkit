class MimeType {
  static types: Record<string, string> = {
    'image/png': 'png',
    'image/apng': 'apng',
    'image/gif': 'gif',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'text/plain': 'txt',
    'text/html': 'html',
    'video/webm': 'webm',
    'video/mp4': 'mp4',
    'application/json': 'json',
    'application/zip': 'zip'
  };

  /**
   * Some responses (e.g. Fanbox's zip attachment downloads) come back with
   * no `Content-Type` header at all, so `mimeType` can be `null`/`undefined`
   * here rather than a string - return null instead of throwing.
   */
  static getExtenstion(mimeType: string | null | undefined): string | null {
    if (typeof mimeType !== 'string') {
      return null;
    }

    mimeType = mimeType.toLowerCase();

    let parts: string[] = [];

    if (mimeType.indexOf('; ') > -1) {
      parts = mimeType.split('; ');
    } else {
      parts = [mimeType];
    }

    for (let i = 0, l = parts.length; i < l; i++) {
      // Own keys only: a part like "constructor" would otherwise find Object.prototype's.
      if (Object.hasOwn(MimeType.types, parts[i])) {
        return MimeType.types[parts[i]];
      }
    }

    return null;
  }

  static getMimeType(ext: string): string {
    let targetType = '';

    Object.keys(MimeType.types).forEach(type => {
      if (MimeType.types[type] === ext) {
        targetType = type;
      }
    });

    return targetType;
  }

  static getFileMimeType(file: string): string {
    return MimeType.getMimeType(MimeType.getFileExtension(file));
  }

  static getFileExtension(file: string): string {
    return file.substr(file.lastIndexOf('.') + 1);
  }
}

export default MimeType;
