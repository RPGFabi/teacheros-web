import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CameraScanner from './CameraScanner';
import { CAMERA_TEXTS, CameraError, createDebounce, openCamera, SCAN_FORMATS, SCAN_INTERVAL_MS, type CameraStream, type CodeReader } from './camera';

function fakeCamera() {
  const close = vi.fn();
  const camera: CameraStream = { stream: {} as MediaStream, close };
  return { camera, close };
}

describe('CameraScanner', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: () => Promise.resolve() });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('startet die Kamera erst auf Knopfdruck, lädt den Leser dann, meldet Codes und gibt die Kamera beim Schließen frei', async () => {
    const { camera, close } = fakeCamera();
    const open = vi.fn().mockResolvedValue(camera);
    const reads = [['10000007'], [], ['10000014']];
    const read = vi.fn(async () => reads.shift() ?? []);
    const load = vi.fn().mockResolvedValue({ read } satisfies CodeReader);
    const onScan = vi.fn();
    render(<CameraScanner onScan={onScan} open={open} load={load} />);
    expect(open).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Kamera starten' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SCAN_INTERVAL_MS * 4);
    });

    expect(screen.getByLabelText('Kamerabild')).toBeInTheDocument();
    expect(onScan.mock.calls.map((c) => c[0])).toEqual(['10000007', '10000014']);

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Kamera schließen' }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Kamera starten' })).toBeInTheDocument();
  });

  it('meldet denselben Code vor der Kamera nur einmal', async () => {
    const { camera } = fakeCamera();
    const read = vi.fn(async () => ['10000007']);
    const onScan = vi.fn();
    render(<CameraScanner onScan={onScan} open={async () => camera} load={async () => ({ read })} />);

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Kamera starten' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SCAN_INTERVAL_MS * 6);
    });

    expect(read.mock.calls.length).toBeGreaterThan(2);
    expect(onScan).toHaveBeenCalledTimes(1);
  });

  it('gibt die Kamera frei, wenn der Baustein verschwindet', async () => {
    const { camera, close } = fakeCamera();
    const { unmount } = render(<CameraScanner onScan={() => undefined} open={async () => camera} load={async () => ({ read: async () => [] })} />);
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Kamera starten' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SCAN_INTERVAL_MS);
    });

    unmount();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('zeigt bei verweigerter Erlaubnis eine klare Meldung und lässt die Eingabe offen', async () => {
    const open = vi.fn().mockRejectedValue(new CameraError(CAMERA_TEXTS.denied));
    render(<CameraScanner onScan={() => undefined} open={open} load={async () => ({ read: async () => [] })} />);

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Kamera starten' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Der Zugriff auf die Kamera wurde nicht erlaubt.');
    expect(screen.getByRole('button', { name: 'Kamera starten' })).toBeEnabled();
  });

  it('öffnet die Kamera nicht, wenn der Leser nicht lädt, und zeigt die Meldung', async () => {
    const open = vi.fn();
    render(<CameraScanner onScan={() => undefined} open={open} load={vi.fn().mockRejectedValue(new CameraError(CAMERA_TEXTS.reader))} />);

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Kamera starten' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Strichcode-Leser');
    expect(open).not.toHaveBeenCalled();
  });

  it('gibt eine Kamera frei, die erst nach dem Verlassen der Seite aufgeht', async () => {
    const { camera, close } = fakeCamera();
    let finishOpen: (c: CameraStream) => void = () => undefined;
    const { unmount } = render(<CameraScanner onScan={() => undefined} open={() => new Promise<CameraStream>((resolve) => (finishOpen = resolve))} load={async () => ({ read: async () => [] })} />);
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Kamera starten' }));

    unmount();
    await act(async () => {
      finishOpen(camera);
    });

    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('Kamera-Hilfen', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('liest mindestens Code 128, EAN-13, EAN-8 und Code 39', () => {
    expect(SCAN_FORMATS).toEqual(expect.arrayContaining(['code_128', 'ean_13', 'ean_8', 'code_39']));
  });

  it('entprellt denselben Code, lässt andere durch und gibt ihn nach der Frist wieder frei', () => {
    let time = 1000;
    const accept = createDebounce(() => time, 2500);

    expect([accept('A'), accept('A'), accept('B')]).toEqual([true, false, true]);
    time += 2400;
    expect(accept('A')).toBe(false);
    time += 2600;
    expect(accept('A')).toBe(true);
  });

  it('nennt ohne Kamera-Schnittstelle und ohne Erlaubnis klare Gründe', async () => {
    vi.stubGlobal('navigator', {});
    await expect(openCamera()).rejects.toThrow(CAMERA_TEXTS.unsupported);

    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })) } });
    await expect(openCamera()).rejects.toThrow(CAMERA_TEXTS.denied);

    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => Promise.reject(Object.assign(new Error('x'), { name: 'NotFoundError' })) } });
    await expect(openCamera()).rejects.toThrow(CAMERA_TEXTS.notFound);
  });

  it('öffnet die Rückkamera ohne Ton und gibt jeden Strom über close frei', async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }, { stop }] });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    const camera = await openCamera();
    camera.close();

    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    expect(stop).toHaveBeenCalledTimes(2);
  });
});
