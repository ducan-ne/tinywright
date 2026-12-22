import { CRBrowser, createRootSdkObject } from 'playwright:server';
import { Context } from './context';
import type { Page } from './page';
import { run } from './run';
import { CFWebSocketTransport } from './transport';

export * from './types';
export { CFWebSocketTransport };
export type { Context, ContextEvents } from './context';
export type { Dialog } from './dialog';
export type { Keyboard, Mouse, MouseButtonOptions, Touchscreen } from './input';
export type { FrameLocator, Locator, LocatorFilter } from './locator';
export type { ContinueOptions, FulfillOptions, Request, Response, Route, RouteHandler } from './network';
export type { Page, PageEvents } from './page';

export class Browser {
  private _browser: CRBrowser;
  private _transport: CFWebSocketTransport;
  private _contexts = new WeakMap<object, Context>();

  constructor(browser: any, transport: CFWebSocketTransport) {
    this._browser = browser;
    this._transport = transport;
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

  contexts(): Context[] {
    return this._browser.contexts().map((context: any) => this._wrap(context));
  }

  version(): string {
    return this._browser.version();
  }

  userAgent(): string {
    return this._browser.userAgent();
  }

  async close(): Promise<void> {
    await this._transport.closeAndWait();
  }
}

export async function connectOverCDP(endpointURL: string, options: Record<string, any> = {}): Promise<Browser> {
  const root = createRootSdkObject();
  root.attribution.playwright = {
    options: {
      isInternalPlaywright: true,
      sdkLanguage: 'javascript',
    },
  } as any;
  const transport = await CFWebSocketTransport.connect(endpointURL);
  const browser = await CRBrowser.connect(root, transport as any, {
    name: 'chromium',
    headful: false,
    persistent: false,
    protocolLogger: () => {},
    browserLogsCollector: { recentLogs: () => [] } as any,
    ...options,
  } as any);
  return new Browser(browser, transport);
}
