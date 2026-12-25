/** The part of semver engines.spec.ts uses; it ships no types. */
declare module 'semver' {
  const semver: {
    /** The range normalised, or null when it isn't one. */
    validRange(range: string): string | null;
    /** Whether every version `sub` admits, `dom` admits too. */
    subset(sub: string, dom: string): boolean;
  };
  export default semver;
}
