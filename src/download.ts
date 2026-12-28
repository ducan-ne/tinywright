import { Buffer } from 'node:buffer';
import { Readable } from 'node:stream';
import type { Page } from './page';
import { run } from './run';

const CHUNK = 1024 * 1024;
/** Where the browser saved each download, by guid. Playwright drops this part of the event. */
const filePaths = new WeakMap<object, Map<string, string>>();

/**
 * Asks for download events. In the browser's own context files go where the browser always puts them. A context of
 * `newContext()` has no such place, and Chrome cancels its downloads unless given one, on the browser's machine.
 * Not awaited, so that a transport without downloads does not hold up anything else.
 */
export function trackDownloads(browser: any, browserContextId?: string): void {
  if (!filePaths.has(browser)) {
    const paths = new Map<string, string>();
    filePaths.set(browser, paths);
    browser._session.on('Browser.downloadProgress', ({ guid, filePath }: { guid: string; filePath?: string }) => {
      if (filePath)
        paths.set(guid, filePath);
    });
  }
  const behavior = browserContextId
    ? { behavior: 'allowAndName', downloadPath: '/tmp/tinywright-downloads', browserContextId }
    : { behavior: 'default' };
  browser._session.send('Browser.setDownloadBehavior', { ...behavior, eventsEnabled: true }).catch(() => {});
}

export class Download {
  private _page: Page;
  private _download: any;

  constructor(page: Page, download: any) {
    this._page = page;
    this._download = download;
  }

  page(): Page {
    return this._page;
  }

  url(): string {
    return this._download.url;
  }

  suggestedFilename(): string {
    return this._download.suggestedFilename();
  }

  /** Waits for the download to end. */
  failure(): Promise<string | null> {
    return run(p => this._download.artifact.failureError(p), 0);
  }

  cancel(): Promise<void> {
    return run(p => p.race(this._download.cancel()));
  }

  /**
   * The file's content. It is on the browser's machine, so the browser reads it: a file input in the download's page
   * takes the file, and the bytes come back over CDP.
   */
  async createReadStream(): Promise<Readable> {
    const serverPage = this._page.raw;
    await run(p => this._download.artifact.localPathAfterFinished(p), 0);
    const path = filePaths.get(serverPage.browserContext._browser)?.get(this._download._uuid);
    if (!path)
      throw new Error('The browser did not report where it saved the download');
    const world = await serverPage.mainFrame().utilityContext();
    const input = await world.evaluateHandle(() => Object.assign(document.createElement('input'), { type: 'file' }));
    try {
      await serverPage.delegate._mainFrameSession._client.send('DOM.setFileInputFiles', { objectId: input._objectId, files: [path] });
    } catch (error: any) {
      input.dispose();
      if (!error.message.includes('Not allowed'))
        throw error;
      throw new Error('Chrome did not let tinywright read the download. If the browser is reached through an extension, turn on "Allow access to file URLs" for that extension.');
    }
    return Readable.from(chunks(input), { objectMode: false });
  }
}

async function* chunks(input: any) {
  try {
    const size: number = await input.evaluate((element: HTMLInputElement) => element.files![0].size);
    for (let offset = 0; offset < size; offset += CHUNK) {
      const base64: string = await input.evaluate((element: HTMLInputElement, [start, length]: number[]) => new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(',')[1]);
        reader.readAsDataURL(element.files![0].slice(start, start + length));
      }), [offset, CHUNK]);
      yield Buffer.from(base64, 'base64');
    }
  } finally {
    input.dispose();
  }
}
