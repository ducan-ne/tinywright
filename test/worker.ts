import { connectOverCDP } from '../dist/playlite.js';

const HTML = `
  <title>smoke</title>
  <input id="in"><button id="btn" onclick="out.textContent = document.getElementById('in').value">go</button>
  <p id="out"></p><div id="host"></div>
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
    const result = {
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
    await page.close();
    await context.close();
    await browser.close();
    return Response.json(result);
  },
};
