import { Archetype } from "./archetype.ts";
import type { Attachment, ComponentType, ComponentValue, DataComponent, Entity, Relation } from "./component.ts";
import { Query } from "./query.ts";
import type { Projected, QueryRow, Selection } from "./query.ts";
import { QueryExecutor } from "./query-executor.ts";
import type { PositionalQuery } from "./query-executor.ts";
import { readScalar, structView } from "./views.ts";
import type { Location } from "./views.ts";

export class World {
  private nextId = 1;
  private tick = 0;
  private writing = false;
  private readonly locations = new Map<Entity, Location>();
  private readonly tables: Archetype[] = [];
  private readonly signatures = new Map<string, Archetype>();
  private readonly componentIds = new Map<symbol, number>();
  private readonly queries = new QueryExecutor(this.tables, () => this.tick);
  private readonly incoming = new Map<Entity, Map<Relation, Set<Entity>>>();
  private readonly despawnListeners = new Set<(entity: Entity) => void>();
  private deferred: Array<(world: World) => void> = [];

  beginTick() {
    this.assertStructuralAccess();
    this.tick++;
  }

  alive(entity: Entity) {
    return this.locations.has(entity);
  }

  spawn(...attachments: Attachment[]) {
    this.assertStructuralAccess();
    if(this.nextId > 0xffffffff) throw new RangeError("Entity ID space exhausted");
    const entity = this.nextId++ as Entity;
    const initial = collect(attachments);
    this.validateRelations(entity, initial);
    const table = this.tableFor([...initial.values()].map(typeOf));
    const row = this.append(table, entity, initial);
    this.locations.set(entity, { table, row });
    this.link(entity, initial);
    return entity;
  }

  add(entity: Entity, ...attachments: Attachment[]) {
    this.assertStructuralAccess();
    const location = this.require(entity);
    const initial = collect(attachments);
    if(initial.size === 0) return;
    this.validateRelations(entity, initial);
    const signature = new Map(location.table.types);
    for(const attachment of initial.values()) {
      const type = typeOf(attachment);
      signature.set(type.id, type);
    }
    const table = this.tableFor([...signature.values()]);
    const row = this.append(table, entity, initial, location);
    this.locations.set(entity, { table, row });
    for(const attachment of initial.values()) this.unlink(entity, location, typeOf(attachment));
    this.removeRow(location);
    this.link(entity, initial);
  }

  remove(entity: Entity, ...types: ComponentType[]) {
    this.assertStructuralAccess();
    const location = this.require(entity);
    const remaining = new Map(location.table.types);
    for(const type of types) remaining.delete(type.id);
    if(remaining.size === location.table.types.size) return;

    const table = this.tableFor([...remaining.values()]);
    const row = this.append(table, entity, new Map(), location);
    this.locations.set(entity, { table, row });
    for(const type of types) this.unlink(entity, location, type);
    this.removeRow(location);
  }

  despawn(entity: Entity) {
    this.assertStructuralAccess();
    if(!this.alive(entity)) return false;
    const doomed = new Set([entity]);
    for(const target of doomed) {
      for(const [relation, sources] of this.incoming.get(target) ?? []) {
        if(relation.onTargetDespawn === "cascade") {
          for(const source of sources) doomed.add(source);
        }
      }
    }
    for(const target of doomed) {
      for(const [relation, sources] of this.incoming.get(target) ?? []) {
        for(const source of sources) {
          if(!doomed.has(source)) this.remove(source, relation);
        }
      }
    }
    for(const target of doomed) {
      const location = this.require(target);
      for(const type of location.table.types.values()) this.unlink(target, location, type);
      this.removeRow(location);
      this.locations.delete(target);
      this.incoming.delete(target);
    }
    const errors: unknown[] = [];
    for(const target of doomed) {
      for(const listener of this.despawnListeners) {
        try { listener(target); } catch (error) { errors.push(error); }
      }
    }
    if(errors.length) throw new AggregateError(errors, "Entity despawn cleanup failed");
    return true;
  }

  onDespawn(listener: (entity: Entity) => void) {
    this.despawnListeners.add(listener);
    return () => { this.despawnListeners.delete(listener); };
  }

  defer(command: (world: World) => void) {
    this.deferred.push(command);
  }

  mutateWhenSafe(command: (world: World) => void) {
    if(this.queries.iterating) this.defer(command);
    else command(this);
  }

  flush() {
    this.assertStructuralAccess();
    const commands = this.deferred;
    this.deferred = [];
    const errors: unknown[] = [];
    for(const command of commands) {
      try { command(this); } catch (error) { errors.push(error); }
    }
    if(errors.length) throw new AggregateError(errors, "Deferred ECS commands failed");
  }

  has(entity: Entity, ...types: ComponentType[]) {
    const location = this.locations.get(entity);
    return !!location && types.every(type => location.table.types.has(type.id));
  }

  get<C extends ComponentType>(entity: Entity, type: C): ComponentValue<C> | undefined {
    const location = this.locations.get(entity);
    if(!location?.table.types.has(type.id)) return undefined;
    if(type.kind !== "struct") return readScalar(location, type) as ComponentValue<C>;
    return structView(type, () => {
      const current = this.require(entity);
      if(!current.table.types.has(type.id)) throw new Error(`Entity ${entity} lost ${type.name}`);
      return current;
    }, () => this.tick) as ComponentValue<C>;
  }

  markChanged(entity: Entity, type: DataComponent) {
    const location = this.require(entity);
    if(!location.table.types.has(type.id)) throw new Error(`Entity ${entity} lacks ${type.name}`);
    location.table.mark(type, location.row, this.tick);
  }

  query<S extends Selection>(query: Query<S>): Iterable<QueryRow<S>>;
  query<const C extends ComponentType[]>(...types: C): PositionalQuery<C>;
  query(...args: Array<Query<Selection> | ComponentType>): Iterable<readonly unknown[]> {
    const [first] = args;
    if(first instanceof Query) return this.queries.project(first);
    return this.queries.positional(args as ComponentType[]);
  }

  entities(projection: Query<Selection>) {
    return this.queries.entities(projection);
  }

  count(projection: Query<Selection>) {
    return this.queries.count(projection);
  }

  exists(projection: Query<Selection>) {
    return this.queries.exists(projection);
  }

  pairs(projection: Query<Selection>) {
    return this.queries.pairs(projection);
  }

  chunks<S extends Selection>(projection: Query<S>) {
    return this.queries.chunks(projection);
  }

  first<S extends Selection>(projection: Query<S>) {
    for(const entity of this.entities(projection)) return this.pin(entity, projection);
    return undefined;
  }

  single<S extends Selection>(projection: Query<S>) {
    let found: Entity | undefined;
    for(const entity of this.entities(projection)) {
      if(found !== undefined) throw new Error("Expected one query match, found multiple");
      found = entity;
    }
    if(found === undefined) throw new Error("Expected one query match, found none");
    return this.pin(found, projection);
  }

  private pin<S extends Selection>(entity: Entity, query: Query<S>) {
    const result = Object.fromEntries(Object.entries(query.selection).map(([name, term]) => [
      name, this.get(entity, "optional" in term ? term.optional : term)
    ]));
    return [entity, result as Projected<S>] as const;
  }

  private assertStructuralAccess() {
    if(this.queries.iterating) throw new Error("Structural changes during iteration must be queued with world.defer()");
    if(this.writing) throw new Error("Structural changes are unavailable inside a component's default factory");
  }

  private require(entity: Entity) {
    const location = this.locations.get(entity);
    if(!location) throw new Error(`Unknown entity ${entity}`);
    return location;
  }

  private tableFor(types: ComponentType[]) {
    const ids = types.map(type => {
      if(!this.componentIds.has(type.id)) this.componentIds.set(type.id, this.componentIds.size);
      return this.componentIds.get(type.id)!;
    });
    const key = ids.sort((a, b) => a - b).join(",");
    let table = this.signatures.get(key);
    if(!table) {
      table = new Archetype(types);
      this.signatures.set(key, table);
      this.tables.push(table);
    }
    return table;
  }

  private append(table: Archetype, entity: Entity, initial: Map<symbol, Attachment>, from?: Location) {
    this.writing = true;
    try {
      return table.append(entity, initial, this.tick, from?.table, from?.row);
    } finally {
      this.writing = false;
    }
  }

  private removeRow(location: Location) {
    const moved = location.table.remove(location.row);
    if(moved !== undefined) this.locations.set(moved, location);
  }

  private validateRelations(entity: Entity, initial: Map<symbol, Attachment>) {
    for(const attachment of initial.values()) {
      if(!("target" in attachment)) continue;
      if(!this.alive(attachment.target)) throw new Error(`Unknown relation target ${attachment.target}`);
      if(attachment.target === entity ||
        (attachment.type.onTargetDespawn === "cascade" && this.hasCascadePath(attachment.target, entity))) {
        throw new Error(`Relation ${attachment.type.name} would form a cycle`);
      }
    }
  }

  private hasCascadePath(start: Entity, end: Entity) {
    const visited = new Set([start]);
    for(const entity of visited) {
      if(entity === end) return true;
      const location = this.require(entity);
      for(const type of location.table.types.values()) {
        if(type.kind === "relation" && type.onTargetDespawn === "cascade") {
          visited.add(readScalar(location, type) as Entity);
        }
      }
    }
    return false;
  }

  private link(entity: Entity, initial: Map<symbol, Attachment>) {
    for(const attachment of initial.values()) {
      if(!("target" in attachment)) continue;
      let types = this.incoming.get(attachment.target);
      if(!types) {
        types = new Map();
        this.incoming.set(attachment.target, types);
      }
      let sources = types.get(attachment.type);
      if(!sources) {
        sources = new Set();
        types.set(attachment.type, sources);
      }
      sources.add(entity);
    }
  }

  private unlink(entity: Entity, location: Location, type: ComponentType) {
    if(type.kind !== "relation" || !location.table.types.has(type.id)) return;
    const target = readScalar(location, type) as Entity;
    const types = this.incoming.get(target);
    const sources = types?.get(type);
    sources?.delete(entity);
    if(sources?.size === 0) types?.delete(type);
    if(types?.size === 0) this.incoming.delete(target);
  }
}

function typeOf(attachment: Attachment) {
  return "type" in attachment ? attachment.type : attachment;
}

function collect(attachments: Attachment[]) {
  const values = new Map<symbol, Attachment>();
  for(const attachment of attachments) {
    const type = typeOf(attachment);
    if(values.has(type.id)) throw new Error(`Duplicate component ${type.name}`);
    values.set(type.id, attachment);
  }
  return values;
}
