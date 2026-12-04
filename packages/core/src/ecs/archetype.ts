import type { Attachment, ComponentType, DataComponent, Entity, Field } from "./component.ts";

type Column = Float32Array | Uint32Array | unknown[];
type ComponentStorage = {
  readonly columns: Record<string, Column>,
  changes: Float64Array
};

export class Archetype {
  readonly types: ReadonlyMap<symbol, ComponentType>;
  entities = new Uint32Array(16);
  count = 0;
  private readonly storage = new Map<symbol, ComponentStorage>();

  constructor(types: ComponentType[]) {
    this.types = new Map(types.map(type => [type.id, type]));
    for(const type of types) {
      if(type.kind === "tag") continue;
      const columns: Record<string, Column> = Object.create(null);
      if(type.kind === "relation") columns.target = new Uint32Array(this.entities.length);
      if(type.kind === "struct") {
        for(const [name, field] of Object.entries(type.fields)) {
          columns[name] = allocate(field.kind, this.entities.length);
        }
      }
      this.storage.set(type.id, { columns, changes: new Float64Array(this.entities.length) });
    }
  }

  append(entity: Entity, initial: Map<symbol, Attachment>, tick: number, source?: Archetype, from = 0) {
    if(this.count === this.entities.length) this.grow();
    const row = this.count;
    try {
      for(const type of this.types.values()) {
        if(type.kind === "tag") continue;
        const storage = this.storage.get(type.id)!;
        const copy = source?.storage.get(type.id);
        const attachment = initial.get(type.id);
        if(attachment && "target" in attachment) {
          storage.columns.target[row] = attachment.target;
        } else if(attachment && "values" in attachment && type.kind === "struct") {
          for(const [name, field] of Object.entries(type.fields)) {
            storage.columns[name][row] = Object.hasOwn(attachment.values, name) ? attachment.values[name] : field.initial();
          }
        } else if(copy) {
          for(const name of Object.keys(storage.columns)) {
            storage.columns[name][row] = copy.columns[name][from];
          }
          storage.changes[row] = copy.changes[from];
          continue;
        }
        storage.changes[row] = tick;
      }
    } catch (error) {
      for(const { columns } of this.storage.values()) {
        for(const column of Object.values(columns)) {
          if(Array.isArray(column)) column[row] = undefined;
        }
      }
      throw error;
    }
    this.entities[row] = entity;
    this.count++;
    return row;
  }

  remove(row: number) {
    const last = --this.count;
    const moved = this.entities[last] as Entity;
    if(row !== last) this.entities[row] = moved;
    for(const { columns, changes } of this.storage.values()) {
      if(row !== last) changes[row] = changes[last];
      for(const column of Object.values(columns)) {
        if(row !== last) column[row] = column[last];
        if(Array.isArray(column)) column[last] = undefined;
      }
    }
    return row === last ? undefined : moved;
  }

  columns(type: DataComponent) {
    return this.storage.get(type.id)!.columns;
  }

  changed(type: DataComponent, row: number, since: number) {
    return (this.storage.get(type.id)?.changes[row] ?? -1) >= since;
  }

  mark(type: DataComponent, row: number, tick: number) {
    this.storage.get(type.id)!.changes[row] = tick;
  }

  private grow() {
    const capacity = this.entities.length * 2;
    this.entities = expand(this.entities, new Uint32Array(capacity));
    for(const storage of this.storage.values()) {
      storage.changes = expand(storage.changes, new Float64Array(capacity));
      for(const [name, column] of Object.entries(storage.columns)) {
        if(column instanceof Float32Array) storage.columns[name] = expand(column, new Float32Array(capacity));
        else if(column instanceof Uint32Array) storage.columns[name] = expand(column, new Uint32Array(capacity));
      }
    }
  }
}

function allocate(kind: Field<unknown>["kind"], capacity: number): Column {
  switch(kind) {
    case "f32": return new Float32Array(capacity);
    case "u32": return new Uint32Array(capacity);
    case "managed": return [];
  }
}

function expand<T extends Float32Array | Float64Array | Uint32Array>(source: T, target: T) {
  target.set(source);
  return target;
}
