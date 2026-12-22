/** The CDP transport Playwright expects, over a standard WebSocket. */
export class CFWebSocketTransport {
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
      const data = JSON.parse(e.data as string);
      queueMicrotask(() => {
        try {
          this.onmessage?.(data);
        } catch (err) {
          console.error('Error in onmessage handler:', err);
        }
      });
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

  async closeAndWait() {
    this._ws.close();
  }
}
