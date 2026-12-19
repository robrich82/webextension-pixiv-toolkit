// The `runtime.sendMessage({ to, action: 'service:method', args })` convention, typed from the services
// that answer it. Each side's router passes `args`, plus the `sender`, to the method as its one parameter.
// A result crosses the messaging boundary, which Chrome JSON-serializes: plain data only, as a Map, Date or
// class instance doesn't arrive intact.

/** A message as a router receives it: `action` is `'service:method'`, and `args`, with the `sender`, is the method's parameter. */
export interface IncomingMessage {
  to?: unknown;
  action?: string;
  args?: Record<string, unknown>;
}

/**
 * Each service in a registry, as its static `getService()` hands it out, by the name the application's
 * `getService(name)`, a `'service:method'` action and a port use: the class name less `Service`, first letter lower case. `ServiceProvider` capitalizes it back.
 */
export type ServicesByName<Registry extends Record<string, { getService(): unknown }>> = {
  [Class in keyof Registry as Class extends `${infer Name}Service` ? Uncapitalize<Name> : never]: ReturnType<
    Registry[Class]['getService']
  >;
};

/** The keys of an object whose values are methods the router can call: with one parameter at most. */
type MethodKeys<T> = { [K in keyof T]: T[K] extends (params: never) => unknown ? K : never }[keyof T];

/** Which methods of each service a message may name, by service name. */
export type Routes<Services> = { [Name in keyof Services]?: MethodKeys<Services[Name]> };

/** Routes that name only known services: a mistyped service name fails instead of being ignored. */
type KnownRoutes<Services, Allowed> = Routes<Services> & Record<Exclude<keyof Allowed, keyof Services>, never>;

/** Every `'service:method'` action the routes allow. */
export type Action<Services, Allowed extends KnownRoutes<Services, Allowed>> = {
  [Name in keyof Allowed & string]: `${Name}:${Allowed[Name] & string}`;
}[keyof Allowed & string];

/** The method an action calls. */
type Method<Services, A extends string> = A extends `${infer Name extends keyof Services & string}:${infer M}`
  ? M extends keyof Services[Name]
    ? Services[Name][M]
    : never
  : never;

/** Drops a key from each member of a union, so the members stay apart. */
type OmitEach<T, Key extends PropertyKey> = T extends unknown ? Omit<T, Key> : never;

/**
 * What a caller sends as `args`: the method's parameter, less the `sender` the router adds. The router
 * always passes an object, so an optional parameter's fields are still checked.
 */
export type ActionArgs<Services, A extends string> =
  Method<Services, A> extends (...params: infer Params) => unknown
    ? Params extends []
      ? undefined
      : Params extends [(infer Param)?, ...unknown[]]
        ? OmitEach<NonNullable<Param>, 'sender'>
        : undefined
    : never;

/** What the receiving side answers with: what the method resolves to. */
export type ActionResult<Services, A extends string> =
  Method<Services, A> extends (...params: never[]) => infer Result ? Awaited<Result> : never;

/** The `args` field for one action: optional when the method needs nothing from it. */
type ArgsField<Args> = [Args] extends [undefined]
  ? { args?: undefined }
  : {} extends Args
    ? { args?: Args }
    : { args: Args };

/** A message for one side, by its `to`. */
export type ServiceMessage<To extends string, Services, Allowed extends KnownRoutes<Services, Allowed>> = {
  [A in Action<Services, Allowed>]: { to: To; action: A } & ArgsField<ActionArgs<Services, A>>;
}[Action<Services, Allowed>];
