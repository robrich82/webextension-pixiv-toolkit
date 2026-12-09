import type { ActionResult, ServiceMessage } from '@/modules/Extension/messages';
import type { ServiceMap } from './services';

/**
 * The methods the content scripts and the extension pages call in the background, by service. Only the
 * types hold to it: `Application.onMessage` calls whatever method an action names.
 */
type BackgroundRoutes = {
  badge: 'activeIcon' | 'deactiveAction';
  download: 'getDownloadManagerTab' | 'ensureDownloadManagerOpen' | 'saveFile';
  fanbox: 'postInfo';
  history: 'itemVisit' | 'itemDownload' | 'deleteItem' | 'importItems' | 'clear' | 'checkIfDownloaded';
};

/** A `{ to: 'ws' }` message, which `Application.onMessage` routes to a background service. */
export type BackgroundMessage = ServiceMessage<'ws', ServiceMap, BackgroundRoutes>;

/** What `runtime.sendMessage` resolves to for a background action; undefined when the method threw. */
export type BackgroundResult<A extends BackgroundMessage['action']> = ActionResult<ServiceMap, A> | undefined;
