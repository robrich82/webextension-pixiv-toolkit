import AbstractResource from '../AbstractResource';
import type { IllustContext } from '@/modules/Parser/Pixiv/IllustParser';
import type { UgoiraFormat } from '@/options_page/modules/UgoiraEncoders/codecs';

/** The parser's context, and the page's url. */
export type IllustResourceContext = IllustContext & { url: string };

class IllustResource extends AbstractResource<IllustResourceContext> {
  static __PACK_NAME__ = 'ILLUST';

  static ILLUST_TYPE = 0;

  static MANGA_TYPE = 1;

  static UGOIRA_TYPE = 2;

  constructor(context: IllustResourceContext) {
    super(context);
  }

  static create(context: IllustResourceContext): IllustResource {
    return new IllustResource(context);
  }

  getUid(): string {
    return 'pixiv_illust:' + this.getId();
  }

  isIllust(): boolean {
    return this.context.illustType === IllustResource.ILLUST_TYPE;
  }

  isManga(): boolean {
    return this.context.illustType === IllustResource.MANGA_TYPE;
  }

  isUgoira(): boolean {
    return this.context.illustType === IllustResource.UGOIRA_TYPE;
  }

  getType(): string {
    if (this.isIllust()) {
      return 'pixiv_illust';
    } else if (this.isManga()) {
      return 'pixiv_manga';
    } else if (this.isUgoira()) {
      return 'pixiv_ugoira';
    } else {
      return 'pixiv_illust';
    }
  }

  packName(): string {
    return IllustResource.__PACK_NAME__;
  }

  /**
   * @param convertType Required for an ugoira
   */
  getDownloadTaskId(convertType?: UgoiraFormat): string {
    if (this.isUgoira()) {
      return this.getUid() + ':' + convertType!.toLowerCase();
    } else {
      return this.getUid();
    }
  }
}

export default IllustResource;
