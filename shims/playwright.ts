// Everything tinywright takes from Playwright. The bundler resolves `playwright:server` here;
// the type checker sees src/playwright.d.ts instead, because the patched sources do not type-check.
export { CRBrowser } from '../playwright/packages/playwright-core/src/server/chromium/crBrowser';
export { BrowserContext } from '../playwright/packages/playwright-core/src/server/browserContext';
export { createRootSdkObject } from '../playwright/packages/playwright-core/src/server/instrumentation';
export { ProgressController } from '../playwright/packages/playwright-core/src/server/progress';
export {
  getByAltTextSelector,
  getByLabelSelector,
  getByPlaceholderSelector,
  getByRoleSelector,
  getByTestIdSelector,
  getByTextSelector,
  getByTitleSelector,
} from '../playwright/packages/isomorphic/locatorUtils';
export { escapeForTextSelector } from '../playwright/packages/isomorphic/stringUtils';
export { urlMatches } from '../playwright/packages/isomorphic/urlMatch';
