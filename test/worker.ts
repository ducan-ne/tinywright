import { Buffer } from 'node:buffer';
import { connectOverCDP, type Context, type Page } from 'tinywright';
import { profile } from './profile';

const HTML = `
  <title>smoke</title>
  <input id="in"><button id="btn" onclick="out.textContent = document.getElementById('in').value">go</button>
  <p id="out"></p>
  <label>Name <input placeholder="your name" data-testid="name"></label>
  <nav aria-label="Main"><a href="#docs" title="Docs">Docs</a></nav><img alt="logo" src="data:,"><div id="host"></div>
  <script>document.getElementById('host').attachShadow({ mode: 'closed' }).innerHTML = '<b>secret</b>';</script>
`;

const FORM = `
  <title>form</title>
  <input id="text"><input type="checkbox" id="box"><input type="file" id="file">
  <select id="single"><option value="a">Apple</option><option value="b">Banana</option></select>
  <select id="multi" multiple><option>x</option><option>y</option><option>z</option></select>
  <button id="hover" onmouseover="this.textContent = 'hovered'">hover me</button>
  <button id="double" ondblclick="this.textContent = 'doubled'">double me</button>
  <button id="ask" onclick="this.textContent = confirm('sure?') ? 'yes' : 'no'">ask</button>
  <div id="from" draggable="true" ondragstart="event.dataTransfer.setData('text', 'dragged')">drag</div>
  <div id="to" ondragover="event.preventDefault()" ondrop="this.textContent = event.dataTransfer.getData('text')">drop</div>
  <ul><li>one</li><li>two</li><li hidden>three</li></ul>
  <button id="popup" onclick="window.open('https://app.test/popup')">popup</button>
  <a id="file-link" href="https://app.test/download">download</a>
  <button id="later" onclick="setTimeout(() => location.href = 'https://app.test/next', 50)">later</button>
`;

async function download(page: Page, start: () => Promise<unknown>, check: (content: Buffer) => boolean) {
  const [file] = await Promise.all([page.waitForEvent('download'), start()]);
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream())
    chunks.push(chunk);
  return { name: file.suggestedFilename(), failure: await file.failure(), content: check(Buffer.concat(chunks)) };
}

async function automation(context: Context, page: Page) {
  await context.route('https://app.test/**', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api')
      return route.fulfill({ json: { echo: route.request().postData() } });
    if (pathname === '/download')
      return route.fulfill({ headers: { 'content-disposition': 'attachment; filename="http.txt"' }, body: 'x'.repeat(10) });
    return route.fulfill({ contentType: 'text/html', body: pathname === '/' ? FORM : `<title>${pathname.slice(1)}</title>` });
  });
  const response = await page.goto('https://app.test/');

  await page.locator('#text').pressSequentially('ab');
  await page.keyboard.press('Shift+C');
  await page.keyboard.type('de');
  await page.keyboard.insertText('f');
  await page.locator('#text').press('Backspace');
  const typed = await page.locator('#text').inputValue();
  await page.locator('#text').clear();

  await page.locator('#box').check();
  const checked = await page.isChecked('#box');
  await page.locator('#box').setChecked(false);

  const selected = [
    await page.selectOption('#single', 'Banana'),
    await page.locator('#multi').selectOption(['x', 'z']),
  ];

  await page.locator('#hover').hover();
  await page.getByRole('button', { name: 'double me' }).dblclick();

  await page.locator('#file').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: 'content' });
  const file = await page.locator('#file').evaluate(async (input: HTMLInputElement) => `${input.files![0].name}:${await input.files![0].text()}`);

  await page.locator('#from').dragTo(page.locator('#to'));

  const messages: string[] = [];
  page.once('dialog', async dialog => {
    messages.push(dialog.message());
    await dialog.accept();
  });
  await page.locator('#ask').click();
  await page.locator('#ask').filter({ hasText: 'yes' }).waitFor();

  const items = page.locator('li');
  const strict = await items.click({ timeout: 1000 }).then(() => false, () => true);

  const box = (await page.locator('#hover').boundingBox())!;
  await page.mouse.click(box.x + 2, box.y + 2);
  await page.mouse.wheel(0, 10);

  const [apiResponse] = await Promise.all([
    page.waitForResponse('**/api'),
    page.evaluate(() => fetch('/api', { method: 'POST', body: 'ping' }).then(r => r.text())),
  ]);

  await context.addCookies([{ name: 'k', value: 'v', url: 'https://app.test/' }]);
  const cookies = (await context.cookies()).map(cookie => `${cookie.name}=${cookie.value}`);

  await page.setViewportSize({ width: 800, height: 600 });
  await page.emulateMedia({ colorScheme: 'dark' });

  const state = {
    status: response?.status(),
    typed,
    checked,
    unchecked: await page.locator('#box').isChecked(),
    selected,
    hovered: await page.innerText('#hover'),
    doubled: await page.innerText('#double'),
    file,
    dropped: await page.innerText('#to'),
    dialog: [messages, await page.innerText('#ask')],
    items: [await items.count(), await items.first().innerText(), await items.nth(1).textContent(), await items.last().isVisible()],
    texts: await items.allTextContents(),
    filtered: await items.filter({ hasText: 'two' }).count(),
    strict,
    attribute: await page.getAttribute('#file', 'type'),
    api: await apiResponse.json(),
    cookies,
    media: await page.evaluate(() => [innerWidth, matchMedia('(prefers-color-scheme: dark)').matches]),
    waited: await page.waitForFunction((n: number) => document.querySelectorAll('li').length === n && 'ready', 3),
    elementShot: (await page.locator('#hover').screenshot()).length > 0,
    pdf: (await page.pdf()).length > 0,
  };

  // More than one chunk, with bytes that are not text.
  const blobDownload = await download(page, () => page.evaluate(() => {
    const bytes = Uint8Array.from({ length: 2_500_000 }, (_, i) => i % 251);
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes])), download: 'blob.txt' });
    link.click();
  }), content => content.length === 2_500_000 && content.every((byte, i) => byte === i % 251));
  const httpDownload = await download(page, () => page.locator('#file-link').click(), content => content.toString() === 'x'.repeat(10));

  const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator('#popup').click()]);
  await popup.waitForLoadState();
  await popup.waitForURL('**/popup');
  const popupTitle = await popup.title();
  await popup.close();

  await Promise.all([page.waitForURL('**/next'), page.locator('#later').click()]);
  const next = await page.title();
  await page.goBack();
  const back = await page.title();
  await page.goForward();
  await page.reload();
  await page.setContent('<p>set</p>');
  return { ...state, blobDownload, httpDownload, popup: popupTitle, navigation: [next, back, page.url(), await page.innerText('p')] };
}

export default {
  async fetch(_req: Request, env: { CDP_ENDPOINT: string; SITE: string }) {
    const sent = new Set<string>();
    const browser = await connectOverCDP(env.CDP_ENDPOINT, {
      protocolLogger: (direction: string, message: { method: string }) => {
        if (direction === 'send')
          sent.add(message.method);
      },
    });
    const context = await browser.newContext();
    await context.addInitScript((value: string) => { (window as any).fromContext = value; }, 'context');
    const page = await context.newPage();
    await page.addInitScript(() => { (window as any).fromPage = 'page'; });
    await page.goto(`data:text/html,${encodeURIComponent(HTML)}`);
    await page.locator('#in').fill('hello');
    await page.locator('#btn').click();
    await page.locator('#btn').waitFor();
    await page.getByRole('button', { name: 'go' }).click();
    await page.getByLabel('Name').fill('by label');
    const snapshot = await page.ariaSnapshot();
    const aiSnapshot = await page.ariaSnapshot({ mode: 'ai' });
    const ref = aiSnapshot.match(/button "go" \[ref=(\w+)\]/)?.[1];
    const result = {
      ariaSnapshot: snapshot.includes('- button "go"') && snapshot.includes('navigation "Main"'),
      ariaRef: await page.locator(`aria-ref=${ref}`).innerText(),
      locatorSnapshot: await page.getByRole('navigation').ariaSnapshot(),
      chained: await page.getByRole('navigation').getByRole('link').innerText(),
      getBy: await Promise.all([
        page.getByText('Docs'),
        page.getByPlaceholder('your name'),
        page.getByTestId('name'),
        page.getByTitle('Docs'),
        page.getByAltText('logo'),
      ].map(locator => locator.count())),
      title: await page.title(),
      content: (await page.content()).includes('<title>smoke</title>'),
      output: await page.textContent('#out'),
      buttonText: await page.innerText('#btn'),
      buttons: await page.locator('button').count(),
      sum: await page.evaluate((n: number) => n + 1, 41, { isolated: true }),
      initScripts: await page.evaluate('[window.fromContext, window.fromPage]'),
      closedShadow: await page.innerText('#host b'),
      missing: await page.click('#nope', { timeout: 500 }).then(() => 'clicked', (error: Error) => error.name),
      screenshot: (await page.screenshot()).length > 0,
      runtimeEnableSent: sent.has('Runtime.enable'),
    };
    await page.goto(`data:text/html,${encodeURIComponent('<iframe srcdoc="<button>inside</button>"></iframe>')}`);
    Object.assign(result, {
      iframe: await page.locator('iframe >> internal:control=enter-frame >> button').innerText(),
      sameOriginFrame: await page.frames()[1].innerText('button'),
      sameOriginSession: await context.newCDPSession(page.frames()[1]).then(() => 'attached', (error: Error) => error.message.includes('separate CDP session')),
    });
    Object.assign(result, await automation(context, page));
    await page.close();
    await context.close();
    await browser.close();
    return Response.json({ ...result, profile: await profile(env.CDP_ENDPOINT, env.SITE) });
  },
};
