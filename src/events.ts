import { run } from './run';

export type EventOptions<T> = { timeout?: number; predicate?: (value: T) => boolean | Promise<boolean> };

export class Emitter<Events> {
  private _listeners = new Map<keyof Events, Set<(value: any) => unknown>>();

  on<K extends keyof Events>(event: K, listener: (value: Events[K]) => unknown): this {
    let set = this._listeners.get(event);
    if (!set)
      this._listeners.set(event, set = new Set());
    set.add(listener);
    return this;
  }

  once<K extends keyof Events>(event: K, listener: (value: Events[K]) => unknown): this {
    const wrapper = (value: Events[K]) => {
      this.off(event, wrapper);
      return listener(value);
    };
    return this.on(event, wrapper);
  }

  off<K extends keyof Events>(event: K, listener: (value: Events[K]) => unknown): this {
    this._listeners.get(event)?.delete(listener);
    return this;
  }

  listenerCount(event: keyof Events): number {
    return this._listeners.get(event)?.size ?? 0;
  }

  emit<K extends keyof Events>(event: K, value: Events[K]): void {
    for (const listener of [...this._listeners.get(event) ?? []])
      listener(value);
  }

  async waitForEvent<K extends keyof Events>(event: K, options: EventOptions<Events[K]> = {}): Promise<Events[K]> {
    let listener!: (value: Events[K]) => void;
    const promise = new Promise<Events[K]>((resolve, reject) => {
      listener = async value => {
        try {
          if (!options.predicate || await options.predicate(value))
            resolve(value);
        } catch (error) {
          reject(error);
        }
      };
      this.on(event, listener);
    });
    try {
      return await run(progress => progress.race(promise), options.timeout);
    } finally {
      this.off(event, listener);
    }
  }
}
