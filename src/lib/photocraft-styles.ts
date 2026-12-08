/**
 * Helper compartilhado de estilos e ajustes rápidos inspirados no motor PhotoCraft
 * (Drop Shadow, Contorno/Stroke e Ajustes de Brilho, Contraste e Saturação).
 */
export interface PhotoCraftFilterOptions {
  brightness?: number; // 100 = padrão
  contrast?: number;   // 100 = padrão
  saturate?: number;   // 100 = padrão
  dropShadow?: boolean;
  strokeWidth?: number;
  strokeColor?: string;
}

export function buildPhotoCraftFilter(opts?: PhotoCraftFilterOptions): string | undefined {
  if (!opts) return undefined;
  const parts: string[] = [];

  if (opts.brightness !== undefined && opts.brightness !== 100) {
    parts.push(`brightness(${Math.max(30, Math.min(200, opts.brightness))}%)`);
  }
  if (opts.contrast !== undefined && opts.contrast !== 100) {
    parts.push(`contrast(${Math.max(30, Math.min(200, opts.contrast))}%)`);
  }
  if (opts.saturate !== undefined && opts.saturate !== 100) {
    parts.push(`saturate(${Math.max(0, Math.min(250, opts.saturate))}%)`);
  }

  const sw = opts.strokeWidth ?? 0;
  if (sw > 0) {
    const sc = opts.strokeColor || "#FFFFFF";
    const px = Math.min(8, Math.max(1, sw));
    parts.push(
      `drop-shadow(${px}px 0 0 ${sc})`,
      `drop-shadow(-${px}px 0 0 ${sc})`,
      `drop-shadow(0 ${px}px 0 ${sc})`,
      `drop-shadow(0 -${px}px 0 ${sc})`
    );
  }

  if (opts.dropShadow) {
    parts.push("drop-shadow(0 6px 12px rgba(0, 0, 0, 0.42))");
  }

  return parts.length > 0 ? parts.join(" ") : undefined;
}
