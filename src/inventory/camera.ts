/**
 * Kamera-Scan für Strichcodes (Ticket #89, Source of Truth 17.17 Nr. 9): der Leser kommt aus dem npm-Paket `barcode-detector`
 * (Ponyfill der Barcode-Detection-API auf Basis von zxing-wasm), wird erst beim ersten Öffnen der Kamera geladen und holt seine
 * `.wasm` aus dem eigenen Build (kein CDN, keine Anfrage an Dritte). Die Quelle des Kamerabilds und der Leser sind austauschbar,
 * damit sich die Abläufe ohne Kamera testen lassen (jsdom hat keine).
 */

/** Formate, die der Kamera-Scan liest: Code 128 (eigene Nummern), EAN-13 und EAN-8 (Strichcodes auf gekauften Büchern), Code 39. */
export const SCAN_FORMATS = ['code_128', 'ean_13', 'ean_8', 'code_39'] as const;

/** Derselbe Code zählt innerhalb dieser Zeit (ms) nur einmal; ein Buch vor der Kamera würde sonst mehrfach ausgegeben. */
export const SCAN_DEBOUNCE_MS = 2500;
/** Pause zwischen zwei Leseversuchen (ms). */
export const SCAN_INTERVAL_MS = 200;

/** Ein Leser: findet Strichcodes im Videobild. */
export interface CodeReader {
  read: (video: HTMLVideoElement) => Promise<string[]>;
}

/** Ein offener Kamerastrom; `close` gibt die Kamera frei. */
export interface CameraStream {
  stream: MediaStream;
  close: () => void;
}

/** Fehler beim Öffnen der Kamera mit einem Text für die Anzeige. */
export class CameraError extends Error {}

export const CAMERA_TEXTS = {
  unsupported: 'Dieses Gerät oder dieser Browser bietet keinen Zugriff auf die Kamera. Bitte nutzen Sie das Eingabefeld oder einen Handscanner.',
  insecure: 'Die Kamera funktioniert nur über eine gesicherte Verbindung (HTTPS). Bitte nutzen Sie das Eingabefeld oder einen Handscanner.',
  denied: 'Der Zugriff auf die Kamera wurde nicht erlaubt. Bitte erlauben Sie ihn in den Einstellungen des Browsers oder nutzen Sie das Eingabefeld.',
  notFound: 'Es wurde keine Kamera gefunden. Bitte nutzen Sie das Eingabefeld oder einen Handscanner.',
  busy: 'Die Kamera wird gerade von einer anderen Anwendung benutzt. Bitte schließen Sie diese und versuchen Sie es erneut.',
  failed: 'Die Kamera konnte nicht gestartet werden. Bitte nutzen Sie das Eingabefeld oder einen Handscanner.',
  reader: 'Der Strichcode-Leser konnte nicht geladen werden. Bitte nutzen Sie das Eingabefeld oder einen Handscanner.'
} as const;

/** Öffnet die Rückkamera; wirft {@link CameraError} mit einem deutschen Text, wenn das nicht geht. */
export async function openCamera(): Promise<CameraStream> {
  if (typeof window !== 'undefined' && window.isSecureContext === false) throw new CameraError(CAMERA_TEXTS.insecure);
  if (typeof navigator === 'undefined' || navigator.mediaDevices?.getUserMedia === undefined) throw new CameraError(CAMERA_TEXTS.unsupported);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    return { stream, close: () => stream.getTracks().forEach((track) => track.stop()) };
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new CameraError(CAMERA_TEXTS.denied);
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new CameraError(CAMERA_TEXTS.notFound);
    if (name === 'NotReadableError' || name === 'AbortError') throw new CameraError(CAMERA_TEXTS.busy);
    throw new CameraError(CAMERA_TEXTS.failed);
  }
}

/**
 * Der Leser aus `barcode-detector`, erst jetzt geladen. Die `.wasm` kommt aus dem eigenen Build (`?url`), die Voreinstellung des
 * Pakets (jsDelivr) wird überschrieben, bevor etwas geladen wird.
 */
export async function loadReader(): Promise<CodeReader> {
  try {
    const [{ BarcodeDetector, setZXingModuleOverrides }, wasm] = await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url')
    ]);
    const wasmUrl = wasm.default;
    setZXingModuleOverrides({ locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) });
    const detector = new BarcodeDetector({ formats: [...SCAN_FORMATS] });
    return { read: async (video) => (await detector.detect(video)).map((found) => found.rawValue) };
  } catch {
    throw new CameraError(CAMERA_TEXTS.reader);
  }
}

/** Entprellt Codes: derselbe Code wird innerhalb von {@link SCAN_DEBOUNCE_MS} nur einmal gemeldet, ein anderer sofort. */
export function createDebounce(now: () => number = () => Date.now(), windowMs: number = SCAN_DEBOUNCE_MS): (code: string) => boolean {
  const last = new Map<string, number>();
  return (code) => {
    const time = now();
    const before = last.get(code);
    last.set(code, time);
    return before === undefined || time - before >= windowMs;
  };
}
