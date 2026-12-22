// Checks out the playwright submodule, applies the patch and generates injected scripts.
import { $ } from 'bun';

await $`git submodule update --init --depth 1 playwright`;
const applied = await $`git -C playwright apply --reverse --check ../patches/playwright.patch`.nothrow().quiet();
if (applied.exitCode !== 0)
  await $`git -C playwright apply ../patches/playwright.patch`;
await $`npm ci --ignore-scripts`.cwd('playwright');
await $`node utils/generate_injected.js`.cwd('playwright');
