import { describe, expect, it } from 'vitest';
import { inventoryLinkUrl, readInventoryLink } from './qr';

describe('QR-Link des Inventars', () => {
  it('enthaelt nur die Kennung: Bestand mit Kennung, Einzelstueck mit Nummer', () => {
    expect(inventoryLinkUrl('https://schule.example', { kind: 'stock', key: '5f1c' })).toBe('https://schule.example/inventar/bestand/5f1c');
    expect(inventoryLinkUrl('https://schule.example/', { kind: 'item', key: '10000007' })).toBe('https://schule.example/inventar/stueck/10000007');
    expect(inventoryLinkUrl('http://localhost:5173', { kind: 'item', key: 'A B/1' })).toBe('http://localhost:5173/inventar/stueck/A%20B%2F1');
  });

  it('liest den Link aus der Adresse und kennt andere Adressen nicht', () => {
    expect(readInventoryLink({ pathname: '/inventar/bestand/5f1c' })).toEqual({ kind: 'stock', key: '5f1c' });
    expect(readInventoryLink({ pathname: '/inventar/stueck/10000007/' })).toEqual({ kind: 'item', key: '10000007' });
    expect(readInventoryLink({ pathname: '/inventar/stueck/A%20B%2F1' })).toEqual({ kind: 'item', key: 'A B/1' });
    for (const pathname of ['/', '/einladung', '/inventar', '/inventar/bestand', '/inventar/geraet/1', '/inventar/bestand/a/b', '/inventar/bestand/%E0%A4%A']) {
      expect(readInventoryLink({ pathname })).toBeNull();
    }
  });
});
