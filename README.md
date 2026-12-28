# 🎭 Tinywright

A tiny Playwright Chromium-over-CDP driver for Cloudflare Workers.

Tinywright bundles Playwright's server-side Chromium driver (`CRBrowser`), drops everything a remote CDP client does not need, and applies driver patches from [Patchright](https://github.com/Kaliiiiiiiiii-Vinyzu/patchright) that reduce automation fingerprints.

- **Small:** about 213 KiB gzipped (865 KiB raw).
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
bun add tinywright
```

Enable `nodejs_compat` in your Worker:

```toml
compatibility_flags = ["nodejs_compat"]
```

## Usage

```js
import { connectOverCDP } from 'tinywright';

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

## Connecting

`connectOverCDP(endpoint, options)` takes a `ws://` URL, or your own transport in the shape of Playwright's `ConnectOverCDPTransport`, when the browser is reached some other way:

```js
const transport = {
  send: message => relay.send(JSON.stringify(message)),
  close: () => relay.close(),
};
relay.onmessage = text => transport.onmessage?.(JSON.parse(text));
relay.onclose = () => transport.onclose?.();

const browser = await connectOverCDP(transport, { noDefaults: true });
const context = browser.contexts()[0];
const [page] = context.pages();
```

As in Playwright, `browser.contexts()[0]` is the browser's own context: its profile, the pages already open and every page opened later. `noDefaults` leaves their color scheme, reduced motion, forced colors and contrast alone; the viewport is never changed. Closing that context, or the browser, only disconnects. `newContext()` makes an isolated one.

Chrome does not run a cross-origin iframe in a background tab, so call `page.bringToFront()` before working with one. Playwright behaves the same way.

The transport has to answer what Chrome answers: `Browser.getVersion`, `Target.setAutoAttach`, `Target.getTargetInfo`, a `browserContextId` in every `targetInfo`, and, for `newCDPSession`, `Target.attachToBrowserTarget` and `Target.attachToTarget`.

## API

The names and behaviour follow Playwright, and the package ships its own type declarations. It is not a drop-in replacement. Operations time out after 30 seconds unless you pass `{ timeout }` or call `setDefaultTimeout`.

| Area | Methods on `page` |
| :--- | :--- |
| Navigation | `goto`, `reload`, `goBack`, `goForward`, `url`, `title`, `content`, `setContent`, `waitForNavigation`, `waitForURL`, `waitForLoadState`, `waitForTimeout` |
| Actions | `click`, `dblclick`, `tap`, `hover`, `fill`, `type`, `press`, `check`, `uncheck`, `setChecked`, `selectOption`, `setInputFiles`, `dragAndDrop`, `focus`, `blur`, `dispatchEvent` |
| Input devices | `keyboard` (`down`, `up`, `press`, `type`, `insertText`), `mouse` (`move`, `down`, `up`, `click`, `dblclick`, `wheel`), `touchscreen.tap` |
| Queries | `ariaSnapshotJSON`, `textContent`, `innerText`, `innerHTML`, `getAttribute`, `inputValue`, `isVisible`, `isHidden`, `isEnabled`, `isDisabled`, `isEditable`, `isChecked`, `waitForSelector`, `ariaSnapshot` |
| Scripts | `evaluate`, `evaluateHandle`, `waitForFunction`, `addInitScript`, `addScriptTag`, `addStyleTag` |
| Network | `route`, `unroute`, `waitForRequest`, `waitForResponse`, `setExtraHTTPHeaders` |
| Events | `on`, `once`, `off`, `waitForEvent` for `dialog`, `download`, `popup`, `request`, `response`, `close` |
| Output | `screenshot`, `pdf` |
| Environment | `setViewportSize`, `emulateMedia`, `bringToFront`, `close` |

**Locators** come from `locator`, `frameLocator` and `getByRole` / `getByText` / `getByLabel` / `getByPlaceholder` / `getByAltText` / `getByTitle` / `getByTestId` (`data-testid`). They are strict: an action fails if several elements match. Narrow them with `filter`, `nth`, `first`, `last`, `and`, `or`. Besides the actions and queries above they have `count`, `all`, `evaluate`, `evaluateAll`, `allTextContents`, `allInnerTexts`, `boundingBox`, `screenshot`, `scrollIntoViewIfNeeded`, `selectText`, `clear`, `pressSequentially`, `dragTo`, `contentFrame`, `ariaSnapshot`, `ariaSnapshotJSON` and `waitFor`.

**Frames** come from `page.mainFrame()`, `page.frames()` and `page.frame(name | { url })`. A `Frame` has the page's actions, queries, locators, `evaluate` and waits for its own document, plus `name`, `page`, `parentFrame`, `childFrames` and `isDetached`.

**Context** has `newPage`, `pages`, `newCDPSession` (for a page or a cross-origin frame; `send`, `on`, `off`, `once`, `detach`), `cookies`, `addCookies`, `clearCookies`, `grantPermissions`, `clearPermissions`, `setGeolocation`, `setOffline`, `setExtraHTTPHeaders`, `addInitScript`, `route`, `unroute`, the `page`, `request`, `response` and `close` events, and `close`. **Browser** has `newContext`, `newPage`, `contexts`, `version`, `userAgent` and `close`.

A dialog is dismissed unless a `dialog` listener handles it.

```js
await page.getByLabel('Country').selectOption('Vietnam');
await page.getByRole('button', { name: 'Menu' }).hover();
await page.keyboard.press('Control+A');

await page.route('**/*.png', route => route.abort());
const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByText('Open').click()]);
```

`page.ariaSnapshot({ mode: 'ai' })` adds `[ref=e1]` markers that you can target with `page.locator('aria-ref=e1')`. Refs belong to the latest snapshot.

Not included: `exposeFunction`, console and page error events (they need `Runtime.enable`), tracing and video.

## Downloads

```js
const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('Export').click()]);
for await (const chunk of await download.createReadStream()) {
  // bytes of download.suggestedFilename()
}
```

A download also has `url`, `page`, `failure` and `cancel`. There is no `path` or `saveAs`: the file is on the browser's machine, wherever the browser saves downloads (`/tmp/tinywright-downloads` for a `newContext()`), and it stays there. `createReadStream` has the browser read it back through a file input in the download's page.

A transport that is not Chrome itself, such as an extension using `chrome.debugger`, has to:

- send `Browser.downloadWillBegin` and `Browser.downloadProgress`, with `filePath` once the state is `completed` (`chrome.downloads` knows it);
- answer `Browser.setDownloadBehavior`, and map `Browser.cancelDownload`;
- have **Allow access to file URLs** turned on by the user, or Chrome refuses to read the file. `chrome.extension.isAllowedFileSchemeAccess()` tells whether it is.

`page.raw`, `context.raw` and `browser.raw` expose the underlying Playwright server objects.

## Build from source

Requires [Bun](https://bun.sh), Node.js 20+ and git. The smoke test also needs Chrome (set `CHROME_PATH` outside macOS).

```bash
bun install
bun run setup   # checks out the playwright submodule and applies the patch
bun run build   # type-checks and writes dist/ (JavaScript and .d.ts)
bun run test    # headless Chrome + wrangler dev
```

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
