// Checks out the pinned Playwright revision, applies the patch and generates injected scripts.
import { $ } from 'bun';
import { existsSync } from 'node:fs';

const REVISION = '07c7069cdbb1f5c7331d3f4d2abd864dcfde745a';

if (existsSync('playwright')) {
  console.log('playwright/ already exists; delete it to set up again.');
  process.exit(0);
}

await $`git init -q playwright`;
await $`git -C playwright fetch -q --depth 1 https://github.com/microsoft/playwright.git ${REVISION}`;
await $`git -C playwright checkout -q FETCH_HEAD`;
await $`git -C playwright apply ../patches/playwright.patch`;
await $`npm ci --ignore-scripts`.cwd('playwright');
await $`node utils/generate_injected.js`.cwd('playwright');
