import GlobalSettings, { type StoredSettings } from '@/modules/GlobalSettings';
import type PostResource from '@/modules/PageResource/Fanbox/PostResource';
import type { PostResourceContext } from '@/modules/PageResource/Fanbox/PostResource';
import type { AddDownloadOptions } from '@/options_page/services/DownloadService';
import { FanboxPostDownloadTask as PostDownloadTask } from '@/options_page/modules/DownloadTasks';

class PostAdapter {
  /** Target page url */
  url: string;

  /** The resource's context, with the page's url added; set by createDownloadTask(). */
  context!: PostResourceContext & { targetUrl?: string };

  /** Never set. */
  postId: string | undefined;

  settings: StoredSettings;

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
  static create(url: string): PostAdapter {
    return new PostAdapter(url);
  }

  /**
   * Create non-options setted download task instance
   */
  async createDownloadTask(resource: PostResource, options: AddDownloadOptions): Promise<PostDownloadTask> {
    this.context = resource.getContext();

    /**
     * Append current url to context
     */
    this.context.targetUrl = this.url;

    return PostDownloadTask.create({
      id: resource.getUid(),
      url: this.url,
      pages: this.context.pages,
      selectedIndexes: options.selectedIndexes,
      renameRule: this.settings.fanboxPostRenameRule,
      renameImageRule: this.settings.fanboxPostRenameImageRule,
      pageNumberStartWithOne:
        this.settings.fanboxPostPageNumberStartWithOne === -2
          ? this.settings.globalTaskPageNumberStartWithOne
          : this.settings.fanboxPostPageNumberStartWithOne,
      pageNumberLength:
        this.settings.fanboxPostPageNumberLength === -2
          ? this.settings.globalTaskPageNumberLength
          : this.settings.fanboxPostPageNumberLength,
      context: this.context
    });
  }
}

export default PostAdapter;
