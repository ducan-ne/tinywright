import { BrowserContext as ServerContext } from 'playwright:server';
import { CDPSession } from './cdpSession';
import { Dialog } from './dialog';
import { Emitter } from './events';
import { headersArray, interceptor, Request, Response, type RouteHandler } from './network';
import type { Frame } from './frame';
import { initScriptSource, Page } from './page';
import { DEFAULT_TIMEOUT, run, type Progress } from './run';
import type * as t from './types';

export type ContextEvents = {
  page: Page;
  request: Request;
  response: Response;
  close: Context;
};

export class Context {
  /** @internal */
  _timeout?: number;
  private _context: ServerContext;
  private _events = new Emitter<ContextEvents>();
  private _pages = new WeakMap<object, Page>();
  private _routes = new Map<RouteHandler, any>();

  constructor(context: any) {
    this._context = context;
    // Playwright deletes downloads with `fs` when a context closes. The files are on the browser's machine.
    this._context._deleteAllDownloads = async () => {
      for (const download of this._context._downloads)
        download.artifact.reportFinished(new Error('The context was closed'));
    };
    const events = ServerContext.Events;
    this._context.on(events.Page, (serverPage: any) => {
      const page = this._wrap(serverPage);
      this._events.emit('page', page);
      const opener = serverPage.opener();
      if (opener)
        this._wrap(opener)._emit('popup', page);
    });
    this._context.on(events.PageClosed, (serverPage: any) => {
      const page = this._wrap(serverPage);
      page._emit('close', page);
    });
    this._context.on(events.Close, () => this._events.emit('close', this));
    this._context.on(events.Request, (raw: any) => {
      const request = new Request(raw);
      this._events.emit('request', request);
      this._pageOf(raw)?._emit('request', request);
    });
    this._context.on(events.Response, (raw: any) => {
      const response = new Response(raw);
      this._events.emit('response', response);
      this._pageOf(raw.request())?._emit('response', response);
    });
    // A dialog nobody listens to is dismissed, so that it does not block the page.
    this._context.dialogManager.addDialogHandler((dialog: any) => {
      if (dialog.page().browserContext !== this._context)
        return false;
      const page = this._wrap(dialog.page());
      if (!page._listens('dialog'))
        return false;
      page._emit('dialog', new Dialog(dialog));
      return true;
    });
  }

  /** The underlying Playwright server object. */
  get raw(): any {
    return this._context;
  }

  private _wrap(serverPage: any): Page {
    let page = this._pages.get(serverPage);
    if (!page)
      this._pages.set(serverPage, page = new Page(this, serverPage));
    return page;
  }

  private _pageOf(request: any): Page | undefined {
    const serverPage = request.frame()?._page;
    return serverPage && this._wrap(serverPage);
  }

  private _run<T>(task: (progress: Progress) => Promise<T>): Promise<T> {
    return run(task, this._timeout ?? DEFAULT_TIMEOUT);
  }

  async newPage(): Promise<Page> {
    return this._wrap(await this._run(p => this._context.newPage(p)));
  }

  pages(): Page[] {
    return this._context.pages().map((page: any) => this._wrap(page));
  }

  setDefaultTimeout(timeout: number): void {
    this._timeout = timeout;
  }

  on<K extends keyof ContextEvents>(event: K, listener: (value: ContextEvents[K]) => unknown): this {
    this._events.on(event, listener);
    return this;
  }

  once<K extends keyof ContextEvents>(event: K, listener: (value: ContextEvents[K]) => unknown): this {
    this._events.once(event, listener);
    return this;
  }

  off<K extends keyof ContextEvents>(event: K, listener: (value: ContextEvents[K]) => unknown): this {
    this._events.off(event, listener);
    return this;
  }

  waitForEvent<K extends keyof ContextEvents>(event: K, options: { timeout?: number; predicate?: (value: ContextEvents[K]) => boolean | Promise<boolean> } = {}): Promise<ContextEvents[K]> {
    return this._events.waitForEvent(event, { timeout: this._timeout, ...options });
  }

  /** A CDP session of its own for the page's target. */
  async newCDPSession(page: Page | Frame): Promise<CDPSession> {
    return new CDPSession(await this._run(p => p.race<any>(this._context.newCDPSession(page.raw))));
  }

  cookies(urls?: string | string[]): Promise<t.Cookie[]> {
    return this._run(p => this._context.cookies(p, urls));
  }

  addCookies(cookies: t.Cookie[]): Promise<void> {
    return this._run(p => p.race(this._context.addCookies(cookies as any)));
  }

  clearCookies(options: { name?: string; domain?: string; path?: string } = {}): Promise<void> {
    return this._run(p => p.race(this._context.clearCookies(options)));
  }

  grantPermissions(permissions: string[], options: { origin?: string } = {}): Promise<void> {
    return this._run(p => p.race(this._context.grantPermissions(permissions, options.origin)));
  }

  clearPermissions(): Promise<void> {
    return this._run(p => p.race(this._context.clearPermissions()));
  }

  setGeolocation(geolocation: { latitude: number; longitude: number; accuracy?: number }): Promise<void> {
    return this._run(p => p.race(this._context.setGeolocation(geolocation)));
  }

  setOffline(offline: boolean): Promise<void> {
    return this._run(p => this._context.setOffline(p, offline));
  }

  addInitScript(script: string | Function, arg?: unknown): Promise<void> {
    return this._run(async p => {
      await this._context.addInitScript(p, initScriptSource(script, arg));
    });
  }

  setExtraHTTPHeaders(headers: Record<string, string>): Promise<void> {
    return this._run(p => this._context.setExtraHTTPHeaders(p, headersArray(headers)));
  }

  async route(url: t.URLMatch, handler: RouteHandler): Promise<void> {
    const server = interceptor(url, handler);
    this._routes.set(handler, server);
    await this._run(p => this._context.addRequestInterceptor(p, server));
  }

  async unroute(handler: RouteHandler): Promise<void> {
    const server = this._routes.get(handler);
    if (!server)
      return;
    this._routes.delete(handler);
    await this._run(() => this._context.removeRequestInterceptor(server));
  }

  close(): Promise<void> {
    return this._run(p => this._context.close(p));
  }
}
