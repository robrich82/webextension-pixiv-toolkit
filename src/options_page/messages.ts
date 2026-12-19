import type { ActionResult, ServiceMessage } from '@/modules/Extension/messages';
import type { ServiceMap } from './services';

/**
 * The methods the content scripts, the background and other download manager tabs call in the download
 * manager, by service. Only the types hold to it: `Application.onMessage` calls whatever method an action names.
 */
type DownloadManagerRoutes = {
  download: 'addDownload' | 'checkIfDownloadManagerOpened' | 'checkReady';
};

/**
 * A `{ to: 'op' }` message, which the download manager's `Application.onMessage` routes to one of its services.
 * The router takes any `to` but `'ws'`; the type asks for `'op'`.
 */
export type DownloadManagerMessage = ServiceMessage<'op', ServiceMap, DownloadManagerRoutes>;

/** What `runtime.sendMessage` resolves to for a download manager action; undefined when the method threw. */
export type DownloadManagerResult<A extends DownloadManagerMessage['action']> = ActionResult<ServiceMap, A> | undefined;
