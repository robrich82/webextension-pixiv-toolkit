import { PixivComicEpisodeParser } from '@/modules/Parser';
import { PixivComicEpisdoeResource } from '@/modules/PageResource';
import AbstractAdapter from '@/content_scripts/modules/PageAdapters/AbstractAdapter';
import type { EpisodeResourceContext } from '@/modules/PageResource/PixivComic/EpisodeResource';

class EpisodeAdapter extends AbstractAdapter {
  parser: PixivComicEpisodeParser | undefined;

  constructor(url: string) {
    super(url);
  }

  static getAdapter({ url }: { url: string }): EpisodeAdapter {
    return new EpisodeAdapter(url);
  }

  async getResource(): Promise<PixivComicEpisdoeResource> {
    this.parser = PixivComicEpisodeParser.create(this.url);
    await this.parser.parserContext();
    let context = this.parser.getContext() as EpisodeResourceContext;

    /**
     * Append url to context
     */
    context.url = this.url;
    return PixivComicEpisdoeResource.create(context);
  }

  abort(): void {
    if (this.parser) {
      this.parser.abort();
    }
  }
}

export default EpisodeAdapter;
