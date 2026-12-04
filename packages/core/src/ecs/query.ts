import type { Archetype } from "./archetype.ts";
import type { ComponentType, ComponentValue, DataComponent, Entity, Relation, Schema, Struct, StructColumns } from "./component.ts";

export type Filter = {
  readonly table: (table: Archetype) => boolean | undefined,
  readonly row: (table: Archetype, row: number, since: number) => boolean
};

type Term = ComponentType | Filter;
type Optional<C extends ComponentType> = { readonly optional: C };
export type Selection = Record<string, ComponentType | Optional<ComponentType>>;
type Projection<T> = T extends Optional<infer C> ? ComponentValue<C> | undefined :
  T extends ComponentType ? ComponentValue<T> : never;
type Columns<T> = T extends Optional<infer C> ? Columns<C> | undefined :
  T extends Struct<infer S extends Schema> ? StructColumns<S> :
  T extends Relation ? readonly Entity[] : true;

export type Projected<S extends Selection> = { readonly [K in keyof S]: Projection<S[K]> };
export type Positional<C extends readonly ComponentType[]> = {
  readonly [K in keyof C]: ComponentValue<C[K]>
};
export type Chunk<S extends Selection> = {
  readonly [K in keyof S]: Columns<S[K]>
} & {
  readonly count: number,
  readonly entities: Readonly<Uint32Array>,
  readonly markChanged: (component: DataComponent, row?: number) => void
};

export function optional<C extends ComponentType>(type: C): Optional<C> {
  return { optional: type };
}

export function and(...terms: Term[]): Filter {
  const filters = terms.map(toFilter);
  return {
    table(table) {
      let dynamic = false;
      for(const filter of filters) {
        const match = filter.table(table);
        if(match === false) return false;
        if(match === undefined) dynamic = true;
      }
      return dynamic ? undefined : true;
    },
    row: (table, row, since) => filters.every(filter => filter.row(table, row, since))
  };
}

export function or(...terms: Term[]): Filter {
  const filters = terms.map(toFilter);
  return {
    table(table) {
      let dynamic = false;
      for(const filter of filters) {
        const match = filter.table(table);
        if(match === true) return true;
        if(match === undefined) dynamic = true;
      }
      return dynamic ? undefined : false;
    },
    row: (table, row, since) => filters.some(filter => filter.row(table, row, since))
  };
}

export function not(term: Term): Filter {
  const filter = toFilter(term);
  return {
    table(table) {
      const match = filter.table(table);
      return match === undefined ? undefined : !match;
    },
    row: (table, row, since) => !filter.row(table, row, since)
  };
}

export function changed(type: DataComponent): Filter {
  return {
    table: table => table.types.has(type.id) ? undefined : false,
    row: (table, row, since) => table.changed(type, row, since)
  };
}

function toFilter(term: Term): Filter {
  if("id" in term) {
    return {
      table: table => table.types.has(term.id),
      row: table => table.types.has(term.id)
    };
  }
  return term;
}

export class Query<S extends Selection> {
  readonly filter: Filter;
  readonly selection: S;
  readonly conditions: Filter;

  constructor(selection: S, conditions: Filter = and()) {
    this.conditions = conditions;
    this.selection = Object.freeze({ ...selection });
    const required = Object.values(this.selection).flatMap(term => "optional" in term ? [] : [term]);
    this.filter = and(...required, conditions);
  }

  select<Extra extends Selection>(selection: Extra) {
    const projection: Omit<S, keyof Extra> & Extra = { ...this.selection, ...selection };
    return new Query(projection, this.conditions);
  }

  where(...terms: Term[]) {
    return new Query(this.selection, and(this.conditions, ...terms));
  }
}

export function query<S extends Selection = Record<never, never>>(selection?: S) {
  return new Query(selection ?? {} as S);
}

export type QueryRow<S extends Selection> = readonly [Entity, Projected<S>];
