import Event from '@/modules/Event';
import type Application from '../DownloadsApplication';

class AbstractService extends Event {
  application!: Application;

  setApplication(application: Application): void {
    this.application = application;
  }
}

export default AbstractService;
