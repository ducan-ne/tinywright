# 🎭 Playlite

A tiny Playwright Chromium-over-CDP driver for Cloudflare Workers.

Playlite bundles Playwright's server-side Chromium driver (`CRBrowser`), drops everything a remote CDP client does not need, and applies driver patches from [Patchright](https://github.com/Kaliiiiiiiiii-Vinyzu/patchright) that reduce automation fingerprints.

- **Small:** about 202 KiB gzipped (816 KiB raw).
- **Direct:** connects to a remote Chromium over WebSocket, with no Playwright server process.
- **Quieter:** never sends `Runtime.enable`, a CDP command that bot detectors look for.
- **Closed shadow roots:** selectors can pierce them.

Removing automation signals does not guarantee that a site will not detect you.

## Detection checks

Checked by hand around October 2026, on a build earlier than v0.2.0. These are not covered by the smoke test, and detectors change over time.

| Site | Result |
| :--- | :--- |
| Sannysoft (`bot.sannysoft.com`) | ✅ Passed |
| Cloudflare (`cloudflare.com`) | ✅ Passed |
| Kasada (`kasada.io`) | ✅ Passed |
| Akamai Bot Manager (`akamai.com`) | ✅ Passed |
| Shape / F5 (`f5.com`) | ✅ Passed |
| DataDome (`datadome.co`) | ✅ Passed |
| Fingerprint.com | ✅ Passed |
| CreepJS | ✅ Passed |
| Incolumitas (`bot.incolumitas.com`) | ✅ Passed |
| IPHey (`iphey.com`) | ✅ Passed |
| BrowserScan (`browserscan.net/bot-detection`) | ✅ Passed |
| Pixelscan (`pixelscan.net`) | ✅ Passed |

## Install

```bash
bun add @solim/playlite
```

Enable `nodejs_compat` in your Worker:

```toml
compatibility_flags = ["nodejs_compat"]
```

## Usage

```js
import { connectOverCDP } from '@solim/playlite';

export default {
  async fetch(request, env) {
    const browser = await connectOverCDP(env.CDP_ENDPOINT); // ws://.../devtools/browser/<id>
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto('https://example.com');
    const heading = await page.locator('h1').innerText();
    // Runs in an isolated world that page scripts cannot observe.
    const webdriver = await page.evaluate(() => navigator.webdriver, undefined, { isolated: true });

    await context.close();
    await browser.close();
    return Response.json({ heading, webdriver });
  },
};
```

## API

This is a subset of the Playwright API, not a drop-in replacement. Operations time out after 30 seconds unless you pass `{ timeout }`.

| Object | Methods |
| :--- | :--- |
| Browser | `newContext(options)`, `newPage(options)`, `contexts()`, `version()`, `userAgent()`, `close()` |
| Context | `newPage()`, `pages()`, `addInitScript(script, arg)`, `setExtraHTTPHeaders(headers)`, `close()` |
| Page | `goto`, `title`, `content`, `evaluate`, `evaluateHandle`, `click`, `fill`, `textContent`, `innerText`, `waitForSelector`, `ariaSnapshot`, `getBy*`, `screenshot`, `addInitScript`, `setExtraHTTPHeaders`, `locator`, `close` |
| Locator | `click`, `fill`, `textContent`, `innerText`, `waitFor`, `count`, `ariaSnapshot`, `locator`, `getBy*` |

`getBy*` is `getByRole`, `getByText`, `getByLabel`, `getByPlaceholder`, `getByAltText`, `getByTitle` and `getByTestId` (`data-testid`). `page.ariaSnapshot({ mode: 'ai' })` adds `[ref=e1]` markers that you can target with `page.locator('aria-ref=e1')`. Refs belong to the latest snapshot.

`page.raw` and `context.raw` expose the underlying Playwright server objects.

## Build from source

Requires [Bun](https://bun.sh), Node.js 20+ and git. The smoke test also needs Chrome (set `CHROME_PATH` outside macOS).

```bash
bun install
bun run setup   # fetches the pinned Playwright revision and applies the patch
bun run build   # writes dist/playlite.js
bun run test    # headless Chrome + wrangler dev
```

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
