import home from '@/assets/banners/home.asset.json';
import mobile from '@/assets/banners/mobile.asset.json';
import story from '@/assets/banners/story.asset.json';

export type BannerFormat = 'home' | 'mobile' | 'story' | 'encarte';
export type BannerGroup = 'limpeza' | 'alimentos';
export type NeonTone = 'red' | 'cyan' | 'gold' | 'green' | 'pink';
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
}
export interface BannerDocument {
  version: 1; format: BannerFormat; group: BannerGroup; background: string; layers: BannerLayer[];
  plateEnabled: boolean; plateTitle: string; plateSubtitle: string; plateTone: NeonTone;
  footerEnabled: boolean; start: string; end: string; replaceTemplateText: boolean;
}
export function createBannerDocument(format: BannerFormat, group: BannerGroup): BannerDocument {
  return { version: 1, format, group, background: BANNER_FORMATS[format].background, layers: [],
    plateEnabled: format !== 'encarte', plateTitle: format === 'story' ? 'PRODUTO' : 'PRODUTOS',
    plateSubtitle: format === 'story' ? 'MARCA' : group === 'limpeza' ? 'LIMPEZA E HIGIENE' : 'ALIMENTOS E USO DOMÉSTICO',
    plateTone: 'red', footerEnabled: format === 'story', start: '', end: '', replaceTemplateText: true };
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
  next[index] = other; next[target] = item; return next;
}
export function bannerPhotoLayer(id: string, name: string, src: string, aspect: number, format: BannerFormat, index: number): BannerLayer {
  const podium = BANNER_FORMATS[format].podium;
  const height = podium.height; const width = Math.min(podium.width, height * Math.max(.05, aspect));
  const actualHeight = width / Math.max(.05, aspect);
  return { id, kind: 'photo', name, src, originalSrc: src, text: '', subtitle: '', tone: 'red', visible: true, flip: false,
    x: podium.x + (index % 4) * width * .65, y: podium.y - actualHeight, width, height: actualHeight };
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
