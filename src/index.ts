import { CRBrowser, createRootSdkObject } from 'playwright:server';
import { Context } from './context';
import type { Page } from './page';
import { run } from './run';
import { CFWebSocketTransport, inTasks, type ConnectOverCDPTransport } from './transport';

export * from './types';
export type { CDPSession } from './cdpSession';
export type { ConnectOverCDPTransport };
export type { Context, ContextEvents } from './context';
export type { Dialog } from './dialog';
export type { Keyboard, Mouse, MouseButtonOptions, Touchscreen } from './input';
export type { Frame } from './frame';
export type { FrameLocator, Locator, LocatorFilter } from './locator';
export type { ContinueOptions, FulfillOptions, Request, Response, Route, RouteHandler } from './network';
export type { Page, PageEvents } from './page';

export class Browser {
  private _browser: CRBrowser;
  private _transport: ConnectOverCDPTransport;
  private _contexts = new WeakMap<object, Context>();

  constructor(browser: any, transport: ConnectOverCDPTransport) {
    this._browser = browser;
    this._transport = transport;
    // Right away, so that no event of the existing pages is missed.
    this._wrap(browser._defaultContext);
  }

  /** The underlying Playwright server object. */
  get raw(): any {
    return this._browser;
  }

  private _wrap(serverContext: object): Context {
    let context = this._contexts.get(serverContext);
    if (!context)
      this._contexts.set(serverContext, context = new Context(serverContext));
    return context;
  }

  async newContext(options: Record<string, any> = {}): Promise<Context> {
    return this._wrap(await run(p => this._browser.newContext(p, {
      acceptDownloads: 'internal-browser-default',
      ...options,
    })));
  }

  async newPage(contextOptions?: Record<string, any>): Promise<Page> {
    return (await this.newContext(contextOptions)).newPage();
  }

  /** The browser's own context (its profile and open pages) comes first. */
  contexts(): Context[] {
    return [this._browser._defaultContext, ...this._browser.contexts()].map((context: any) => this._wrap(context));
  }

  version(): string {
    return this._browser.version();
  }

  userAgent(): string {
    return this._browser.userAgent();
  }

  /** Disconnects. The browser keeps running. */
  async close(): Promise<void> {
    disconnect(this._transport);
  }
}

function disconnect(transport: ConnectOverCDPTransport) {
  transport.close();
  // A transport may report the close later or not at all. Playwright clears the handler once it has run.
  transport.onclose?.('Browser closed');
}

export type ConnectOptions = {
  /** Leave the browser's own context as it is: no color scheme, reduced motion, forced colors or contrast override. */
  noDefaults?: boolean;
  protocolLogger?: (direction: 'send' | 'receive', message: any) => void;
};

export async function connectOverCDP(endpoint: string | ConnectOverCDPTransport, options: ConnectOptions = {}): Promise<Browser> {
  const root = createRootSdkObject();
  root.attribution.playwright = {
    options: {
      isInternalPlaywright: true,
      sdkLanguage: 'javascript',
    },
  } as any;
  const transport = inTasks(typeof endpoint === 'string' ? await CFWebSocketTransport.connect(endpoint) : endpoint);
  const close = async () => disconnect(transport);
  try {
    const browser = await CRBrowser.connect(root, transport as any, {
      name: 'chromium',
      browserType: 'chromium',
      headful: false,
      // As Playwright's connectOverCDP: the existing context, at the window's own size.
      persistent: { noDefaultViewport: true, acceptDownloads: 'internal-browser-default' },
      browserProcess: { close, kill: close },
      browserLogsCollector: { recentLogs: () => [] } as any,
      originalLaunchOptions: {},
      noDefaults: options.noDefaults,
      protocolLogger: options.protocolLogger ?? (() => {}),
    } as any);
    return new Browser(browser, transport);
  } catch (error) {
    disconnect(transport);
    throw error;
  }
}
