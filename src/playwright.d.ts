/** The boundary to Playwright's server code, implemented by shims/playwright.ts. */
declare module 'playwright:server' {
  export const CRBrowser: any;
  export type CRBrowser = any;
  export const BrowserContext: any;
  export type BrowserContext = any;
  export const createRootSdkObject: () => any;
  export interface Progress {
    race<T>(promise: Promise<T>): Promise<T>;
  }
  export class ProgressController {
    run<T>(task: (progress: Progress) => Promise<T>, timeout?: number): Promise<T>;
  }
  export const getByAltTextSelector: (text: string | RegExp, options?: object) => string;
  export const getByLabelSelector: (text: string | RegExp, options?: object) => string;
  export const getByPlaceholderSelector: (text: string | RegExp, options?: object) => string;
  export const getByRoleSelector: (role: string, options?: object) => string;
  export const getByTestIdSelector: (attribute: string, testId: string | RegExp) => string;
  export const getByTextSelector: (text: string | RegExp, options?: object) => string;
  export const getByTitleSelector: (text: string | RegExp, options?: object) => string;
  export const escapeForTextSelector: (text: string | RegExp, exact: boolean) => string;
  export const urlMatches: (baseURL: string | undefined, url: string, match: unknown) => boolean;
}
