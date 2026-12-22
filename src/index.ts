import { CRBrowser } from '../playwright/packages/playwright-core/src/server/chromium/crBrowser';
import { createRootSdkObject } from '../playwright/packages/playwright-core/src/server/instrumentation';
import { ProgressController, type Progress } from '../playwright/packages/playwright-core/src/server/progress';
import {
  getByAltTextSelector,
  getByLabelSelector,
  getByPlaceholderSelector,
  getByRoleSelector,
  getByTestIdSelector,
  getByTextSelector,
  getByTitleSelector,
  type ByRoleOptions,
} from '../playwright/packages/isomorphic/locatorUtils';
import type { Page } from '../playwright/packages/playwright-core/src/server/page';
import type { BrowserContext } from '../playwright/packages/playwright-core/src/server/browserContext';

export class CFWebSocketTransport {
  private _ws: WebSocket;
  onmessage?: (message: any) => void;
  onclose?: (reason?: string) => void;

  static async connect(url: string): Promise<CFWebSocketTransport> {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', (e) => reject(new Error('WebSocket connection error')), { once: true });
    });
    return new CFWebSocketTransport(ws);
  }

  constructor(ws: WebSocket) {
    this._ws = ws;
    this._ws.addEventListener('message', (e) => {
      const data = JSON.parse(e.data as string);
      queueMicrotask(() => {
        try {
          this.onmessage?.(data);
        } catch (err) {
          console.error('Error in onmessage handler:', err);
        }
      });
    });
    this._ws.addEventListener('close', (e) => {
      this.onclose?.(e.reason);
    });
    this._ws.addEventListener('error', (e) => {
      this.onclose?.('WebSocket error');
    });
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

export type ActionOptions = { timeout?: number };
export type EvaluateOptions = ActionOptions & { isolated?: boolean };
export type AriaSnapshotOptions = ActionOptions & { mode?: 'ai' | 'default'; depth?: number; boxes?: boolean };

const DEFAULT_TIMEOUT = 30_000;

/** Runs a server-side Playwright operation with a deadline. */
function run<T>(task: (progress: Progress) => Promise<T>, { timeout = DEFAULT_TIMEOUT }: ActionOptions = {}): Promise<T> {
  return new ProgressController().run(task, timeout);
}

function initScriptSource(script: string | Function, arg?: unknown): string {
  return typeof script === 'function' ? `(${script})(${JSON.stringify(arg)})` : script;
}

/** `getBy*` methods, each producing a locator for the matching selector. */
function getByMethods<T>(locate: (selector: string) => T) {
  type TextOptions = { exact?: boolean };
  return {
    getByRole: (role: string, options?: ByRoleOptions) => locate(getByRoleSelector(role, options)),
    getByText: (text: string | RegExp, options?: TextOptions) => locate(getByTextSelector(text, options)),
    getByLabel: (text: string | RegExp, options?: TextOptions) => locate(getByLabelSelector(text, options)),
    getByPlaceholder: (text: string | RegExp, options?: TextOptions) => locate(getByPlaceholderSelector(text, options)),
    getByAltText: (text: string | RegExp, options?: TextOptions) => locate(getByAltTextSelector(text, options)),
    getByTitle: (text: string | RegExp, options?: TextOptions) => locate(getByTitleSelector(text, options)),
    getByTestId: (testId: string | RegExp) => locate(getByTestIdSelector('data-testid', testId)),
  };
}

function headersArray(headers: Record<string, string>) {
  return Object.entries(headers).map(([name, value]) => ({ name, value }));
}

export function wrapPage(serverPage: Page) {
  const frame = () => serverPage.mainFrame();

  const evaluateArgs = (expression: string | Function, options: EvaluateOptions) => [
    expression.toString(),
    { isFunction: typeof expression === 'function', world: options.isolated ? 'utility' as const : 'main' as const },
  ] as const;

  function locator(selector: string) {
    const chain = (child: string) => locator(`${selector} >> ${child}`);
    return {
      click: (options?: any) => page.click(selector, options),
      fill: (value: string, options?: any) => page.fill(selector, value, options),
      textContent: (options?: ActionOptions) => page.textContent(selector, options),
      innerText: (options?: ActionOptions) => page.innerText(selector, options),
      waitFor: (options?: any) => page.waitForSelector(selector, options),
      async count() {
        const handles = await run(p => frame().querySelectorAll(p, selector));
        handles.forEach(handle => handle.dispose());
        return handles.length;
      },
      ariaSnapshot: async (options: AriaSnapshotOptions = {}) => (await run(p => frame().ariaSnapshot(p, { ...options, selector }), options)).snapshot,
      locator: chain,
      ...getByMethods(chain),
    };
  }

  const page = {
    goto: (url: string, options: any = {}) => run(p => frame().goto(p, url, options), options),
    title: () => run(p => frame().title(p)),
    content: () => run(p => frame().content(p, {} as any)),
    evaluate(expression: string | Function, arg?: any, options: EvaluateOptions = {}): Promise<any> {
      const [source, world] = evaluateArgs(expression, options);
      return run(p => frame().evaluateExpression(p, source, world, arg), options);
    },
    evaluateHandle(expression: string | Function, arg?: any, options: EvaluateOptions = {}): Promise<any> {
      const [source, world] = evaluateArgs(expression, options);
      return run(p => frame().evaluateExpressionHandle(p, source, world, arg), options);
    },
    click: (selector: string, options: any = {}) => run(p => frame().click(p, { selector }, options), options),
    fill: (selector: string, value: string, options: any = {}) => run(p => frame().fill(p, { selector }, value, options), options),
    textContent: (selector: string, options: ActionOptions = {}) => run(p => frame().textContent(p, { selector }), options),
    innerText: (selector: string, options: ActionOptions = {}) => run(p => frame().innerText(p, { selector }), options),
    waitForSelector: (selector: string, options: any = {}) => run(p => frame().waitForSelector(p, { selector }, false, options), options),
    screenshot: (options: any = {}) => run(p => serverPage.screenshot(p, options), options),
    addInitScript: (script: string | Function, arg?: unknown) => run(p => serverPage.addInitScript(p, initScriptSource(script, arg))),
    setExtraHTTPHeaders: (headers: Record<string, string>) => run(p => serverPage.setExtraHTTPHeaders(p, headersArray(headers))),
    ariaSnapshot: async (options: AriaSnapshotOptions = {}) => (await run(p => frame().ariaSnapshot(p, options), options)).snapshot,
    locator,
    ...getByMethods(locator),
    close: () => run(p => serverPage.close(p)),
    raw: serverPage,
  };
  return page;
}

export function wrapContext(serverContext: BrowserContext) {
  return {
    newPage: async () => wrapPage(await run(p => serverContext.newPage(p))),
    pages: () => serverContext.pages().map(wrapPage),
    addInitScript: async (script: string | Function, arg?: unknown) => {
      await run(p => serverContext.addInitScript(p, initScriptSource(script, arg)));
    },
    setExtraHTTPHeaders: (headers: Record<string, string>) => run(p => serverContext.setExtraHTTPHeaders(p, headersArray(headers))),
    close: () => run(p => serverContext.close(p)),
    raw: serverContext,
  };
}

export async function connectOverCDP(endpointURL: string, options: any = {}) {
  const root = createRootSdkObject();
  root.attribution.playwright = {
    options: {
      isInternalPlaywright: true,
      sdkLanguage: 'javascript',
    }
  } as any;
  const transport = await CFWebSocketTransport.connect(endpointURL);
  const browser = await CRBrowser.connect(root, transport as any, {
    name: 'chromium',
    headful: false,
    persistent: false,
    protocolLogger: () => {},
    browserLogsCollector: { recentLogs: () => [] } as any,
    ...options,
  });
  const newContext = async (contextOptions: any = {}) => wrapContext(await run(p => browser.newContext(p, {
    acceptDownloads: 'internal-browser-default',
    ...contextOptions,
  })));
  return {
    newContext,
    newPage: async (contextOptions?: any) => (await newContext(contextOptions)).newPage(),

    contexts() {
      return browser.contexts().map(wrapContext);
    },
    version() {
      return browser.version();
    },
    userAgent() {
      return browser.userAgent();
    },
    async close() {
      await transport.closeAndWait();
    },
    get raw() {
      return browser;
    }
  };
}
