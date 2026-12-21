/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-08-01 01:14:07
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-09-22 13:05:04
 * @FilePath: \webextension-pixiv-toolkit\src\options_page\modules\DownloadTasks\Pixiv\IllustDownloadTask.js
 */
import MultipleDownloadTask, { type MultipleDownloadTaskOptions } from '../MultiplePagesDownloadTask';

/**
 * @class
 */
class IllustDownloadTask extends MultipleDownloadTask {
  /**
   * @inheritdoc
   */
  type = 'PIXIV_ILLUST';

  constructor(options: MultipleDownloadTaskOptions) {
    super(options);
  }

  /**
   * Create a pixiv illustration download task
   */
  static create(options: MultipleDownloadTaskOptions): IllustDownloadTask {
    return new IllustDownloadTask(options);
  }

  /**
   * @override
   */
  canSaveInfo(): true {
    return true;
  }
}

export default IllustDownloadTask;
