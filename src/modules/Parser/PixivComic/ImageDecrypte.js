/*
 * @Author: Leo Ding <leoding86@msn.com>
 * @Date: 2024-07-31 18:51:11
 * @LastEditors: Leo Ding <leoding86@msn.com>
 * @LastEditTime: 2024-07-31 23:34:36
 * @FilePath: \webextension-pixiv-toolkit\src\modules\Parser\PixivComic\ImageDecrypte.js
 */
import { decrypteKey } from './config';
import { ImageDecrypte } from './ImageDecrypteCore';

export const decrypteImage = async (page, encryptedImageBlob, returnType = 'url') => {
  return new Promise((resolve, reject) => {
    // One canvas per call: a shared one gets resized by a concurrent call mid-decrypt.
    /**
     * @type {HTMLCanvasElement}
     */
    const canvas = document.createElement('canvas');
    const c2d = canvas.getContext('2d');
    canvas.width = page.width;
    canvas.height = page.height;

    const imageUrl = URL.createObjectURL(encryptedImageBlob);
    const image = new Image(canvas.width, canvas.height);
    image.onload = async () => {
      URL.revokeObjectURL(imageUrl);
      try {
        c2d.drawImage(image, 0, 0);
        const imageData = c2d.getImageData(0, 0, canvas.width, canvas.height);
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
        c2d.putImageData(realImageData, 0, 0);
        canvas.toBlob(blob => {
          if (!blob) {
            reject(new Error("Couldn't encode the decrypted image"));
            return;
          }
          if (returnType === 'blob') {
            resolve(blob);
            return;
          }
          const url = URL.createObjectURL(blob);
          resolve(url);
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
