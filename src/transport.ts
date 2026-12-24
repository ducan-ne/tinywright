/** A CDP connection, in the shape of Playwright's `ConnectOverCDPTransport`. */
export type ConnectOverCDPTransport = {
  /** Part of Playwright's shape. Not called for Chromium. */
  open?(): void;
  send(message: object): void;
  close(): void;
  onmessage?: (message: object) => void;
  onclose?: (reason?: string) => void;
};

export class CFWebSocketTransport implements ConnectOverCDPTransport {
  private _ws: WebSocket;
  onmessage?: (message: any) => void;
  onclose?: (reason?: string) => void;

  static async connect(url: string): Promise<CFWebSocketTransport> {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('WebSocket connection error')), { once: true });
    });
    return new CFWebSocketTransport(ws);
  }

  constructor(ws: WebSocket) {
    this._ws = ws;
    this._ws.addEventListener('message', e => {
      this.onmessage?.(JSON.parse(e.data as string));
    });
    this._ws.addEventListener('close', e => this.onclose?.(e.reason));
    this._ws.addEventListener('error', () => this.onclose?.('WebSocket error'));
  }

  send(message: any) {
    this._ws.send(JSON.stringify(message));
  }

  close() {
    this._ws.close();
  }
}

/**
 * Hands every message to Playwright in a task of its own, as its own transports do. A custom transport may then answer
 * from within `send`, or deliver messages back to back.
 */
export function inTasks(transport: ConnectOverCDPTransport): ConnectOverCDPTransport {
  const deferred: ConnectOverCDPTransport = {
    send: message => transport.send(message),
    close: () => transport.close(),
  };
  transport.onmessage = message => setTimeout(() => deferred.onmessage?.(message), 0);
  transport.onclose = reason => setTimeout(() => deferred.onclose?.(reason), 0);
  return deferred;
}
