// Universal callable, constructible, chainable mock function & proxy
function mockFn(...args: any[]) {
  return emptyProxy;
}

const handler: ProxyHandler<any> = {
  get: (target, prop) => {
    if (prop === Symbol.toPrimitive) return () => '';
    if (prop === 'then') return undefined; // Avoid fake Promise resolution
    return emptyProxy;
  },
  apply: () => emptyProxy,
  construct: () => emptyProxy,
};

export const emptyProxy = new Proxy(mockFn, handler);
export default emptyProxy;

export const PNG = class {};
export const Session = class {};
export const ZipFile = class {};
export const execSync = () => '';
export const spawn = () => ({ on: () => {}, stdout: { on: () => {} }, stderr: { on: () => {} } });
export const fork = () => ({});
export const HttpsProxyAgent = class {};
export const SocksProxyAgent = class {};
export const TLSSocket = class {};
export const getProxyForUrl = () => '';
export const onExit = () => () => {};
export const Android = class {};
export const AndroidDevice = class {};
export const AdbBackend = class {};
export const BidiChromium = class {};
export const BidiFirefox = class {};
export const Electron = class {};
export const Firefox = class {};
export const WebKit = class {};
export const AndroidDispatcher = class {};
export const AndroidDeviceDispatcher = class {};
export const ElectronDispatcher = class {};
export const WebSocketServer = class {};
export const program = { command: () => program, option: () => program, action: () => program };
export const Option = class {};
export const ProgramOption = class {};
export const SocksProxy = class {
  static Events = { SocksClosed: 'socksClosed', SocksRequested: 'socksRequested', SocksData: 'socksData' };
  setPattern() {}
  addListener() {}
  port() { return 0; }
  close() {}
  listen() {}
};
export const ClientCertificatesProxy = class {};
export const Tracing = class {
  constructor(...args: any[]) {}
  async resetForReuse(...args: any[]) {}
  abort(...args: any[]) {}
  async flush(...args: any[]) {}
  async start(...args: any[]) {}
  async stop(...args: any[]) {}
  tracing() { return this; }
};
export const Screencast = class {
  constructor(...args: any[]) {}
  dispose() {}
  async handlePageOrContextClose() {}
  async onScreencastFrame() {}
};
export const VideoRecorder = class {
  constructor(...args: any[]) {}
  start() {}
  async stop() {}
};
export const startAutomaticVideoRecording = () => {};
export const RecorderApp = class {
  static async show() {}
  static async _show() {}
};
export const ProgrammaticRecorderApp = class {
  static async start() {}
};
export const CRCoverage = class {
  constructor(...args: any[]) {}
};
export const DebugController = class {
  constructor(...args: any[]) {}
  static Events = {};
};
export const PlaywrightPipeServer = class {
  constructor(...args: any[]) {}
};
export const PlaywrightWebSocketServer = class {
  constructor(...args: any[]) {}
};
export const PlaywrightServer = class {
  constructor(...args: any[]) {}
};
export const HarRecorder = class {};
export const HarTracer = class {};
export const registry = {
  findExecutable: () => undefined,
  defaultExecutables: () => [],
};
export const createPlaywright = () => ({});
export const getMatchingTLSOptionsForOrigin = () => undefined;
export const rewriteOpenSSLErrorIfNeeded = (e: any) => e;


export const kDefaultFps = 25;
