/**
 * Helper compartilhado de estilos e ajustes rápidos inspirados no motor PhotoCraft
 * (Drop Shadow, Outer Glow, Contorno/Stroke e Ajustes de Brilho, Contraste e Saturação).
 */
export interface PhotoCraftFilterOptions {
  brightness?: number; // 100 = padrão
  contrast?: number;   // 100 = padrão
  saturate?: number;   // 100 = padrão
  dropShadow?: boolean;
  shadowOpacity?: number;
  outerGlow?: boolean;
  outerGlowColor?: string;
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

  if (opts.outerGlow) {
    const gc = opts.outerGlowColor || "rgba(255, 255, 255, 0.78)";
    parts.push(`drop-shadow(0 0 10px ${gc})`);
  }

  const shadowOpacity = Math.max(0, Math.min(1, opts.shadowOpacity ?? 1));
  if (opts.dropShadow && shadowOpacity > 0) {
    parts.push(
      `drop-shadow(0 6px 12px rgba(0, 0, 0, ${0.45 * shadowOpacity}))`,
      `drop-shadow(0 12px 22px rgba(0, 0, 0, ${0.75 * shadowOpacity}))`,
      `drop-shadow(-4px 4px 10px rgba(0, 0, 0, ${0.55 * shadowOpacity}))`
    );
  }

  return parts.length > 0 ? parts.join(" ") : undefined;
}

/**
 * Preset automático PhotoCraft para destacar embalagens sobrepostas ou sobre fundos escuros.
 */
export const PHOTOCRAFT_AUTO_HIGHLIGHT = {
  photoDropShadow: true,
  photoOuterGlow: false,
  photoContrast: 108,
  photoSaturate: 108,
} as const;

/**
 * Abre o Conta-Gotas nativo do navegador (EyeDropper API, estilo PhotoCraft)
 * para capturar qualquer cor diretamente da tela/arte.
 */
export async function pickColorWithEyeDropper(
  onPicked: (hex: string) => void,
  fallbackInput?: HTMLInputElement | null
): Promise<void> {
  const win = typeof window !== "undefined" ? (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }) : null;
  if (win?.EyeDropper) {
    try {
      const dropper = new win.EyeDropper();
      const res = await dropper.open();
      if (res?.sRGBHex) {
        onPicked(res.sRGBHex);
        return;
      }
    } catch {
      // Usuário cancelou com Esc — não precisa abrir fallback
      return;
    }
  }
  fallbackInput?.click();
}
