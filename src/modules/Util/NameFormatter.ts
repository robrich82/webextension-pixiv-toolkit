/** What a rename rule's `{placeholder}`s are filled from. */
export type NameContext = object;

/**
 * @class NameFormatter formate string from rule
 */
class NameFormatter {
  /**
   * Define illegal chars in target name
   */
  illegalChars = ['<', '>', ':', '"', '/', '\\', '|', '?', '*', '/', /** not suggest to use */ '@', '#', '$', '&', "'"];

  context: Record<string, unknown> = {};

  static getFormatter({ context }: { context: NameContext }): NameFormatter {
    let instance = new NameFormatter();
    return instance.setContext(context);
  }

  setContext(context: NameContext): this {
    this.context = context as Record<string, unknown>;
    return this;
  }

  getContextMetaValue(key: string): string | undefined {
    // A lookup can miss; one named after an Object.prototype member, such as `constructor`, hits it (#565).
    let metas: Partial<Record<string, { possibleKeys: string[] }>> = {
      id: {
        possibleKeys: ['illustId', 'id', 'novelId', 'postId']
      },
      title: {
        possibleKeys: ['illustTitle', 'title', 'novelTitle', 'postTitle']
      },
      author: {
        possibleKeys: ['userName', 'illustAuthor']
      },
      authorId: {
        possibleKeys: ['userId', 'illustAuthorId']
      },
      pageNum: {
        possibleKeys: ['pageNum']
      },
      year: {
        possibleKeys: ['year']
      },
      month: {
        possibleKeys: ['month']
      },
      day: {
        possibleKeys: ['day']
      },
      startPageNum: {
        possibleKeys: ['startPageNum']
      },
      lastPageNum: {
        possibleKeys: ['lastPageNum']
      },
      seriesId: {
        possibleKeys: ['seriesId']
      },
      seriesTitle: {
        possibleKeys: ['seriesTitle']
      },
      seriesOrder: {
        possibleKeys: ['seriesOrder']
      },
      workTitle: {
        possibleKeys: ['workTitle']
      },
      numberingTitle: {
        possibleKeys: ['numberingTitle']
      }
    };

    // Own keys only: `{constructor}` would otherwise find Object.prototype's.
    let meta = Object.hasOwn(metas, key) ? metas[key] : undefined;

    if (meta) {
      for (let key of meta.possibleKeys) {
        if (this.context[key] !== undefined) {
          return this.context[key] + '';
        }
      }
    }

    return;
  }

  filterIllegalChars(name: string): string {
    this.illegalChars.forEach(char => {
      while (name.indexOf(char) > -1) {
        name = name.replace(char, '_');
      }
    });

    name = name.replace(/\u{200B}/gu, ' ');

    /**
     * Firefox's downloads.download() rejects a filename containing an emoji,
     * or the zero-width joiner / variation selectors used to combine several
     * codepoints into one emoji glyph, with "filename must not contain
     * illegal characters" - even though the same title renders fine
     * everywhere else in the extension. They're decorative, so dropping them
     * from the saved filename loses nothing a reader needs.
     */
    name = name.replace(/\p{Extended_Pictographic}|\u{200D}|\u{FE0E}|\u{FE0F}/gu, '');

    /**
     * Windows (and Chrome's downloads API, regardless of OS) rejects a
     * filename that ends with a dot or a space. `downloads.download()` fails
     * silently in that case - no thrown error, just a missing download - so a
     * title ending in "..." would otherwise produce a save that never happens.
     */
    name = name.replace(/[.\s]+$/u, '');

    return name;
  }

  /**
   * Make one path segment safe to save: illegal characters replaced, and cut
   * to 200 characters, the lowest filename limit across Windows, Linux and macOS.
   */
  sanitizeSegment(name: string): string {
    return this.filterIllegalChars(name).substr(0, 200);
  }

  /**
   * Format name from rule
   * @param fallbackName A single name, sanitised like a segment: a `/` in it doesn't make a folder.
   */
  format(rule: string | null | undefined, fallbackName: string | number = ''): string {
    if (!rule) {
      // A Pixiv Comic episode id is a number.
      return fallbackName ? this.sanitizeSegment(String(fallbackName)) || `file_${Date.now()}` : '';
    }

    /**
     * Split rule into pieces because the rule might include directories rule.
     */
    let subRules = rule.split(/[/|\\]/).filter(sub => sub.length > 0);
    let subNames: string[] = [];

    subRules.forEach(subRule => {
      /**
       * Get all meta placeholders
       */
      let matches = subRule.match(/\{[a-z]+\}/gi);
      let name = subRule;

      if (matches && matches.length > 0) {
        let offset = 0;

        matches.forEach(match => {
          let metaValue = this.getContextMetaValue(match.slice(1, -1));

          /**
           * When a meta value found, first find the start and end positions of
           * the meta placeholder with offset param, then replace the meta
           * placeholder with meta value which using string combination, then
           * forward the offset and do it again from begining. it will make sure
           * that when if the meta value include other placeholders which will not
           * be replaced repeatly.
           */
          if (metaValue !== undefined) {
            let matchStartPos = name.indexOf(match, offset);
            let matchEndPos = matchStartPos + match.length;

            name = name.substring(0, matchStartPos) + metaValue + name.substr(matchEndPos);

            offset = matchStartPos + metaValue.length;
          }
        });
      }

      let filteredName = this.sanitizeSegment(name);

      subNames.push(filteredName.length > 0 ? filteredName : 'undefined');
    });

    let name = subNames.filter(subName => subName.length > 0).join('/');

    return name.length === 0 ? `file_${Date.now()}` : name;
  }
}

export default NameFormatter;
