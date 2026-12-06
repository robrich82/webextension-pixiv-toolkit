import AbstractResource from '../AbstractResource';
import type { NovelContext } from '@/modules/Parser/Pixiv/NovelParser';

/** The parser's context, and the page's url. */
export type NovelResourceContext = NovelContext & { url: string };

class NovelResource extends AbstractResource<NovelResourceContext> {
  static __PACK_NAME__ = 'NOVEL';

  constructor(context: NovelResourceContext) {
    super(context);
  }

  static create(context: NovelResourceContext): NovelResource {
    return new NovelResource(context);
  }

  getUid(): string {
    return 'pixiv_novel:' + this.getId();
  }

  getType(): string {
    return 'pixiv_novel';
  }

  packName(): string {
    return NovelResource.__PACK_NAME__;
  }
}

export default NovelResource;
