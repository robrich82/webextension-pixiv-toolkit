// Fails the type check once BackgroundMessage or ServiceMessage stops accepting a good message or rejecting a
// bad one. Type-level only, so nothing here runs.
import type { BackgroundMessage, BackgroundResult } from '@/background/messages';
import type { ServiceMessage } from '@/modules/Extension/messages';
import type { FanboxPostInfoResponse } from '@/modules/Parser/Fanbox/PostParser';
import type { ServiceMap } from '@/background/services';
import type BadgeService from '@/background/services/BadgeService';
import type DownloadFileService from '@/background/services/DownloadFileService';
import type DownloadService from '@/background/services/DownloadService';
import type FanboxService from '@/background/services/FanboxService';
import type HistoryService from '@/background/services/HistoryService';
import type SettingService from '@/background/services/SettingService';
import type TabService from '@/background/services/TabService';
import type { Accepts, Equal, Expect } from './typeAssertions';

export type Routed = Accepts<BackgroundMessage, { to: 'ws'; action: 'fanbox:postInfo'; args: { postId: '1' } }>;
export type NoArgs = Accepts<BackgroundMessage, { to: 'ws'; action: 'history:clear' }>;
// @ts-expect-error checkDownloadManagerReady takes nothing, but isn't routed.
export type Unrouted = Accepts<BackgroundMessage, { to: 'ws'; action: 'download:checkDownloadManagerReady' }>;
// @ts-expect-error postInfo needs its postId.
export type MissingArgs = Accepts<BackgroundMessage, { to: 'ws'; action: 'fanbox:postInfo' }>;
// @ts-expect-error postId is a string.
export type WrongArgs = Accepts<BackgroundMessage, { to: 'ws'; action: 'fanbox:postInfo'; args: { postId: 1 } }>;
// @ts-expect-error The router answers only `to: 'ws'`.
export type WrongTo = Accepts<BackgroundMessage, { to: 'op'; action: 'history:clear' }>;

export type PostInfoResult = Expect<Equal<BackgroundResult<'fanbox:postInfo'>, FanboxPostInfoResponse | undefined>>;

// Each name maps to its own class: a getService() typed any or inherited would widen the map without an error.
export type Services = Expect<
  Equal<
    ServiceMap,
    {
      badge: BadgeService;
      downloadFile: DownloadFileService;
      download: DownloadService;
      fanbox: FanboxService;
      history: HistoryService;
      setting: SettingService;
      tab: TabService;
    }
  >
>;

declare class Probe {
  optional(params?: { a: number; sender: unknown }): void;
  defaulted(params?: { a?: number; sender?: unknown }): void;
  required(params: { a: number; sender: unknown }): void;
  orUndefined(params: { a: number } | undefined): void;
  none(): void;
  twoParams(params: { a: number }, extra: string): void;
  field: number;
}
type ProbeServices = { probe: Probe };
type ProbeMessage = ServiceMessage<
  'ws',
  ProbeServices,
  { probe: 'optional' | 'defaulted' | 'required' | 'orUndefined' | 'none' }
>;

export type OptionalArgs = Accepts<ProbeMessage, { to: 'ws'; action: 'probe:optional'; args: { a: 1 } }>;
export type DefaultedLeftOut = Accepts<ProbeMessage, { to: 'ws'; action: 'probe:defaulted' }>;
// @ts-expect-error The router passes an object even when args is left out, so `a` must be sent.
export type OptionalLeftOut = Accepts<ProbeMessage, { to: 'ws'; action: 'probe:optional' }>;
// @ts-expect-error An optional parameter is still type checked.
export type OptionalWrong = Accepts<ProbeMessage, { to: 'ws'; action: 'probe:optional'; args: { a: 'x' } }>;
export type OrUndefinedArgs = Accepts<ProbeMessage, { to: 'ws'; action: 'probe:orUndefined'; args: { a: 1 } }>;
// @ts-expect-error A parameter that may be undefined is still type checked.
export type OrUndefinedEmpty = Accepts<ProbeMessage, { to: 'ws'; action: 'probe:orUndefined'; args: {} }>;
// @ts-expect-error A required parameter can't be left out.
export type RequiredLeftOut = Accepts<ProbeMessage, { to: 'ws'; action: 'probe:required' }>;
// @ts-expect-error A method with no parameter takes no args.
export type NoneWithArgs = Accepts<ProbeMessage, { to: 'ws'; action: 'probe:none'; args: { a: 1 } }>;

// @ts-expect-error A route names only methods.
export type FieldRoute = ServiceMessage<'ws', ProbeServices, { probe: 'field' }>;
// @ts-expect-error The router passes one argument, so a second required parameter can't be routed.
export type TwoParamsRoute = ServiceMessage<'ws', ProbeServices, { probe: 'twoParams' }>;
// @ts-expect-error A route names only known services.
export type UnknownService = ServiceMessage<'ws', ProbeServices, { probe: 'none'; nope: 'none' }>;
