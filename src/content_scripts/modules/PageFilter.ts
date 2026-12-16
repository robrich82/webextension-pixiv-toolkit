import { default as urlFilters } from '@/config/urlFilters';
import { RuntimeError } from '@/errors';

/** A page this extension handles: its url, and the type `Adapter` picks an adapter by. */
export interface PageData {
  url: string;
  type: string;
}

class PageFilter {
  static default: PageFilter | undefined;

  /** Creates the default filter. Returns nothing despite its name, and nothing calls it (#622). */
  static getDefault(): void {
    if (!PageFilter.default) {
      PageFilter.default = new PageFilter();
    }
  }

  /** @throws {RuntimeError} when no filter matches the url */
  getData(url: string): PageData {
    for (let rule of urlFilters) {
      for (let pattern of rule.patterns) {
        if (pattern.test(url)) {
          return { url, type: rule.type };
        }
      }
    }

    throw new RuntimeError(`Invalid page. url: ${url}`);
  }
}

export default PageFilter;
