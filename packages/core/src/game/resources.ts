export type Resource<T> = {
  readonly id: symbol,
  readonly name: string,
  readonly value?: T
};
type ResourceMap = Record<string, Resource<unknown>>;

export type Resolved<R extends ResourceMap> = {
  readonly [K in keyof R]: R[K] extends Resource<infer T> ? T : never
};

export function resource<T>(name: string): Resource<T> {
  return Object.freeze({ name, id: Symbol(name) });
}

export class Resources {
  private readonly values = new Map<symbol, unknown>();

  set<T>(type: Resource<T>, value: NoInfer<T>) {
    this.values.set(type.id, value);
  }

  get<T>(type: Resource<T>): T {
    if(!this.values.has(type.id)) throw new Error(`Missing resource ${type.name}`);
    return this.values.get(type.id) as T;
  }

  resolve<R extends ResourceMap>(resources: R) {
    return Object.fromEntries(Object.entries(resources).map(([name, type]) => [
      name, this.get(type)
    ])) as Resolved<R>;
  }
}
