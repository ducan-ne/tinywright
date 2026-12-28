// End-to-end check: headless Chrome <- CDP <- the built bundle running in workerd.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const chromePath = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile = mkdtempSync(join(tmpdir(), 'tinywright-'));
// Downloads stay in the throwaway profile.
mkdirSync(join(profile, 'Default'));
writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: join(profile, 'downloads'), prompt_for_download: false } }));
const chrome = Bun.spawn([chromePath, '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`], { stderr: 'pipe', stdout: 'ignore' });
let wrangler: Bun.Subprocess | undefined;

// Where an isolated context saves. Only what this run adds is removed.
const downloads = '/tmp/tinywright-downloads';
const list = () => existsSync(downloads) ? readdirSync(downloads) : [];
const kept = new Set(list());

// Two origins, so that the iframe runs in a process of its own.
const html = (body: string) => new Response(body, { headers: { 'content-type': 'text/html' } });
const site = Bun.serve({
  hostname: '0.0.0.0',
  port: 0,
  fetch(request): Response {
    const { pathname } = new URL(request.url);
    if (pathname === '/inner')
      return html('<button onclick="this.textContent = \'clicked\'">inner</button>');
    if (pathname === '/frames')
      return html(`<title>frames</title><nav aria-label="Main"><a href="#a">A</a></nav><iframe src="http://localhost:${site.port}/inner"></iframe>`);
    return html(`<title>${pathname.slice(1)}</title><button onclick="window.open('/popup')">open</button>`);
  },
});

try {
  let log = '';
  let endpoint: string | undefined;
  for await (const chunk of chrome.stderr) {
    log += new TextDecoder().decode(chunk);
    endpoint = log.match(/DevTools listening on (ws:\S+)/)?.[1];
    if (endpoint)
      break;
  }
  assert(endpoint, 'Chrome did not expose a CDP endpoint');

  const probe = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const port = probe.port;
  probe.stop(true);
  wrangler = Bun.spawn(['bunx', 'wrangler', 'dev', '--port', String(port), '--var', `CDP_ENDPOINT:${endpoint}`, '--var', `SITE:http://127.0.0.1:${site.port}`], { stdout: 'inherit', stderr: 'inherit' });

  const url = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 60 && !ready; attempt++) {
    ready = await Bun.connect({ hostname: '127.0.0.1', port, socket: { data() {} } }).then(s => (s.end(), true), () => false);
    if (!ready)
      await Bun.sleep(500);
  }
  assert(ready, 'wrangler dev did not start');
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  const result = await response.json();
  console.log(result);
  const { profile, ...automation } = result as any;
  assert.deepEqual(profile, {
    existing: true,
    ownContext: true,
    emulatesByDefault: true,
    emulatesWithNoDefaults: false,
    resizes: false,
    downloaded: 'own',
    evaluated: 2,
    events: [`http://127.0.0.1:${site.port}/frames`],
    anyEvent: true,
    detached: true,
    crossOrigin: true,
    inner: true,
    clicked: 'clicked',
    plainRefs: false,
    shallowHasInner: false,
    scoped: [['navigation', 'Main']],
    frames: { count: 2, family: true, url: true, evaluated: 'localhost', clicked: 'clicked', session: 'localhost', detached: true },
    closed: true,
    survived: true,
    runtimeEnableSent: false,
  });
  assert.deepEqual(automation, {
    ariaSnapshot: true,
    locatorSnapshot: '- navigation "Main":\n  - link "Docs":\n    - /url: "#docs"',
    ariaRef: 'go',
    chained: 'Docs',
    getBy: [1, 1, 1, 1, 1],
    title: 'smoke',
    content: true,
    output: 'hello',
    buttonText: 'go',
    buttons: 1,
    sum: 42,
    initScripts: ['context', 'page'],
    closedShadow: 'secret',
    missing: 'TimeoutError',
    screenshot: true,
    runtimeEnableSent: false,
    iframe: 'inside',
    sameOriginFrame: 'inside',
    sameOriginSession: true,
    status: 200,
    typed: 'abCde',
    checked: true,
    unchecked: false,
    selected: [['b'], ['x', 'z']],
    hovered: 'hovered',
    doubled: 'doubled',
    file: 'a.txt:content',
    dropped: 'dragged',
    dialog: [['sure?'], 'yes'],
    items: [3, 'one', 'two', false],
    texts: ['one', 'two', 'three'],
    filtered: 1,
    strict: true,
    attribute: 'file',
    api: { echo: 'ping' },
    cookies: ['k=v'],
    media: [800, true],
    waited: 'ready',
    elementShot: true,
    pdf: true,
    popup: 'popup',
    navigation: ['next', 'form', 'https://app.test/next', 'set'],
    blobDownload: { name: 'blob.txt', failure: null, content: true },
    httpDownload: { name: 'http.txt', failure: null, content: true },
  });
  console.log('Smoke test passed');
} finally {
  wrangler?.kill();
  site.stop(true);
  chrome.kill();
  await chrome.exited;
  rmSync(profile, { recursive: true, force: true });
  for (const name of list().filter(name => !kept.has(name)))
    rmSync(join(downloads, name));
}
