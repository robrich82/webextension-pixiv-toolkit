import { PixivNovelParser } from '@/modules/Parser';
import { PixivNovelResource } from '@/modules/PageResource';
import AbstractAdapter from '@/content_scripts/modules/PageAdapters/AbstractAdapter';
import type { NovelResourceContext } from '@/modules/PageResource/Pixiv/NovelResource';

class NovelAdapter extends AbstractAdapter {
  parser: PixivNovelParser | undefined;

  constructor(url: string) {
    super(url);
  }

  static getAdapter({ url }: { url: string }): NovelAdapter {
    return new NovelAdapter(url);
  }

  async getResource(): Promise<PixivNovelResource> {
    this.parser = PixivNovelParser.create(this.url);
    await this.parser.parseContext();
    let context = this.parser.getContext() as NovelResourceContext;

    /**
     * Append url to context
     */
    context.url = this.url;
    return PixivNovelResource.create(context);
  }

  abort(): void {
    if (this.parser) {
      this.parser.abort();
    }
  }
}

export default NovelAdapter;
