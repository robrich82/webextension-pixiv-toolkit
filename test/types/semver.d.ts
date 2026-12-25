/** The part of semver engines.spec.ts uses; it ships no types. */
declare module 'semver' {
  /** The range normalised, or null when it isn't one. */
  export function validRange(range: string): string | null;
  /** Whether every version `sub` admits, `dom` admits too. */
  export function subset(sub: string, dom: string): boolean;

  const semver: { validRange: typeof validRange; subset: typeof subset };
  export default semver;
}
