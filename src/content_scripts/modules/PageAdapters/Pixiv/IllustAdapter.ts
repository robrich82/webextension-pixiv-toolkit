import { PixivIllustParser } from '@/modules/Parser';
import { PixivIllustResource } from '@/modules/PageResource';
import AbstractAdapter from '@/content_scripts/modules/PageAdapters/AbstractAdapter';
import type { IllustResourceContext } from '@/modules/PageResource/Pixiv/IllustResource';

class IllustAdapter extends AbstractAdapter {
  parser: PixivIllustParser | undefined;

  constructor(url: string) {
    super(url);
  }

  static getAdapter({ url }: { url: string }): IllustAdapter {
    return new IllustAdapter(url);
  }

  async getResource(): Promise<PixivIllustResource> {
    this.parser = PixivIllustParser.create(this.url);
    await this.parser.parseContext();
    let context = this.parser.getContext() as IllustResourceContext;

    /**
     * Append url to context
     */
    context.url = this.url;
    return PixivIllustResource.create(context);
  }

  abort(): void {
    if (this.parser) {
      this.parser.abort();
    }
  }
}

export default IllustAdapter;
