import { describe, expect, it, vi } from 'vitest';

const overrides = vi.fn();
const detectorFormats: unknown[] = [];
vi.mock('barcode-detector/ponyfill', () => ({
  setZXingModuleOverrides: (o: unknown) => overrides(o),
  BarcodeDetector: class {
    constructor(options: { formats: unknown[] }) {
      detectorFormats.push(...options.formats);
    }
    detect = async () => [{ rawValue: '10000007' }];
  }
}));
vi.mock('zxing-wasm/reader/zxing_reader.wasm?url', () => ({ default: '/assets/zxing_reader-test.wasm' }));

describe('loadReader (Leser aus barcode-detector, .wasm aus dem eigenen Build)', () => {
  it('überschreibt die CDN-Voreinstellung, bevor etwas geladen wird, und liest die geforderten Formate', async () => {
    const { loadReader, SCAN_FORMATS } = await import('./camera');

    const reader = await loadReader();

    const { locateFile } = overrides.mock.calls[0][0] as { locateFile: (path: string, prefix: string) => string };
    expect(locateFile('zxing_reader.wasm', 'https://cdn.example/')).toBe('/assets/zxing_reader-test.wasm');
    expect(locateFile('other.js', 'https://base/')).toBe('https://base/other.js');
    expect(detectorFormats).toEqual([...SCAN_FORMATS]);
    expect(await reader.read({} as HTMLVideoElement)).toEqual(['10000007']);
  });
});
