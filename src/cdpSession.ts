import { Emitter } from './events';
import { run } from './run';

/** Raw Chrome DevTools Protocol. Listen by method name, or to `event` for all of them. */
export class CDPSession extends Emitter<Record<string, any>> {
  private _session: any;

  constructor(session: any) {
    super();
    this._session = session;
    session.on('event', ({ method, params }: { method: string; params: unknown }) => {
      this.emit(method, params);
      this.emit('event', { method, params });
    });
    session.on('close', () => this.emit('close', this));
  }

  send<T = any>(method: string, params?: object, options: { timeout?: number } = {}): Promise<T> {
    return run<any>(p => this._session.send(p, method, params), options.timeout ?? 0);
  }

  detach(): Promise<void> {
    return run(p => this._session.detach(p));
  }
}
