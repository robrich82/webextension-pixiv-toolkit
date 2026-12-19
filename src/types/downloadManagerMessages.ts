// Fails the type check once DownloadManagerMessage stops accepting a good message or rejecting a bad one.
// Type-level only, so nothing here runs.
import type { DownloadManagerMessage, DownloadManagerResult } from '@/options_page/messages';
import type { AddDownloadResult, SentResourceContext } from '@/options_page/services/DownloadService';
import type { ResourceContext } from '@/modules/PageResource/AbstractResource';
import type { ServiceMap } from '@/options_page/services';
import type DownloadService from '@/options_page/services/DownloadService';
import type SettingService from '@/options_page/services/SettingService';
import type { Accepts, Equal, Expect } from './typeAssertions';

export type NoArgs = Accepts<DownloadManagerMessage, { to: 'op'; action: 'download:checkReady' }>;
export type AddDownload = Accepts<
  DownloadManagerMessage,
  {
    to: 'op';
    action: 'download:addDownload';
    args: { unpackedResource: SentResourceContext; options: { redownload: true } };
  }
>;
type Unpacked = { to: 'op'; action: 'download:addDownload'; args: { unpackedResource: ResourceContext } };
// @ts-expect-error unpack() can hold pageResolver, a function, which can't be cloned: round-trip it through JSON.
export type FunctionInArgs = Accepts<DownloadManagerMessage, Unpacked>;
// @ts-expect-error addDownload needs its resource.
export type MissingArgs = Accepts<DownloadManagerMessage, { to: 'op'; action: 'download:addDownload' }>;
// @ts-expect-error flushChangedTasks is the download manager page's own, not routed.
export type Unrouted = Accepts<DownloadManagerMessage, { to: 'op'; action: 'download:flushChangedTasks' }>;
// @ts-expect-error `to: 'ws'` goes to the background.
export type WrongTo = Accepts<DownloadManagerMessage, { to: 'ws'; action: 'download:checkReady' }>;

export type AddDownloadAnswer = Expect<
  Equal<DownloadManagerResult<'download:addDownload'>, AddDownloadResult | undefined>
>;

// Each name maps to its own class: a getService() typed any or inherited would widen the map without an error.
export type Services = Expect<Equal<ServiceMap, { download: DownloadService; setting: SettingService }>>;
