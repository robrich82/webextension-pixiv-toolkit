import MultipleDownloadTask, { type MultipleDownloadTaskOptions } from '../MultiplePagesDownloadTask';

/**
 * @class
 */
class MangaDownloadTask extends MultipleDownloadTask {
  /**
   * @inheritdoc
   */
  type = 'PIXIV_MANGA';

  constructor(options: MultipleDownloadTaskOptions) {
    super(options);
  }

  /**
   * Create a pixiv illustration download task
   */
  static create(options: MultipleDownloadTaskOptions): MangaDownloadTask {
    return new MangaDownloadTask(options);
  }

  /**
   * @override
   */
  canSaveInfo(): true {
    return true;
  }
}

export default MangaDownloadTask;
