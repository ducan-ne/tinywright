import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const mockList = [
  'child_process',
  'readline',
  'inspector',
  'module',
  'constants',
  'http2',
  'tls',
  'dns',
  'yazl',
  'yauzl',
  'pngjs',
  'jpeg-js',
  'mime',
  'debug',
  'ws',
  'open',
  'yaml',
  'retry',
  'progress',
  'colors/safe',
  'colors',
  'get-stream',
  'graceful-fs',
  'signal-exit',
  'socks-proxy-agent',
  'https-proxy-agent',
  'zod',
  'zod-to-json-schema',
  'chokidar',
  'diff',
  'ini',
  'dotenv',
  'proxy-from-env',
  'minimatch',
  'commander',
  'json5',
  'source-map-support',
  'enquirer',
  'get-east-asian-width',
];

const mockRegex = new RegExp(`^(${mockList.map(m => m.replace('/', '\\/')).join('|')})$`);
const emptyPath = path.resolve('shims/empty.ts');

const mockPlugin = {
  name: 'mock-unneeded-playwright-deps',
  setup(build: any) {
    build.onResolve({ filter: /^playwright:server$/ }, () => ({ path: path.resolve('shims/playwright.ts') }));
    build.onResolve({ filter: mockRegex }, () => ({
      path: emptyPath,
    }));
    build.onResolve({ filter: /package$/ }, (args: any) => {
      if (args.path.endsWith('package') || args.path.endsWith('package.ts')) {
        return { path: path.resolve('shims/package.ts') };
      }
    });
    const browsersJson = fs.readFileSync('playwright/packages/playwright-core/browsers.json', 'utf8');
    build.onLoad({ filter: /server\/registry\/index\.ts$/ }, async (args: any) => {
      let code = await fs.promises.readFile(args.path, 'utf8');
      code = code.replace(/require\(path\.join\(packageRoot,\s*'browsers\.json'\)\)/, `(${browsersJson})`);
      return { contents: code, loader: 'ts' };
    });
    build.onResolve({ filter: /(android|webkit|firefox|electron|bidi)/ }, () => ({
      path: emptyPath,
    }));
    build.onResolve({ filter: /utilsBundle$/ }, () => ({
      path: emptyPath,
    }));

    // Aggressive drops of unnecessary subsystems:
    // 1. Playwright Server & RPC Dispatchers (not needed for direct CRBrowser)
    build.onResolve({ filter: /playwright(PipeServer|WebSocketServer|Server|Connection)/ }, () => ({ path: emptyPath }));
    // 2. Tracing, Snapshots, HAR
    build.onResolve({ filter: /trace\/(recorder|viewer)/ }, () => ({ path: emptyPath }));
    build.onResolve({ filter: /tracing/ }, () => ({ path: emptyPath }));
    build.onResolve({ filter: /har/ }, () => ({ path: emptyPath }));
    build.onResolve({ filter: /localUtils/ }, () => ({ path: emptyPath }));
    // 3. Video & Screencast
    build.onResolve({ filter: /videoRecorder/ }, () => ({ path: emptyPath }));
    build.onResolve({ filter: /screencast/ }, () => ({ path: emptyPath }));
    build.onResolve({ filter: /ebml/ }, () => ({ path: emptyPath }));
    // 4. Recorder & Inspector GUI
    build.onResolve({ filter: /recorder(App|Runner|SignalProcessor|Utils)?$/ }, () => ({ path: emptyPath }));
    build.onResolve({ filter: /debugController/ }, () => ({ path: emptyPath }));
    // 5. SOCKS Proxy & Client Certs
    build.onResolve({ filter: /socks/ }, () => ({ path: emptyPath }));
    // 6. Registry & browser binary downloads
    build.onResolve({ filter: /registry/ }, () => ({ path: emptyPath }));
    // 7. Coverage
    build.onResolve({ filter: /crCoverage/ }, () => ({ path: emptyPath }));
    build.onResolve({ filter: /coverageRecorder/ }, () => ({ path: emptyPath }));
  },
};

fs.rmSync('dist', { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: ['./src/index.ts'],
  outdir: './dist',
  target: 'node',
  format: 'esm',
  minify: { whitespace: true, syntax: true, identifiers: true, keepNames: true },
  naming: 'tinywright.js',
  // Also type-checks the sources and writes the .d.ts files.
  dts: true,
  root: './src',
  plugins: [mockPlugin],
  define: {
    '__dirname': '""',
    '__filename': '"tinywright.js"',
    'import.meta.url': '"file:///tinywright.js"',
    'process.platform': '"linux"',
    'process.env.PW_LANG_NAME': '"javascript"',
  },
  external: [
    'node:buffer',
    'node:stream',
    'node:events',
    'node:crypto',
    'node:path',
    'node:fs',
    'node:fs/promises',
    'node:os',
    'node:util',
    'node:url',
    'node:zlib',
    'node:assert',
    'cloudflare:*',
  ],
});

if (!result.success) {
  console.error('Build failed:');
  for (const message of result.logs) {
    console.error(message);
  }
  process.exit(1);
} else {
  // Declarations for the internal Playwright boundary; nothing public imports them.
  for (const file of ['dist/run.d.ts', 'dist/playwright_server.d.ts'])
    fs.rmSync(file);
  const filePath = './dist/tinywright.js';
  const stats = fs.statSync(filePath);
  const gzipped = zlib.gzipSync(fs.readFileSync(filePath));
  console.log('=== BUILD SUCCEEDED ===');
  console.log('Output file:  ', filePath);
  console.log('Raw size:     ', (stats.size / 1024).toFixed(2), 'KiB');
  console.log('Gzipped size: ', (gzipped.length / 1024).toFixed(2), 'KiB');
}
