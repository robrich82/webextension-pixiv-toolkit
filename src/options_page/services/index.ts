import DownloadService from './DownloadService';
import SettingService from './SettingService';
import type AbstractService from './AbstractService';
import type { ServicesByName } from '@/modules/Extension/messages';

const services = {
  DownloadService,
  SettingService
} satisfies Record<string, { getService(): AbstractService }>;

/** The download manager's services by name, as `Application.getService()` and a message's action name them. */
export type ServiceMap = ServicesByName<typeof services>;

export type ServiceName = keyof ServiceMap;

export default services;
