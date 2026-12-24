import Event, { type Listener } from '@/modules/Event';
import { RuntimeError } from '@/errors';
import type { UgoiraCodec } from '../UgoiraEncoders/codecs';

export type DownloadTaskEvents = {
  start: [];
  /** A task's download or conversion progress, 0 to 1. */
  progress: [progress: number];
  pause: [];
  stop: [];
  error: [];
  complete: [];
  failure: [];
  statechange: [];
};

/** A task as `toJson()` hands it to the download manager page and the content scripts: plain data. */
export interface DownloadTaskJson {
  type: string;
  id: string;
  url: string;
  title: string;
  context: object;
  state: number;
  progress: number;
  downloadId: number | undefined;
  error: string | null;
  /** An ugoira's conversion progress, 0 to 1. */
  processProgress?: number;
  convertType?: string;
  /** The codec an ugoira was encoded with instead of the one asked for; null when there was no fallback. */
  fallbackCodec?: UgoiraCodec | null;
}

abstract class AbstractDownloadTask<Context extends object = object> extends Event<DownloadTaskEvents> {
  /** Which site and kind of work: `PIXIV_ILLUST`, `FANBOX_POST`… */
  type!: string;

  state: number;

  id!: string;

  url!: string;

  title = '';

  context: Context = {} as Context;

  progress = 0;

  /** Whatever the last failure threw. */
  lastError: unknown;

  /** The last file saved. */
  lastDownloadId: number | undefined;

  isDelete = false;

  declare PENDING_STATE: 1;
  declare DOWNLOADING_STATE: 2;
  declare PAUSED_STATE: 3;
  declare COMPLETE_STATE: 4;
  declare FAILURE_STATE: -1;
  declare PROCESSING_STATE: 99;

  constructor() {
    super();
    this.PENDING_STATE = 1;
    this.DOWNLOADING_STATE = 2;
    this.PAUSED_STATE = 3;
    this.COMPLETE_STATE = 4;
    this.FAILURE_STATE = -1;
    this.PROCESSING_STATE = 99;

    this.state = this.PENDING_STATE;
  }

  isPending(): boolean {
    return this.state === this.PENDING_STATE;
  }

  isDownloading(): boolean {
    return this.state === this.DOWNLOADING_STATE;
  }

  isPaused(): boolean {
    return this.state === this.PAUSED_STATE;
  }

  isComplete(): boolean {
    return this.state === this.COMPLETE_STATE;
  }

  isFailure(): boolean {
    return this.state === this.FAILURE_STATE;
  }

  addListener<Name extends keyof DownloadTaskEvents>(
    eventName: Name,
    listener: Listener<DownloadTaskEvents[Name]>,
    thisArg?: unknown
  ): void {
    super.addListener(eventName, listener, thisArg);
  }

  /**
   * Change task's state
   * @fires this#statechange
   */
  changeState(state: number): void {
    this.state = state;
    this.dispatch('statechange');
  }

  /**
   * Fail the task: the downloader's `failure` event (a file could not be downloaded or
   * saved), or a task whose final save or conversion failed. Files already saved stay.
   * @fires AbstractDownloadTask#failure
   */
  onFailure(): void {
    this.changeState(this.FAILURE_STATE);
    this.dispatch('failure');
  }

  /**
   * Queue a paused or failed task to start again. A complete task can't be: it has nothing
   * left to download, and starting it would only save its files again. Downloading the
   * work again goes through `addDownload` with `redownload`, which replaces the task.
   * @throws {RuntimeError} The task is downloading, processing or complete.
   */
  tryPending(): void {
    if (this.isPending()) {
      return;
    }

    if (this.isPaused() || this.isFailure()) {
      this.changeState(this.PENDING_STATE);
      return;
    }

    throw new RuntimeError(`Task can't be pending`);
  }

  /**
   * Mark the task has been deleted
   */
  markDelete(): void {
    this.isDelete = true;
  }

  /**
   * Before you start a download, call tryPending first to make sure the download
   * can start.
   */
  abstract start(reset?: boolean): void | Promise<void>;

  abstract pause(): void;

  /**
   * Must call stop method before delete the task
   */
  abstract stop(): void;

  toJson(): DownloadTaskJson {
    return {
      type: this.type,
      id: this.id,
      url: this.url,
      title: this.title,
      context: this.context,
      state: this.state,
      progress: this.progress,
      downloadId: this.lastDownloadId,
      // An Error doesn't survive the trip to the page, so send its message.
      error: this.lastError ? (this.lastError as Error).message || String(this.lastError) : null
    };
  }
}

export default AbstractDownloadTask;
