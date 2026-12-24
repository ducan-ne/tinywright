import { FrameLocator, Locator, Queryable } from './locator';
import { matchesURL, Response } from './network';
import type { Page } from './page';
import type * as t from './types';
import type { Progress } from './run';

function expression(fn: string | Function) {
  return [String(fn), typeof fn === 'function'] as const;
}

export function wrapResponse(response: unknown): Response | null {
  return response ? new Response(response) : null;
}

/** What a page does in its main frame and a frame does in its own document. */
export abstract class FrameBase extends Queryable {
  /** The Playwright server frame. */
  protected abstract _server(): any;
  /** @internal */
  abstract _run<T>(task: (progress: Progress) => Promise<T>, options?: t.ActionOptions): Promise<T>;

  protected _child(selector: string): Locator {
    return new Locator(this, selector);
  }

  protected _frame(selector: string): FrameLocator {
    return new FrameLocator(this, selector);
  }

  private _target(selector: string, options: t.SelectorOptions) {
    return { selector, strict: options.strict };
  }

  private async _element(progress: Progress, selector: string, options: t.SelectorOptions) {
    return (await this._server().waitForSelector(progress, this._target(selector, options), false, { state: 'attached' }))!;
  }

  // Navigation

  url(): string {
    return this._server().url();
  }

  title(): Promise<string> {
    return this._run(p => this._server().title(p));
  }

  content(): Promise<string> {
    return this._run(p => this._server().content(p, {} as any));
  }

  setContent(html: string, options: t.NavigationOptions = {}): Promise<void> {
    return this._run(p => this._server().setContent(p, html, { waitUntil: options.waitUntil ?? 'load' }), options);
  }

  async goto(url: string, options: t.NavigationOptions & { referer?: string } = {}): Promise<Response | null> {
    return wrapResponse(await this._run(p => this._server().goto(p, url, options), options));
  }

  /** Waits for the next navigation, or the next one to a matching `url`. Start it before the action that navigates. */
  async waitForNavigation(options: t.NavigationOptions & { url?: t.URLMatch } = {}): Promise<Response | null> {
    return wrapResponse(await this._run(async p => {
      while (true) {
        const response = await this._server().waitForNavigation(p, false, options);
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
    return this._run(p => this._server().waitForLoadState(p, state), options);
  }

  waitForTimeout(timeout: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, timeout));
  }

  // Scripts

  evaluate<R = any, A = any>(fn: t.PageFunction<A, R>, arg?: A, options: t.EvaluateOptions = {}): Promise<Awaited<R>> {
    const [source, isFunction] = expression(fn);
    return this._run(p => this._server().evaluateExpression(p, source, { isFunction, world: options.isolated ? 'utility' : 'main' }, arg), options);
  }

  evaluateHandle(fn: t.PageFunction<any, unknown>, arg?: unknown, options: t.EvaluateOptions = {}): Promise<any> {
    const [source, isFunction] = expression(fn);
    return this._run(p => this._server().evaluateExpressionHandle(p, source, { isFunction, world: options.isolated ? 'utility' : 'main' }, arg), options);
  }

  /** Resolves with the first truthy value the function returns. */
  waitForFunction<R = any, A = any>(fn: t.PageFunction<A, R>, arg?: A, options: t.EvaluateOptions & { polling?: number } = {}): Promise<Awaited<R>> {
    const [source, isFunction] = expression(fn);
    return this._run<any>(async p => {
      const handle = await this._server().waitForFunctionExpression(p, source, isFunction, arg, { pollingInterval: options.polling }, options.isolated ? 'utility' : 'main');
      try {
        return await handle.jsonValue(p);
      } finally {
        handle.dispose();
      }
    }, options);
  }

  addScriptTag(options: { url?: string; content?: string; type?: string }): Promise<void> {
    return this._run(async p => {
      (await this._server().addScriptTag(p, options)).dispose();
    });
  }

  addStyleTag(options: { url?: string; content?: string }): Promise<void> {
    return this._run(async p => {
      (await this._server().addStyleTag(p, options)).dispose();
    });
  }

  // Actions

  click(selector: string, options: t.ClickOptions = {}): Promise<void> {
    return this._run(p => this._server().click(p, this._target(selector, options), options as any), options);
  }

  dblclick(selector: string, options: t.ClickOptions = {}): Promise<void> {
    return this._run(p => this._server().dblclick(p, this._target(selector, options), options as any), options);
  }

  tap(selector: string, options: t.PointerOptions = {}): Promise<void> {
    return this._run(p => this._server().tap(p, this._target(selector, options), options), options);
  }

  hover(selector: string, options: t.PointerOptions = {}): Promise<void> {
    return this._run(p => this._server().hover(p, this._target(selector, options), options), options);
  }

  check(selector: string, options: t.CheckOptions = {}): Promise<void> {
    return this._run(p => this._server().check(p, this._target(selector, options), options), options);
  }

  uncheck(selector: string, options: t.CheckOptions = {}): Promise<void> {
    return this._run(p => this._server().uncheck(p, this._target(selector, options), options), options);
  }

  setChecked(selector: string, checked: boolean, options: t.CheckOptions = {}): Promise<void> {
    return checked ? this.check(selector, options) : this.uncheck(selector, options);
  }

  fill(selector: string, value: string, options: t.FillOptions = {}): Promise<void> {
    return this._run(p => this._server().fill(p, this._target(selector, options), value, options), options);
  }

  press(selector: string, key: string, options: t.KeyOptions = {}): Promise<void> {
    return this._run(p => this._server().press(p, this._target(selector, options), key, options), options);
  }

  /** Types key by key. Prefer `fill` unless the page reacts to individual keys. */
  type(selector: string, text: string, options: t.KeyOptions = {}): Promise<void> {
    return this._run(p => this._server().type(p, this._target(selector, options), text, options), options);
  }

  selectOption(selector: string, values: t.SelectValue | t.SelectValue[], options: t.FillOptions = {}): Promise<string[]> {
    const list = [values].flat().map(value => typeof value === 'string' ? { valueOrLabel: value } : value);
    return this._run(p => this._server().selectOption(p, this._target(selector, options), [], list, options), options);
  }

  setInputFiles(selector: string, files: t.InputFile | t.InputFile[], options: t.SelectorOptions = {}): Promise<void> {
    const payloads = [files].flat().map(file => ({ ...file, buffer: Buffer.from(file.buffer as any) }));
    return this._run(async p => {
      await this._server().setInputFiles(p, this._target(selector, options), { selector, payloads } as any);
    }, options);
  }

  dragAndDrop(source: string, target: string, options: t.DragOptions & t.SelectorOptions = {}): Promise<void> {
    return this._run(p => this._server().dragAndDrop(p, this._target(source, options), this._target(target, options), options), options);
  }

  focus(selector: string, options: t.SelectorOptions = {}): Promise<void> {
    return this._run(async p => {
      await this._server().focus(p, this._target(selector, options));
    }, options);
  }

  blur(selector: string, options: t.SelectorOptions = {}): Promise<void> {
    return this._run(async p => {
      await this._server().blur(p, this._target(selector, options));
    }, options);
  }

  dispatchEvent(selector: string, type: string, eventInit?: object, options: t.SelectorOptions = {}): Promise<void> {
    return this._run(p => this._server().dispatchEvent(p, this._target(selector, options), type, eventInit), options);
  }

  // Queries

  textContent(selector: string, options: t.SelectorOptions = {}): Promise<string | null> {
    return this._run(p => this._server().textContent(p, this._target(selector, options)), options);
  }

  innerText(selector: string, options: t.SelectorOptions = {}): Promise<string> {
    return this._run(p => this._server().innerText(p, this._target(selector, options)), options);
  }

  innerHTML(selector: string, options: t.SelectorOptions = {}): Promise<string> {
    return this._run(p => this._server().innerHTML(p, this._target(selector, options)), options);
  }

  getAttribute(selector: string, name: string, options: t.SelectorOptions = {}): Promise<string | null> {
    return this._run(p => this._server().getAttribute(p, this._target(selector, options), name), options);
  }

  inputValue(selector: string, options: t.SelectorOptions = {}): Promise<string> {
    return this._run(p => this._server().inputValue(p, this._target(selector, options)), options);
  }

  isVisible(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._server().isVisible(p, this._target(selector, options)), options);
  }

  isHidden(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._server().isHidden(p, this._target(selector, options)), options);
  }

  isEnabled(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._server().isEnabled(p, this._target(selector, options)), options);
  }

  isDisabled(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._server().isDisabled(p, this._target(selector, options)), options);
  }

  isEditable(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._server().isEditable(p, this._target(selector, options)), options);
  }

  isChecked(selector: string, options: t.SelectorOptions = {}): Promise<boolean> {
    return this._run(p => this._server().isChecked(p, this._target(selector, options)), options);
  }

  waitForSelector(selector: string, options: t.WaitForSelectorOptions = {}): Promise<void> {
    return this._run(async p => {
      (await this._server().waitForSelector(p, this._target(selector, options), false, { state: options.state }))?.dispose();
    }, options);
  }

  // Used by Locator

  /** @internal */
  _count(selector: string): Promise<number> {
    return this._run(async p => {
      const handles = await this._server().querySelectorAll(p, selector);
      handles.forEach((handle: any) => handle.dispose());
      return handles.length;
    });
  }

  /** @internal */
  _ariaSnapshot(options: t.AriaSnapshotOptions, selector?: string): Promise<string> {
    return this._run(async p => (await this._server().ariaSnapshot(p, { ...options, selector })).snapshot, options);
  }

  /** @internal */
  _ariaSnapshotJSON(options: t.AriaSnapshotOptions, selector?: string): Promise<t.AriaSnapshotJSON> {
    return this._run(async p => (await this._server().ariaSnapshotJSON(p, { mode: options.mode, depth: options.depth, boxes: options.boxes, selector })).snapshot, options);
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
      return this._server().evalOnSelector(p, this._target(selector, options), source, isFunction, arg, options.isolated);
    }, options);
  }

  /** @internal */
  _evaluateOnSelectorAll(selector: string, fn: string | Function, arg: unknown, options: t.EvaluateOptions = {}): Promise<any> {
    const [source, isFunction] = expression(fn);
    return this._run(p => this._server().evalOnSelectorAll(p, selector, source, isFunction, arg, undefined, options.isolated), options);
  }
}

export class Frame extends FrameBase {
  private _owner: Page;
  private _serverFrame: any;

  constructor(page: Page, frame: any) {
    super();
    this._owner = page;
    this._serverFrame = frame;
  }

  /** The underlying Playwright server object. */
  get raw(): any {
    return this._serverFrame;
  }

  protected _server(): any {
    return this._serverFrame;
  }

  /** @internal */
  _run<T>(task: (progress: Progress) => Promise<T>, options?: t.ActionOptions): Promise<T> {
    return this._owner._run(task, options);
  }

  page(): Page {
    return this._owner;
  }

  name(): string {
    return this._serverFrame.name();
  }

  parentFrame(): Frame | null {
    const parent = this._serverFrame.parentFrame();
    return parent && this._owner._wrapFrame(parent);
  }

  childFrames(): Frame[] {
    return this._serverFrame.childFrames().map((frame: any) => this._owner._wrapFrame(frame));
  }

  isDetached(): boolean {
    return this._serverFrame._detachedScope.isClosed();
  }
}
