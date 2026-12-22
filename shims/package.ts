export const packageRoot = '/';
export const packageJSON = { name: 'playwright-core', version: '1.50.0' };
export const binPath = '/bin';
export function libPath(...parts: string[]): string {
  return '/' + parts.join('/');
}
