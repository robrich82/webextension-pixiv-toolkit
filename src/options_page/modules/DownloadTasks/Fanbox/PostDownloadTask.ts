import MultipleDownloadTask, { type MultipleDownloadTaskOptions } from '../MultiplePagesDownloadTask';

/**
 * @class
 */
class PostDownloadTask extends MultipleDownloadTask {
  /**
   * @inheritdoc
   */
  type = 'FANBOX_POST';

  constructor(options: MultipleDownloadTaskOptions) {
    super(options);
  }

  /**
   * Create a pixiv illustration download task
   */
  static create(options: MultipleDownloadTaskOptions): PostDownloadTask {
    return new PostDownloadTask(options);
  }
}

export default PostDownloadTask;
