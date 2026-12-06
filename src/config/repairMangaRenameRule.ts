/**
 * Swaps the pre-6.4.7 `mangaRenameRule` default, whose stray `}` ended every
 * manga name, for the corrected one. Anything else, including a missing rule
 * on an old install, is returned unchanged.
 */
export default function repairMangaRenameRule<T>(rule: T): T | string {
  return rule === '{id}_{title}}' ? '{id}_{title}' : rule;
}
