import home from '@/assets/banners/home.asset.json';
import mobile from '@/assets/banners/mobile.asset.json';
import story from '@/assets/banners/story.asset.json';

export type BannerFormat = 'home' | 'mobile' | 'story' | 'encarte';
export type BannerGroup = 'limpeza' | 'alimentos';
export type NeonTone = 'red' | 'cyan' | 'gold' | 'green' | 'pink';
export type PodiumPresetId = 'stairs' | 'linear' | 'pyramid';

export const PODIUM_SAFE_TOP_PX = 15;

export const BANNER_FORMATS = {
  home: { label: 'Home', width: 1920, height: 480, background: home.url, podium: { x: 1410, y: 250, width: 340, height: 175 } },
  mobile: { label: 'Mobile', width: 600, height: 400, background: mobile.url, podium: { x: 385, y: 217, width: 120, height: 145 } },
  story: { label: 'Story', width: 1080, height: 1920, background: story.url, podium: { x: 215, y: 1180, width: 250, height: 480 } },
  encarte: { label: 'Encarte + selo', width: 1080, height: 1920, background: '', podium: { x: 250, y: 750, width: 250, height: 350 } },
} as const;
export const NEON_TONES: NeonTone[] = ['red', 'cyan', 'gold', 'green', 'pink'];
export interface BannerLayer {
  id: string; kind: 'photo' | 'neon'; name: string; x: number; y: number; width: number; height: number;
  src: string; originalSrc: string; text: string; subtitle: string; tone: NeonTone; visible: boolean; flip: boolean;
  hasManualNudge?: boolean; aspect?: number; slotZ?: number; sizeHint?: string;
}
export interface PodiumZonePct {
  centerXPct: number;
  spanXPct: number;
  floorLowPct: number;
  floorMidPct: number;
  floorHighPct: number;
  baseHeightPct: number;
  maxWidthPct: number;
}

export interface BannerDocument {
  version: 1; format: BannerFormat; group: BannerGroup; background: string; layers: BannerLayer[];
  plateEnabled: boolean; plateTitle: string; plateSubtitle: string; plateTone: NeonTone;
  footerEnabled: boolean; start: string; end: string; replaceTemplateText: boolean;
  podiumPreset?: PodiumPresetId; podiumSpacing?: number; podiumEqualized?: boolean;
  customPodium?: PodiumZonePct;
}
export function createBannerDocument(format: BannerFormat, group: BannerGroup): BannerDocument {
  return { version: 1, format, group, background: BANNER_FORMATS[format].background, layers: [],
    plateEnabled: format !== 'encarte', plateTitle: format === 'story' ? 'PRODUTO' : 'PRODUTOS',
    plateSubtitle: format === 'story' ? 'MARCA' : group === 'limpeza' ? 'LIMPEZA E HIGIENE' : 'ALIMENTOS E USO DOMÉSTICO',
    plateTone: 'red', footerEnabled: format === 'story', start: '', end: '', replaceTemplateText: true,
    podiumPreset: 'stairs', podiumSpacing: 1, podiumEqualized: true };
}
export function bannerFooter(start: string, end: string): string {
  const format = (value: string) => { const parts = value.split('-'); return parts.length === 3 ? `${parts[2]}/${parts[1]}` : value || '[X]'; };
  return `Oferta válida do dia ${format(start)} até ${end ? format(end) : '[Y]'}\nou enquanto durarem os estoques promocionais.`;
}
export function moveBannerLayer(layers: BannerLayer[], id: string, direction: 'front' | 'back'): BannerLayer[] {
  const index = layers.findIndex(layer => layer.id === id);
  const target = direction === 'front' ? index + 1 : index - 1;
  if (index < 0 || target < 0 || target >= layers.length) return layers;
  const next = [...layers]; const item = next[index]; const other = next[target];
  if (!item || !other) return layers;
  next[index] = other; next[target] = { ...item, hasManualNudge: true }; return next;
}
export function bannerPhotoLayer(id: string, name: string, src: string, aspect: number, format: BannerFormat, index: number): BannerLayer {
  const safeAspect = Math.max(.05, aspect);
  const podium = BANNER_FORMATS[format].podium;
  const height = podium.height; const width = Math.min(podium.width, height * safeAspect);
  const actualHeight = width / safeAspect;
  return { id, kind: 'photo', name, src, originalSrc: src, text: '', subtitle: '', tone: 'red', visible: true, flip: false,
    aspect: safeAspect, hasManualNudge: false, slotZ: 20,
    x: podium.x + (index % 4) * width * .65, y: Math.max(PODIUM_SAFE_TOP_PX, podium.y - actualHeight), width, height: actualHeight };
}

export interface PodiumSlotSpec {
  xPct: number;
  floorYPct: number;
  scale: number;
  zIndex: number;
}

export function podiumZoneFromRect(
  x: number,
  y: number,
  width: number,
  height: number,
  canvasWidth: number,
  canvasHeight: number
): PodiumZonePct {
  const safeW = Math.max(40, width);
  const safeH = Math.max(24, height);
  const centerXPct = Math.max(0.1, Math.min(0.9, (x + safeW / 2) / canvasWidth));
  const spanXPct = Math.max(0.12, Math.min(0.85, (safeW * 0.85) / canvasWidth));
  const topPct = Math.max(0.15, Math.min(0.90, y / canvasHeight));
  const bottomPct = Math.max(topPct + 0.05, Math.min(0.96, (y + safeH) / canvasHeight));
  const midPct = (topPct + bottomPct) / 2;
  const baseHeightPct = Math.max(0.16, Math.min(0.45, topPct * 0.68));
  const maxWidthPct = Math.max(0.10, Math.min(0.32, (safeW / canvasWidth) * 0.42));
  return {
    centerXPct,
    spanXPct,
    floorHighPct: topPct,
    floorMidPct: midPct,
    floorLowPct: bottomPct,
    baseHeightPct,
    maxWidthPct,
  };
}

const PODIUM_ZONES: Record<BannerFormat, PodiumZonePct> = {
  home: { centerXPct: 0.79, spanXPct: 0.28, floorLowPct: 0.80, floorMidPct: 0.68, floorHighPct: 0.55, baseHeightPct: 0.38, maxWidthPct: 0.14 },
  mobile: { centerXPct: 0.75, spanXPct: 0.30, floorLowPct: 0.78, floorMidPct: 0.67, floorHighPct: 0.55, baseHeightPct: 0.36, maxWidthPct: 0.18 },
  story: { centerXPct: 0.50, spanXPct: 0.58, floorLowPct: 0.68, floorMidPct: 0.62, floorHighPct: 0.56, baseHeightPct: 0.23, maxWidthPct: 0.26 },
  encarte: { centerXPct: 0.50, spanXPct: 0.56, floorLowPct: 0.44, floorMidPct: 0.40, floorHighPct: 0.36, baseHeightPct: 0.18, maxWidthPct: 0.28 },
};

/**
 * Estima o fator de tamanho físico real do produto (0.42 a 1.28) a partir da descrição/gramatura.
 * Garante proporção fiel entre sachês (18g-25g), potes pequenos (45g-100g), médios (300g-500ml) e garrafas (1L-2L).
 */
export function parseBannerProductSizeFactor(description: string): number {
  const text = (description || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  // Procura padrões de volume/peso (ex: 500ML, 1L, 1,5L, 25G, 45G, 100G, 1KG, 5KG)
  const volMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(ML|L|LT|LITRO|LITROS|G|GR|GRAMA|GRAMAS|KG)\b/);
  if (volMatch) {
    const num = parseFloat(volMatch[1].replace(',', '.'));
    const unit = volMatch[2];
    let gramsOrMl = num;
    if (unit === 'L' || unit === 'LT' || unit === 'LITRO' || unit === 'LITROS' || unit === 'KG') {
      gramsOrMl = num * 1000;
    }
    if (gramsOrMl <= 35) return 0.42;       // Sachês minúsculos (Tang 18g-25g, gelatina 25g)
    if (gramsOrMl <= 115) return 0.56;      // Potes/pacotes pequenos (Yokitos 45g, Fermento 100g, Sabonete 85g)
    if (gramsOrMl <= 250) return 0.72;      // Caixas/pacotes médios-pequenos (Cacau 200g, Creme de leite 200g)
    if (gramsOrMl <= 400) return 0.84;      // Sachê molho 300g, Leite condensado 395g
    if (gramsOrMl <= 750) return 1.00;      // Maionese 500g, Azeite 500ml, Detergente 500ml
    if (gramsOrMl <= 1500) return 1.14;     // Garrafas 1L, pacotes 1kg
    return 1.28;                            // Garrafas 2L+, pacotes 2kg-5kg
  }

  // Fallback por palavras-chave comuns quando a descrição foi encurtada sem gramatura
  if (/\b(REFRESCO|TANG|GELATINA|TEMPERO|CALDO)\b/.test(text)) return 0.44;
  if (/\b(FERMENTO|SALGADINHO|YOKITOS|SABONETE|SNACK|BISCOITO|BOLACHA|TORRADA)\b/.test(text)) return 0.58;
  if (/\b(CACAU|CREME DE LEITE|ACHOCOLATADO)\b/.test(text)) return 0.72;
  if (/\b(MOLHO|EXTRATO|LEITE CONDENSADO|SACHE)\b/.test(text)) return 0.84;
  if (/\b(MAIONESE|AZEITE|OLEO|DETERGENTE|SHAMPOO|CONDICIONADOR|HIDRATANTE)\b/.test(text)) return 1.00;
  if (/\b(AGUA SANITARIA|AMACIANTE|DESINFETANTE|REFRIGERANTE|FARDO|ARROZ|FEIJAO|ACUCAR)\b/.test(text)) return 1.16;

  return 0.90;
}

export function getPodiumSlots(
  format: BannerFormat,
  preset: PodiumPresetId,
  count: number,
  spacing = 1.0,
  customZone?: PodiumZonePct
): PodiumSlotSpec[] {
  const zone = customZone ?? PODIUM_ZONES[format];
  const n = Math.max(1, count);
  const clampedSpacing = Math.max(0.5, Math.min(1.6, spacing));
  const halfSpan = (zone.spanXPct * clampedSpacing) / 2;

  if (preset === 'linear') {
    return Array.from({ length: n }, (_, i) => {
      const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      return {
        xPct: zone.centerXPct + t * halfSpan * (n === 2 ? 0.65 : 1),
        floorYPct: zone.floorMidPct,
        scale: n >= 4 ? 0.92 : 1.0,
        zIndex: 10 + i * 5,
      };
    });
  }

  if (preset === 'pyramid') {
    const slots: PodiumSlotSpec[] = [
      { xPct: zone.centerXPct, floorYPct: zone.floorHighPct, scale: 1.15, zIndex: 15 },
    ];
    for (let i = 1; i < n; i++) {
      const side = i % 2 === 1 ? -1 : 1;
      const tier = Math.ceil(i / 2);
      const offset = Math.min(1.15, (tier * 0.65) / Math.max(1, Math.ceil((n - 1) / 2)));
      slots.push({
        xPct: zone.centerXPct + side * halfSpan * offset,
        floorYPct: zone.floorLowPct,
        scale: tier > 1 ? 0.82 : 0.90,
        zIndex: 25 + tier * 2,
      });
    }
    return slots;
  }

  // Default: 'stairs' (Escada 3 Degraus)
  if (n === 1) {
    return [{ xPct: zone.centerXPct, floorYPct: zone.floorMidPct, scale: 1.1, zIndex: 20 }];
  }
  if (n === 2) {
    return [
      { xPct: zone.centerXPct - halfSpan * 0.45, floorYPct: zone.floorHighPct, scale: 0.90, zIndex: 10 },
      { xPct: zone.centerXPct + halfSpan * 0.50, floorYPct: zone.floorLowPct, scale: 1.05, zIndex: 30 },
    ];
  }
  if (n === 3) {
    return [
      { xPct: zone.centerXPct + 0.01, floorYPct: zone.floorHighPct, scale: 0.88, zIndex: 10 },
      { xPct: zone.centerXPct - halfSpan * 0.85, floorYPct: zone.floorMidPct, scale: 0.96, zIndex: 20 },
      { xPct: zone.centerXPct + halfSpan * 0.80, floorYPct: zone.floorLowPct, scale: 1.05, zIndex: 30 },
    ];
  }

  // 4 a 5+ produtos: distribui nos 3 degraus reais do pódio (topo atrás, meio nas laterais, frente embaixo)
  const stepPositions: PodiumSlotSpec[] = [
    { xPct: zone.centerXPct, floorYPct: zone.floorHighPct, scale: 1.0, zIndex: 10 },
    { xPct: zone.centerXPct - halfSpan * 0.72, floorYPct: zone.floorMidPct, scale: 0.96, zIndex: 20 },
    { xPct: zone.centerXPct + halfSpan * 0.72, floorYPct: zone.floorMidPct, scale: 0.96, zIndex: 22 },
    { xPct: zone.centerXPct - halfSpan * 0.38, floorYPct: zone.floorLowPct, scale: 0.94, zIndex: 30 },
    { xPct: zone.centerXPct + halfSpan * 0.38, floorYPct: zone.floorLowPct, scale: 0.94, zIndex: 32 },
  ];
  if (n <= stepPositions.length) {
    return stepPositions.slice(0, n);
  }
  return Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * 2 - 1;
    const stepFrac = i / (n - 1);
    const floorYPct = zone.floorHighPct + (zone.floorLowPct - zone.floorHighPct) * stepFrac;
    return {
      xPct: zone.centerXPct + t * halfSpan,
      floorYPct,
      scale: 0.88 + 0.14 * stepFrac,
      zIndex: 10 + Math.round(stepFrac * 20),
    };
  });
}

export function layoutPodiumLayers(
  layers: BannerLayer[],
  format: BannerFormat,
  preset: PodiumPresetId = 'stairs',
  options?: { spacing?: number; equalizeHeights?: boolean; forceAll?: boolean; customZone?: PodiumZonePct }
): BannerLayer[] {
  const size = BANNER_FORMATS[format];
  const zone = options?.customZone ?? PODIUM_ZONES[format];
  const spacing = options?.spacing ?? 1.0;
  const equalize = options?.equalizeHeights ?? true;
  const forceAll = options?.forceAll ?? false;

  const photoLayers = layers.filter(l => l.kind === 'photo');
  if (photoLayers.length === 0) return layers;

  const manualLayers = forceAll ? [] : photoLayers.filter(l => l.hasManualNudge);
  const autoLayersRaw = forceAll ? photoLayers : photoLayers.filter(l => !l.hasManualNudge);

  // Ordena produtos maiores (ex: 1L / 500g) para os degraus de trás e menores (ex: 25g) para a frente
  const autoLayers =
    preset === 'stairs' || preset === 'pyramid'
      ? [...autoLayersRaw].sort(
          (a, b) =>
            parseBannerProductSizeFactor(b.sizeHint || b.name) -
            parseBannerProductSizeFactor(a.sizeHint || a.name)
        )
      : autoLayersRaw;

  const slots = getPodiumSlots(format, preset, photoLayers.length, spacing, zone);

  // Aloca os itens automáticos nos primeiros slots livres (evitando colisão com itens manuais)
  const usedSlotIndices = new Set<number>();
  for (const ml of manualLayers) {
    const mlCenterPct = (ml.x + ml.width / 2) / size.width;
    let bestIdx = 0;
    let bestDist = Infinity;
    slots.forEach((s, idx) => {
      if (usedSlotIndices.has(idx)) return;
      const d = Math.abs(s.xPct - mlCenterPct);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    usedSlotIndices.add(bestIdx);
  }

  const freeSlots = slots.filter((_, idx) => !usedSlotIndices.has(idx));
  const updatedById = new Map<string, BannerLayer>();

  autoLayers.forEach((layer, autoIdx) => {
    const slot = freeSlots[autoIdx] ?? slots[autoIdx % slots.length];
    const aspect = Math.max(.05, layer.aspect || (layer.width / Math.max(1, layer.height)));
    const sizeFactor = parseBannerProductSizeFactor(layer.sizeHint || layer.name);

    // Só aplica leve boost vertical em garrafas altas/médias, nunca em itens pequenos (sachês/potes 100g)
    const aspectBoost = sizeFactor >= 0.85 && aspect < 0.60 ? 1.08 : aspect > 1.30 ? 0.92 : 1.0;
    let targetH = size.height * zone.baseHeightPct * slot.scale * sizeFactor * aspectBoost;
    let targetW = targetH * aspect;

    // Normalização visual para formatos extremos
    const maxSlotW = size.width * zone.maxWidthPct * (equalize ? 1.05 : 1.25);
    if (targetW > maxSlotW) {
      targetW = maxSlotW;
      targetH = targetW / aspect;
    }

    const floorY = size.height * slot.floorYPct;
    let y = floorY - targetH;

    // Blindagem BUG 3: Clamping de margem superior segura (nunca cortar acima de top: 15px)
    if (y < PODIUM_SAFE_TOP_PX) {
      const safeH = Math.max(24, floorY - PODIUM_SAFE_TOP_PX);
      targetH = safeH;
      targetW = targetH * aspect;
      y = PODIUM_SAFE_TOP_PX;
    }

    // Clamp horizontal dentro do canvas
    const rawX = size.width * slot.xPct - targetW / 2;
    const x = Math.max(8, Math.min(size.width - targetW - 8, rawX));

    updatedById.set(layer.id, {
      ...layer,
      aspect,
      x,
      y,
      width: targetW,
      height: targetH,
      slotZ: slot.zIndex,
      hasManualNudge: false,
    });
  });

  // Mantém z-index natural da perspectiva (slotZ menor = trás, slotZ maior = frente)
  const resolvedPhotos = photoLayers.map(l => updatedById.get(l.id) ?? l);
  if (manualLayers.length === 0) {
    resolvedPhotos.sort((a, b) => (a.slotZ ?? 20) - (b.slotZ ?? 20));
  }
  const neonLayers = layers.filter(l => l.kind !== 'photo');
  return [...resolvedPhotos, ...neonLayers];
}
export function bannerNeonLayer(id: string, format: BannerFormat): BannerLayer {
  const size = BANNER_FORMATS[format]; const width = size.width * (format === 'home' ? .23 : .65);
  return { id, kind: 'neon', name: 'Selo neon', src: '', originalSrc: '', text: 'DESCONTO ESPECIAL', subtitle: 'SOMENTE HOJE',
    tone: 'red', visible: true, flip: false, x: size.width * .15, y: size.height * .45, width, height: width * .36 };
}
export interface BannerHistory { past: BannerDocument[]; present: BannerDocument; future: BannerDocument[] }
export function bannerChange(history: BannerHistory, next: BannerDocument): BannerHistory {
  if (JSON.stringify(next) === JSON.stringify(history.present)) return history;
  return { past: [...history.past, history.present].slice(-80), present: next, future: [] };
}
export function bannerUndo(history: BannerHistory): BannerHistory {
  const present = history.past.at(-1); if (!present) return history;
  return { past: history.past.slice(0, -1), present, future: [history.present, ...history.future] };
}
export function bannerRedo(history: BannerHistory): BannerHistory {
  const present = history.future[0]; if (!present) return history;
  return { past: [...history.past, history.present], present, future: history.future.slice(1) };
}

// Read/write only this database. Flyer storage is never mutated.
const DB_NAME = 'cescom_banner_drafts_v1';
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('drafts');
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(new Error('Não foi possível abrir os rascunhos.'));
  });
}
export async function readBannerDraft(format: BannerFormat, group: BannerGroup): Promise<BannerDocument> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts'); const req = tx.objectStore('drafts').get(`${group}:${format}`);
    req.onsuccess = () => resolve(req.result?.version === 1 ? req.result as BannerDocument : createBannerDocument(format, group));
    req.onerror = () => reject(new Error('Não foi possível ler o rascunho.')); tx.oncomplete = () => db.close();
  });
}
export async function saveBannerDraft(doc: BannerDocument): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite'); tx.objectStore('drafts').put(doc, `${doc.group}:${doc.format}`);
    tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => { db.close(); reject(new Error('Não foi possível salvar o rascunho.')); };
  });
}
