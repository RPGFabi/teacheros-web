import { canEncodeCode128, code128Modules } from './code128';

/** Ruhezone links und rechts in Modulen (Code 128 verlangt mindestens 10). */
export const QUIET_ZONE_MODULES = 10;

interface Props {
  value: string;
  /** Höhe der Zeichnung in einer CSS-Länge, z. B. `15mm` (Breite folgt dem Platz). */
  height?: string;
  className?: string;
}

/**
 * Strichcode Code 128 als SVG (Ticket #88, eigener Renderer {@link code128Modules}): Balken mit ganzzahligen Modulbreiten und
 * Ruhezone, damit der Druck scharf bleibt und Scanner ihn lesen. Ein Code mit Zeichen außerhalb von ASCII 32 bis 126 lässt sich
 * nicht darstellen; dann steht nur der Hinweis da, die Nummer zeigt der Aufrufer ohnehin lesbar an.
 */
export default function Code128Barcode({ value, height = '15mm', className }: Props) {
  if (!canEncodeCode128(value)) {
    return <span className={className}>Kein Strichcode darstellbar</span>;
  }
  const modules = code128Modules(value);
  const total = modules.length + 2 * QUIET_ZONE_MODULES;
  const bars: Array<{ x: number; width: number }> = [];
  for (let i = 0; i < modules.length; ) {
    if (modules[i] === '1') {
      let j = i;
      while (modules[j] === '1') j++;
      bars.push({ x: i + QUIET_ZONE_MODULES, width: j - i });
      i = j;
    } else {
      i++;
    }
  }
  return (
    <svg
      role="img"
      aria-label={`Strichcode ${value}`}
      data-barcode-value={value}
      className={className}
      viewBox={`0 0 ${total} 10`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      style={{ width: '100%', height }}
    >
      {bars.map((bar) => (
        <rect key={bar.x} x={bar.x} y={0} width={bar.width} height={10} fill="#000" />
      ))}
    </svg>
  );
}
