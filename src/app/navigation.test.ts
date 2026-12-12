import { describe, expect, it } from 'vitest';
import { relatedFor } from './navigation';
import { portals } from './routes';

const only = (...ids: string[]) => portals.filter((p) => ids.includes(p.id));

describe('Querverweise der Verwaltungsseiten (Ticket #116)', () => {
  it('zeigt unter Konten die Rollen und die Schüler/innen in der Reihenfolge des Designs', () => {
    expect(relatedFor('accounts', only('accounts', 'roles', 'students')).map((p) => p.label)).toEqual(['Rollen', 'Schüler/innen']);
  });

  it('lässt Bereiche weg, die das Konto nicht sieht', () => {
    expect(relatedFor('accounts', only('accounts', 'students')).map((p) => p.id)).toEqual(['students']);
    expect(relatedFor('students', only('students'))).toEqual([]);
  });

  it('hat für Seiten ohne Querverweise und für „Mehr“ keine', () => {
    expect(relatedFor('more', portals)).toEqual([]);
    expect(relatedFor('inventory', portals)).toEqual([]);
  });
});
