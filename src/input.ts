import { run } from './run';
import type { MouseButton, Position } from './types';

export class Keyboard {
  private _page: any;

  constructor(page: any) {
    this._page = page;
  }

  down(key: string): Promise<void> {
    return run(p => this._page.keyboard.apiDown(p, key));
  }

  up(key: string): Promise<void> {
    return run(p => this._page.keyboard.apiUp(p, key));
  }

  press(key: string, options: { delay?: number } = {}): Promise<void> {
    return run(p => this._page.keyboard.apiPress(p, key, options));
  }

  type(text: string, options: { delay?: number } = {}): Promise<void> {
    return run(p => this._page.keyboard.apiType(p, text, options));
  }

  insertText(text: string): Promise<void> {
    return run(p => this._page.keyboard.apiInsertText(p, text));
  }
}

export type MouseButtonOptions = { button?: MouseButton; clickCount?: number };

export class Mouse {
  private _page: any;

  constructor(page: any) {
    this._page = page;
  }

  move(x: number, y: number, options: { steps?: number } = {}): Promise<void> {
    return run(p => this._page.mouse.apiMove(p, x, y, options));
  }

  down(options: MouseButtonOptions = {}): Promise<void> {
    return run(p => this._page.mouse.apiDown(p, options));
  }

  up(options: MouseButtonOptions = {}): Promise<void> {
    return run(p => this._page.mouse.apiUp(p, options));
  }

  click(x: number, y: number, options: MouseButtonOptions & { delay?: number } = {}): Promise<void> {
    return run(p => this._page.mouse.apiClick(p, x, y, options));
  }

  dblclick(x: number, y: number, options: { button?: MouseButton; delay?: number } = {}): Promise<void> {
    return this.click(x, y, { ...options, clickCount: 2 });
  }

  wheel(deltaX: number, deltaY: number): Promise<void> {
    return run(p => this._page.mouse.apiWheel(p, deltaX, deltaY));
  }
}

export class Touchscreen {
  private _page: any;

  constructor(page: any) {
    this._page = page;
  }

  /** Needs a context created with `hasTouch: true`. */
  tap(x: number, y: number): Promise<void> {
    const point: Position = { x, y };
    return run(p => this._page.touchscreen.apiTap(p, point.x, point.y));
  }
}
