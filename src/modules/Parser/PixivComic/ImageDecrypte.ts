/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-07-31 18:51:11
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-07-31 23:34:36
 * @FilePath: \webextension-pixiv-toolkit\src\modules\Parser\PixivComic\ImageDecrypte.js
 */
import { decrypteKey } from './config';
import { ImageDecrypte } from './ImageDecrypteCore';
import type { ComicPage } from './EpisodeParser';

/** Decrypts a page: to an object URL the caller must revoke, or with `'blob'`, to a PNG Blob. */
interface DecrypteImage {
  (page: ComicPage, encryptedImageBlob: Blob, returnType?: 'url'): Promise<string>;
  (page: ComicPage, encryptedImageBlob: Blob, returnType: 'blob'): Promise<Blob>;
}

// The casts satisfy both signatures; a resolved string & Blob is no wider than either.
export const decrypteImage: DecrypteImage = async (
  page: ComicPage,
  encryptedImageBlob: Blob,
  returnType: 'url' | 'blob' = 'url'
) => {
  return new Promise<string & Blob>((resolve, reject) => {
    // One canvas per call: a shared one gets resized by a concurrent call mid-decrypt.
    const canvas = document.createElement('canvas');
    const c2d = canvas.getContext('2d');
    canvas.width = page.width;
    canvas.height = page.height;

    const imageUrl = URL.createObjectURL(encryptedImageBlob);
    const image = new Image(canvas.width, canvas.height);
    image.onload = async () => {
      URL.revokeObjectURL(imageUrl);
      try {
        c2d!.drawImage(image, 0, 0);
        const imageData = c2d!.getImageData(0, 0, canvas.width, canvas.height);
        const decryptedImageData = await ImageDecrypte(
          imageData.data,
          4,
          page.width,
          page.height,
          page.gridsize,
          page.gridsize,
          decrypteKey,
          page.key,
          true
        );
        const realImageData = new ImageData(decryptedImageData, page.width, page.height);
        c2d!.putImageData(realImageData, 0, 0);
        canvas.toBlob(blob => {
          if (!blob) {
            reject(new Error("Couldn't encode the decrypted image"));
            return;
          }
          if (returnType === 'blob') {
            resolve(blob as string & Blob);
            return;
          }
          const url = URL.createObjectURL(blob);
          resolve(url as string & Blob);
        });
      } catch (error) {
        reject(error);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error("Couldn't load the encrypted image"));
    };
    image.src = imageUrl;
  });
};
