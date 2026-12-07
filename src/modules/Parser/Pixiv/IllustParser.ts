import { RuntimeError } from '@/errors';
import DateFormatter from '@/modules/Util/DateFormatter';
import Request from '@/modules/Net/Request';
import type { PixivResponse } from '@/modules/Parser/Pixiv/PixivResponse';

export interface IllustUrls {
  mini: string;
  thumb: string;
  small: string;
  regular: string;
  original: string;
}

/** `/ajax/illust/<id>` and `/ajax/illust/unlisted/<id>`: only what standardContext reads. */
export interface IllustBody {
  illustId: string;
  illustTitle: string;
  illustComment: string;
  description: string;
  /** IllustParser.ILLUST_TYPE, MANGA_TYPE or UGOIRA_TYPE. */
  illustType: number;
  createDate: string;
  uploadDate: string;
  /** 0, or 1 (R-18) or 2 (R-18G). */
  xRestrict: number;
  urls: IllustUrls;
  userId: string;
  userName: string;
  userAccount: string;
  bookmarkCount: number;
  likeCount: number;
  responseCount: number;
  viewCount: number;
}

/** One entry of `/ajax/illust/<id>/pages`. */
export interface IllustPage {
  urls: { original: string };
}

export interface UgoiraFrame {
  file: string;
  /** Milliseconds. */
  delay: number;
}

/** `/ajax/illust/<id>/ugoira_meta`. */
export interface UgoiraMeta {
  src: string;
  originalSrc: string;
  mime_type: string;
  frames: UgoiraFrame[];
}

/** An illust, manga or ugoira, as parseContext() leaves it. */
export interface IllustContext {
  illustId: string;
  illustTitle: string;
  illustType: number;
  userName: string;
  userId: string;
  userAccount: string;
  urls: IllustUrls;
  r: number;
  id: string;
  title: string;
  cover: string;
  comment: string;
  description: string;
  createDate: string;
  uploadDate: string;
  type: 'Illust';
  bookmarkCount: number;
  likeCount: number;
  responseCount: number;
  viewCount: number;
  year: string;
  month: string;
  day: string;
  __raw: IllustBody;
  /** An illust's or manga's pages, unset for an ugoira. */
  pages?: string[];
  totalPages?: number;
  /** An ugoira's frames and its zips, unset for an illust or manga. */
  illustSrc?: string;
  illustOriginalSrc?: string;
  illustFrames?: UgoiraFrame[];
  illustMimeType?: string;
  /** The sum of the frames' delays. */
  illustDuration?: number;
  __metadata?: UgoiraMeta;
}

/** The context while parsing: only `id` or `unlistedId` until the info request is back. */
type ParsingContext = Partial<IllustContext> & { unlistedId?: string };

class IllustParser {
  static ILLUST_TYPE = 0;

  static MANGA_TYPE = 1;

  static UGOIRA_TYPE = 2;

  /**
   * Target page url
   */
  url: string;

  /**
   * Target context data
   */
  context: ParsingContext;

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
  static create(url: string): IllustParser {
    return new IllustParser(url);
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
   * Get illust's context data: complete once parseContext() has resolved.
   */
  getContext(): IllustContext {
    return this.context as IllustContext;
  }

  /**
   * Check if the illust is illust type
   */
  isIllust(): boolean {
    return this.context.illustType === IllustParser.ILLUST_TYPE;
  }

  /**
   * Check if the illust is manga type
   */
  isManga(): boolean {
    return this.context.illustType === IllustParser.MANGA_TYPE;
  }

  /**
   * Check if the illust is ugoira type
   */
  isUgoira(): boolean {
    return this.context.illustType === IllustParser.UGOIRA_TYPE;
  }

  /**
   * Parse illust's context
   * @throws {RuntimeError}
   */
  async parseContext(): Promise<void> {
    this.parseUrl(this.url);

    if (this.context.unlistedId) {
      await this.parseUnlistedInfo();

      if ([IllustParser.ILLUST_TYPE, IllustParser.MANGA_TYPE].indexOf(this.context.illustType!) > -1) {
        await this.parseUnlistedPages();
      } else {
        throw new RuntimeError(`Invalid unlisted illust type ${this.context.illustType}`);
      }
    } else {
      await this.parseInfo(this.context.id!);

      if ([IllustParser.ILLUST_TYPE, IllustParser.MANGA_TYPE].indexOf(this.context.illustType!) > -1) {
        await this.parsePages(this.context.id!);
      } else if (this.context.illustType === IllustParser.UGOIRA_TYPE) {
        await this.parseUgoiraMeta(this.context.id!);
      } else {
        throw new RuntimeError(`Invalid illust type ${this.context.illustType}`);
      }
    }
  }

  /**
   * Parse context out from url string
   * @throws {RuntimeError}
   */
  parseUrl(url: string): void {
    const unlistedPattern = /artworks\/(unlisted)\/([a-z\d]+)/i;
    const unlistedMatches = url.match(unlistedPattern);

    if (unlistedMatches) {
      this.context.unlistedId = unlistedMatches[2];
      return;
    }

    let patterns = [/illust_id=(\d+)/i, /artworks\/(\d+)/i];

    for (let pattern of patterns) {
      let matches = url.match(pattern);

      if (matches) {
        this.context.id = matches[1];
        return;
      }
    }

    throw new RuntimeError(`Can't parse the illust id out. url: ${this.url}`);
  }

  buildUnlistedInfoUrl(): string {
    return `https://www.pixiv.net/ajax/illust/unlisted/${this.context.unlistedId}`;
  }

  /**
   * Build url which will represet illust's information.
   */
  buildInfoUrl(id: string): string {
    return `https://www.pixiv.net/ajax/illust/${id}`;
  }

  /**
   * Make illust's context standard
   */
  standardContext(context: IllustBody): IllustContext {
    let dateFormatter = DateFormatter.getDefault(context.createDate);

    return {
      illustId: context.illustId,
      illustTitle: context.illustTitle,
      illustType: context.illustType,
      userName: context.userName,
      userId: context.userId,
      userAccount: context.userAccount,
      urls: context.urls, // Inlcude different sizes of thumbnail
      r: context.xRestrict,

      id: context.illustId,
      title: context.illustTitle,
      cover: context.urls.thumb,
      comment: context.illustComment,
      description: context.description,
      createDate: context.createDate,
      uploadDate: context.uploadDate,
      type: 'Illust',
      bookmarkCount: context.bookmarkCount,
      likeCount: context.likeCount,
      responseCount: context.responseCount,
      viewCount: context.viewCount,

      // contexts from parsed
      year: dateFormatter.getYear(),
      month: dateFormatter.getMonth(),
      day: dateFormatter.getDay(),
      __raw: context
    };
  }

  /**
   * Parse unlisted illust base information
   */
  parseUnlistedInfo(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.request = new Request(this.buildUnlistedInfoUrl(), { method: 'GET' });

      this.request.addListener('onload', data => {
        let textDecoder = new TextDecoder();
        let json: PixivResponse<IllustBody> = JSON.parse(textDecoder.decode(data));

        if (json && json.body) {
          this.context = this.standardContext(json.body as IllustBody);

          resolve();
        }
      });

      this.request.addListener('onerror', error => {
        reject(error);
      });

      this.request.send();
    });
  }

  /**
   * Parse illust base information
   */
  parseInfo(id: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.request = new Request(this.buildInfoUrl(id), { method: 'GET' });

      this.request.addListener('onload', data => {
        let textDecoder = new TextDecoder();
        let json: PixivResponse<IllustBody> = JSON.parse(textDecoder.decode(data));

        if (json && json.body) {
          this.context = this.standardContext(json.body as IllustBody);

          resolve();
        }
      });

      this.request.addListener('onerror', error => {
        reject(error);
      });

      this.request.send();
    });
  }

  /**
   * Build url which will represet illust's pages.
   */
  buildPagesUrl(id: string): string {
    return `https://www.pixiv.net/ajax/illust/${id}/pages`;
  }

  parseUnlistedPages(): void {
    this.context.pages = [this.context.__raw!.urls.original];
    this.context.totalPages = 1;
  }

  /**
   * Parse illust's pages
   */
  parsePages(id: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.request = new Request(this.buildPagesUrl(id), { method: 'GET' });

      this.request.addListener('onload', data => {
        let textDecoder = new TextDecoder();
        let json: PixivResponse<IllustPage[]> = JSON.parse(textDecoder.decode(data));

        if (json.error) {
          reject();
          return;
        }

        // Parse pages information here
        this.context.pages = json.body.map(page => page.urls.original);
        this.context.totalPages = this.context.pages.length;

        resolve();
      });

      this.request.addListener('onerror', error => {
        reject(error);
      });

      this.request.send();
    });
  }

  /**
   * Build url which will represet ugoira's meta data.
   */
  buildUgoiraMetaUrl(id: string): string {
    return `https://www.pixiv.net/ajax/illust/${id}/ugoira_meta`;
  }

  /**
   * Parse ugoira's meta data
   */
  parseUgoiraMeta(id: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.request = new Request(this.buildUgoiraMetaUrl(id), { method: 'GET' });

      this.request.addListener('onload', data => {
        let textDecoder = new TextDecoder();
        let json: PixivResponse<UgoiraMeta> = JSON.parse(textDecoder.decode(data));

        if (json.error) {
          reject(new RuntimeError(json.message));
          return;
        }

        this.context.illustSrc = json.body.src;
        this.context.illustOriginalSrc = json.body.originalSrc;
        this.context.illustFrames = json.body.frames;
        this.context.illustMimeType = json.body.mime_type;
        this.context.__metadata = json.body;

        let duration = 0;

        this.context.illustFrames.forEach(function (frame) {
          duration += frame.delay;
        });

        this.context.illustDuration = duration;

        resolve();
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

export default IllustParser;
