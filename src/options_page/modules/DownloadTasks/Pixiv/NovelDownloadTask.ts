import AbstractDownloadTask from '../AbstractDownloadTask';
import GlobalSettings from '@/modules/GlobalSettings';
import FileSystem from '../../FileSystem';
import NameFormatter from '@/modules/Util/NameFormatter';
import pathjoin from '@/modules/Util/pathjoin';
import type { NovelContext } from '@/modules/Parser/Pixiv/NovelParser';

/** The settings are read as stored, so either can be missing on an install that never saved it. */
export interface NovelDownloadTaskOptions {
  id: string;
  url: string;
  renameRule?: string;
  includeDescription?: boolean;
  context: NovelContext;
}

class NovelDownloadTask extends AbstractDownloadTask<NovelContext> {
  type = 'PIXIV_NOVEL';

  options: NovelDownloadTaskOptions;

  constructor(options: NovelDownloadTaskOptions) {
    super();

    this.id = options.id;
    this.url = options.url;
    this.state = this.PENDING_STATE;
    this.title = options.context.title;
    this.context = options.context;
    this.options = options;
  }

  /**
   * Create a pixiv illustration download task
   */
  static create(options: NovelDownloadTaskOptions): NovelDownloadTask {
    return new NovelDownloadTask(options);
  }

  async makeTxtBook(): Promise<void> {
    let contentParts: string[] = [];

    contentParts.push(this.url);
    contentParts.push(this.context.userName);
    contentParts.push(this.title);

    if (this.options.includeDescription) {
      contentParts.push(this.context.description.replace(/<br\s*\/>/gi, '\r\n').trim());
    }

    this.context.sections.forEach(section => {
      contentParts.push(section.replace(/<br\s*\/>/gi, '\r\n').trim());
    });

    let content = contentParts.join('\r\n'.repeat(2));

    await this.saveBook(new Blob([content], { type: 'text/plain' }), 'txt');
  }

  async saveBook(blob: Blob, extension: string): Promise<void> {
    let url = URL.createObjectURL(blob);
    let nameFormatter = NameFormatter.getFormatter({ context: this.context });
    let downloadId;

    try {
      downloadId = this.lastDownloadId = await FileSystem.getDefault().saveFileInBackground({
        url,
        filename:
          pathjoin(
            GlobalSettings().downloadRelativeLocation,
            nameFormatter.format(this.options.renameRule, this.context.id + '_' + this.context.title)
          ) +
          '.' +
          extension
      });
    } finally {
      FileSystem.getDefault().revokeWhenSaved(downloadId, url);
    }
  }

  /**
   * Builds and saves the book. Only a pending task starts.
   * @override
   */
  async start(): Promise<void> {
    if (!this.isPending()) {
      return;
    }

    this.changeState(this.DOWNLOADING_STATE);
    this.dispatch('start');

    try {
      await this.makeTxtBook();
    } catch (error) {
      console.error(`Could not save novel ${this.id}`, error);
      this.lastError = error;
      this.onFailure();
      return;
    }

    this.progress = 1;
    this.changeState(this.COMPLETE_STATE);
    this.dispatch('complete');
  }

  /**
   * @override
   */
  pause(): void {
    //
  }

  /**
   * @override
   */
  stop(): void {
    //
  }
}

export default NovelDownloadTask;
