import {
  removePhotoBackgroundWithRembg,
  removePhotoBackgroundWithLocalAi,
} from "@/lib/encarte-semanal-photos";

export { PHOTOCRAFT_AUTO_HIGHLIGHT } from "@/lib/photocraft-styles";

export interface RecorteHandoffItem {
  id: string;
  code?: string;
  name?: string;
  image: string;
  secondaryImage?: string;
}

/**
 * Núcleo único de remoção inteligente de fundo usado por Validade, Semanal e /recorte.
 * Tenta isnet-general-use → birefnet-general → IA local do navegador.
 */
export async function removePhotoBgSmart(imageSrc: string): Promise<string | null> {
  if (!imageSrc) return null;
  const rembg =
    (await removePhotoBackgroundWithRembg(imageSrc, "isnet-general-use")) ||
    (await removePhotoBackgroundWithRembg(imageSrc, "birefnet-general"));
  if (rembg?.dataUrl) return rembg.dataUrl;
  return await removePhotoBackgroundWithLocalAi(imageSrc);
}

/**
 * Prepara o handoff em memória para o Estúdio de Recorte (/recorte) sem estourar
 * o limite de 5MB do localStorage.
 */
export function stageRecorteHandoff(items: RecorteHandoffItem[]): void {
  if (typeof window === "undefined") return;
  (window as unknown as Record<string, unknown>)['__RECORTE_HANDOFF__'] = items;
}

/**
 * Lê e consome os recortes aplicados ao retornar do Estúdio de Recorte (/recorte).
 */
export function consumeRecorteApplied():
  | Map<string, { primary?: string; secondary?: string }>
  | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    __RECORTE_APPLIED__?: Map<string, { primary?: string; secondary?: string }>;
  };
  const applied = win.__RECORTE_APPLIED__;
  if (!applied || !(applied instanceof Map) || applied.size === 0) return null;
  delete win.__RECORTE_APPLIED__;
  return applied;
}
