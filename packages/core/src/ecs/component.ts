declare const entityBrand: unique symbol;
export type Entity = number & { readonly [entityBrand]: true };

type FieldKind = "f32" | "u32" | "managed";

export type Field<T, Kind extends FieldKind = FieldKind> = {
  readonly kind: Kind,
  readonly initial: () => T
};

export function f32(initial = 0): Field<number, "f32"> {
  return { kind: "f32", initial: () => initial };
}

export function u32<T extends number = number>(initial: NoInfer<T> | 0 = 0): Field<T, "u32"> {
  return { kind: "u32", initial: () => initial as T };
}

export function managed<T>(initial: () => T): Field<T, "managed"> {
  return { kind: "managed", initial };
}

export type Schema = Record<string, Field<unknown>>;
export type StructValue<S extends Schema> = { -readonly [K in keyof S]: ReturnType<S[K]["initial"]> };
export type StructColumns<S extends Schema> = {
  readonly [K in keyof S]: S[K]["kind"] extends "f32" ? Float32Array :
    S[K]["kind"] extends "u32" ? Uint32Array : ReadonlyArray<StructValue<S>[K]>
};

export type ComponentKey = {
  readonly id: symbol,
  readonly name: string
};

type StructKey = ComponentKey & {
  readonly kind: "struct",
  readonly fields: Schema
};

export type Tag = ComponentKey & { readonly kind: "tag" };

export type Relation = ComponentKey & {
  (target: Entity): RelationValue,
  readonly kind: "relation",
  readonly onTargetDespawn: "cascade" | "remove"
};

export type DataComponent = StructKey | Relation;
export type ComponentType = DataComponent | Tag;

export type Struct<S extends Schema> = StructKey & {
  (values?: Partial<StructValue<S>>): StructInstance,
  readonly fields: S
};

type StructInstance = {
  readonly type: StructKey,
  readonly values: Readonly<Record<string, unknown>>
};

type RelationValue = {
  readonly type: Relation,
  readonly target: Entity
};

export type Attachment = StructInstance | Tag | RelationValue;

export type ComponentValue<C extends ComponentType> =
  C extends Struct<infer S> ? StructValue<S> : C extends Relation ? Entity : true;

function struct<S extends Schema>(name: string, fields: S): Struct<S> {
  const descriptor: Struct<S> = Object.assign(instantiate, {
    id: Symbol(name),
    kind: "struct" as const,
    fields: Object.freeze({ ...fields })
  });
  Object.defineProperty(descriptor, "name", { value: name });
  return Object.freeze(descriptor);

  function instantiate(values: Partial<StructValue<S>> = {}) {
    return { type: descriptor, values };
  }
}

function tag(name: string): Tag {
  return Object.freeze({ id: Symbol(name), name, kind: "tag" });
}

function relation(name: string, options?: { onTargetDespawn?: Relation["onTargetDespawn"] }): Relation {
  const descriptor = Object.assign(attach, {
    id: Symbol(name),
    kind: "relation" as const,
    onTargetDespawn: options?.onTargetDespawn ?? "cascade"
  });
  Object.defineProperty(descriptor, "name", { value: name });
  return Object.freeze(descriptor);

  function attach(target: Entity) {
    return { type: descriptor, target };
  }
}

export const Component = { Struct: struct, Tag: tag, Relation: relation };
