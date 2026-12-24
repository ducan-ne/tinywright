import type { Context } from './context';
import type { Dialog } from './dialog';
import { Emitter } from './events';
import { Keyboard, Mouse, Touchscreen } from './input';
import { FrameLocator, Locator, Queryable } from './locator';
import { headersArray, interceptor, matchesURL, Response, type Request, type RouteHandler } from './network';
import { DEFAULT_TIMEOUT, run, type Progress } from './run';
import type * as t from './types';

export type PageEvents = {
  close: Page;
  dialog: Dialog;
  popup: Page;
  request: Request;
  response: Response;
};

export function initScriptSource(script: string | Function, arg?: unknown): string {
  // The `__name` helper that wrangler adds to functions does not exist in the page.
  return typeof script === 'function' ? `((__name) => (${script})(${JSON.stringify(arg)}))(f => f)` : script;
}

function expression(fn: string | Function) {
  return [String(fn), typeof fn === 'function'] as const;
}

function wrapResponse(response: unknown): Response | null {
  return response ? new Response(response) : null;
}

export class Page extends Queryable {
  readonly keyboard: Keyboard;
  readonly mouse: Mouse;
  readonly touchscreen: Touchscreen;
  private _page: any;
  private _context: Context;
  private _events = new Emitter<PageEvents>();
  private _timeout?: number;
  private _routes = new Map<RouteHandler, any>();

  constructor(context: Context, page: any) {
    super();
    this._context = context;
    this._page = page;
    this.keyboard = new Keyboard(page);
    this.mouse = new Mouse(page);
    this.touchscreen = new Touchscreen(page);
  }

  /** The underlying Playwright server object. */
  get raw(): any {
    return this._page;
  }

  protected _child(selector: string): Locator {
    return new Locator(this, selector);
  }

  protected _frame(selector: string): FrameLocator {
    return new FrameLocator(this, selector);
  }

  private _main(): any {
    return this._page.mainFrame();
  }

  private _run<T>(task: (progress: Progress) => Promise<T>, options: t.ActionOptions = {}): Promise<T> {
    return run(task, options.timeout ?? this._timeout ?? this._context._timeout ?? DEFAULT_TIMEOUT);
  }

  private _target(selector: string, options: t.SelectorOptions) {
    return { selector, strict: options.strict };
  }

  private async _element(progress: Progress, selector: string, options: t.SelectorOptions) {
    return (await this._main().waitForSelector(progress, this._target(selector, options), false, { state: 'attached' }))!;
  }

  context(): Context {
    return this._context;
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

  // Navigation

  url(): string {
    return this._main().url();
  }

  title(): Promise<string> {
    return this._run(p => this._main().title(p));
  }

  content(): Promise<string> {
    return this._run(p => this._main().content(p, {} as any));
  }

  setContent(html: string, options: t.NavigationOptions = {}): Promise<void> {
    return this._run(p => this._main().setContent(p, html, { waitUntil: options.waitUntil ?? 'load' }), options);
  }

  async goto(url: string, options: t.NavigationOptions & { referer?: string } = {}): Promise<Response | null> {
    return wrapResponse(await this._run(p => this._main().goto(p, url, options), options));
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

  /** Waits for the next navigation, or the next one to a matching `url`. Start it before the action that navigates. */
  async waitForNavigation(options: t.NavigationOptions & { url?: t.URLMatch } = {}): Promise<Response | null> {
    return wrapResponse(await this._run(async p => {
      while (true) {
        const response = await this._main().waitForNavigation(p, false, options);
        if (options.url === undefined || matchesURL(this.url(), options.url))
          return response;
      }
    }, options));
  }

  async waitForURL(url: t.URLMatch, options: t.NavigationOptions = {}): Promise<void> {
    if (matchesURL(this.url(), url))
      await this.waitForLoadState(options.waitUntil, options);
    else
      await this.waitForNavigation({ ...options, url });
  }

  waitForLoadState(state: t.LoadState = 'load', options: t.ActionOptions = {}): Promise<void> {
    return this._run(p => this._main().waitForLoadState(p, state), options);
  }

  waitForTimeout(timeout: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, timeout));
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

  // Scripts

  evaluate<R = any, A = any>(fn: t.PageFunction<A, R>, arg?: A, options: t.EvaluateOptions = {}): Promise<Awaited<R>> {
    const [source, isFunction] = expression(fn);
    return this._run(p => this._main().evaluateExpression(p, source, { isFunction, world: options.isolated ? 'utility' : 'main' }, arg), options);
  }

  evaluateHandle(fn: t.PageFunction<any, unknown>, arg?: unknown, options: t.EvaluateOptions = {}): Promise<any> {
    const [source, isFunction] = expression(fn);
    return this._run(p => this._main().evaluateExpressionHandle(p, source, { isFunction, world: options.isolated ? 'utility' : 'main' }, arg), options);
  }

  /** Resolves with the first truthy value the function returns. */
  waitForFunction<R = any, A = any>(fn: t.PageFunction<A, R>, arg?: A, options: t.EvaluateOptions & { polling?: number } = {}): Promise<Awaited<R>> {
    const [source, isFunction] = expression(fn);
    return this._run<any>(async p => {
      const handle = await this._main().waitForFunctionExpression(p, source, isFunction, arg, { pollingInterval: options.polling }, options.isolated ? 'utility' : 'main');
      try {
        return await handle.jsonValue(p);
      } finally {
        handle.dispose();
      }
    }, options);
  }

  addInitScript(script: string | Function, arg?: unknown): Promise<void> {
    return this._run(async p => {
      await this._page.addInitScript(p, initScriptSource(script, arg));
    });
  }

  addScriptTag(options: { url?: string; content?: string; type?: string }): Promise<void> {
    return this._run(async p => {
      (await this._main().addScriptTag(p, options)).dispose();
    });
  }

  addStyleTag(options: { url?: string; content?: string }): Promise<void> {
    return this._run(async p => {
      (await this._main().addStyleTag(p, options)).dispose();
    });
  }

  // Actions

  click(selector: string, options: t.ClickOptions = {}): Promise<void> {
    return this._run(p => this._main().click(p, this._target(selector, options), options as any), options);
  }

  dblclick(selector: string, options: t.ClickOptions = {}): Promise<void> {
    return this._run(p => this._main().dblclick(p, this._target(selector, options), options as any), options);
  }

  tap(selector: string, options: t.PointerOptions = {}): Promise<void> {
    return this._run(p => this._main().tap(p, this._target(selector, options), options), options);
  }

  hover(selector: string, options: t.PointerOptions = {}): Promise<void> {
    return this._run(p => this._main().hover(p, this._target(selector, options), options), options);
  }

  check(selector: string, options: t.CheckOptions = {}): Promise<void> {
    return this._run(p => this._main().check(p, this._target(selector, options), options), options);
  }

  uncheck(selector: string, options: t.CheckOptions = {}): Promise<void> {
    return this._run(p => this._main().uncheck(p, this._target(selector, options), options), options);
  }

  setChecked(selector: string, checked: boolean, options: t.CheckOptions = {}): Promise<void> {
    return checked ? this.check(selector, options) : this.uncheck(selector, options);
  }

  fill(selector: string, value: string, options: t.FillOptions = {}): Promise<void> {
    return this._run(p => this._main().fill(p, this._target(selector, options), value, options), options);
  }

  press(selector: string, key: string, options: t.KeyOptions = {}): Promise<void> {
    return this._run(p => this._main().press(p, this._target(selector, options), key, options), options);
  }

  /** Types key by key. Prefer `fill` unless the page reacts to individual keys. */
  type(selector: string, text: string, options: t.KeyOptions = {}): Promise<void> {
    return this._run(p => this._main().type(p, this._target(selector, options), text, options), options);
  }

  selectOption(selector: string, values: t.SelectValue | t.SelectValue[], options: t.FillOptions = {}): Promise<string[]> {
    const list = [values].flat().map(value => typeof value === 'string' ? { valueOrLabel: value } : value);
    return this._run(p => this._main().selectOption(p, this._target(selector, options), [], list, options), options);
  }

  setInputFiles(selector: string, files: t.InputFile | t.InputFile[], options: t.SelectorOptions = {}): Promise<void> {
    const payloads = [files].flat().map(file => ({ ...file, buffer: Buffer.from(file.buffer as any) }));
    return this._run(async p => {
      await this._main().setInputFiles(p, this._target(selector, options), { selector, payloads } as any);
    }, options);
  }

  dragAndDrop(source: string, target: string, options: t.DragOptions & t.SelectorOptions = {}): Promise<void> {
    return this._run(p => this._main().dragAndDrop(p, this._target(source, options), this._target(target, options), options), options);
  }

  focus(selector: string, options: t.SelectorOptions = {}): Promise<void> {
    return this._run(async p => {
      await this._main().focus(p, this._target(selector, options));
    }, options);
  }

  blur(selector: string, options: t.SelectorOptions = {}): Promise<void> {
    return this._run(async p => {
      await this._main().blur(p, this._target(selector, options));
    }, options);
  }

  dispatchEvent(selector: string, type: string, eventInit?: object, options: t.SelectorOptions = {}): Promise<void> {
    return this._run(p => this._main().dispatchEvent(p, this._target(selector, options), type, eventInit), options);
  }

  // Queries

  textContent(selector: string, options: t.SelectorOptions = {}): Promise<string | null> {
    return this._run(p => this._main().textContent(p, this._target(selector, options)), options);
  }

  innerText(selector: string, options: t.SelectorOptions = {}): Promise<string> {
    return this._run(p => this._main().innerText(p, this._target(selector, options)), options);
  }

  innerHTML(selector: string, options: t.SelectorOptions = {}): Promise<string> {
    return this._run(p => this._main().innerHTML(p, this._target(selector, options)), options);
  }

  getAttribute(selector: string, name: string, options: t.SelectorOptions = {}): Promise<string | null> {
    return this._run(p => this._main().getAttribute(p, this._target(selector, options), name), options);
  }

  inputValue(selector: string, options: t.SelectorOptions = {}): Promise<string> {
    return this._run(p => this._main().inputValue(p, this._target(selector, options)), options);
  }

  isVisible(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._main().isVisible(p, this._target(selector, options)), options);
  }

  isHidden(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._main().isHidden(p, this._target(selector, options)), options);
  }

  isEnabled(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._main().isEnabled(p, this._target(selector, options)), options);
  }

  isDisabled(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._main().isDisabled(p, this._target(selector, options)), options);
  }

  isEditable(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._main().isEditable(p, this._target(selector, options)), options);
  }

  isChecked(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._main().isChecked(p, this._target(selector, options)), options);
  }

  waitForSelector(selector: string, options: t.WaitForSelectorOptions = {}): Promise<void> {
    return this._run(async p => {
      (await this._main().waitForSelector(p, this._target(selector, options), false, { state: options.state }))?.dispose();
    }, options);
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

  // Used by Locator

  /** @internal */
  _count(selector: string): Promise<number> {
    return this._run(async p => {
      const handles = await this._main().querySelectorAll(p, selector);
      handles.forEach((handle: any) => handle.dispose());
      return handles.length;
    });
  }

  /** @internal */
  _ariaSnapshot(options: t.AriaSnapshotOptions, selector?: string): Promise<string> {
    return this._run(async p => (await this._main().ariaSnapshot(p, { ...options, selector })).snapshot, options);
  }

  /** @internal */
  _ariaSnapshotJSON(options: t.AriaSnapshotOptions, selector?: string): Promise<t.AriaSnapshotJSON> {
    return this._run(async p => (await this._main().ariaSnapshotJSON(p, { mode: options.mode, depth: options.depth, boxes: options.boxes, selector })).snapshot, options);
  }

  /** @internal */
  _selectText(selector: string, options: t.SelectorOptions): Promise<void> {
    return this._run(async p => (await this._element(p, selector, options)).selectText(p, {}), options);
  }

  /** @internal */
  _scrollIntoView(selector: string, options: t.SelectorOptions): Promise<void> {
    return this._run(async p => (await this._element(p, selector, options)).scrollIntoViewIfNeeded(p), options);
  }

  /** @internal */
  _boundingBox(selector: string, options: t.SelectorOptions): Promise<{ x: number; y: number; width: number; height: number } | null> {
    return this._run(async p => (await this._element(p, selector, options)).boundingBox(p), options);
  }

  /** @internal */
  _elementScreenshot(selector: string, options: t.ScreenshotOptions & t.SelectorOptions): Promise<Uint8Array> {
    return this._run(async p => (await this._element(p, selector, options)).screenshot(p, options), options);
  }

  /** @internal */
  _evaluateOnSelector(selector: string, fn: string | Function, arg: unknown, options: t.EvaluateOptions & t.SelectorOptions): Promise<any> {
    const [source, isFunction] = expression(fn);
    return this._run(async p => {
      (await this._element(p, selector, options)).dispose();
      return this._main().evalOnSelector(p, this._target(selector, options), source, isFunction, arg, options.isolated);
    }, options);
  }

  /** @internal */
  _evaluateOnSelectorAll(selector: string, fn: string | Function, arg: unknown, options: t.EvaluateOptions = {}): Promise<any> {
    const [source, isFunction] = expression(fn);
    return this._run(p => this._main().evalOnSelectorAll(p, selector, source, isFunction, arg, undefined, options.isolated), options);
  }
}
