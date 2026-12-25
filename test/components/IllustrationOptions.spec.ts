import browser from '../doubles/browser';
import { mountOption, shallowMountOption } from '../helpers/mountOptionComponent';
import IllustrationOptions from '@/options_page/components/options/IllustrationOptions.vue';
import type { RenameMeta } from '@/options_page/components/options/renameMeta';
import RenameDialog from '@/options_page/components/options/RenameDialog.vue';

const browserItems = {
  illustRenameRule: '{id}_{title}',
  illustRenameImageRule: 'p{pageNum}',
  illustrationPageNumberStartWithOne: 1,
  illustrationPageNumberLength: 3,
  illustrationRelativeLocation: 'illust/'
};

describe('IllustrationOptions', () => {
  // shallowMount stubs `v-list-item` and only renders its default slot, so it
  // can't see this component's `#title`/`#subtitle`/`#append` named slots
  // (see DownloadSaveMode.spec.ts for the same pattern).
  test('renders the title through the migrated named slots', () => {
    const wrapper = mountOption(IllustrationOptions, { browserItems });

    expect(wrapper.text()).toContain('_rename_illustration.message');
  });

  test('adopts every stored value on creation', () => {
    const wrapper = shallowMountOption(IllustrationOptions, { browserItems });

    expect(wrapper.vm.renameRule).toBe('{id}_{title}');
    expect(wrapper.vm.renameImageRule).toBe('p{pageNum}');
    expect(wrapper.vm.pageNumberStartWithOne).toBe(1);
    expect(wrapper.vm.pageNumberLength).toBe(3);
    expect(wrapper.vm.location).toBe('illust/');
  });

  test('builds the rename quick-pick metas, with the image dialog adding a page-number holder', () => {
    const wrapper = shallowMountOption(IllustrationOptions, { browserItems });

    const holders = wrapper.vm.renameMetas.map((meta: RenameMeta) => meta.holder);
    expect(holders).toEqual(['{id}', '{authorId}', '{title}', '{author}', '{year}', '{month}', '{day}']);

    const imageHolders = wrapper.vm.renameImageMetas.map((meta: RenameMeta) => meta.holder);
    expect(imageHolders).toEqual([...holders, '{pageNum}']);
  });

  test('exposes a "global setting" option alongside the page-number choices', () => {
    const wrapper = shallowMountOption(IllustrationOptions, { browserItems });

    expect(wrapper.vm.pageNumberStartWithOneOptions).toContainEqual({ text: '_global_setting.message', value: -2 });
    expect(wrapper.vm.pageNumberLengthOptions).toContainEqual({ text: '_global_setting.message', value: -2 });
  });

  test.each([
    ['pageNumberStartWithOne', 0, 'illustrationPageNumberStartWithOne'],
    ['pageNumberLength', -1, 'illustrationPageNumberLength'],
    ['location', 'new/', 'illustrationRelativeLocation']
  ])('persists a change to %s', async (dataKey, newValue, storageKey) => {
    const wrapper = shallowMountOption(IllustrationOptions, { browserItems });
    await wrapper.vm.$nextTick();

    wrapper.vm[dataKey] = newValue;
    await wrapper.vm.$nextTick();

    expect(browser.storage.local.items[storageKey]).toBe(newValue);
  });

  test('renameRule falls back to the default rule when cleared, but the visible field is left empty', async () => {
    const wrapper = shallowMountOption(IllustrationOptions, { browserItems });
    await wrapper.vm.$nextTick();

    wrapper.vm.renameRule = '';
    await wrapper.vm.$nextTick();

    expect(browser.storage.local.items.illustRenameRule).toBe('{id}_{title}');
    // The watcher reassigns the local `val`, not `this.renameRule`, so the
    // on-screen field stays empty even though storage gets the default — the
    // same asymmetry documented for FanboxPostSettings.renameImageRule.
    expect(wrapper.vm.renameRule).toBe('');
  });

  test('renameImageRule falls back to the default image rule when cleared, but the visible field is left empty', async () => {
    const wrapper = shallowMountOption(IllustrationOptions, { browserItems });
    await wrapper.vm.$nextTick();

    wrapper.vm.renameImageRule = '';
    await wrapper.vm.$nextTick();

    expect(browser.storage.local.items.illustRenameImageRule).toBe('p{pageNum}');
    expect(wrapper.vm.renameImageRule).toBe('');
  });

  test.each([
    [0, '_rename_illustration.message'],
    [1, '_rename_illustration_image.message']
  ])('clicking list item %i opens the "%s" rename dialog', async (index, title) => {
    const wrapper = mountOption(IllustrationOptions, { browserItems });
    const dialogs = wrapper.findAllComponents(RenameDialog);
    const [dialog, other] = [dialogs[index], dialogs[1 - index]];

    expect(dialog.props('title')).toBe(title);
    expect(dialog.props('show')).toBe(false);

    await wrapper.findAll('.v-list-item')[index].trigger('click');

    expect(dialog.props('show')).toBe(true);
    expect(other.props('show')).toBe(false);
  });
});
