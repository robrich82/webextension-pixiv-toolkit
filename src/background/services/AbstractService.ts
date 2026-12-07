import type Application from '../Application';

class AbstractService {
  application!: Application;

  setApplication(application: Application): void {
    this.application = application;
  }
}

export default AbstractService;
