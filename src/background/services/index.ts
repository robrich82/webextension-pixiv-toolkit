import BadgeService from './BadgeService';
import DownloadFileService from './DownloadFileService';
import DownloadService from './DownloadService';
import FanboxService from './FanboxService';
import HistoryService from './HistoryService';
import SettingService from './SettingService';
import TabService from './TabService';

const services = {
  BadgeService,
  DownloadFileService,
  DownloadService,
  FanboxService,
  HistoryService,
  SettingService,
  TabService
};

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
