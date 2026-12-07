import services from '@/background/services';
import { RuntimeError } from '@/errors';
import type Application from '../Application';
import type AbstractService from './AbstractService';

/** A service class: a singleton when it has `getService()`, otherwise a new one each time. */
type ServiceClass = (new () => AbstractService) & { getService?: () => AbstractService };

// Looked up by a name from a message or a port, so any string.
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

      return service;
    } else {
      throw new RuntimeError(`Service ${serviceName} not found`);
    }
  }
}

export default ServiceProvider;
