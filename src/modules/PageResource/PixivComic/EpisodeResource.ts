import AbstractResource from '../AbstractResource';
import type { EpisodeContext } from '@/modules/Parser/PixivComic/EpisodeParser';

/** The parser's context, and the page's url. */
export type EpisodeResourceContext = EpisodeContext & { url: string };

class EpisodeResource extends AbstractResource<EpisodeResourceContext> {
  static __PACK_NAME__ = 'PIXIV_COMIC_EPISODE';

  constructor(context: EpisodeResourceContext) {
    super(context);
  }

  static create(context: EpisodeResourceContext): EpisodeResource {
    return new EpisodeResource(context);
  }

  getUid(): string {
    return 'pixiv_comic_episode:' + this.getId();
  }

  getType(): string {
    return 'pixiv_comic_episode';
  }

  packName(): string {
    return EpisodeResource.__PACK_NAME__;
  }
}

export default EpisodeResource;
