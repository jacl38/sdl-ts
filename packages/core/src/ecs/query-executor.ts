import type { Archetype } from "./archetype.ts";
import type { ComponentType, DataComponent, Entity } from "./component.ts";
import { Query, and } from "./query.ts";
import type { Chunk, Filter, Positional, Projected, QueryRow, Selection } from "./query.ts";
import { readScalar, structView } from "./views.ts";
import type { Location } from "./views.ts";

type Cursor = Location & { active: boolean };
type Term = ComponentType | Filter;
type TableMatch = { table: Archetype, dynamic: boolean };
type QueryCache = { checked: number, matches: TableMatch[] };

export class QueryExecutor {
  private readonly tables: readonly Archetype[];
  private readonly tick: () => number;
  private readonly queryCache = new WeakMap<Query<Selection>, QueryCache>();
  private iterators = 0;

  constructor(tables: readonly Archetype[], tick: () => number) {
    this.tables = tables;
    this.tick = tick;
  }

  get iterating() {
    return this.iterators !== 0;
  }

  * entities(projection: Query<Selection>) {
    for(const [table, row] of this.rows(projection)) yield table.entities[row] as Entity;
  }

  count(projection: Query<Selection>) {
    let total = 0;
    for(const { table, dynamic } of this.matching(projection)) {
      if(dynamic) {
        for(let row = 0; row < table.count; row++) {
          if(projection.filter.row(table, row, this.tick())) total++;
        }
      } else {
        total += table.count;
      }
    }
    return total;
  }

  exists(projection: Query<Selection>) {
    for(const _ of this.entities(projection)) return true;
    return false;
  }

  * pairs(projection: Query<Selection>) {
    this.iterators++;
    try {
      const entities = [...this.entities(projection)];
      for(let i = 0; i < entities.length; i++) {
        for(let j = i + 1; j < entities.length; j++) {
          yield [entities[i], entities[j]] as const;
        }
      }
    } finally {
      this.iterators--;
    }
  }

  * chunks<S extends Selection>(projection: Query<S>): IterableIterator<Chunk<S>> {
    const entries = Object.entries(projection.selection);
    for(const name of ["count", "entities", "markChanged"]) {
      if(Object.hasOwn(projection.selection, name)) throw new Error(`Reserved chunk field: ${name}`);
    }
    this.iterators++;
    try {
      for(const { table, dynamic } of this.matching(projection)) {
        for(let start = 0; start < table.count;) {
          if(dynamic && !projection.filter.row(table, start, this.tick())) {
            start++;
            continue;
          }
          let end = table.count;
          if(dynamic) {
            end = start + 1;
            while(end < table.count && projection.filter.row(table, end, this.tick())) end++;
          }
          const chunk = {
            count: end - start,
            entities: table.entities.subarray(start, end),
            markChanged: chunkMarker(table, start, end, this.tick())
          };
          for(const [name, term] of entries) {
            const type = "optional" in term ? term.optional : term;
            Object.defineProperty(chunk, name, { value: sliceColumns(table, type, start, end), enumerable: true });
          }
          yield chunk as Chunk<S>;
          start = end;
        }
      }
    } finally {
      this.iterators--;
    }
  }

  * project<S extends Selection>(projection: Query<S>): IterableIterator<QueryRow<S>> {
    const cursor = { active: false } as Cursor;
    const result: Record<string, unknown> = Object.create(null);
    for(const [name, term] of Object.entries(projection.selection)) {
      const type = "optional" in term ? term.optional : term;
      const read = cursorReader(type, cursor, this.tick);
      Object.defineProperty(result, name, { get: read, enumerable: true });
    }
    const row = [0 as Entity, result as Projected<S>] as [Entity, Projected<S>];
    try {
      for(const [table, index] of this.rows(projection)) {
        updateCursor(cursor, table, index);
        row[0] = table.entities[index] as Entity;
        yield row;
      }
    } finally {
      cursor.active = false;
    }
  }

  positional<C extends ComponentType[]>(types: C, conditions = and()): PositionalQuery<C> {
    const selection: Selection = Object.fromEntries(types.map((type, index) => [index, type]));
    const query = new Query(selection, conditions);
    return {
      where: (...terms) => this.positional(types, and(conditions, ...terms)),
      [Symbol.iterator]: () => this.positionalRows(types, query)
    };
  }

  private* positionalRows<C extends ComponentType[]>(types: C, query: Query<Selection>) {
    const cursor = { active: false } as Cursor;
    const tuple = [0, ...types.map(() => undefined)];
    for(const [index, type] of types.entries()) {
      Object.defineProperty(tuple, index + 1, { get: cursorReader(type, cursor, this.tick) });
    }
    try {
      for(const [table, row] of this.rows(query)) {
        updateCursor(cursor, table, row);
        tuple[0] = table.entities[row];
        yield tuple as unknown as readonly [Entity, ...Positional<C>];
      }
    } finally {
      cursor.active = false;
    }
  }

  private matching(projection: Query<Selection>) {
    let cache = this.queryCache.get(projection);
    if(!cache) {
      cache = { checked: 0, matches: [] };
      this.queryCache.set(projection, cache);
    }
    while(cache.checked < this.tables.length) {
      const table = this.tables[cache.checked++];
      const match = projection.filter.table(table);
      if(match !== false) cache.matches.push({ table, dynamic: match === undefined });
    }
    return cache.matches;
  }

  private* rows(projection: Query<Selection>) {
    this.iterators++;
    const location: [Archetype, number] = [undefined as unknown as Archetype, 0];
    try {
      for(const { table, dynamic } of this.matching(projection)) {
        location[0] = table;
        for(let row = 0; row < table.count; row++) {
          if(dynamic && !projection.filter.row(table, row, this.tick())) continue;
          location[1] = row;
          yield location;
        }
      }
    } finally {
      this.iterators--;
    }
  }
}

export type PositionalQuery<C extends readonly ComponentType[]> = Iterable<readonly [Entity, ...Positional<C>]> & {
  where(...terms: Term[]): PositionalQuery<C>
};

function updateCursor(cursor: Cursor, table: Archetype, row: number) {
  cursor.table = table;
  cursor.row = row;
  cursor.active = true;
}

function cursorReader(type: ComponentType, cursor: Cursor, tick: () => number) {
  if(type.kind !== "struct") {
    return () => cursor.active && cursor.table.types.has(type.id) ? readScalar(cursor, type) : undefined;
  }
  const view = structView(type, () => {
    if(!cursor.active || !cursor.table.types.has(type.id)) throw new Error("Query cursor is no longer valid");
    return cursor;
  }, tick);
  return () => cursor.active && cursor.table.types.has(type.id) ? view : undefined;
}

function sliceColumns(table: Archetype, type: ComponentType, start: number, end: number) {
  if(!table.types.has(type.id)) return undefined;
  if(type.kind === "tag") return true;
  const columns = table.columns(type);
  if(type.kind === "relation") return Object.freeze(Array.from((columns.target as Uint32Array).subarray(start, end)));
  return Object.fromEntries(Object.entries(columns).map(([name, column]) => [
    name, Array.isArray(column) ? Object.freeze(column.slice(start, end)) : column.subarray(start, end)
  ]));
}

function chunkMarker(table: Archetype, start: number, end: number, tick: number) {
  return (type: DataComponent, index?: number) => {
    if(!table.types.has(type.id)) throw new Error(`Chunk lacks ${type.name}`);
    if(index !== undefined && (!Number.isInteger(index) || index < 0 || start + index >= end)) {
      throw new RangeError("Invalid chunk row");
    }
    const first = index === undefined ? start : start + index;
    const last = index === undefined ? end : first + 1;
    for(let row = first; row < last; row++) table.mark(type, row, tick);
  };
}
