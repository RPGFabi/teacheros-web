import { describe, expect, it } from 'vitest';
import { createScanQueue } from './scanQueue';

describe('createScanQueue (Scans strikt der Reihe nach)', () => {
  it('verarbeitet einen Code erst, wenn der vorige fertig ist', async () => {
    const log: string[] = [];
    let release: () => void = () => undefined;
    const queue = createScanQueue(async (code) => {
      log.push(`start ${code}`);
      if (code === 'A') await new Promise<void>((resolve) => (release = resolve));
      log.push(`ende ${code}`);
    });

    const first = queue.push('A');
    const second = queue.push('B');
    await Promise.resolve();
    expect(log).toEqual(['start A']);
    expect(queue.busy()).toBe(true);

    release();
    await Promise.all([first, second]);
    expect(log).toEqual(['start A', 'ende A', 'start B', 'ende B']);
    expect(queue.busy()).toBe(false);
  });

  it('macht nach einem Fehler mit dem nächsten Code weiter', async () => {
    const seen: string[] = [];
    const queue = createScanQueue(async (code) => {
      seen.push(code);
      if (code === 'X') throw new Error('abgelehnt');
    });

    await queue.push('X');
    await queue.push('Y');

    expect(seen).toEqual(['X', 'Y']);
  });
});

describe('createScanQueue mit Scan-Objekten', () => {
  it('reicht jedem Scan genau das Objekt, mit dem er eingereiht wurde', async () => {
    const seen: Array<{ code: string; damage: string }> = [];
    const queue = createScanQueue<{ code: string; damage: string }>(async (scan) => {
      seen.push(scan);
    });

    await Promise.all([queue.push({ code: 'A', damage: 'Riss' }), queue.push({ code: 'B', damage: '' })]);

    expect(seen).toEqual([{ code: 'A', damage: 'Riss' }, { code: 'B', damage: '' }]);
  });
});
