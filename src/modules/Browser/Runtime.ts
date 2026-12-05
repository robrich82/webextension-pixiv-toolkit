import Browser from './Browser';

class Runtime {
  static instance: Runtime | undefined;

  declare runtime: typeof chrome.runtime;

  constructor() {
    this.runtime = Browser.getBrowser().runtime;
  }

  static getInstance(): Runtime {
    if (Runtime.instance !== undefined) {
      return Runtime.instance;
    }

    return (Runtime.instance = new Runtime());
  }

  static getRuntime(): typeof chrome.runtime {
    let instance = Runtime.getInstance();

    return instance.runtime;
  }
}

export default Runtime;
