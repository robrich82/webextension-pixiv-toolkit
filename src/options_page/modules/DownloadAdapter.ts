import { RuntimeError } from '@/errors';
import { FanboxPostAdapter, PixivComicEpisodeAdapter, PixivIllustAdapter, PixivNovelAdapter } from './DownloadAdapters';
import {
  FanboxPostResource,
  PixivComicEpisdoeResource,
  PixivIllustResource,
  PixivNovelResource
} from '@/modules/PageResource/index';
import type AbstractDownloadTask from './DownloadTasks/AbstractDownloadTask';
import type AbstractResource from '@/modules/PageResource/AbstractResource';
import type { AddDownloadOptions } from '@/options_page/services/DownloadService';

/** A site's download adapter: each one takes its own resource class, which the map pairs it with. */
interface SiteAdapterClass {
  create(url: string): {
    createDownloadTask(resource: never, options: AddDownloadOptions): Promise<AbstractDownloadTask | undefined>;
  };
}

class DownloadAdapter {
  /** Each resource class's adapter. */
  adapterMaps: Map<Function, SiteAdapterClass> = new Map();

  constructor() {
    this.adapterMaps.set(FanboxPostResource, FanboxPostAdapter);
    this.adapterMaps.set(PixivComicEpisdoeResource, PixivComicEpisodeAdapter);
    this.adapterMaps.set(PixivIllustResource, PixivIllustAdapter);
    this.adapterMaps.set(PixivNovelResource, PixivNovelAdapter);
  }

  static create(): DownloadAdapter {
    return new DownloadAdapter();
  }

  /**
   * The task the resource's adapter makes.
   * @throws {RuntimeError} No adapter takes the resource's class.
   */
  async createDownloadTask(resource: AbstractResource, options: AddDownloadOptions): Promise<AbstractDownloadTask> {
    let adapter = this.adapterMaps.get(resource.constructor);

    if (!adapter) {
      throw new RuntimeError(`Cannot find download adapter with resource [${resource.constructor.name}].`);
    }

    let adpater = adapter.create(resource.getUrl());
    // The map pairs the adapter with the resource's class. IllustAdapter answers undefined only for an
    // illustType pixiv doesn't have.
    return (await adpater.createDownloadTask(resource as never, options)) as AbstractDownloadTask;
  }
}

export default DownloadAdapter;
