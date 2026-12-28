import type { Context } from './context';
import type { Dialog } from './dialog';
import { Download } from './download';
import { Emitter } from './events';
import { Keyboard, Mouse, Touchscreen } from './input';
import { Frame, FrameBase, wrapResponse } from './frame';
import { headersArray, interceptor, matchesURL, Response, type Request, type RouteHandler } from './network';
import { DEFAULT_TIMEOUT, run } from './run';
import type * as t from './types';

export type PageEvents = {
  close: Page;
  dialog: Dialog;
  download: Download;
  popup: Page;
  request: Request;
  response: Response;
};

export function initScriptSource(script: string | Function, arg?: unknown): string {
  // The `__name` helper that wrangler adds to functions does not exist in the page.
  return typeof script === 'function' ? `((__name) => (${script})(${JSON.stringify(arg)}))(f => f)` : script;
}

export class Page extends FrameBase {
  readonly keyboard: Keyboard;
  readonly mouse: Mouse;
  readonly touchscreen: Touchscreen;
  private _page: any;
  private _context: Context;
  private _events = new Emitter<PageEvents>();
  private _timeout?: number;
  private _routes = new Map<RouteHandler, any>();
  private _frames = new WeakMap<object, Frame>();

  constructor(context: Context, page: any) {
    super();
    this._context = context;
    this._page = page;
    this.keyboard = new Keyboard(page);
    this.mouse = new Mouse(page);
    this.touchscreen = new Touchscreen(page);
    page.on('download', (download: any) => this._emit('download', new Download(this, download)));
  }

  /** The underlying Playwright server object. */
  get raw(): any {
    return this._page;
  }

  protected _server(): any {
    return this._page.mainFrame();
  }

  /** @internal */
  _run<T>(task: (progress: any) => Promise<T>, options: t.ActionOptions = {}): Promise<T> {
    return run(task, options.timeout ?? this._timeout ?? this._context._timeout ?? DEFAULT_TIMEOUT);
  }

  context(): Context {
    return this._context;
  }

  /** @internal */
  _wrapFrame(serverFrame: object): Frame {
    let frame = this._frames.get(serverFrame);
    if (!frame)
      this._frames.set(serverFrame, frame = new Frame(this, serverFrame));
    return frame;
  }

  mainFrame(): Frame {
    return this._wrapFrame(this._server());
  }

  /** The main frame and every frame below it. */
  frames(): Frame[] {
    return this._page.frames().map((frame: any) => this._wrapFrame(frame));
  }

  /** The first frame with this name, or with a matching URL. */
  frame(match: string | { name?: string; url?: t.URLMatch }): Frame | null {
    const { name, url } = typeof match === 'string' ? { name: match, url: undefined } : match;
    return this.frames().find(frame => name ? frame.name() === name : url !== undefined && matchesURL(frame.url(), url)) ?? null;
  }

  setDefaultTimeout(timeout: number): void {
    this._timeout = timeout;
  }

  on<K extends keyof PageEvents>(event: K, listener: (value: PageEvents[K]) => unknown): this {
    this._events.on(event, listener);
    return this;
  }

  once<K extends keyof PageEvents>(event: K, listener: (value: PageEvents[K]) => unknown): this {
    this._events.once(event, listener);
    return this;
  }

  off<K extends keyof PageEvents>(event: K, listener: (value: PageEvents[K]) => unknown): this {
    this._events.off(event, listener);
    return this;
  }

  waitForEvent<K extends keyof PageEvents>(event: K, options: { timeout?: number; predicate?: (value: PageEvents[K]) => boolean | Promise<boolean> } = {}): Promise<PageEvents[K]> {
    return this._events.waitForEvent(event, { timeout: this._timeout ?? this._context._timeout, ...options });
  }

  /** @internal */
  _emit<K extends keyof PageEvents>(event: K, value: PageEvents[K]): void {
    this._events.emit(event, value);
  }

  /** @internal */
  _listens(event: keyof PageEvents): boolean {
    return this._events.listenerCount(event) > 0;
  }

  async reload(options: t.NavigationOptions = {}): Promise<Response | null> {
    return wrapResponse(await this._run(p => this._page.reload(p, options), options));
  }

  async goBack(options: t.NavigationOptions = {}): Promise<Response | null> {
    return wrapResponse(await this._run(p => this._page.goBack(p, options), options));
  }

  async goForward(options: t.NavigationOptions = {}): Promise<Response | null> {
    return wrapResponse(await this._run(p => this._page.goForward(p, options), options));
  }

  // Network

  async waitForRequest(match: t.URLMatch | ((request: Request) => boolean), options: t.ActionOptions = {}): Promise<Request> {
    return this.waitForEvent('request', { ...options, predicate: this._predicate(match) });
  }

  async waitForResponse(match: t.URLMatch | ((response: Response) => boolean), options: t.ActionOptions = {}): Promise<Response> {
    return this.waitForEvent('response', { ...options, predicate: this._predicate(match) });
  }

  /** A function receives the request or response itself, as in Playwright. */
  private _predicate<T extends { url(): string }>(match: t.URLMatch | ((value: T) => boolean)) {
    return (value: T) => typeof match === 'function' ? (match as (value: T) => boolean)(value) : matchesURL(value.url(), match);
  }

  async route(url: t.URLMatch, handler: RouteHandler): Promise<void> {
    const server = interceptor(url, handler);
    this._routes.set(handler, server);
    await this._run(p => this._page.addRequestInterceptor(p, server, 'prepend'));
  }

  async unroute(handler: RouteHandler): Promise<void> {
    const server = this._routes.get(handler);
    if (!server)
      return;
    this._routes.delete(handler);
    await this._run(() => this._page.removeRequestInterceptor(server));
  }

  setExtraHTTPHeaders(headers: Record<string, string>): Promise<void> {
    return this._run(p => this._page.setExtraHTTPHeaders(p, headersArray(headers)));
  }

  addInitScript(script: string | Function, arg?: unknown): Promise<void> {
    return this._run(async p => {
      await this._page.addInitScript(p, initScriptSource(script, arg));
    });
  }

  ariaSnapshot(options: t.AriaSnapshotOptions = {}): Promise<string> {
    return this._ariaSnapshot(options);
  }

  ariaSnapshotJSON(options: t.AriaSnapshotOptions = {}): Promise<t.AriaSnapshotJSON> {
    return this._ariaSnapshotJSON(options);
  }

  // Page

  screenshot(options: t.ScreenshotOptions = {}): Promise<Uint8Array> {
    return this._run(p => this._page.screenshot(p, options), options);
  }

  pdf(options: t.PDFOptions = {}): Promise<Uint8Array> {
    return this._run(p => p.race(this._page.pdf!(options as any)));
  }

  setViewportSize(size: { width: number; height: number }): Promise<void> {
    return this._run(p => this._page.setViewportSize(p, size));
  }

  emulateMedia(options: t.MediaOptions): Promise<void> {
    const media = Object.fromEntries(Object.entries(options).map(([key, value]) => [key, value ?? 'no-override']));
    return this._run(p => this._page.emulateMedia(p, media));
  }

  bringToFront(): Promise<void> {
    return this._run(p => this._page.bringToFront(p));
  }

  close(): Promise<void> {
    return this._run(p => this._page.close(p));
  }

  isClosed(): boolean {
    return this._page.isClosed();
  }
}
