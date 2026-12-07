import NotImplementedError from '@/errors/NotImplementedError';
import type { ComicPage } from '@/modules/Parser/PixivComic/EpisodeParser';

/** What every resource's context has: a parser's context, and the page's `url`, which the adapter adds. */
export interface ResourceContext {
  url: string;
  id: string | number;
  title: string;
  cover?: string | null;
  /** Truthy when the work is R-18: pixiv's `xRestrict`, or Fanbox's `hasAdultContent`. */
  r?: number | boolean;
  userName?: string;
  /** The image urls, or Pixiv Comic's scrambled pages; unset for a work without pages. */
  pages?: string[] | ComicPage[];
  /** Set when `pages` can't be shown as they are: resolves a page to an image url. */
  pageResolver?: (page: ComicPage) => Promise<string>;
  /** Set by unpack(), for Factory to pick the class back out. */
  __PACK_NAME__?: string;
}

/**
 * Resource interface
 */
class AbstractResource<Context extends ResourceContext = ResourceContext> {
  static __PACK_NAME__: string;

  context: Context;

  constructor(context: Context) {
    this.context = context;
  }

  /**
   * Unpacking instance, using Factory to re-create instance
   */
  unpack(): Context {
    let obj = this.context;
    obj.__PACK_NAME__ = this.packName();
    return obj;
  }

  /**
   * Get the resource pack name
   * @throws {NotImplementedError}
   */
  packName(): string {
    throw new NotImplementedError();
  }

  getContext(): Context {
    return this.context;
  }

  getUrl(): string {
    return this.context.url;
  }

  getId(): Context['id'] {
    return this.context.id;
  }

  getUid(): string {
    throw new NotImplementedError();
  }

  getTitle(): string {
    return this.context.title;
  }

  getCover(): ResourceContext['cover'] {
    return this.context.cover;
  }

  getR(): ResourceContext['r'] {
    return this.context.r;
  }

  getUserName(): string {
    return this.context.userName || '';
  }

  getType(): string {
    return '';
  }

  getPages(): ResourceContext['pages'] | null {
    return this.context.pages ? this.context.pages : null;
  }

  getPageResolver(): ResourceContext['pageResolver'] {
    return this.context.pageResolver;
  }

  getDownloadTaskId(): string {
    return this.getUid();
  }
}

export default AbstractResource;
