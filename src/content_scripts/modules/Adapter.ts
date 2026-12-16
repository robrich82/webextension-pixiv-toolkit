import {
  FanboxPostAdapter,
  PixivComicEpisodeAdapter,
  PixivIllustAdapter,
  PixivNovelAdapter
} from '@/content_scripts/modules/PageAdapters';
import type AbstractAdapter from '@/content_scripts/modules/PageAdapters/AbstractAdapter';
import type { AdapterClass } from '@/content_scripts/modules/PageAdapters/AbstractAdapter';
import type { PageResource } from '@/modules/PageResource';
import { RuntimeError } from '@/errors';

class Adapter {
  adapter: AbstractAdapter | null | undefined;

  typeAdapterMaps: { type: string; adapter: AdapterClass }[] = [
    {
      type: 'pixiv_illust',
      adapter: PixivIllustAdapter
    },
    {
      type: 'pixiv_novel',
      adapter: PixivNovelAdapter
    },
    {
      type: 'pixiv_comic_episode',
      adapter: PixivComicEpisodeAdapter
    },
    {
      type: 'fanbox_post',
      adapter: FanboxPostAdapter
    }
  ];

  /**
   * Abort parse context
   */
  abort(): void {
    if (this.adapter) {
      try {
        this.adapter.abort();
        this.adapter = null;
      } catch (error) {
        console.error(error);
      }
    }
  }

  /** Undefined when no adapter handles `type`. */
  async getResource(type: string, url: string): Promise<PageResource | undefined> {
    this.abort();

    for (let map of this.typeAdapterMaps) {
      if (map.type === type) {
        if (map.adapter) {
          let context = { type, url };
          this.adapter = map.adapter.getAdapter(Object.assign({}, context));
          return await this.adapter.getResource();
        } else {
          throw new RuntimeError(`Can't get resource ${url}`);
        }
      }
    }
  }
}

export default Adapter;
