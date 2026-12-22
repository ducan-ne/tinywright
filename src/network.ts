import { urlMatches } from 'playwright:server';
import { run } from './run';
import type { URLMatch } from './types';

export function matchesURL(url: string, match: URLMatch): boolean {
  return urlMatches(undefined, url, match);
}

export function headersArray(headers: Record<string, string>): { name: string; value: string }[] {
  return Object.entries(headers).map(([name, value]) => ({ name, value }));
}

function headersObject(headers: { name: string; value: string }[]): Record<string, string> {
  return Object.fromEntries(headers.map(({ name, value }) => [name.toLowerCase(), value]));
}

export class Request {
  private _request: any;

  constructor(request: any) {
    this._request = request;
  }

  url(): string {
    return this._request.url();
  }

  method(): string {
    return this._request.method();
  }

  headers(): Record<string, string> {
    return headersObject(this._request.headers());
  }

  postData(): string | null {
    return this._request.postDataBuffer()?.toString('utf8') ?? null;
  }

  resourceType(): string {
    return this._request.resourceType();
  }

  isNavigationRequest(): boolean {
    return this._request.isNavigationRequest();
  }

  failure(): { errorText: string } | null {
    return this._request.failure();
  }

  async response(): Promise<Response | null> {
    const response = await run(p => this._request.response(p));
    return response ? new Response(response) : null;
  }
}

export class Response {
  private _response: any;

  constructor(response: any) {
    this._response = response;
  }

  url(): string {
    return this._response.url();
  }

  status(): number {
    return this._response.status();
  }

  statusText(): string {
    return this._response.statusText();
  }

  ok(): boolean {
    const status = this.status();
    return status === 0 || (status >= 200 && status < 300);
  }

  headers(): Record<string, string> {
    return headersObject(this._response.headers());
  }

  request(): Request {
    return new Request(this._response.request());
  }

  body(): Promise<Uint8Array> {
    return run(p => this._response.body(p));
  }

  async text(): Promise<string> {
    return new TextDecoder().decode(await this.body());
  }

  async json(): Promise<any> {
    return JSON.parse(await this.text());
  }
}

export type FulfillOptions = {
  status?: number;
  headers?: Record<string, string>;
  contentType?: string;
  body?: string | Uint8Array;
  json?: unknown;
};
export type ContinueOptions = { url?: string; method?: string; headers?: Record<string, string>; postData?: string | Uint8Array };
export type RouteHandler = (route: Route, request: Request) => unknown;

export class Route {
  private _route: any;

  constructor(route: any) {
    this._route = route;
  }

  request(): Request {
    return new Request(this._route.request());
  }

  async fulfill(options: FulfillOptions = {}): Promise<void> {
    const isJson = options.json !== undefined;
    const body = isJson ? JSON.stringify(options.json) : options.body;
    const contentType = options.contentType ?? (isJson ? 'application/json' : undefined);
    const headers = { ...options.headers, ...(contentType ? { 'content-type': contentType } : {}) };
    const binary = body !== undefined && typeof body !== 'string';
    await this._route.fulfill({
      status: options.status,
      headers: headersArray(headers),
      body: binary ? Buffer.from(body).toString('base64') : body,
      isBase64: binary,
    });
  }

  continue(options: ContinueOptions = {}): Promise<void> {
    return this._route.continue(this._overrides(options));
  }

  /** Passes the request on to the next matching route. */
  fallback(options: ContinueOptions = {}): Promise<void> {
    return this._route.continue({ ...this._overrides(options), isFallback: true });
  }

  abort(errorCode?: string): Promise<void> {
    return this._route.abort(errorCode);
  }

  private _overrides({ url, method, headers, postData }: ContinueOptions) {
    return {
      url,
      method,
      headers: headers && headersArray(headers),
      postData: postData === undefined ? undefined : Buffer.from(postData as any),
    };
  }
}

/** Adapts a user handler to a server-side request interceptor. */
export function interceptor(match: URLMatch, handler: RouteHandler): any {
  return async (route: any, request: any) => {
    try {
      if (!matchesURL(request.url(), match))
        return await route.continue({ isFallback: true });
      const wrapped = new Route(route);
      await handler(wrapped, wrapped.request());
    } catch (error) {
      console.error('Error in route handler:', error);
    }
  };
}
