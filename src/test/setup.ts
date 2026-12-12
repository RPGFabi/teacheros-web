import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom implementiert Scrollen nicht; der Rahmen setzt es bei Navigation auf den Seitenanfang.
window.scrollTo = vi.fn();

afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); });

// jsdom kennt Blob.arrayBuffer() nicht (Schuelerimport, Ticket #21); Browser schon.
if (typeof Blob.prototype.arrayBuffer !== 'function') {
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}
