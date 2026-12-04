export type GameEvent<T> = {
  readonly id: symbol,
  readonly name: string,
  readonly payload?: T
};

export function Event<T>(name: string): GameEvent<T> {
  return Object.freeze({ name, id: Symbol(name) });
}

export class Events {
  private readonly pending = new Map<symbol, unknown[]>();

  emit<T>(event: GameEvent<T>, value: NoInfer<T>) {
    let batch = this.pending.get(event.id);
    if(!batch) {
      batch = [];
      this.pending.set(event.id, batch);
    }
    batch.push(value);
  }

  read<T>(event: GameEvent<T>): readonly T[] {
    return (this.pending.get(event.id) ?? []) as T[];
  }

  clear() {
    this.pending.clear();
  }
}
