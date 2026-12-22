import { connectOverCDP } from 'tinywright';

const HTML = `
  <title>smoke</title>
  <input id="in"><button id="btn" onclick="out.textContent = document.getElementById('in').value">go</button>
  <p id="out"></p>
  <label>Name <input placeholder="your name" data-testid="name"></label>
  <nav aria-label="Main"><a href="#docs" title="Docs">Docs</a></nav><img alt="logo" src="data:,"><div id="host"></div>
  <script>document.getElementById('host').attachShadow({ mode: 'closed' }).innerHTML = '<b>secret</b>';</script>
`;

export default {
  async fetch(_req: Request, env: { CDP_ENDPOINT: string }) {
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
    });
    await page.close();
    await context.close();
    await browser.close();
    return Response.json(result);
  },
};
