// Helpers for the type-level tests beside this file. Type-level only, so nothing here runs.

/** `M`, which fails to compile unless the union accepts it. */
export type Accepts<Union, M extends Union> = M;
export type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
export type Expect<T extends true> = T;
