import { getByAltTextSelector, getByLabelSelector, getByPlaceholderSelector, getByRoleSelector, getByTestIdSelector, getByTextSelector, getByTitleSelector, escapeForTextSelector } from 'playwright:server';
import type { Page } from './page';
import type * as t from './types';

/** `locator`, `frameLocator` and `getBy*`, scoped to whatever `_child` resolves against. */
export abstract class Queryable {
  protected abstract _child(selector: string): Locator;
  protected abstract _frame(selector: string): FrameLocator;

  locator(selector: string, options: LocatorFilter = {}): Locator {
    return this._child(selector).filter(options);
  }

  frameLocator(selector: string): FrameLocator {
    return this._frame(selector);
  }

  getByRole(role: string, options?: t.RoleOptions): Locator {
    return this._child(getByRoleSelector(role, options));
  }

  getByText(text: string | RegExp, options?: t.TextOptions): Locator {
    return this._child(getByTextSelector(text, options));
  }

  getByLabel(text: string | RegExp, options?: t.TextOptions): Locator {
    return this._child(getByLabelSelector(text, options));
  }

  getByPlaceholder(text: string | RegExp, options?: t.TextOptions): Locator {
    return this._child(getByPlaceholderSelector(text, options));
  }

  getByAltText(text: string | RegExp, options?: t.TextOptions): Locator {
    return this._child(getByAltTextSelector(text, options));
  }

  getByTitle(text: string | RegExp, options?: t.TextOptions): Locator {
    return this._child(getByTitleSelector(text, options));
  }

  getByTestId(testId: string | RegExp): Locator {
    return this._child(getByTestIdSelector('data-testid', testId));
  }
}

export type LocatorFilter = {
  hasText?: string | RegExp;
  hasNotText?: string | RegExp;
  has?: Locator;
  hasNot?: Locator;
  visible?: boolean;
};

export class FrameLocator extends Queryable {
  private _page: Page;
  private _selector: string;

  constructor(page: Page, selector: string) {
    super();
    this._page = page;
    this._selector = selector;
  }

  protected _child(selector: string): Locator {
    return new Locator(this._page, `${this._selector} >> internal:control=enter-frame >> ${selector}`);
  }

  protected _frame(selector: string): FrameLocator {
    return new FrameLocator(this._page, `${this._selector} >> internal:control=enter-frame >> ${selector}`);
  }
}

export class Locator extends Queryable {
  private _page: Page;
  readonly selector: string;

  constructor(page: Page, selector: string) {
    super();
    this._page = page;
    this.selector = selector;
  }

  protected _child(selector: string): Locator {
    return new Locator(this._page, `${this.selector} >> ${selector}`);
  }

  protected _frame(selector: string): FrameLocator {
    return new FrameLocator(this._page, `${this.selector} >> ${selector}`);
  }

  /** The frame behind this `<iframe>` element. */
  contentFrame(): FrameLocator {
    return new FrameLocator(this._page, this.selector);
  }

  filter(options: LocatorFilter): Locator {
    const parts = [this.selector];
    if (options.hasText !== undefined)
      parts.push(`internal:has-text=${escapeForTextSelector(options.hasText, false)}`);
    if (options.hasNotText !== undefined)
      parts.push(`internal:has-not-text=${escapeForTextSelector(options.hasNotText, false)}`);
    if (options.has)
      parts.push(`internal:has=${JSON.stringify(options.has.selector)}`);
    if (options.hasNot)
      parts.push(`internal:has-not=${JSON.stringify(options.hasNot.selector)}`);
    if (options.visible !== undefined)
      parts.push(`visible=${options.visible}`);
    return new Locator(this._page, parts.join(' >> '));
  }

  nth(index: number): Locator {
    return this._child(`nth=${index}`);
  }

  first(): Locator {
    return this.nth(0);
  }

  last(): Locator {
    return this.nth(-1);
  }

  and(other: Locator): Locator {
    return this._child(`internal:and=${JSON.stringify(other.selector)}`);
  }

  or(other: Locator): Locator {
    return this._child(`internal:or=${JSON.stringify(other.selector)}`);
  }

  count(): Promise<number> {
    return this._page._count(this.selector);
  }

  async all(): Promise<Locator[]> {
    return Array.from({ length: await this.count() }, (_, index) => this.nth(index));
  }

  click(options?: t.ClickOptions) { return this._page.click(this.selector, this._strict(options)); }
  dblclick(options?: t.ClickOptions) { return this._page.dblclick(this.selector, this._strict(options)); }
  tap(options?: t.PointerOptions) { return this._page.tap(this.selector, this._strict(options)); }
  hover(options?: t.PointerOptions) { return this._page.hover(this.selector, this._strict(options)); }
  check(options?: t.CheckOptions) { return this._page.check(this.selector, this._strict(options)); }
  uncheck(options?: t.CheckOptions) { return this._page.uncheck(this.selector, this._strict(options)); }
  setChecked(checked: boolean, options?: t.CheckOptions) { return this._page.setChecked(this.selector, checked, this._strict(options)); }
  fill(value: string, options?: t.FillOptions) { return this._page.fill(this.selector, value, this._strict(options)); }
  clear(options?: t.FillOptions) { return this.fill('', options); }
  press(key: string, options?: t.KeyOptions) { return this._page.press(this.selector, key, this._strict(options)); }
  pressSequentially(text: string, options?: t.KeyOptions) { return this._page.type(this.selector, text, this._strict(options)); }
  selectOption(values: t.SelectValue | t.SelectValue[], options?: t.FillOptions) { return this._page.selectOption(this.selector, values, this._strict(options)); }
  setInputFiles(files: t.InputFile | t.InputFile[], options?: t.ActionOptions) { return this._page.setInputFiles(this.selector, files, this._strict(options)); }
  dragTo(target: Locator, options?: t.DragOptions) { return this._page.dragAndDrop(this.selector, target.selector, { ...options, strict: true }); }
  focus(options?: t.ActionOptions) { return this._page.focus(this.selector, this._strict(options)); }
  blur(options?: t.ActionOptions) { return this._page.blur(this.selector, this._strict(options)); }
  dispatchEvent(type: string, eventInit?: object, options?: t.ActionOptions) { return this._page.dispatchEvent(this.selector, type, eventInit, this._strict(options)); }
  selectText(options?: t.ActionOptions) { return this._page._selectText(this.selector, this._strict(options)); }
  scrollIntoViewIfNeeded(options?: t.ActionOptions) { return this._page._scrollIntoView(this.selector, this._strict(options)); }
  boundingBox(options?: t.ActionOptions) { return this._page._boundingBox(this.selector, this._strict(options)); }
  screenshot(options?: t.ScreenshotOptions) { return this._page._elementScreenshot(this.selector, this._strict(options)); }
  textContent(options?: t.ActionOptions) { return this._page.textContent(this.selector, this._strict(options)); }
  innerText(options?: t.ActionOptions) { return this._page.innerText(this.selector, this._strict(options)); }
  innerHTML(options?: t.ActionOptions) { return this._page.innerHTML(this.selector, this._strict(options)); }
  getAttribute(name: string, options?: t.ActionOptions) { return this._page.getAttribute(this.selector, name, this._strict(options)); }
  inputValue(options?: t.ActionOptions) { return this._page.inputValue(this.selector, this._strict(options)); }
  isVisible() { return this._page.isVisible(this.selector, { strict: true }); }
  isHidden() { return this._page.isHidden(this.selector, { strict: true }); }
  isEnabled(options?: t.ActionOptions) { return this._page.isEnabled(this.selector, this._strict(options)); }
  isDisabled(options?: t.ActionOptions) { return this._page.isDisabled(this.selector, this._strict(options)); }
  isEditable(options?: t.ActionOptions) { return this._page.isEditable(this.selector, this._strict(options)); }
  isChecked(options?: t.ActionOptions) { return this._page.isChecked(this.selector, this._strict(options)); }
  waitFor(options?: t.WaitForSelectorOptions) { return this._page.waitForSelector(this.selector, this._strict(options)); }

  evaluate<R = any, A = any>(fn: string | ((element: any, arg: A) => R), arg?: A, options?: t.EvaluateOptions): Promise<Awaited<R>> {
    return this._page._evaluateOnSelector(this.selector, fn, arg, this._strict(options));
  }

  evaluateAll<R = any, A = any>(fn: string | ((elements: any[], arg: A) => R), arg?: A, options?: t.EvaluateOptions): Promise<Awaited<R>> {
    return this._page._evaluateOnSelectorAll(this.selector, fn, arg, options);
  }

  allTextContents(): Promise<string[]> {
    return this.evaluateAll(elements => elements.map(element => element.textContent || ''));
  }

  allInnerTexts(): Promise<string[]> {
    return this.evaluateAll(elements => elements.map(element => element.innerText));
  }

  ariaSnapshot(options: t.AriaSnapshotOptions = {}): Promise<string> {
    return this._page._ariaSnapshot(options, this.selector);
  }

  ariaSnapshotJSON(options: t.AriaSnapshotOptions = {}): Promise<t.AriaSnapshotJSON> {
    return this._page._ariaSnapshotJSON(options, this.selector);
  }

  private _strict<T extends object>(options?: T): T & { strict: true } {
    return { ...options, strict: true } as T & { strict: true };
  }
}
