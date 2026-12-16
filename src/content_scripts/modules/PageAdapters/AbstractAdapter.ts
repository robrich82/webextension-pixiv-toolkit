import type { PageResource } from '@/modules/PageResource';

/** An adapter class, as `Adapter` picks one by page type. */
export interface AdapterClass {
  getAdapter(context: { url: string }): AbstractAdapter;
}

abstract class AbstractAdapter {
  url: string;

  context: Record<string, unknown>;

  constructor(url: string) {
    this.url = url;
    this.context = {};
  }

  /** Parses the page and builds its resource. */
  abstract getResource(): Promise<PageResource>;

  /** Stops a parse in progress. */
  abstract abort(): void;
}

export default AbstractAdapter;
