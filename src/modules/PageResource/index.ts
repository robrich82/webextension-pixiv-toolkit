import PixivIllustResource from './Pixiv/IllustResource';
import PixivNovelResource from './Pixiv/NovelResource';
import PixivComicEpisdoeResource from './PixivComic/EpisodeResource';
import FanboxPostResource from './Fanbox/PostResource';

export { PixivIllustResource, PixivNovelResource, PixivComicEpisdoeResource, FanboxPostResource };

/** Any of the page resources. */
export type PageResource = PixivIllustResource | PixivNovelResource | PixivComicEpisdoeResource | FanboxPostResource;
