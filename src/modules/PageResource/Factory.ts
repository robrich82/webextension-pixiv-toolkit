import { RuntimeError } from '@/errors';
import * as ResourceClasses from './index';
import type AbstractResource from './AbstractResource';
import type { ResourceContext } from './AbstractResource';

/** A resource class: its pack name, and how to rebuild one from its unpacked context. */
interface ResourceClass {
  __PACK_NAME__: string;
  create(context: ResourceContext): AbstractResource;
}

class Factory {
  static instance?: Factory;

  classMaps: Map<string, ResourceClass> = new Map();

  constructor() {
    Object.entries(ResourceClasses).forEach(([name, ResouceClass]) => {
      this.classMaps.set(ResouceClass.__PACK_NAME__, ResouceClass);
    });
  }

  static default(): Factory {
    if (!Factory.instance) {
      Factory.instance = new Factory();
    }

    return Factory.instance;
  }

  getResourceClass(name: string): ResourceClass {
    let ResourceClass = this.classMaps.get(name);

    if (ResourceClass) {
      return ResourceClass;
    } else {
      throw new RuntimeError(`Cannot find class with given name [${name}].`);
    }
  }

  /**
   * Rebuilds the resource a content script unpacked.
   */
  static createPageResource(unpackedData: ResourceContext): AbstractResource {
    let factory = Factory.default();
    let ResourceClass = factory.getResourceClass(unpackedData.__PACK_NAME__!);

    delete unpackedData.__PACK_NAME__;
    return ResourceClass.create(unpackedData);
  }
}

export default Factory;
