import GlobalSettings, { type StoredSettings } from '@/modules/GlobalSettings';
import type IllustResource from '@/modules/PageResource/Pixiv/IllustResource';
import type { IllustResourceContext } from '@/modules/PageResource/Pixiv/IllustResource';
import type AbstractDownloadTask from '../../DownloadTasks/AbstractDownloadTask';
import type { AddDownloadOptions } from '@/options_page/services/DownloadService';
import {
  PixivIllustDownloadTask as IllustDownloadTask,
  PixivMangaDownloadTask as MangaDownloadTask,
  PixivUgoiraDownloadTask as UgoiraDownloadTask
} from '@/options_page/modules/DownloadTasks';
import { VIDEO_CONTAINERS, codecSettingKey } from '@/options_page/modules/UgoiraEncoders/video';
import type { VideoContainer } from '@/options_page/modules/UgoiraEncoders/codecs';

class IllustAdapter {
  settings: StoredSettings;

  /** Target page url */
  url: string;

  /** The resource's context, with the page's url added; set by createDownloadTask(). */
  context!: IllustResourceContext & { targetUrl?: string };

  /**
   * @param url Target page url
   */
  constructor(url: string) {
    this.settings = GlobalSettings();
    this.url = url;
  }

  /**
   * Create a adapter instance
   * @param url Target page url
   */
  static create(url: string): IllustAdapter {
    return new IllustAdapter(url);
  }

  createIllustDownloadTask(resource: IllustResource, options: AddDownloadOptions): IllustDownloadTask {
    return IllustDownloadTask.create({
      id: resource.getUid(),
      url: this.url,
      // An illust's or manga's context has its pages.
      pages: this.context.pages!,
      selectedIndexes: options.selectedIndexes,
      renameRule: this.settings.illustRenameRule,
      renameImageRule: this.settings.illustRenameImageRule,
      pageNumberStartWithOne:
        this.settings.illustrationPageNumberStartWithOne === -2
          ? this.settings.globalTaskPageNumberStartWithOne
          : this.settings.illustrationPageNumberStartWithOne,
      pageNumberLength:
        this.settings.illustrationPageNumberLength === -2
          ? this.settings.globalTaskPageNumberLength
          : this.settings.illustrationPageNumberLength,
      context: this.context
    });
  }

  createMangaDownloadTask(resource: IllustResource, options: AddDownloadOptions): MangaDownloadTask {
    return MangaDownloadTask.create({
      id: resource.getUid(),
      url: this.url,
      // An illust's or manga's context has its pages.
      pages: this.context.pages!,
      selectedIndexes: options.selectedIndexes,
      renameRule: this.settings.mangaRenameRule,
      renameImageRule: this.settings.mangaRenameImageRule,
      pageNumberStartWithOne:
        this.settings.mangaPageNumberStartWithOne === -2
          ? this.settings.globalTaskPageNumberStartWithOne
          : this.settings.mangaPageNumberStartWithOne,
      pageNumberLength:
        this.settings.mangaPageNumberLength === -2
          ? this.settings.globalTaskPageNumberLength
          : this.settings.mangaPageNumberLength,
      context: this.context
    });
  }

  createUgoiraDownloadTask(resource: IllustResource, options: AddDownloadOptions): UgoiraDownloadTask {
    const convertType = options?.ugoiraConvertType;
    const isVideo = Object.hasOwn(VIDEO_CONTAINERS, convertType ?? '');
    const known =
      isVideo ||
      [
        UgoiraDownloadTask.ZIP_CONVERT_TYPE,
        UgoiraDownloadTask.GIF_CONVERT_TYPE,
        UgoiraDownloadTask.APNG_CONVERT_TYPE
      ].includes(convertType!);

    if (!known) {
      throw new Error(`Unknown ugoira convert type: ${convertType}`);
    }

    const downloadTask = UgoiraDownloadTask.create({
      uid: resource.getUid(),
      // Checked above: one of the formats.
      id: resource.getDownloadTaskId(convertType as Parameters<IllustResource['getDownloadTaskId']>[0]),
      url: this.url,
      // An ugoira's context has its zip and frames.
      resource: this.context.illustOriginalSrc!,
      frames: this.context.illustFrames!,
      packAnimationJsonType: this.settings.animationJsonFormat,
      renameRule: this.settings.ugoiraRenameRule,
      context: this.context,
      convertType: convertType!,
      codec: isVideo ? this.settings[codecSettingKey(convertType as VideoContainer)] : undefined
    });

    return downloadTask;
  }

  /**
   * Create non-options setted download task instance
   */
  async createDownloadTask(
    resource: IllustResource,
    options: AddDownloadOptions
  ): Promise<AbstractDownloadTask | undefined> {
    this.context = resource.getContext();

    /**
     * Append current url to context
     */
    this.context.targetUrl = this.url;

    if (resource.isIllust()) {
      return this.createIllustDownloadTask(resource, options);
    } else if (resource.isManga()) {
      return this.createMangaDownloadTask(resource, options);
    } else if (resource.isUgoira()) {
      return this.createUgoiraDownloadTask(resource, options);
    }
  }
}

export default IllustAdapter;
