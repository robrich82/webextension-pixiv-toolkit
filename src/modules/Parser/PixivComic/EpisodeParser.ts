import { RuntimeError } from '@/errors';
import moment from 'moment';
import Request from '@/modules/Net/Request';
import { decrypteImage } from './ImageDecrypte';
import Download from '@/modules/Net/Download';
import { encrypteHashKey } from './config';

/** A page of `read_v4`: scrambled in `gridsize` blocks, in an order `key` seeds. */
export interface ComicPage {
  url: string;
  width: number;
  height: number;
  gridsize: number;
  key: string;
}

/** `read_v4`'s `data`: only what standardContext reads. */
export interface EpisodeData {
  reading_episode: {
    id: number;
    title: string;
    sub_title: string;
    thumbnail_image_url: string;
    numbering_title: string;
    work_id: number;
    work_title: string;
    pages: ComicPage[];
  };
}

/** An episode, as parseContext() leaves it. */
export interface EpisodeContext {
  id: number;
  title: string;
  subTitle: string;
  cover: string;
  numberingTitle: string;
  workId: number;
  workTitle: string;
  pages: ComicPage[];
  totalPages: number;
  /**
   * Fetches and decrypts a page, to an object URL, for the download selector's previews. Absent in the
   * download manager: the context reaches it through JSON.
   */
  pageResolver?: (page: ComicPage) => Promise<string>;
  /** The page the episode was parsed from. */
  targetUrl: string;
}

/** The context while parsing: only the url's `id`, a string, until the episode is back. */
type ParsingContext = Partial<Omit<EpisodeContext, 'id'>> & { id?: number | string };

class EpisodeParser {
  yek = encrypteHashKey;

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
  static create(url: string): EpisodeParser {
    return new EpisodeParser(url);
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
   * Get the episode's context data: complete once parserContext() has resolved.
   */
  getContext(): EpisodeContext {
    return this.context as EpisodeContext;
  }

  parseUrl(url: string): void {
    let regexes = [/https:\/\/comic\.pixiv\.net\/viewer\/stories\/(\d+)/];

    for (let regex of regexes) {
      let matches = url.match(regex);

      if (matches) {
        this.context.id = matches[1];
        return;
      }
    }

    throw new RuntimeError(`Can't parse the episode id out. url: ${this.url}`);
  }

  buildContextUrl(id: number | string): string {
    return `https://comic.pixiv.net/api/app/episodes/${id}/read_v4`;
  }

  /**
   * Make context standard
   */
  standardContext(context: EpisodeData): Omit<EpisodeContext, 'pageResolver' | 'targetUrl'> {
    let sContext: Omit<EpisodeContext, 'pageResolver' | 'targetUrl' | 'totalPages'> & { totalPages?: number } = {
      id: context.reading_episode.id,
      title: context.reading_episode.title,
      subTitle: context.reading_episode.sub_title,
      cover: context.reading_episode.thumbnail_image_url,
      numberingTitle: context.reading_episode.numbering_title,
      workId: context.reading_episode.work_id,
      workTitle: context.reading_episode.work_title,
      pages: context.reading_episode.pages
    };

    sContext.totalPages = sContext.pages.length;

    return sContext as Omit<EpisodeContext, 'pageResolver' | 'targetUrl'>;
  }

  /**
   * Load episode context
   */
  async parserContext(): Promise<void> {
    this.parseUrl(this.url);

    let clientTime = moment().format('YYYY-MM-DDTHH:mm:ssZ');
    const cryptedArrayBuffer = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(clientTime.concat(this.yek))
    );
    let clientHash = Array.from(new Uint8Array(cryptedArrayBuffer))
      .map(i => i.toString(16).padStart(2, '0'))
      .join('');

    return new Promise<void>((resolve, reject) => {
      this.request = new Request(this.buildContextUrl(this.context.id!), {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-client-hash': clientHash,
          'x-client-time': clientTime,
          'x-requested-with': 'pixivcomic'
        }
      });

      this.request.addListener('onload', data => {
        let textDecoder = new TextDecoder();
        let json: { data?: EpisodeData } = JSON.parse(textDecoder.decode(data));

        if (json && json.data) {
          this.context = this.standardContext(json.data);

          /**
           * Beware the images from pixiv comic have been encrypted, for displaying
           * the previews in download selector we append a image resolver to the
           * context, then target page can call the resolver to get the url of the
           * images
           */
          this.context.pageResolver = page => {
            return new Promise<string>((resolve, reject) => {
              const download = new Download(page.url, {
                method: 'GET',
                headers: {
                  'X-Cobalt-Thumber-Parameter-Gridshuffle-Key': page.key
                }
              });

              download.addListener('onfinish', data => {
                decrypteImage(page, data as Blob).then(resolve, reject);
              });
              download.addListener('onerror', reject);

              download.download();
            });
          };

          /**
           * Append current url to context
           */
          this.context.targetUrl = this.url;

          resolve();
        } else {
          reject(new Error('Fetch data error'));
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

export default EpisodeParser;
