import type { Archetype } from "./archetype.ts";
import type { ComponentType, DataComponent } from "./component.ts";

export type Location = { table: Archetype, row: number };

export function structView(type: Extract<DataComponent, { kind: "struct" }>, locate: () => Location, tick: () => number) {
  const view = Object.create(null) as Record<string, unknown>;
  for(const name of Object.keys(type.fields)) {
    Object.defineProperty(view, name, {
      enumerable: true,
      get() {
        const { table, row } = locate();
        return table.columns(type)[name][row];
      },
      set(value: unknown) {
        const { table, row } = locate();
        const column = table.columns(type)[name];
        const previous = column[row];
        column[row] = value;
        if(!Object.is(previous, column[row])) table.mark(type, row, tick());
      }
    });
  }
  return view;
}

export function readScalar(location: Location, type: Exclude<ComponentType, { kind: "struct" }>) {
  if(type.kind === "tag") return true;
  return location.table.columns(type).target[location.row];
}
