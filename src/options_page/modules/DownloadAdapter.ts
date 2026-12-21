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

/** A site's download adapter, taking resources of type R. */
interface SiteAdapterClass<R = never> {
  create(url: string): {
    // Property syntax, so the parameter is checked contravariantly.
    createDownloadTask: (resource: R, options: AddDownloadOptions) => Promise<AbstractDownloadTask | undefined>;
  };
}

/** Each resource class's adapter; set() only pairs a class with an adapter that takes its resources. */
interface AdapterMap extends Map<Function, SiteAdapterClass> {
  set<R>(resourceClass: abstract new (...args: never) => R, adapter: SiteAdapterClass<R>): this;
}

class DownloadAdapter {
  adapterMaps: AdapterMap = new Map();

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
