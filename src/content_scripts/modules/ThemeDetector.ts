import Event from '@/modules/Event';

type ThemeDetectorEvents = { change: [localStorage: Storage] };

export default class ThemeDetector extends Event<ThemeDetectorEvents> {
  static default: ThemeDetector | undefined;

  static LIGHT_THEME = 'light';

  static DARK_THEME = 'dark';

  declare localStorage: Storage;

  constructor() {
    super();
    this.localStorage = window.localStorage;
    this.bindStorageEventListeners();
  }

  static getDefault(): ThemeDetector {
    if (!ThemeDetector.default) {
      ThemeDetector.default = new ThemeDetector();
    }

    return ThemeDetector.default;
  }

  bindStorageEventListeners(): void {
    window.addEventListener('storage', () => {
      this.dispatch('change', [window.localStorage]);
    });
  }

  isDark(): boolean {
    return this.localStorage.theme === ThemeDetector.DARK_THEME;
  }

  isLight(): boolean {
    return this.localStorage.theme === ThemeDetector.LIGHT_THEME;
  }

  /** Pixiv's `theme` in localStorage; undefined when it has none. */
  getTheme(): string | undefined {
    return this.localStorage.theme;
  }
}
