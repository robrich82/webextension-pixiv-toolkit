import BadgeService from './BadgeService';
import DownloadFileService from './DownloadFileService';
import DownloadService from './DownloadService';
import FanboxService from './FanboxService';
import HistoryService from './HistoryService';
import SettingService from './SettingService';
import TabService from './TabService';
import type AbstractService from './AbstractService';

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

/**
 * Each service by the name `Application.getService()`, a `'service:method'` action and a port use:
 * the class name less `Service`, first letter lower case. `ServiceProvider` capitalizes it back.
 */
export type ServiceMap = {
  [Class in keyof typeof services as Class extends `${infer Name}Service` ? Uncapitalize<Name> : never]: InstanceType<
    (typeof services)[Class]
  >;
};

export type ServiceName = keyof ServiceMap;

export default services;
