import services from '@/options_page/services';
import { RuntimeError } from '@/errors';
import type Application from '../DownloadsApplication';
import type AbstractService from './AbstractService';

/** A service, set up by its `initialize()` if it has one. */
type Service = AbstractService & { initialize?(): void };

/** A service class, which hands out its one instance through `getService()` if it has one. */
type ServiceClass = { getService?(): Service; new (): Service };

// Looked up by a name from a message, so any string.
const registry: Partial<Record<string, ServiceClass>> = services;

class ServiceProvider {
  static createService(serviceName: string, application: Application): AbstractService {
    let serviceClass = serviceName.charAt(0).toUpperCase() + serviceName.substring(1) + 'Service';

    if (registry[serviceClass]) {
      let service =
        typeof registry[serviceClass].getService === 'function'
          ? registry[serviceClass].getService()
          : new registry[serviceClass]();

      service.setApplication(application);

      if (typeof service['initialize'] === 'function') {
        service.initialize();
      }

      return service;
    } else {
      throw new RuntimeError(`Service ${serviceName} not found`);
    }
  }
}

export default ServiceProvider;
