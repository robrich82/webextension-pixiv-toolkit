import GlobalSettings, { type StoredSettings } from '@/modules/GlobalSettings';
import type EpisodeResource from '@/modules/PageResource/PixivComic/EpisodeResource';
import type { EpisodeResourceContext } from '@/modules/PageResource/PixivComic/EpisodeResource';
import type { AddDownloadOptions } from '@/options_page/services/DownloadService';
import { PixivComicEpisodeDownloadTask as EpisodeDownloadTask } from '@/options_page/modules/DownloadTasks';

class EpisodeAdapter {
  yek =
    'm' +
    'A' +
    't' +
    'W' +
    '1' +
    'X' +
    '8' +
    'S' +
    'z' +
    'G' +
    'S' +
    '8' +
    '8' +
    '0' +
    'f' +
    's' +
    'j' +
    'E' +
    'X' +
    'l' +
    'M' +
    '7' +
    '3' +
    'Q' +
    'p' +
    'S' +
    '1' +
    'i' +
    '4' +
    'k' +
    'U' +
    'M' +
    'B' +
    'h' +
    'y' +
    'h' +
    'd' +
    'a' +
    'Y' +
    'y' +
    'S' +
    'k' +
    '8' +
    'n' +
    'W' +
    'z' +
    '5' +
    '3' +
    '3' +
    'n' +
    'r' +
    'E' +
    'u' +
    'n' +
    'a' +
    'S' +
    'p' +
    'l' +
    'g' +
    '6' +
    '3' +
    'f' +
    'z' +
    'T';

  /** Target page url */
  url: string;

  declare settings: StoredSettings;

  /** The resource's context, with the page's url added; set by createDownloadTask(). */
  context!: EpisodeResourceContext & { targetUrl?: string };

  /**
   * @param url Target page url
   */
  constructor(url: string) {
    this.url = url;
    this.settings = GlobalSettings();
  }

  /**
   * Create a adapter instance
   * @param url Target page url
   */
  static create(url: string): EpisodeAdapter {
    return new EpisodeAdapter(url);
  }

  /**
   * Create non-options setted download task instance
   */
  async createDownloadTask(resource: EpisodeResource, options: AddDownloadOptions): Promise<EpisodeDownloadTask> {
    this.context = resource.getContext();
    this.context.targetUrl = this.url;

    return EpisodeDownloadTask.create({
      id: 'pixiv_comic:episode:' + this.context.id,
      url: this.url,
      pages: this.context.pages,
      pageNumberStartWithOne:
        this.settings.pixivComicEpisodePageNumberStartWithOne === -2
          ? this.settings.globalTaskPageNumberStartWithOne
          : this.settings.pixivComicEpisodePageNumberStartWithOne,
      pageNumberLength:
        this.settings.pixivComicEpisodePageNumberLength === -2
          ? this.settings.globalTaskPageNumberStartWithOne
          : this.settings.pixivComicEpisodePageNumberLength,
      renameRule: this.settings.pixivComicEpisodeRenameRule,
      renameImageRule: this.settings.pixivComicEpisodeRenameImageRule,
      context: this.context
    });
  }
}

export default EpisodeAdapter;
