export class Scope {
  private readonly cleanups = new Set<() => void>();
  private closed = false;

  register(cleanup: () => void) {
    if(this.closed) throw new Error("Fiber scope already closed");
    function entry() { cleanup(); }
    this.cleanups.add(entry);
    return () => { this.cleanups.delete(entry); };
  }

  close() {
    if(this.closed) return;
    this.closed = true;
    const errors: unknown[] = [];
    for(const cleanup of [...this.cleanups].reverse()) {
      if(!this.cleanups.delete(cleanup)) continue;
      try { cleanup(); } catch (error) { errors.push(error); }
    }
    if(errors.length) throw new AggregateError(errors, "Fiber scope cleanup failed");
  }
}
