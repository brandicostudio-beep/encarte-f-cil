/**
 * Gerenciador de armazenamento no navegador para o Encarte Semanal.
 * Salva o modelo de fundo, a configuração da grade, os textos e os produtos.
 * Trocar o modelo NÃO apaga a planilha/produtos carregados.
 */

import { invalidateKnownProductsCache } from "./encarte-semanal-catalog";
import {
  DEFAULT_ENCARTE_SEMANAL_CONFIG,
  DEFAULT_ENCARTE_SEMANAL_GRID,
  type EncarteSemanalConfig,
  type EncarteSemanalGridConfig,
  type EncarteSemanalProduct,
} from "@/types/encarte-semanal";

export const STORAGE_KEYS = {
  TEMPLATE: "encarte_semanal_template_v1",
  GRID: "encarte_semanal_grid_v1",
  FOOTER: "encarte_semanal_footer_v1",
  PRODUCTS: "encarte_semanal_products_v1",
  STORED_CATALOG: "encarte_semanal_stored_catalog_v1",
  FILL_MODE: "encarte_semanal_fill_mode_v1",
  CONFIG: "encarte_semanal_config_v1",
} as const;

class MemoryStorage implements Storage {
  private store: Map<string, string> = new Map();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

const fallbackStorage = new MemoryStorage();

export function getSafeStorage(): Storage {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return fallbackStorage;
}

export function clearEncarteSemanalStorage(): void {
  const storage = getSafeStorage();
  storage.removeItem(STORAGE_KEYS.TEMPLATE);
  storage.removeItem(STORAGE_KEYS.GRID);
  storage.removeItem(STORAGE_KEYS.FOOTER);
  storage.removeItem(STORAGE_KEYS.PRODUCTS);
  storage.removeItem(STORAGE_KEYS.CONFIG);
}

/**
 * Salva o modelo de arte (URL ou DataURL) no navegador.
 */
export function saveEncarteSemanalTemplate(templateDataUrl: string): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.TEMPLATE, templateDataUrl);
  } catch (err) {
    console.warn("Aviso ao salvar template no localStorage:", err);
  }
}

/**
 * Carrega o modelo de arte salvo ou retorna o padrão.
 */
export function loadEncarteSemanalTemplate(): string {
  const storage = getSafeStorage();
  if (!storage) return DEFAULT_ENCARTE_SEMANAL_CONFIG.templateImage;
  try {
    const saved = storage.getItem(STORAGE_KEYS.TEMPLATE);
    if (saved && saved.trim()) return saved;
  } catch {
    /* ignore */
  }
  return DEFAULT_ENCARTE_SEMANAL_CONFIG.templateImage;
}

/**
 * Salva a configuração da grade (topo, base, divisórias, linhas).
 */
export function saveEncarteSemanalGridConfig(grid: EncarteSemanalGridConfig): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.GRID, JSON.stringify(grid));
  } catch (err) {
    console.warn("Erro ao salvar grade do encarte semanal:", err);
  }
}

/**
 * Carrega a configuração da grade salva ou retorna o padrão.
 */
export function loadEncarteSemanalGridConfig(): EncarteSemanalGridConfig {
  const storage = getSafeStorage();
  if (!storage) return DEFAULT_ENCARTE_SEMANAL_GRID;
  try {
    const saved = storage.getItem(STORAGE_KEYS.GRID);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        ...DEFAULT_ENCARTE_SEMANAL_GRID,
        ...parsed,
      };
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_ENCARTE_SEMANAL_GRID;
}

/**
 * Salva o texto do rodapé da oferta.
 */
export function saveEncarteSemanalFooterText(footerText: string): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.FOOTER, footerText);
  } catch {
    /* ignore */
  }
}

/**
 * Carrega o texto do rodapé salvo ou retorna o padrão.
 */
export function loadEncarteSemanalFooterText(): string {
  const storage = getSafeStorage();
  if (!storage) return DEFAULT_ENCARTE_SEMANAL_CONFIG.footerText;
  try {
    const saved = storage.getItem(STORAGE_KEYS.FOOTER);
    if (saved && saved.trim()) return saved;
  } catch {
    /* ignore */
  }
  return DEFAULT_ENCARTE_SEMANAL_CONFIG.footerText;
}

/**
 * Salva a lista de produtos carregados/editados no navegador.
 */
export function saveEncarteSemanalProducts(products: EncarteSemanalProduct[]): void {
  invalidateKnownProductsCache();
  const storage = getSafeStorage();
  if (!storage) return;
  const writeCompact = () => {
    const compact = products.map((p) => ({
      ...p,
      image: p.image && p.image.startsWith("data:") && p.image.length > 40000 ? "" : p.image,
      secondaryImage:
        p.secondaryImage && p.secondaryImage.startsWith("data:") && p.secondaryImage.length > 40000
          ? ""
          : p.secondaryImage,
      alternativePhotos: undefined,
    }));
    storage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(compact));
  };
  try {
    const json = JSON.stringify(products);
    if (json.length > 4_800_000) {
      writeCompact();
      return;
    }
    storage.setItem(STORAGE_KEYS.PRODUCTS, json);
  } catch (err) {
    console.warn("Aviso: quota do localStorage atingida; salvando versão leve e mantendo completo no IndexedDB:", err);
    try {
      writeCompact();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Carrega os produtos salvos.
 */
export function loadEncarteSemanalProducts(): EncarteSemanalProduct[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const saved = storage.getItem(STORAGE_KEYS.PRODUCTS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    /* ignore */
  }
  return [];
}

/**
 * Salva a lista completa da planilha carregada (catálogo armazenado da semana),
 * permitindo que ela permaneça salva em memória mesmo quando o usuário escolhe
 * preencher manualmente box por box.
 */
export function saveStoredCatalog(products: EncarteSemanalProduct[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.STORED_CATALOG, JSON.stringify(products));
  } catch (err) {
    console.warn("Aviso ao salvar catálogo armazenado:", err);
  }
}

/**
 * Carrega o catálogo armazenado da planilha.
 */
export function loadStoredCatalog(): EncarteSemanalProduct[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEYS.STORED_CATALOG);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Salva o modo de preenchimento atual ("auto" para preencher tudo, "manual" para boxes vazios).
 */
export function saveFillMode(mode: "auto" | "manual"): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.FILL_MODE, mode);
  } catch (err) {
    console.warn("Aviso ao salvar modo de preenchimento:", err);
  }
}

/**
 * Carrega o modo de preenchimento ("auto" ou "manual").
 */
export function loadFillMode(): "auto" | "manual" {
  const storage = getSafeStorage();
  if (!storage) return "auto";
  try {
    const mode = storage.getItem(STORAGE_KEYS.FILL_MODE);
    return mode === "manual" ? "manual" : "auto";
  } catch {
    return "auto";
  }
}

/**
 * Limpa apenas os produtos carregados (para iniciar um encarte limpo na nova semana),
 * mantendo o modelo de fundo e a configuração da grade intactos.
 */
export function clearEncarteSemanalProducts(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEYS.PRODUCTS);
  } catch {
    /* ignore */
  }
}

/**
 * Carrega a configuração completa unificada.
 */
export function loadEncarteSemanalConfig(): EncarteSemanalConfig {
  return {
    name: DEFAULT_ENCARTE_SEMANAL_CONFIG.name,
    templateImage: loadEncarteSemanalTemplate(),
    footerText: loadEncarteSemanalFooterText(),
    gridConfig: loadEncarteSemanalGridConfig(),
    exportScale: DEFAULT_ENCARTE_SEMANAL_CONFIG.exportScale,
  };
}

export interface RecentSemanalFlyer {
  id: string;
  name: string;
  savedAt: string;
  productCount: number;
  products: EncarteSemanalProduct[];
  templateImage: string;
  footerText: string;
  gridConfig: EncarteSemanalGridConfig;
}

export type RecentSemanalFlyerMeta = Pick<
  RecentSemanalFlyer,
  "id" | "name" | "savedAt" | "productCount"
>;

export function toRecentSemanalFlyerMeta({
  id,
  name,
  savedAt,
  productCount,
}: RecentSemanalFlyer): RecentSemanalFlyerMeta {
  return { id, name, savedAt, productCount };
}

const RECENT_DB_NAME = "encarte_semanal_recents_db";
const RECENT_STORE_NAME = "recent_flyers";

function openRecentFlyersDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(RECENT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(RECENT_STORE_NAME)) {
          db.createObjectStore(RECENT_STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listRecentSemanalFlyers(): Promise<RecentSemanalFlyer[]> {
  const db = await openRecentFlyersDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(RECENT_STORE_NAME, "readonly");
      const req = tx.objectStore(RECENT_STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = ((req.result || []) as RecentSemanalFlyer[]).sort(
          (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()
        );
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function listRecentSemanalFlyerMetas(): Promise<RecentSemanalFlyerMeta[]> {
  return (await listRecentSemanalFlyers()).map(toRecentSemanalFlyerMeta);
}

export async function getRecentSemanalFlyerById(id: string): Promise<RecentSemanalFlyer | null> {
  const db = await openRecentFlyersDb();
  if (!db) return null;
  try {
    return await new Promise((resolve) => {
      const request = db.transaction(RECENT_STORE_NAME).objectStore(RECENT_STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function saveRecentSemanalFlyer(
  flyer: Omit<RecentSemanalFlyer, "id" | "savedAt" | "productCount"> & { id?: string }
): Promise<RecentSemanalFlyer[]> {
  const db = await openRecentFlyersDb();
  const cleanName = (flyer.name || "Encarte Semanal").trim();
  const id = flyer.id || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const entry: RecentSemanalFlyer = {
    id,
    name: cleanName,
    savedAt: new Date().toISOString(),
    productCount: flyer.products.length,
    products: flyer.products,
    templateImage: flyer.templateImage,
    footerText: flyer.footerText,
    gridConfig: flyer.gridConfig,
  };
  if (!db) return [entry];

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(RECENT_STORE_NAME, "readwrite");
      tx.objectStore(RECENT_STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  const all = await listRecentSemanalFlyers();
  // Mantém no máximo os 10 encartes mais recentes
  if (all.length > 10) {
    const toDelete = all.slice(10);
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(RECENT_STORE_NAME, "readwrite");
        const store = tx.objectStore(RECENT_STORE_NAME);
        for (const old of toDelete) store.delete(old.id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    return all.slice(0, 10);
  }
  return all;
}

export async function deleteRecentSemanalFlyer(id: string): Promise<RecentSemanalFlyer[]> {
  const db = await openRecentFlyersDb();
  if (!db) return [];
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(RECENT_STORE_NAME, "readwrite");
      tx.objectStore(RECENT_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  return listRecentSemanalFlyers();
}

// ============================================================
// AUTO-SAVE CONTÍNUO EM INDEXEDDB (SEM LIMITE DE 5MB)
// ============================================================

const AUTODRAFT_DB_NAME = "encarte_semanal_autodraft_db";
const AUTODRAFT_STORE_NAME = "autodraft";
const AUTODRAFT_KEY = "active_draft_v1";

export interface SemanalAutoDraft {
  id: string;
  savedAt: string;
  products: EncarteSemanalProduct[];
  storedCatalog: EncarteSemanalProduct[];
  footerText: string;
  templateImage?: string;
  gridConfig: EncarteSemanalGridConfig;
}

function openAutoDraftDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(AUTODRAFT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(AUTODRAFT_STORE_NAME)) {
          db.createObjectStore(AUTODRAFT_STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSemanalAutoDraftIdb(
  draft: Omit<SemanalAutoDraft, "id" | "savedAt">
): Promise<boolean> {
  const db = await openAutoDraftDb();
  if (!db) return false;
  const payload: SemanalAutoDraft = {
    id: AUTODRAFT_KEY,
    savedAt: new Date().toISOString(),
    ...draft,
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTODRAFT_STORE_NAME, "readwrite");
      tx.objectStore(AUTODRAFT_STORE_NAME).put(payload);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadSemanalAutoDraftIdb(): Promise<SemanalAutoDraft | null> {
  const db = await openAutoDraftDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTODRAFT_STORE_NAME, "readonly");
      const req = tx.objectStore(AUTODRAFT_STORE_NAME).get(AUTODRAFT_KEY);
      req.onsuccess = () => resolve((req.result as SemanalAutoDraft) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearSemanalAutoDraftIdb(): Promise<void> {
  const db = await openAutoDraftDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUTODRAFT_STORE_NAME, "readwrite");
      tx.objectStore(AUTODRAFT_STORE_NAME).delete(AUTODRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
