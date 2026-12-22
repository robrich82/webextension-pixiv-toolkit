/** A frame whose delay isn't a positive number of ms (Pixiv always gives one) lasts this long. */
export const FALLBACK_DELAY = 100;

/** Browsers play an animated image's frame of 10ms or less for 100ms, so GIF and APNG raise shorter delays to this. */
export const MIN_IMAGE_DELAY = 20;

/**
 * @param delay A frame's delay from the ugoira's metadata: Pixiv's JSON, which nothing checks before this
 * @returns The delay in ms, or FALLBACK_DELAY when it isn't a positive number
 */
export function frameDelay(delay: number): number {
  return Number.isFinite(delay) && delay > 0 ? delay : FALLBACK_DELAY;
}
