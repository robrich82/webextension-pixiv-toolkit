import AbstractResource from '../AbstractResource';
import type { FanboxPostContext } from '@/modules/Parser/Fanbox/PostParser';

/** The parser's context, and the page's url. */
export type PostResourceContext = FanboxPostContext & { url: string };

class PostResource extends AbstractResource<PostResourceContext> {
  static __PACK_NAME__ = 'FANBOX_POST';

  constructor(context: PostResourceContext) {
    super(context);
  }

  static create(context: PostResourceContext): PostResource {
    return new PostResource(context);
  }

  getUid(): string {
    return 'fanbox_post:' + this.getId();
  }

  getType(): string {
    return 'fanbox_post';
  }

  packName(): string {
    return PostResource.__PACK_NAME__;
  }
}

export default PostResource;
