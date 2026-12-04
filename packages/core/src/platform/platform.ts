export type PlatformCapability<T> = { readonly id: string, readonly capability?: T };
export type PlatformEvent<T> = { readonly id: string, readonly payload?: T };

export function platformCapability<T>(id: string): PlatformCapability<T> {
  return Object.freeze({ id });
}

export function platformEvent<T>(id: string): PlatformEvent<T> {
  return Object.freeze({ id });
}

type Listener = (payload: unknown) => void;

export class Platform {
  private readonly capabilities: Readonly<Record<string, unknown>>;
  private readonly channels = new Map<string, Set<Listener>>();

  constructor(capabilities: Readonly<Record<string, unknown>> = {}) {
    this.capabilities = { ...capabilities };
  }

  require<T>(capability: PlatformCapability<T>): T {
    if(!Object.hasOwn(this.capabilities, capability.id)) throw new Error(`Missing platform capability ${capability.id}`);
    return this.capabilities[capability.id] as T;
  }

  on<T>(event: PlatformEvent<T>, listener: (payload: T) => void) {
    const channel = this.channels.get(event.id) ?? new Set<Listener>();
    this.channels.set(event.id, channel);
    function receive(payload: unknown) { listener(payload as T); }
    channel.add(receive);
    return () => {
      channel.delete(receive);
      if(!channel.size && this.channels.get(event.id) === channel) this.channels.delete(event.id);
    };
  }

  emit<T>(event: PlatformEvent<T>, payload: NoInfer<T>) {
    this.dispatch(event.id, payload);
  }

  dispatch(id: string, payload: unknown) {
    this.channels.get(id)?.forEach(listener => listener(payload));
  }
}
