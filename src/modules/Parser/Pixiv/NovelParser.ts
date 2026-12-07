import { RuntimeError } from '@/errors';
import DateFormatter from '@/modules/Util/DateFormatter';
import Request from '@/modules/Net/Request';
import type { PixivResponse } from '@/modules/Parser/Pixiv/PixivResponse';

/** `/ajax/novel/<id>`: only what standardContext reads. */
export interface NovelBody {
  id: string;
  title: string;
  description: string;
  userId: string;
  userName: string;
  coverUrl: string;
  createDate: string;
  uploadDate: string;
  /** 0, or 1 (R-18) or 2 (R-18G). */
  xRestrict: number;
  /** The text, with `[newpage]` between pages. */
  content: string;
  bookmarkCount: number;
  likeCount: number;
  viewCount: number;
  /** `null` for a novel outside a series. */
  seriesNavData?: { seriesId: string; title: string; order: number } | null;
}

/** A novel, as parseContext() leaves it. */
export interface NovelContext {
  userName: string;
  userId: string;
  r: number;
  id: string;
  title: string;
  description: string;
  coverUrl: string;
  cover: string;
  /** Each page's text, its line breaks as `<br />`. */
  sections: string[];
  createDate: string;
  uploadDate: string;
  type: 'Novel';
  bookmarkCount: number;
  likeCount: number;
  viewCount: number;
  year: string;
  month: string;
  day: string;
  /** Set for a novel in a series. */
  seriesId?: string;
  seriesTitle?: string;
  seriesOrder?: number;
}

class NovelParser {
  /**
   * Target page url
   */
  url: string;

  /**
   * Target context data: only `id` until the request is back.
   */
  context: Partial<NovelContext>;

  request?: Request;

  /**
   * @param url Target page url
   */
  constructor(url: string) {
    this.url = url;
    this.context = {};
  }

  /**
   * Create a parser instance
   * @param url Target page url
   */
  static create(url: string): NovelParser {
    return new NovelParser(url);
  }

  /**
   * Set url which need to be parsed. Call this method will reset property
   * context
   */
  setUrl(url: string): void {
    this.url = url;
    this.context = {};
  }

  /**
   * Get the novel's context data: complete once parseContext() has resolved.
   */
  getContext(): NovelContext {
    return this.context as NovelContext;
  }

  /**
   * Parse the novel id out from the url string
   * @throws {RuntimeError}
   */
  parseUrl(url: string): void {
    let regexes = [/novel\/show\.php\?id=(\d+)/];

    for (let regex of regexes) {
      let matches = url.match(regex);

      if (matches) {
        this.context.id = matches[1];
        return;
      }
    }

    throw new RuntimeError(`Can't parse the novel id out. url: ${this.url}`);
  }

  /**
   * Make context standard
   */
  standardContext(context: NovelBody): NovelContext {
    let dateFormatter = DateFormatter.getDefault(context.createDate);

    let sectionContents = context.content.split(/[\r\n|\r|\n]\[newpage\][\r\n|\r\n]/i);

    let sections = sectionContents.map(content => {
      let newContent = content.replace(/[\r\n|\r|\n]/g, '<br />');
      return newContent;
    });

    let sContext: NovelContext = {
      userName: context.userName,
      userId: context.userId,
      r: context.xRestrict,

      id: context.id,
      title: context.title,
      description: context.description,
      coverUrl: context.coverUrl,
      cover: context.coverUrl,
      sections,
      createDate: context.createDate,
      uploadDate: context.uploadDate,
      type: 'Novel',
      bookmarkCount: context.bookmarkCount,
      likeCount: context.likeCount,
      viewCount: context.viewCount,

      // contexts from parsed
      year: dateFormatter.getYear(),
      month: dateFormatter.getMonth(),
      day: dateFormatter.getDay()
    };

    // series data
    if (context.seriesNavData) {
      sContext.seriesId = context.seriesNavData.seriesId;
      sContext.seriesTitle = context.seriesNavData.title;
      sContext.seriesOrder = context.seriesNavData.order;
    }

    return sContext;
  }

  /**
   * Build the url which will represet novel's context data
   */
  buildContextUrl(id: string): string {
    return `https://www.pixiv.net/ajax/novel/${id}`;
  }

  /**
   * Parse novel context data
   */
  parseContext(): Promise<void> {
    this.parseUrl(this.url);

    return new Promise<void>((resolve, reject) => {
      this.request = new Request(this.buildContextUrl(this.context.id!), { method: 'GET' });

      this.request.addListener('onload', data => {
        let textDecoder = new TextDecoder();
        let json: PixivResponse<NovelBody> = JSON.parse(textDecoder.decode(data));

        if (json && json.body) {
          this.context = this.standardContext(json.body as NovelBody);

          resolve();
        } else {
          reject(new RuntimeError(`Can't parse novel context out`));
        }
      });

      this.request.addListener('onerror', error => {
        reject(error);
      });

      this.request.send();
    });
  }

  /**
   * Abort request
   */
  abort(): void {
    if (this.request) {
      this.request.abort();
    }
  }
}

export default NovelParser;
