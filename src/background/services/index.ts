import BadgeService from './BadgeService';
import DownloadFileService from './DownloadFileService';
import DownloadService from './DownloadService';
import FanboxService from './FanboxService';
import HistoryService from './HistoryService';
import SettingService from './SettingService';
import TabService from './TabService';
import type AbstractService from './AbstractService';
import type { ServicesByName } from '@/modules/Extension/messages';

const services = {
  BadgeService,
  DownloadFileService,
  DownloadService,
  FanboxService,
  HistoryService,
  SettingService,
  TabService
  // ServiceProvider looks each one up through getService(), so every name it's asked for gets the one instance.
} satisfies Record<string, { getService(): AbstractService }>;

/** The background's services by name, as `Application.getService()` and a message's action name them. */
export type ServiceMap = ServicesByName<typeof services>;

export type ServiceName = keyof ServiceMap;

export default services;
