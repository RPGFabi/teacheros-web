import { useEffect, useState } from 'react';
import { FormField, Select } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import type { StorageLocation } from './inventory';

/**
 * Auswahl eines Lagerorts des Bereichs (optional). Lädt die Lagerorte des Bereichs selbst; ohne Bereich gibt es keine Auswahl.
 * Wechselt der Bereich, passt der gewählte Lagerort nicht mehr und wird geleert.
 */
export default function LocationSelect({ apiClient, areaId, value, onChange, id }: { apiClient: AxiosInstance; areaId: string; value: string; onChange: (id: string) => void; id: string }) {
  const [locations, setLocations] = useState<StorageLocation[]>([]);

  useEffect(() => {
    let cancelled = false;
    if (areaId === '') {
      setLocations([]);
      return;
    }
    apiClient
      .get<{ locations: StorageLocation[] }>('/api/inventory/locations', { params: { area_id: areaId } })
      .then((response) => !cancelled && setLocations(response.data.locations))
      .catch(() => !cancelled && setLocations([]));
    return () => {
      cancelled = true;
    };
  }, [apiClient, areaId]);

  return (
    <FormField label="Lagerort (optional)" htmlFor={id}>
      <Select
        id={id}
        value={locations.some((l) => l.id === value) ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        options={[{ value: '', label: 'Kein Lagerort' }, ...locations.map((l) => ({ value: l.id, label: l.name }))]}
      />
    </FormField>
  );
}
