import GlobalSettings from '@/modules/GlobalSettings';
import type NovelResource from '@/modules/PageResource/Pixiv/NovelResource';
import type { NovelResourceContext } from '@/modules/PageResource/Pixiv/NovelResource';
import type { AddDownloadOptions } from '@/options_page/services/DownloadService';
import { PixivNovelDownloadTask as NovelDownloadTask } from '@/options_page/modules/DownloadTasks';

class NovelAdapter {
  /** Target page url */
  url: string;

  /** The resource's context, with the page's url added; set by createDownloadTask(). */
  context!: NovelResourceContext & { targetUrl?: string };

  /**
   * @param url Target page url
   */
  constructor(url: string) {
    this.url = url;
  }

  /**
   * Create a adapter instance
   * @param url Target page url
   */
  static create(url: string): NovelAdapter {
    return new NovelAdapter(url);
  }

  /**
   * Create non-options setted download task instance
   */
  async createDownloadTask(resource: NovelResource, options: AddDownloadOptions): Promise<NovelDownloadTask> {
    this.context = resource.getContext();

    /**
     * Append current url to context
     */
    this.context.targetUrl = this.url;

    return NovelDownloadTask.create({
      id: 'pixiv:illust:' + this.context.id,
      url: this.url,
      renameRule: GlobalSettings().novelRenameRule,
      includeDescription: GlobalSettings().novelIncludeDescription,
      context: this.context
    });
  }
}

export default NovelAdapter;
