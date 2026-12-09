import { RestrictedPostError, RuntimeError } from '@/errors';
import DateFormatter from '@/modules/Util/DateFormatter';
import browser from '@/modules/Extension/browser';
import type { BackgroundMessage, BackgroundResult } from '@/background/messages';

export interface FanboxImage {
  id: string;
  extension: string;
  width: number;
  height: number;
  originalUrl: string;
  thumbnailUrl: string;
}

/** An `article` post's body: text and images in `blocks`, the images themselves in `imageMap`. */
export interface FanboxArticleBody {
  blocks: { type: string; imageId?: string }[];
  imageMap: Record<string, FanboxImage>;
}

/** An `image` post's body. */
export interface FanboxImageBody {
  text: string;
  images: FanboxImage[];
}

/** `post.info`'s post: only what this parser reads. */
export interface FanboxPost {
  id: string;
  title: string;
  /** `article` or `image`; findImages() throws on any other type. */
  type: string;
  publishedDatetime: string;
  coverImageUrl: string | null;
  hasAdultContent: boolean;
  user: { userId: string; name: string };
  /** `null` when the session can't see the post; `isRestricted` is then true. */
  body: FanboxArticleBody | FanboxImageBody | null;
  isRestricted?: boolean;
}

/**
 * What the background's `fanbox:postInfo` answers: `post.info`'s JSON, its post under `body.post`
 * (or, in older responses, `body` itself), or the reason it couldn't fetch it.
 */
export type FanboxPostInfoResponse =
  | { body?: { post?: FanboxPost } & Partial<FanboxPost>; error?: undefined }
  | { error: string; body?: undefined };

/** A post, as parseContext() leaves it. */
export interface FanboxPostContext {
  id: string;
  title: string;
  /** The cover, or the first image when there's no cover; unset when there's neither. */
  cover: string | undefined;
  userId: string;
  userName: string;
  year: string;
  month: string;
  day: string;
  pages: string[];
  totalPages: number;
  r: boolean;
  __raw: FanboxPost;
}

/** The context while parsing: only `creatorId` and `postId` until the post is back. */
type ParsingContext = Partial<FanboxPostContext> & { creatorId?: string; postId?: string };

class PostParser {
  ARTICLE_TYPE = 'article';

  IMAGE_TYPE = 'image';

  /**
   * Target page url
   */
  url: string;

  /**
   * Target context data
   */
  context: ParsingContext;

  /**
   * Whether the parse has been aborted
   */
  aborted = false;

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
  static create(url: string): PostParser {
    return new PostParser(url);
  }

  /**
   * Set url which need to be parsed. Call this method will reset property
   * context
   */
  setUrl(url: string): void {
    this.url = url;
    this.context = {};
    this.aborted = false;
  }

  /**
   * Get the post's context data: complete once parseContext() has resolved.
   */
  getContext(): FanboxPostContext {
    return this.context as FanboxPostContext;
  }

  /**
   * Parse the post id and creator id out from url
   * @throws {RuntimeError}
   */
  parseUrl(url: string): void {
    let regexes = [
      /^https:\/\/(?:www\.)?fanbox\.cc\/@([a-z\d_-]+)\/posts\/([\d]+)/i,
      /^https:\/\/([a-z\d_-]+\.)?fanbox\.cc\/posts\/([\d]+)/i
    ];

    for (let regex of regexes) {
      let matches = url.match(regex);

      if (matches) {
        this.context.creatorId = matches[1];
        this.context.postId = matches[2];
        return;
      }
    }

    throw new RuntimeError(`Can't parse the post id and creator id out. url: ${this.url}`);
  }

  /**
   * Get post's images from context data
   */
  findImages(context: FanboxPost): string[] {
    let images: string[] = [];

    if (context.type === this.ARTICLE_TYPE) {
      (context.body as FanboxArticleBody).blocks.forEach(item => {
        if (item.type === 'image' && (context.body as FanboxArticleBody).imageMap[item.imageId!]) {
          images.push((context.body as FanboxArticleBody).imageMap[item.imageId!].originalUrl);
        }
      });
    } else if (context.type === this.IMAGE_TYPE) {
      (context.body as FanboxImageBody).images.forEach(image => {
        images.push(image.originalUrl);
      });
    } else {
      throw new RuntimeError(`Invalid post type. type: ${context.type}`);
    }

    return images;
  }

  /**
   * Make context standard
   */
  standardContext(context: FanboxPost): FanboxPostContext {
    let dateFormatter = new DateFormatter(context.publishedDatetime);
    let pages = this.findImages(context);

    /**
     * Most fanbox posts don't have a manually-set cover image, so
     * coverImageUrl is often null. Fall back to the post's first image so
     * the history entry still shows an actual thumbnail instead of the
     * generic placeholder (issue #66).
     */
    let sContext: Omit<FanboxPostContext, 'totalPages'> & { totalPages?: number } = {
      id: context.id,
      title: context.title,
      cover: context.coverImageUrl || pages[0],
      userId: context.user.userId,
      userName: context.user.name,
      year: dateFormatter.getYear(),
      month: dateFormatter.getMonth(),
      day: dateFormatter.getDay(),
      pages,
      r: context.hasAdultContent,
      __raw: context
    };

    sContext.totalPages = sContext.pages.length;

    return sContext as FanboxPostContext;
  }

  /**
   * Parse post context data.
   *
   * The api request is delegated to the background service worker instead of
   * being sent from here directly. This page runs on `*.fanbox.cc` while the api
   * lives on `api.fanbox.cc`, so a direct credentialed request is cross-origin
   * and fails CORS under manifest v3 (issues #268 and #334). The background
   * worker isn't subject to page CORS and still sends the session cookie.
   */
  async parseContext(): Promise<void> {
    this.parseUrl(this.url);

    let response: BackgroundResult<'fanbox:postInfo'> = await browser.runtime.sendMessage({
      to: 'ws',
      action: 'fanbox:postInfo',
      // parseUrl set it, or threw.
      args: { postId: this.context.postId! }
    } satisfies BackgroundMessage);

    if (this.aborted) {
      return;
    }

    if (response && response.error) {
      throw new RuntimeError(`Can't fetch fanbox post ${this.context.postId} context: ${response.error}`);
    }

    if (response && response.body) {
      /**
       * Fanbox now nests the post data under `body.post`; older responses put it
       * directly on `body`. Support both so the post fields line up with what
       * standardContext expects.
       */
      let post = (response.body.post || response.body) as FanboxPost;

      // A post the session can't access still comes back, flagged, with `body: null` (#204).
      if (post.isRestricted === true) {
        throw new RestrictedPostError(`Fanbox post ${this.context.postId} is restricted for this account`);
      }

      // Without the flag, a missing body means the response shape changed: fail loudly, not as "locked".
      if (!post.body) {
        throw new RuntimeError(`Fanbox post ${this.context.postId} response has no body`);
      }

      this.context = this.standardContext(post);
    } else {
      throw new RuntimeError(`Can't fetch fanbox post ${this.context.postId} context`);
    }
  }

  /**
   * Abort parse. The background request itself can't be cancelled, so a late
   * response is simply ignored.
   */
  abort(): void {
    this.aborted = true;
  }
}

export default PostParser;
