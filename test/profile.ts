// The browser's own context: connecting through a transport, existing pages, CDP sessions, JSON snapshots.
import { connectOverCDP, type ConnectOverCDPTransport } from 'tinywright';

async function socketTransport(url: string): Promise<ConnectOverCDPTransport> {
  const ws = new WebSocket(url);
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  const transport: ConnectOverCDPTransport = {
    send: message => ws.send(JSON.stringify(message)),
    close: () => ws.close(),
  };
  ws.addEventListener('message', event => transport.onmessage?.(JSON.parse(event.data as string)));
  ws.addEventListener('close', () => transport.onclose?.());
  return transport;
}

export async function profile(endpoint: string, site: string) {
  const sentBy = (set: Set<string>) => ({
    protocolLogger: (direction: string, message: { method: string }) => {
      if (direction === 'send')
        set.add(message.method);
    },
  });

  // Someone's browser with a page already open.
  const first = new Set<string>();
  const before = await connectOverCDP(endpoint, sentBy(first));
  await (await before.contexts()[0].newPage()).goto(`${site}/mine`);
  await before.close();

  const sent = new Set<string>();
  const browser = await connectOverCDP(await socketTransport(endpoint), { noDefaults: true, ...sentBy(sent) });
  const context = browser.contexts()[0];
  const titles = await Promise.all(context.pages().map(page => page.title()));
  const page = context.pages().find(page => page.url() === `${site}/mine`)!;

  const [popup] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'open' }).click()]);
  await popup.waitForURL('**/popup');

  await popup.close();
  // Chrome does not run a cross-origin iframe in a background tab.
  await page.bringToFront();

  // The browser's own context saves where it always does.
  await page.setContent('<a href="data:text/plain,own" download="own.txt">get</a>');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('get').click()]);
  let downloaded = '';
  for await (const chunk of await download.createReadStream())
    downloaded += chunk;
  await page.goto(`${site}/mine`);

  const session = await context.newCDPSession(page);
  const evaluated = (await session.send('Runtime.evaluate', { expression: '1 + 1' })).result.value;
  const events: string[] = [];
  const all: string[] = [];
  const listener = (params: any) => events.push(params.frame.url);
  session.on('Page.frameNavigated', listener).on('event', ({ method }: any) => all.push(method));
  await session.send('Page.enable');
  await page.goto(`${site}/frames`);
  await page.frameLocator('iframe').getByRole('button').waitFor();
  session.off('Page.frameNavigated', listener);
  await page.goto(`${site}/frames?again`);
  await page.frameLocator('iframe').getByRole('button').waitFor();
  await session.detach();
  const detached = await session.send('Page.enable').then(() => false, () => true);

  const flatten = (nodes: any[]): any[] => nodes.flatMap(node => typeof node === 'string' ? [] : [node, ...flatten(node.children ?? [])]);
  const ai = flatten(await page.ariaSnapshotJSON({ mode: 'ai', boxes: true }));
  const inner = ai.find(node => node.role === 'button' && node.name === 'inner');
  await page.locator(`aria-ref=${inner.ref}`).click();
  const clicked = await page.frameLocator('iframe').getByRole('button').textContent();
  const plain = flatten(await page.ariaSnapshotJSON());
  const shallow = flatten(await page.ariaSnapshotJSON({ mode: 'ai', depth: 1 }));
  const scoped = await page.getByRole('navigation').ariaSnapshotJSON();
  const crossOrigin = (page.raw as any).delegate._sessions.size > 1;

  const main = page.mainFrame();
  const child = page.frame({ url: '**/inner' })!;
  await child.locator('button').evaluate((button: HTMLElement) => button.textContent = 'inner');
  await child.getByRole('button', { name: 'inner' }).click();
  await child.waitForLoadState();
  const frameSession = await context.newCDPSession(child);
  const frames = {
    count: page.frames().length,
    family: child.parentFrame() === main && main.childFrames()[0] === child && child.page() === page,
    url: child.url() === `http://localhost:${new URL(site).port}/inner`,
    evaluated: await child.evaluate(() => location.hostname),
    clicked: await child.innerText('button'),
    session: (await frameSession.send('Runtime.evaluate', { expression: 'location.hostname' })).result.value,
    detached: child.isDetached(),
  };
  await page.goto(`${site}/mine`);
  frames.detached = !frames.detached && child.isDetached();

  let closed = false;
  context.on('close', () => closed = true);
  await browser.close();
  await new Promise(resolve => setTimeout(resolve, 100));

  // Closing the browser's own context disconnects, and leaves its pages alone.
  const last = await connectOverCDP(endpoint);
  await last.contexts()[0].close();
  const after = await connectOverCDP(endpoint);
  const survived = after.contexts()[0].pages().some(page => page.url().endsWith('/mine'));
  await after.close();

  return {
    existing: titles.includes('mine'),
    ownContext: !sent.has('Target.createBrowserContext') && !first.has('Target.createBrowserContext'),
    emulatesByDefault: first.has('Emulation.setEmulatedMedia'),
    emulatesWithNoDefaults: sent.has('Emulation.setEmulatedMedia'),
    resizes: first.has('Emulation.setDeviceMetricsOverride') || sent.has('Emulation.setDeviceMetricsOverride'),
    downloaded,
    evaluated,
    events,
    anyEvent: all.includes('Page.frameNavigated'),
    detached,
    crossOrigin,
    inner: /^f\d+e\d+$/.test(inner.ref) && inner.box.width > 0,
    clicked,
    plainRefs: plain.some(node => node.ref),
    shallowHasInner: shallow.some(node => node.name === 'inner'),
    scoped: scoped.map(node => [node.role, node.name]),
    frames,
    closed,
    survived,
    runtimeEnableSent: sent.has('Runtime.enable') || first.has('Runtime.enable'),
  };
}
