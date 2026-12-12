import { describe, expect, it } from 'vitest';
import { inventorySections } from './inventorySections';
import { groupSections, sectionGroups, type InventorySection } from './sections';

const section = (id: string, group: InventorySection['group']): InventorySection => ({ id, label: id, group, render: () => null });

describe('Gruppen des Portals Inventar und Einkauf (Ticket #121)', () => {
  it('kennt genau die Gruppen Inventar und Einkauf in dieser Reihenfolge', () => {
    expect(sectionGroups.map((g) => [g.id, g.label])).toEqual([['inventory', 'Inventar'], ['purchasing', 'Einkauf']]);
  });

  it('ordnet alle bisherigen Abschnitte dem Inventar zu', () => {
    expect(inventorySections.every((s) => s.group === 'inventory')).toBe(true);
  });

  it('gruppiert in fester Gruppenreihenfolge, behaelt die Reihenfolge je Gruppe und laesst leere Gruppen weg', () => {
    const list = [section('budget', 'purchasing'), section('items', 'inventory'), section('wishes', 'purchasing'), section('stocks', 'inventory')];

    expect(groupSections(list).map((g) => [g.label, g.sections.map((s) => s.id)])).toEqual([
      ['Inventar', ['items', 'stocks']],
      ['Einkauf', ['budget', 'wishes']]
    ]);
    expect(groupSections([section('items', 'inventory')]).map((g) => g.id)).toEqual(['inventory']);
    expect(groupSections([])).toEqual([]);
  });
});
