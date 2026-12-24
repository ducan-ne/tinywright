import { getByAltTextSelector, getByLabelSelector, getByPlaceholderSelector, getByRoleSelector, getByTestIdSelector, getByTextSelector, getByTitleSelector, escapeForTextSelector } from 'playwright:server';
import type { FrameBase } from './frame';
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
  private _owner: FrameBase;
  private _selector: string;

  constructor(owner: FrameBase, selector: string) {
    super();
    this._owner = owner;
    this._selector = selector;
  }

  protected _child(selector: string): Locator {
    return new Locator(this._owner, `${this._selector} >> internal:control=enter-frame >> ${selector}`);
  }

  protected _frame(selector: string): FrameLocator {
    return new FrameLocator(this._owner, `${this._selector} >> internal:control=enter-frame >> ${selector}`);
  }
}

export class Locator extends Queryable {
  private _owner: FrameBase;
  readonly selector: string;

  constructor(owner: FrameBase, selector: string) {
    super();
    this._owner = owner;
    this.selector = selector;
  }

  protected _child(selector: string): Locator {
    return new Locator(this._owner, `${this.selector} >> ${selector}`);
  }

  protected _frame(selector: string): FrameLocator {
    return new FrameLocator(this._owner, `${this.selector} >> ${selector}`);
  }

  /** The frame behind this `<iframe>` element. */
  contentFrame(): FrameLocator {
    return new FrameLocator(this._owner, this.selector);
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
    return new Locator(this._owner, parts.join(' >> '));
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
    return this._owner._count(this.selector);
  }

  async all(): Promise<Locator[]> {
    return Array.from({ length: await this.count() }, (_, index) => this.nth(index));
  }

  click(options?: t.ClickOptions) { return this._owner.click(this.selector, this._strict(options)); }
  dblclick(options?: t.ClickOptions) { return this._owner.dblclick(this.selector, this._strict(options)); }
  tap(options?: t.PointerOptions) { return this._owner.tap(this.selector, this._strict(options)); }
  hover(options?: t.PointerOptions) { return this._owner.hover(this.selector, this._strict(options)); }
  check(options?: t.CheckOptions) { return this._owner.check(this.selector, this._strict(options)); }
  uncheck(options?: t.CheckOptions) { return this._owner.uncheck(this.selector, this._strict(options)); }
  setChecked(checked: boolean, options?: t.CheckOptions) { return this._owner.setChecked(this.selector, checked, this._strict(options)); }
  fill(value: string, options?: t.FillOptions) { return this._owner.fill(this.selector, value, this._strict(options)); }
  clear(options?: t.FillOptions) { return this.fill('', options); }
  press(key: string, options?: t.KeyOptions) { return this._owner.press(this.selector, key, this._strict(options)); }
  pressSequentially(text: string, options?: t.KeyOptions) { return this._owner.type(this.selector, text, this._strict(options)); }
  selectOption(values: t.SelectValue | t.SelectValue[], options?: t.FillOptions) { return this._owner.selectOption(this.selector, values, this._strict(options)); }
  setInputFiles(files: t.InputFile | t.InputFile[], options?: t.ActionOptions) { return this._owner.setInputFiles(this.selector, files, this._strict(options)); }
  dragTo(target: Locator, options?: t.DragOptions) { return this._owner.dragAndDrop(this.selector, target.selector, { ...options, strict: true }); }
  focus(options?: t.ActionOptions) { return this._owner.focus(this.selector, this._strict(options)); }
  blur(options?: t.ActionOptions) { return this._owner.blur(this.selector, this._strict(options)); }
  dispatchEvent(type: string, eventInit?: object, options?: t.ActionOptions) { return this._owner.dispatchEvent(this.selector, type, eventInit, this._strict(options)); }
  selectText(options?: t.ActionOptions) { return this._owner._selectText(this.selector, this._strict(options)); }
  scrollIntoViewIfNeeded(options?: t.ActionOptions) { return this._owner._scrollIntoView(this.selector, this._strict(options)); }
  boundingBox(options?: t.ActionOptions) { return this._owner._boundingBox(this.selector, this._strict(options)); }
  screenshot(options?: t.ScreenshotOptions) { return this._owner._elementScreenshot(this.selector, this._strict(options)); }
  textContent(options?: t.ActionOptions) { return this._owner.textContent(this.selector, this._strict(options)); }
  innerText(options?: t.ActionOptions) { return this._owner.innerText(this.selector, this._strict(options)); }
  innerHTML(options?: t.ActionOptions) { return this._owner.innerHTML(this.selector, this._strict(options)); }
  getAttribute(name: string, options?: t.ActionOptions) { return this._owner.getAttribute(this.selector, name, this._strict(options)); }
  inputValue(options?: t.ActionOptions) { return this._owner.inputValue(this.selector, this._strict(options)); }
  isVisible() { return this._owner.isVisible(this.selector, { strict: true }); }
  isHidden() { return this._owner.isHidden(this.selector, { strict: true }); }
  isEnabled(options?: t.ActionOptions) { return this._owner.isEnabled(this.selector, this._strict(options)); }
  isDisabled(options?: t.ActionOptions) { return this._owner.isDisabled(this.selector, this._strict(options)); }
  isEditable(options?: t.ActionOptions) { return this._owner.isEditable(this.selector, this._strict(options)); }
  isChecked(options?: t.ActionOptions) { return this._owner.isChecked(this.selector, this._strict(options)); }
  waitFor(options?: t.WaitForSelectorOptions) { return this._owner.waitForSelector(this.selector, this._strict(options)); }

  evaluate<R = any, A = any>(fn: string | ((element: any, arg: A) => R), arg?: A, options?: t.EvaluateOptions): Promise<Awaited<R>> {
    return this._owner._evaluateOnSelector(this.selector, fn, arg, this._strict(options));
  }

  evaluateAll<R = any, A = any>(fn: string | ((elements: any[], arg: A) => R), arg?: A, options?: t.EvaluateOptions): Promise<Awaited<R>> {
    return this._owner._evaluateOnSelectorAll(this.selector, fn, arg, options);
  }

  allTextContents(): Promise<string[]> {
    return this.evaluateAll(elements => elements.map(element => element.textContent || ''));
  }

  allInnerTexts(): Promise<string[]> {
    return this.evaluateAll(elements => elements.map(element => element.innerText));
  }

  ariaSnapshot(options: t.AriaSnapshotOptions = {}): Promise<string> {
    return this._owner._ariaSnapshot(options, this.selector);
  }

  ariaSnapshotJSON(options: t.AriaSnapshotOptions = {}): Promise<t.AriaSnapshotJSON> {
    return this._owner._ariaSnapshotJSON(options, this.selector);
  }

  private _strict<T extends object>(options?: T): T & { strict: true } {
    return { ...options, strict: true } as T & { strict: true };
  }
}
