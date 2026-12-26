import browser from '../doubles/browser';
import type { StoredSettings } from '@/modules/GlobalSettings';
import { mountOption, shallowMountOption } from '../helpers/mountOptionComponent';
import DownloadOptions from '@/options_page/components/options/DownloadOptions.vue';
import DownloadsShelfOption from '@/options_page/components/options/DownloadsShelfOption.vue';

const browserItems = {
  downloadRelativeLocation: 'pixiv/',
  enableDownloadMetadata: true,
  downloadSaveAs: true,
  downloadTasksWhenDownloadingImages: 2,
  maxProcessDownloadTasks: 3,
  multipleDownloadsGapTime: 200
};

describe('DownloadOptions', () => {
  afterEach(() => {
    delete window.$_browser;
  });

  // shallowMount stubs `v-list-item` and only renders its default slot, so it
  // can't see this component's `#title`/`#subtitle`/`#append` named slots
  // (see DownloadSaveMode.spec.ts for the same pattern).
  test('renders the title through the migrated named slots', () => {
    const wrapper = mountOption(DownloadOptions, { browserItems });

    expect(wrapper.text()).toContain('_max_process_download_tasks.message');
  });

  test('adopts every stored value on creation', () => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });

    expect(wrapper.vm.downloadRelativeLocation).toBe('pixiv/');
    expect(wrapper.vm.enableDownloadMetadata).toBe(true);
    expect(wrapper.vm.downloadSaveAs).toBe(true);
    expect(wrapper.vm.downloadTasksWhenDownloadingImages).toBe(2);
    expect(wrapper.vm.maxProcessDownloadTasks).toBe(3);
    expect(wrapper.vm.multipleDownloadsGapTime).toBe(200);
  });

  test('falls back to a 150ms gap when the stored value is not a number', () => {
    const wrapper = shallowMountOption(DownloadOptions, {
      browserItems: { ...browserItems, multipleDownloadsGapTime: undefined }
    });

    expect(wrapper.vm.multipleDownloadsGapTime).toBe(150);
  });

  test('the relative-location preview reports "not set" when empty', () => {
    const wrapper = shallowMountOption(DownloadOptions, {
      browserItems: { ...browserItems, downloadRelativeLocation: '' }
    });

    expect(wrapper.vm.downloadRelativeLocationPreview).toBe('_not_set.message');
  });

  test('the relative-location preview echoes a set location', () => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });

    expect(wrapper.vm.downloadRelativeLocationPreview).toBe('pixiv/');
  });

  test('openDownloadRelativeLocationDialog opens the dialog', () => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });

    wrapper.vm.openDownloadRelativeLocationDialog();

    expect(wrapper.vm.showDownloadRelativeLocationDialog).toBe(true);
  });

  test.each([
    ['downloadSaveAs', false],
    ['enableDownloadMetadata', false]
  ])('persists a change to %s', async (key, newValue) => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });
    await wrapper.vm.$nextTick();

    wrapper.vm[key] = newValue;
    await wrapper.vm.$nextTick();

    expect(browser.storage.local.items[key]).toBe(newValue);
  });

  // There is no `downloadTasksWhenDownloadingImages` watcher on this
  // component, so a change never reaches storage.
  test('downloadTasksWhenDownloadingImages has no watcher: changing it is never persisted', async () => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });
    await wrapper.vm.$nextTick();
    browser.storage.local.set.mockClear();

    wrapper.vm.downloadTasksWhenDownloadingImages = 5;
    await wrapper.vm.$nextTick();

    expect(browser.storage.local.set).not.toHaveBeenCalled();
  });

  test('shows the downloads-shelf option unless the browser is firefox', () => {
    const nonFirefox = shallowMountOption(DownloadOptions, { browserItems });
    expect(nonFirefox.findComponent(DownloadsShelfOption).exists()).toBe(true);

    window.$_browser = 'firefox';
    const firefox = shallowMountOption(DownloadOptions, { browserItems });
    expect(firefox.findComponent(DownloadsShelfOption).exists()).toBe(false);
  });

  test('persists a valid multipleDownloadsGapTime as an integer', async () => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });
    await wrapper.vm.$nextTick();

    wrapper.vm.multipleDownloadsGapTime = '500';
    await wrapper.vm.$nextTick();

    expect(browser.storage.local.items.multipleDownloadsGapTime).toBe(500);
  });

  test('clamps maxProcessDownloadTasks up to 1 and persists the clamped value', async () => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });
    await wrapper.vm.$nextTick();

    wrapper.vm.maxProcessDownloadTasks = 0;
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();

    expect(wrapper.vm.maxProcessDownloadTasks).toBe(1);
    expect(browser.storage.local.items.maxProcessDownloadTasks).toBe(1);
  });

  // #301: the options page can read storage before Application.onInstalled writes the defaults.
  test.each([
    ['missing', undefined],
    ['null', null],
    ['NaN', NaN]
  ])('shows the default maxProcessDownloadTasks and writes nothing when the stored value is %s', async (_, stored) => {
    const wrapper = shallowMountOption(DownloadOptions, {
      browserItems: { ...browserItems, maxProcessDownloadTasks: stored as number }
    });
    await wrapper.vm.$nextTick();
    await browser._fake.flush();

    expect(wrapper.vm.maxProcessDownloadTasks).toBe(3);
    expect(browser.storage.local.items).not.toHaveProperty('maxProcessDownloadTasks');
  });

  test('does not persist maxProcessDownloadTasks while the field is empty', async () => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });
    await wrapper.vm.$nextTick();

    wrapper.vm.maxProcessDownloadTasks = '';
    await wrapper.vm.$nextTick();
    await browser._fake.flush();

    expect(browser.storage.local.items).not.toHaveProperty('maxProcessDownloadTasks');
  });

  test('persists a stored maxProcessDownloadTasks the user changes', async () => {
    const wrapper = shallowMountOption(DownloadOptions, { browserItems });
    await wrapper.vm.$nextTick();

    wrapper.vm.maxProcessDownloadTasks = '5';
    await wrapper.vm.$nextTick();
    await browser._fake.flush();

    expect(browser.storage.local.items.maxProcessDownloadTasks).toBe(5);
  });

  describe('onDownloadRelativeLocationFieldBlurHandler', () => {
    test('persists a valid relative location and remembers it as the fallback', async () => {
      const wrapper = shallowMountOption(DownloadOptions, {
        browserItems: { ...browserItems, downloadRelativeLocation: 'first/' }
      });

      wrapper.vm.downloadRelativeLocation = 'second/nested/';
      wrapper.vm.onDownloadRelativeLocationFieldBlurHandler();
      await browser._fake.flush();

      expect(browser.storage.local.items.downloadRelativeLocation).toBe('second/nested/');
      expect(wrapper.vm.oldDownloadRelativeLocation).toBe('second/nested/');
    });

    test('reverts an invalid relative location to the last valid one', () => {
      const wrapper = shallowMountOption(DownloadOptions, {
        browserItems: { ...browserItems, downloadRelativeLocation: 'first/' }
      });

      wrapper.vm.downloadRelativeLocation = 'not.valid/';
      wrapper.vm.onDownloadRelativeLocationFieldBlurHandler();

      expect(wrapper.vm.downloadRelativeLocation).toBe('first/');
      expect(browser.storage.local.items.downloadRelativeLocation).toBeUndefined();
    });
  });

  test('hint flags an invalid relative location through downloadRelativeFieldErrorMessages', () => {
    const wrapper = shallowMountOption(DownloadOptions, {
      browserItems: { ...browserItems, downloadRelativeLocation: 'bad.value/' }
    });

    // Reading `hint` is what runs the validation and populates
    // downloadRelativeFieldErrorMessages — the computed has that side effect.
    void wrapper.vm.hint;

    expect(wrapper.vm.downloadRelativeFieldErrorMessages).toEqual(['Invalid input, example: "pixiv_downloads/"']);
  });

  test('reads numbers stored as strings as numbers', () => {
    const wrapper = shallowMountOption(DownloadOptions, {
      browserItems: {
        ...browserItems,
        maxProcessDownloadTasks: '5',
        multipleDownloadsGapTime: '200'
      } as unknown as StoredSettings
    });

    expect(wrapper.vm.maxProcessDownloadTasks).toBe(5);
    expect(wrapper.vm.multipleDownloadsGapTime).toBe(200);
  });
});
