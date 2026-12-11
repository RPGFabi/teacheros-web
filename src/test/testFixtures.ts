import type { Area, Item, Stock } from '../inventory/inventory';
import type { Damage } from '../inventory/damages';
import type { FakeCall } from './fakeHttp';

/** Gemeinsame Testdaten der Inventar-Tests ab Ticket #87 (nur synthetische Daten). */
export const RESP = { id: 'acc-resp', login_name: 'frau.sommer' };
export const TEACHER = { id: 'acc-teacher', login_name: 'herr.winter' };

export const area = (id: string, name: string, over: Partial<Area> = {}): Area => ({
  id,
  name,
  kind: 'general',
  visibility: 'teachers',
  withdrawal: 'teachers',
  responsibles: [],
  access: { view: true, withdraw: true, manage_content: false },
  ...over
});
export const mine = (id: string, name: string, over: Partial<Area> = {}) => area(id, name, { responsibles: [RESP], access: { view: true, withdraw: true, manage_content: true }, ...over });
export const viewOnly = (id: string, name: string) => area(id, name, { withdrawal: 'managers', access: { view: true, withdraw: false, manage_content: false } });

export const item = (id: string, number: string, name: string, areaRef: Area, over: Partial<Item> = {}): Item => ({
  id,
  number,
  name,
  description: null,
  area: { id: areaRef.id, name: areaRef.name, kind: areaRef.kind },
  location: null,
  status: 'present',
  discarded_on: null,
  discard_reason: null,
  ...over
});

export const stock = (id: string, name: string, areaRef: Area, over: Partial<Stock> = {}): Stock => ({
  id,
  name,
  unit: 'g',
  quantity: '10',
  minimum: null,
  below_minimum: false,
  description: null,
  area: { id: areaRef.id, name: areaRef.name, kind: areaRef.kind },
  location: null,
  ...over
});

export const damage = (id: string, it: Item, description: string, over: Partial<Damage> = {}): Damage => ({
  id,
  description,
  status: 'open',
  reported_on: '2026-12-01',
  reported_by: TEACHER,
  repaired_on: null,
  repaired_by: null,
  area: it.area,
  subject: { id: it.id, kind: 'item', number: it.number, name: it.name },
  loan_id: null,
  ...over
});

export const paged = <K extends string, T>(key: K, rows: T[]) => ({ [key]: rows, page: 1, per_page: 25, total: rows.length }) as Record<K, T[]> & { page: number; per_page: number; total: number };
export const posts = (calls: FakeCall[], url: string) => calls.filter((c) => c.method === 'POST' && c.url === url);
