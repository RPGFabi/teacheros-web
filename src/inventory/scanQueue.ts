/**
 * Scans strikt der Reihe nach abarbeiten (Ticket #89): Handscanner und Kamera melden Codes schneller, als die API antwortet. Jeder
 * Code wartet, bis der vorige fertig ist (auch bei einem Fehler); so entstehen Ausgaben und Rückgaben in der Reihenfolge der Scans
 * und ein zweiter Scan überholt den ersten nie.
 */
export interface ScanQueue {
  /** Reiht den Code ein; das Ergebnis ist erledigt, sobald dieser Code verarbeitet ist. */
  push: (code: string) => Promise<void>;
  /** Ist gerade noch ein Code in Arbeit oder wartet einer? */
  busy: () => boolean;
}

export function createScanQueue(handle: (code: string) => Promise<void>): ScanQueue {
  let tail: Promise<void> = Promise.resolve();
  let pending = 0;
  return {
    push: (code) => {
      pending += 1;
      const done = tail.then(() => handle(code)).catch(() => undefined).finally(() => {
        pending -= 1;
      });
      tail = done;
      return done;
    },
    busy: () => pending > 0
  };
}
