/**
 * Scans strikt der Reihe nach abarbeiten (Ticket #89): Handscanner und Kamera melden Codes schneller, als die API antwortet. Jeder
 * Eintrag wartet, bis der vorige fertig ist (auch bei einem Fehler); so entstehen Ausgaben und Rückgaben in der Reihenfolge der Scans
 * und ein zweiter Scan überholt den ersten nie. Ein Eintrag ist der Code oder, wenn zum Scan mehr gehört (z. B. ein Schadenstext,
 * der beim Scan feststeht), ein Objekt mit allem, was beim Scan galt.
 */
export interface ScanQueue<T = string> {
  /** Reiht den Eintrag ein; das Ergebnis ist erledigt, sobald er verarbeitet ist. */
  push: (item: T) => Promise<void>;
  /** Ist gerade noch ein Eintrag in Arbeit oder wartet einer? */
  busy: () => boolean;
}

export function createScanQueue<T = string>(handle: (item: T) => Promise<void>): ScanQueue<T> {
  let tail: Promise<void> = Promise.resolve();
  let pending = 0;
  return {
    push: (item) => {
      pending += 1;
      const done = tail.then(() => handle(item)).catch(() => undefined).finally(() => {
        pending -= 1;
      });
      tail = done;
      return done;
    },
    busy: () => pending > 0
  };
}
