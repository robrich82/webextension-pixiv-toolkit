import { FanboxPostParser } from '@/modules/Parser';
import { FanboxPostResource } from '@/modules/PageResource';
import AbstractAdapter from '@/content_scripts/modules/PageAdapters/AbstractAdapter';
import type { PostResourceContext } from '@/modules/PageResource/Fanbox/PostResource';

class PostAdapter extends AbstractAdapter {
  parser: FanboxPostParser | undefined;

  constructor(url: string) {
    super(url);
  }

  static getAdapter({ url }: { url: string }): PostAdapter {
    return new PostAdapter(url);
  }

  async getResource(): Promise<FanboxPostResource> {
    this.parser = FanboxPostParser.create(this.url);
    await this.parser.parseContext();
    let context = this.parser.getContext() as PostResourceContext;

    /**
     * Append url to context
     */
    context.url = this.url;
    return FanboxPostResource.create(context);
  }

  abort(): void {
    this.parser && this.parser.abort();
  }
}

export default PostAdapter;
