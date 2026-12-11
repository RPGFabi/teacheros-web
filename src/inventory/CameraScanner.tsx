import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@hoelzle/react-ui';
import { CameraError, CAMERA_TEXTS, createDebounce, loadReader, openCamera, SCAN_INTERVAL_MS, type CameraStream, type CodeReader } from './camera';

interface Props {
  /** Derselbe Rückruf wie beim Eingabefeld ({@link ScanInput}); wird je erkanntem, entprelltem Code aufgerufen. */
  onScan: (code: string) => void;
  disabled?: boolean;
  /** Nur für Tests: die Kamera und der Leser. */
  open?: () => Promise<CameraStream>;
  load?: () => Promise<CodeReader>;
  /** Nur für Tests: Zeitgeber der Entprellung. */
  now?: () => number;
}

/**
 * Kamera-Scan neben dem Eingabefeld der Ausgabe (Ticket #89): „Kamera starten“ öffnet die Rückkamera, der Leser (erst dann
 * geladen) sucht im Bild nach Strichcodes und meldet jeden an `onScan`, derselbe Code höchstens alle paar Sekunden. „Kamera
 * schließen“, das Ausblenden des Bausteins und das Verlassen der Seite geben die Kamera frei. Ohne Kamera oder Erlaubnis steht
 * eine klare Meldung da; Eingabefeld und Handscanner bleiben nutzbar.
 */
export default function CameraScanner({ onScan, disabled = false, open = openCamera, load = loadReader, now }: Props) {
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraRef = useRef<CameraStream | null>(null);
  const runRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const release = useCallback(() => {
    runRef.current += 1;
    cameraRef.current?.close();
    cameraRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => release, [release]);
  useEffect(() => {
    if (disabled) {
      release();
      setActive(false);
    }
  }, [disabled, release]);

  const readerRef = useRef<CodeReader | null>(null);

  const start = async () => {
    setProblem(null);
    setStarting(true);
    const run = ++runRef.current;
    try {
      // Erst der Leser, dann die Kamera: scheitert das Laden, wurde keine Kamera geöffnet, die sich freigeben ließe.
      const reader = await load();
      const camera = await open();
      if (run !== runRef.current) {
        camera.close();
        return;
      }
      cameraRef.current = camera;
      readerRef.current = reader;
      setActive(true);
    } catch (err) {
      if (run === runRef.current) {
        setProblem(err instanceof CameraError ? err.message : CAMERA_TEXTS.failed);
        setActive(false);
      }
    } finally {
      if (run === runRef.current) setStarting(false);
    }
  };

  // Sobald das Kamerabild eingeblendet ist: Strom anschließen und im Takt nach Codes suchen.
  useEffect(() => {
    const video = videoRef.current;
    const camera = cameraRef.current;
    const reader = readerRef.current;
    if (!active || video === null || camera === null || reader === null) return undefined;
    const run = runRef.current;
    const accept = createDebounce(now);
    video.srcObject = camera.stream;
    void video.play?.()?.catch?.(() => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (run !== runRef.current) return;
      try {
        for (const code of await reader.read(video)) {
          if (run === runRef.current && accept(code)) onScanRef.current(code);
        }
      } catch {
        // Ein Bild ohne Code ist kein Fehler; der nächste Versuch kommt.
      }
      if (run === runRef.current) timer = setTimeout(() => void tick(), SCAN_INTERVAL_MS);
    };
    void tick();
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [active, now]);

  const stop = () => {
    release();
    setActive(false);
    setStarting(false);
  };

  return (
    <div className="camera-scanner">
      {!active && (
        <Button type="button" variant="secondary" disabled={disabled || starting} onClick={() => void start()}>
          {starting ? 'Kamera wird gestartet …' : 'Kamera starten'}
        </Button>
      )}
      {active && (
        <>
          <video ref={videoRef} aria-label="Kamerabild" muted playsInline style={{ width: '100%', maxWidth: '24rem' }} />
          <p>
            <Button type="button" variant="secondary" onClick={stop}>Kamera schließen</Button>
          </p>
        </>
      )}
      {problem !== null && <p role="alert">{problem}</p>}
    </div>
  );
}
