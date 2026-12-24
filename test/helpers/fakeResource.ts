import type { PageResource } from '@/modules/PageResource';

interface FakeResourceOptions {
  pages?: string[];
  pageResolver?: ((page: string) => Promise<string>) | null;
  context?: object;
}

/**
 * The slice of an AbstractResource that content_scripts/components/App.vue
 * reads after a `pagechange`.
 */
export function fakeResource({
  pages = ['p0.jpg'],
  pageResolver = null,
  context = { type: 'Illust', illustType: 0 }
}: FakeResourceOptions = {}): PageResource {
  return {
    context,
    getUid: () => 'illust:1',
    getTitle: () => 'Title',
    getUserName: () => 'User',
    getCover: () => 'cover.jpg',
    getUrl: () => 'https://www.pixiv.net/artworks/1',
    getType: () => 'illust',
    getR: () => false,
    getPages: () => pages,
    getPageResolver: () => pageResolver,
    getDownloadTaskId: (type?: string) => (type ? `task-${type}` : 'task'),
    unpack: () => ({ type: 'Illust' })
  } as unknown as PageResource;
}
