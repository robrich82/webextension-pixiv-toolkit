import DownloadTaskExistsError from '@/errors/DownloadTaskExistsError';
import DownloadTaskNotFoundError from '@/errors/DownloadTaskNotFoundError';
import Event from '@/modules/Event';
import type AbstractDownloadTask from './DownloadTasks/AbstractDownloadTask';
import type { DownloadTaskJson } from './DownloadTasks/AbstractDownloadTask';

export type DownloadManagerEvents = {
  /** The ids of the tasks changed since the last flushChangedTasks(). */
  update: [changedTaskIds: string[]];
  error: [error: unknown];
};

/**
 * @class Manage download tasks
 */
class DownloadManager extends Event<DownloadManagerEvents> {
  static defaultInstance: DownloadManager | undefined;

  /** The tasks, by id. */
  tasks: Map<string, AbstractDownloadTask> = new Map();

  changedTaskIds: string[] = [];

  maxDownloadingTasks = 3;

  /** What the last start or pause that failed threw; null until one has. */
  lastError: unknown = null;

  static getDefault(): DownloadManager {
    if (!DownloadManager.defaultInstance) {
      DownloadManager.defaultInstance = new DownloadManager();
    }

    return DownloadManager.defaultInstance;
  }

  /**
   * Set property `maxDownloadingTasks`, max is 3 and min is 1
   * @param number Coerced to a number; anything not finite counts as 1.
   */
  setMaxDownloadingTasks(number: unknown): void {
    number = Number(number);
    // NaN (a cleared field, which Firefox's storage keeps) would lift the cap.
    number = Number.isFinite(number) ? Math.min(3, Math.max(1, number as number)) : 1;

    let increaseProcessed = this.maxDownloadingTasks < (number as number);

    this.maxDownloadingTasks = number as number;

    if (increaseProcessed) {
      this.startTasks();
    }
  }

  /**
   * Get a download task using given id
   * @throws {DownloadTaskNotFoundError}
   */
  getTask(id: string): AbstractDownloadTask {
    if (!this.tasks.has(id)) {
      throw new DownloadTaskNotFoundError();
    }

    return this.tasks.get(id)!;
  }

  tasksUpdate(id: string): void {
    if (this.changedTaskIds.indexOf(id) < 0) {
      this.changedTaskIds.push(id);
    }

    this.dispatch('update', [this.changedTaskIds]);
  }

  getAllTasks(): Map<string, AbstractDownloadTask> {
    return this.tasks;
  }

  getAvaliableTasksJson(): DownloadTaskJson[] {
    let dataset: DownloadTaskJson[] = [];

    Array.from(this.tasks).forEach(item => {
      let task = item[1];

      if (!task.isDelete) {
        dataset.push(task.toJson());
      }
    });

    return dataset;
  }

  /**
   * Flush the updated tasks
   */
  flushChangedTasks(json = true): DownloadTaskJson[] {
    let changedTaskIds = this.changedTaskIds;
    this.changedTaskIds = [];

    let tasks = Array.from(this.tasks).filter(item => {
      let taskId = item[0];
      return changedTaskIds.indexOf(taskId) > -1;
    });

    return tasks.map(task => task[1].toJson());
  }

  listenTaskEvents(task: AbstractDownloadTask): void {
    task.addListener('statechange', () => {
      this.tasksUpdate(task.id);
    });

    task.addListener('progress', () => {
      this.tasksUpdate(task.id);
    });

    task.addListener('error', () => {
      this.tasksUpdate(task.id);
    });

    task.addListener('complete', () => {
      this.tasksUpdate(task.id);
      this.startTasks();
    });

    task.addListener('failure', () => {
      this.tasksUpdate(task.id);
      this.startTasks();
    });
  }

  /** The downloading tasks, as `[id, task]` entries. */
  get downloadingTasks(): [string, AbstractDownloadTask][] {
    return Array.from(this.tasks).filter(item => item[1].isDownloading());
  }

  /**
   * @fires DownloadManager#error
   */
  setLastError(error: unknown): void {
    this.lastError = error;
    this.dispatch('error', [error]);
  }

  reachDownloadingTasksLimit(): boolean {
    return this.downloadingTasks.length >= this.maxDownloadingTasks;
  }

  /**
   * Resume every paused task and retry every failed one, as many at once as the limit allows.
   */
  startAll(): void {
    for (const task of this.tasks.values()) {
      if (task.isPaused() || task.isFailure()) {
        task.tryPending();
      }
    }

    this.startTasks();
  }

  /**
   * Find which download task ready for starting and start it.
   */
  startTasks(): void {
    let tasks = Array.from(this.tasks);
    let index = 0;

    while (!this.reachDownloadingTasksLimit()) {
      let item = tasks[index];

      if (!item) {
        break;
      }

      index++;

      const task = this.getTask(item[0]);

      task.isPending() && task.start();
    }
  }

  /**
   * Add a download task to manager, throw error if it has the same id.
   * @throws {DownloadTaskExistsError}
   */
  async addTask(task: AbstractDownloadTask & { idKey?: string }): Promise<void> {
    // No task sets idKey, so this is its id.
    let id = (task as unknown as Record<string, string>)[task.idKey ? task.idKey : 'id'];

    if (this.tasks.has(id)) {
      throw new DownloadTaskExistsError();
    }

    this.listenTaskEvents(task);

    this.tasks.set(id, task);
    this.startTask(id);
  }

  /**
   * Delete a download task
   */
  async deleteTask(id: string): Promise<void> {
    let index = this.changedTaskIds.indexOf(id);

    if (index > -1) {
      this.changedTaskIds.splice(index, 1);
    }

    let downloadTask = this.getTask(id);
    downloadTask.markDelete();
    downloadTask.stop();
    this.tasks.delete(id);
    // A deleted download frees its slot for the next queued one.
    this.startTasks();
  }

  /**
   * Start a download task
   */
  async startTask(id: string): Promise<void> {
    let downloadTask = this.getTask(id);

    try {
      downloadTask.tryPending();

      if (!this.reachDownloadingTasksLimit()) {
        downloadTask.start();
      }
    } catch (error) {
      this.setLastError(error);
    }
  }

  /**
   * Pause a download task
   */
  async pauseTask(id: string): Promise<void> {
    try {
      this.getTask(id).pause();
    } catch (error) {
      this.setLastError(error);
    }
  }

  /**
   * Stop a download task
   */
  async stopTask(id: string): Promise<void> {
    this.getTask(id).stop();
  }
}

export default DownloadManager;
