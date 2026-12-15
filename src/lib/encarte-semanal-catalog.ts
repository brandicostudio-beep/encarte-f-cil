/**
 * Catálogo e Sistema de Predição de Texto (Autocomplete) para o Encarte Semanal.
 * Permite buscar produtos por CÓDIGO ou DESCRIÇÃO com auto-preenchimento
 * de fotos, código e descrição diretamente na arte estilo Canva/Figma.
 *
 * Fontes de dados unificadas:
 * 1. Snapshot Ativo da Rotina 8230 (Winthor / Painel de Validade)
 * 2. Catálogo Oficial Cescom Distribuidor
 * 3. Produtos em cache no Encarte Principal e no Encarte Semanal
 */

import { getActiveSnapshot, loadSnapshotsList } from "./painel-validade-storage";
import { correctPortugueseSpelling } from "./pt-br-spellcheck";
import { findKnownPhotoForCode, getLocalPalmPhotoApiUrl } from "./encarte-semanal-photos";
import { extractGenericBaseName } from "./colecoes-similarity";
import { PHOTOCRAFT_AUTO_HIGHLIGHT } from "./photocraft-styles";
import {
  expandWinthorSearchAliases,
  getMasterCatalogCount,
  lookupMasterProduct,
  lookupPrincipalGroup,
  preloadMasterCatalog,
  searchMasterCatalog,
} from "./cescom-master-catalog";

export { preloadMasterCatalog, getMasterCatalogCount };
import type { EncarteSemanalProduct } from "@/types/encarte-semanal";

export interface ProductSuggestion {
  code: string;
  description: string;
  packaging?: string;
  image?: string;
  source: "winthor" | "catalogo" | "encarte" | "custom" | "planilha" | "cescom";
}

/**
 * Catálogo padrão com os produtos oficiais e frequentes da Cescom.
 */
export const CESCOM_STANDARD_CATALOG: Array<{ code: string; description: string }> = [
  { code: "19396", description: "AMEIXA EM CALDA LATA PREDILECTA" },
  { code: "5522", description: "GOIABADA BLOCO PREDILECTA" },
  { code: "25573", description: "MOLHO MADEIRA STAND UP PREDILECTA" },
  {
    code: "10314",
    description: "AZEITONA 100G C/ CAROÇO, 120G S/CAROÇO, FATIADA VERDE E PRETA VALE FÉRTIL",
  },
  { code: "2647", description: "AZEITONA 120G SEM CAROÇO VALE FÉRTIL" },
  { code: "25541", description: "AZEITONA FATIADA VALE FÉRTIL" },
  { code: "24657", description: "BEBIDA DE AMENDOAS ALMOND BREEZE" },
  { code: "2664", description: "COCO RALADO ADOÇADO MENINA 50G" },
  { code: "3182", description: "REFRESCO TORNADO" },
  { code: "25710", description: "MAIONESE CASEIRA PET LIZA" },
  { code: "3246", description: "PÊSSEGO EM CALDA GB" },
  { code: "19124", description: "BATATA PALHA EXTRA FINA YOKI" },
  { code: "21061", description: "MOLHO TOMATE TRAD. SACHÊ POMAROLA 200G/300G" },
  { code: "26256", description: "MOLHO TOMATE SACHÊ POMAROLA" },
  { code: "400", description: "FERMENTO EM PÓ LEVE 12 E PAGUE 11 ROYAL" },
  { code: "5279", description: "AÇÚCAR CONFEITEIRO GLAÇÚCAR" },
  { code: "2201", description: "BEBIDA LÁCTEA 15GR PROFORCE ZERO LACTOSE" },
  { code: "1165", description: "CUSCUZ, AMIDO DE MILHO E ÓLEO COMPOSTO SINHÁ" },
  { code: "14311", description: "AMIDO DE MILHO SINHÁ" },
  { code: "14300", description: "ÓLEO COMPOSTO SINHÁ" },
  { code: "13678", description: "LEITE DE COCO TP DUCOCO 1L" },
  { code: "4201", description: "BEBIDA LÁCTEA IBITURUNA" },
  { code: "5794", description: "LASANHA DIRETO AO FORNO PETYBON" },
  {
    code: "14352",
    description: "LASANHA DIRETO AO FORNO E FERMENTO EM PÓ QUÍMICO DONA BENTA",
  },
  { code: "17585", description: "FERMENTO EM PÓ QUÍMICO DONA BENTA" },
  { code: "8501", description: "SUCO TP NECTAR 200ML E REFRESCO MARATÁ" },
];

let knownProductsCache: { items: ProductSuggestion[]; timestamp: number } | null = null;
const KNOWN_PRODUCTS_TTL_MS = 1500;

export function invalidateKnownProductsCache(): void {
  knownProductsCache = null;
}

const CESCOM_FULL_CATALOG_STORAGE_KEY = "cescom_full_catalog_v1";

function loadPersistedCescomCatalog(): ProductSuggestion[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CESCOM_FULL_CATALOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && p.code && p.description)
      .map((p) => ({
        code: String(p.code).trim(),
        description: String(p.description).trim().toUpperCase(),
        image: typeof p.image === "string" ? p.image : findKnownPhotoForCode(String(p.code).trim()),
        source: "cescom" as const,
      }));
  } catch {
    return [];
  }
}

export function saveItemsToPersistedCescomCatalog(items: ProductSuggestion[]): number {
  if (typeof window === "undefined" || !window.localStorage || items.length === 0) return 0;
  try {
    const existing = loadPersistedCescomCatalog();
    const map = new Map<string, ProductSuggestion>();
    for (const item of existing) {
      map.set(item.code.trim(), item);
    }
    for (const item of items) {
      const code = String(item.code || "").trim();
      const desc = String(item.description || "").trim().toUpperCase();
      if (!code || !desc) continue;
      const prev = map.get(code);
      if (!prev || (!prev.image && item.image) || desc.length > prev.description.length) {
        map.set(code, {
          code,
          description: desc,
          image: item.image || prev?.image || findKnownPhotoForCode(code),
          source: "cescom",
        });
      }
    }
    const merged = Array.from(map.values());
    window.localStorage.setItem(CESCOM_FULL_CATALOG_STORAGE_KEY, JSON.stringify(merged));
    invalidateKnownProductsCache();
    return merged.length;
  } catch {
    return 0;
  }
}

/**
 * Coleta todo o catálogo de produtos disponíveis em memória e armazenamento local (com cache curto).
 */
export function getAllKnownProducts(): ProductSuggestion[] {
  const now = Date.now();
  if (knownProductsCache && now - knownProductsCache.timestamp < KNOWN_PRODUCTS_TTL_MS) {
    return knownProductsCache.items;
  }
  const map = new Map<string, ProductSuggestion>();

  // 1. Planilha Armazenada do Encarte Semanal (Máxima Prioridade)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const storedCatalogRaw = window.localStorage.getItem("encarte_semanal_stored_catalog_v1");
      if (storedCatalogRaw) {
        const parsed = JSON.parse(storedCatalogRaw);
        if (Array.isArray(parsed)) {
          for (const p of parsed) {
            if (!p.code) continue;
            const code = String(p.code).trim();
            map.set(code, {
              code,
              description: (p.description || "").trim().toUpperCase(),
              image: p.image || findKnownPhotoForCode(code),
              source: "planilha",
            });
          }
        }
      }
      // Produtos ativos no encarte
      const activeProductsRaw = window.localStorage.getItem("encarte_semanal_products_v1");
      if (activeProductsRaw) {
        const parsed = JSON.parse(activeProductsRaw);
        if (Array.isArray(parsed)) {
          for (const p of parsed) {
            if (!p.code) continue;
            const code = String(p.code).trim();
            if (!map.has(code)) {
              map.set(code, {
                code,
                description: (p.description || "").trim().toUpperCase(),
                image: p.image || findKnownPhotoForCode(code),
                source: "planilha",
              });
            }
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  // 2. Catálogo Base Oficial Cescom
  for (const item of CESCOM_STANDARD_CATALOG) {
    const code = item.code.trim();
    if (!map.has(code)) {
      map.set(code, {
        code,
        description: item.description.trim().toUpperCase(),
        image: findKnownPhotoForCode(code),
        source: "catalogo",
      });
    }
  }

  // 2. Snapshot Ativo e Histórico da Rotina 8230 (Winthor)
  try {
    const snapshotsToRead = [getActiveSnapshot(), ...loadSnapshotsList()].filter(
      (s): s is NonNullable<typeof s> => Boolean(s && Array.isArray(s.lotes))
    );
    for (const snap of snapshotsToRead) {
      for (const lote of snap.lotes) {
        if (!lote.codprod) continue;
        const code = String(lote.codprod).trim();
        const desc = (lote.descricao || "").trim().toUpperCase();
        if (code && !map.has(code)) {
          const img = lote.foto || findKnownPhotoForCode(code);
          map.set(code, {
            code,
            description: desc || `PRODUTO ${code}`,
            image: img,
            source: "winthor",
          });
        }
      }
    }
  } catch (err) {
    console.warn("Aviso ao ler snapshot no catálogo de predição:", err);
  }

  // 2B. Catálogo Completo Sincronizado do Site Cescom (localStorage)
  for (const item of loadPersistedCescomCatalog()) {
    const code = item.code.trim();
    const existing = map.get(code);
    if (!existing) {
      map.set(code, item);
    } else if (!existing.image && item.image) {
      map.set(code, { ...existing, image: item.image });
    }
  }

  // 3. Produtos em cache no LocalStorage (Encarte Principal)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const rawMain =
        window.localStorage.getItem("encarte-products-v2") ||
        window.localStorage.getItem("encarte-products");
      if (rawMain) {
        const parsed = JSON.parse(rawMain);
        if (Array.isArray(parsed)) {
          for (const p of parsed) {
            if (!p.code) continue;
            const code = String(p.code).trim();
            if (!map.has(code)) {
              map.set(code, {
                code,
                description: (p.description || "").trim().toUpperCase(),
                image: p.image || findKnownPhotoForCode(code),
                source: "encarte",
              });
            }
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  // Inclui produtos obtidos online no site da Cescom
  for (const [code, item] of onlineProductCache.entries()) {
    if (!map.has(code)) {
      map.set(code, item);
    }
  }

  const result = Array.from(map.values());
  knownProductsCache = { items: result, timestamp: now };
  return result;
}

/**
 * Normaliza string removendo acentos e pontuações para busca insensível.
 */
function normalizeForSearch(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Realiza a busca com predição de texto para autocompletar código ou descrição.
 * Suporta busca por prefixo numérico (ex: "19" -> "19396", "19124") ou
 * palavras-chave de descrição (ex: "ameixa", "molho", "predilecta").
 */
export function searchProductSuggestions(query: string, limit = 8): ProductSuggestion[] {
  if (!query || !query.trim()) {
    return getAllKnownProducts().slice(0, limit);
  }

  const rawQuery = query.trim();
  const normQuery = normalizeForSearch(rawQuery);
  const tokens = normQuery.split(/\s+/).filter(Boolean);
  const tokenGroups = expandWinthorSearchAliases(tokens);
  const isNumeric = /^\d+$/.test(rawQuery);
  const all = getAllKnownProducts();

  const exactCodeMatches: ProductSuggestion[] = [];
  const prefixCodeMatches: ProductSuggestion[] = [];
  const startsWithDescMatches: ProductSuggestion[] = [];
  const descPhraseMatches: ProductSuggestion[] = [];
  const tokenDescMatches: ProductSuggestion[] = [];

  for (const item of all) {
    const itemCode = item.code.trim();
    const itemDescNorm = normalizeForSearch(item.description);

    if (itemCode === rawQuery) {
      exactCodeMatches.push(item);
    } else if (isNumeric && itemCode.startsWith(rawQuery)) {
      prefixCodeMatches.push(item);
    } else if (itemCode.includes(rawQuery)) {
      prefixCodeMatches.push(item);
    } else if (itemDescNorm.startsWith(normQuery)) {
      startsWithDescMatches.push(item);
    } else if (itemDescNorm.includes(normQuery)) {
      descPhraseMatches.push(item);
    } else if (
      tokenGroups.length > 0 &&
      tokenGroups.every((aliases) => aliases.some((a) => itemDescNorm.includes(a) || itemCode.includes(a)))
    ) {
      tokenDescMatches.push(item);
    }
  }

  const combined = [
    ...exactCodeMatches,
    ...prefixCodeMatches,
    ...startsWithDescMatches,
    ...descPhraseMatches,
    ...tokenDescMatches,
  ];

  // Complementa com busca direta no índice pré-normalizado do catálogo mestre (24.8k itens, O(1) sem travar)
  const seenCodes = new Set(combined.map((item) => item.code.trim()));
  const masterHits = searchMasterCatalog(rawQuery, limit);
  for (const hit of masterHits) {
    if (seenCodes.has(hit.code)) continue;
    seenCodes.add(hit.code);
    combined.push({
      code: hit.code,
      description: hit.description,
      packaging: hit.packaging || undefined,
      source: "planilha",
    });
  }

  // Garante que cada item tenha sua foto resolvida (prioridade: cache/Drive -> servidor local \\10.248.22.8\Fotos_Palm)
  return combined.slice(0, limit).map((item) => ({
    ...item,
    packaging: item.packaging || lookupMasterProduct(item.code)?.packaging || undefined,
    image: item.image || findKnownPhotoForCode(item.code) || getLocalPalmPhotoApiUrl(item.code),
  }));
}

const onlineProductCache = new Map<string, ProductSuggestion>();

/**
 * Busca o produto online no site oficial da Cescom (https://www.cescom.com.br/)
 * caso o código não esteja na planilha anexada nem no catálogo local.
 * Retorna código, descrição oficial e URL da foto em alta resolução.
 */
const inFlightOnlineProducts = new Map<string, Promise<ProductSuggestion | null>>();

export async function fetchCescomProductOnline(code: string): Promise<ProductSuggestion | null> {
  const cleanCode = code.trim();
  if (!cleanCode) return null;

  if (onlineProductCache.has(cleanCode)) {
    return onlineProductCache.get(cleanCode)!;
  }

  // Verificar cache persistido no localStorage
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const stored = localStorage.getItem(`cescom_online_prod_${cleanCode}`);
      if (stored) {
        const parsed = JSON.parse(stored) as ProductSuggestion;
        onlineProductCache.set(cleanCode, parsed);
        return parsed;
      }
    }
  } catch {}

  if (inFlightOnlineProducts.has(cleanCode)) {
    return inFlightOnlineProducts.get(cleanCode)!;
  }

  // Consulta o endpoint de proxy /api/cescom-product com timeout de 6.5s e deduplicação
  const promise = (async () => {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;
    try {
      const res = await fetch(`/api/cescom-product?code=${encodeURIComponent(cleanCode)}`, {
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.product && data.product.description) {
          const prod: ProductSuggestion = {
            code: cleanCode,
            description: correctPortugueseSpelling(data.product.description.toUpperCase()),
            image: data.product.image || findKnownPhotoForCode(cleanCode),
            source: "cescom",
          };
          onlineProductCache.set(cleanCode, prod);
          invalidateKnownProductsCache();
          try {
            if (typeof window !== "undefined" && window.localStorage) {
              localStorage.setItem(`cescom_online_prod_${cleanCode}`, JSON.stringify(prod));
            }
          } catch {}
          return prod;
        }
      }
    } catch (err) {
      console.warn(`Aviso ao buscar produto ${cleanCode} no site cescom.com.br:`, err);
    } finally {
      if (timer) clearTimeout(timer);
      inFlightOnlineProducts.delete(cleanCode);
    }
    return null;
  })();

  inFlightOnlineProducts.set(cleanCode, promise);
  return promise;
}

const onlineSearchCache = new Map<string, ProductSuggestion[]>();
const inFlightOnlineSearches = new Map<string, Promise<ProductSuggestion[]>>();

let lastCescomSearchStatus: { wafBlocked: boolean; error?: string } = { wafBlocked: false };

export function getLastCescomSearchStatus(): { wafBlocked: boolean; error?: string } {
  return lastCescomSearchStatus;
}

/**
 * Busca múltiplos produtos no site oficial da Cescom por descrição ou código.
 */
export async function searchCescomProductsOnline(
  query: string,
  limit = 20
): Promise<ProductSuggestion[]> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2) return [];

  const cacheKey = `${cleanQuery.toLowerCase()}::${limit}`;
  if (onlineSearchCache.has(cacheKey)) {
    return onlineSearchCache.get(cacheKey)!;
  }
  if (inFlightOnlineSearches.has(cacheKey)) {
    return inFlightOnlineSearches.get(cacheKey)!;
  }

  const promise = (async () => {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;
    try {
      const res = await fetch(`/api/cescom-product?q=${encodeURIComponent(cleanQuery)}`, {
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (res.ok) {
        const data = await res.json();
        lastCescomSearchStatus = {
          wafBlocked: Boolean(data.wafBlocked),
          error: typeof data.error === "string" ? data.error : undefined,
        };
        if (data.ok && Array.isArray(data.products) && data.products.length > 0) {
          const mapped: ProductSuggestion[] = data.products
            .slice(0, limit)
            .map((item: { code: string; description: string; image?: string }) => ({
              code: String(item.code).trim(),
              description: correctPortugueseSpelling(String(item.description || "").toUpperCase()),
              image: findKnownPhotoForCode(String(item.code).trim()) || item.image || "",
              source: "cescom" as const,
            }));
          onlineSearchCache.set(cacheKey, mapped);
          saveItemsToPersistedCescomCatalog(mapped);
          return mapped;
        }
      }
    } catch (err) {
      console.warn(`Aviso ao pesquisar "${cleanQuery}" no site cescom.com.br:`, err);
    } finally {
      if (timer) clearTimeout(timer);
      inFlightOnlineSearches.delete(cacheKey);
    }
    return [];
  })();

  inFlightOnlineSearches.set(cacheKey, promise);
  return promise;
}

export interface CescomSyncProgress {
  phase: "categories" | "pages" | "done" | "waf_blocked" | "error";
  categoriesDone: number;
  categoriesTotal: number;
  productsSynced: number;
  message: string;
}

/**
 * Lê todas as categorias e páginas do site Cescom via /api/cescom-catalog
 * e salva o catálogo completo localmente para busca instantânea.
 */
export async function syncFullCescomCatalog(
  onProgress?: (p: CescomSyncProgress) => void,
  maxCategories = 30,
  maxPagesPerCategory = 12
): Promise<{ ok: boolean; wafBlocked?: boolean; productsCount: number; message: string }> {
  onProgress?.({
    phase: "categories",
    categoriesDone: 0,
    categoriesTotal: 0,
    productsSynced: 0,
    message: "Conectando ao catálogo do site Cescom...",
  });

  try {
    const catRes = await fetch("/api/cescom-catalog?action=categories");
    const catData = await catRes.json();
    if (catData.wafBlocked) {
      const msg = "Site Cescom bloqueou a leitura automática (proteção anti-bot AWS WAF).";
      onProgress?.({ phase: "waf_blocked", categoriesDone: 0, categoriesTotal: 0, productsSynced: 0, message: msg });
      return { ok: false, wafBlocked: true, productsCount: 0, message: msg };
    }

    const allCollected: ProductSuggestion[] = [];
    if (Array.isArray(catData.products)) {
      for (const p of catData.products) {
        allCollected.push({
          code: String(p.code).trim(),
          description: correctPortugueseSpelling(String(p.description || "").toUpperCase()),
          image: findKnownPhotoForCode(String(p.code).trim()) || p.image || "",
          source: "cescom",
        });
      }
    }

    const categories: Array<{ url: string; label: string }> = Array.isArray(catData.categories)
      ? catData.categories.slice(0, maxCategories)
      : [];

    for (let ci = 0; ci < categories.length; ci++) {
      const cat = categories[ci];
      let page = 1;
      let hasNext = true;
      while (hasNext && page <= maxPagesPerCategory) {
        onProgress?.({
          phase: "pages",
          categoriesDone: ci + 1,
          categoriesTotal: categories.length,
          productsSynced: allCollected.length,
          message: `Lendo ${cat.label} (pág. ${page})...`,
        });
        const syncRes = await fetch(
          `/api/cescom-catalog?action=sync&url=${encodeURIComponent(cat.url)}&page=${page}`
        );
        const syncData = await syncRes.json();
        if (syncData.wafBlocked) {
          saveItemsToPersistedCescomCatalog(allCollected);
          const msg = `Leitura parcial salva (${allCollected.length} produtos). Site pediu verificação anti-bot.`;
          onProgress?.({
            phase: "waf_blocked",
            categoriesDone: ci + 1,
            categoriesTotal: categories.length,
            productsSynced: allCollected.length,
            message: msg,
          });
          return { ok: allCollected.length > 0, wafBlocked: true, productsCount: allCollected.length, message: msg };
        }
        if (Array.isArray(syncData.products)) {
          for (const p of syncData.products) {
            allCollected.push({
              code: String(p.code).trim(),
              description: correctPortugueseSpelling(String(p.description || "").toUpperCase()),
              image: findKnownPhotoForCode(String(p.code).trim()) || p.image || "",
              source: "cescom",
            });
          }
        }
        hasNext = Boolean(syncData.hasNextPage);
        page = syncData.nextPage || page + 1;
      }
    }

    const totalSaved = saveItemsToPersistedCescomCatalog(allCollected);
    const msg = `Catálogo sincronizado: ${allCollected.length} itens lidos (${totalSaved} no catálogo local).`;
    onProgress?.({
      phase: "done",
      categoriesDone: categories.length,
      categoriesTotal: categories.length,
      productsSynced: totalSaved || allCollected.length,
      message: msg,
    });
    return { ok: true, productsCount: totalSaved || allCollected.length, message: msg };
  } catch (err: any) {
    const msg = err?.message || "Erro ao sincronizar catálogo Cescom";
    onProgress?.({ phase: "error", categoriesDone: 0, categoriesTotal: 0, productsSynced: 0, message: msg });
    return { ok: false, productsCount: 0, message: msg };
  }
}

/**
 * Importa produtos de HTML salvo do site Cescom (.product-card / data-codigo-produto),
 * JSON ou texto/CSV (código;descrição) para o catálogo persistente local.
 */
export function importCescomCatalogFromText(rawText: string): number {
  const items: ProductSuggestion[] = [];
  const trimmed = (rawText || "").trim();
  if (!trimmed) return 0;

  // 1. JSON array
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.products) ? parsed.products : Array.isArray(parsed.data) ? parsed.data : [];
      for (const row of arr) {
        const code = String(row?.code || row?.codprod || row?.codigo || "").trim();
        const desc = String(row?.description || row?.descricao || row?.nome || row?.name || "").trim();
        if (code && desc) {
          items.push({
            code,
            description: correctPortugueseSpelling(desc.toUpperCase()),
            image: row?.image || findKnownPhotoForCode(code) || `https://cescom.agilecdn.com.br/${code}_thumb_1.jpg`,
            source: "cescom",
          });
        }
      }
      if (items.length > 0) return saveItemsToPersistedCescomCatalog(items);
    } catch {
      /* segue para HTML/CSV */
    }
  }

  // 2. HTML do site Cescom (DOMParser no browser ou regex fallback)
  if (typeof DOMParser !== "undefined" && /<[a-z]/i.test(trimmed)) {
    try {
      const doc = new DOMParser().parseFromString(trimmed, "text/html");
      const cards = doc.querySelectorAll(".product-card, [data-codigo-produto]");
      for (const card of Array.from(cards)) {
        const code =
          card.getAttribute("data-codigo-produto")?.trim() ||
          card.querySelector("[data-codigo-produto]")?.getAttribute("data-codigo-produto")?.trim() ||
          card.getAttribute("data-id-produto")?.trim() ||
          "";
        const name =
          card.getAttribute("data-nome")?.trim() ||
          card.querySelector("[data-nome]")?.getAttribute("data-nome")?.trim() ||
          card.querySelector(".product-card__name a")?.textContent?.trim() ||
          card.querySelector(".product-card__name")?.textContent?.trim() ||
          "";
        if (code && name) {
          items.push({
            code,
            description: correctPortugueseSpelling(name.toUpperCase()),
            image: findKnownPhotoForCode(code) || `https://cescom.agilecdn.com.br/${code}_thumb_1.jpg`,
            source: "cescom",
          });
        }
      }
      if (items.length > 0) return saveItemsToPersistedCescomCatalog(items);
    } catch {
      /* ignore */
    }
  }

  // 3. Linhas CSV / TSV / texto: "12345;AMACIANTE..." ou "12345 - AMACIANTE..."
  for (const line of trimmed.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{2,10})\s*[;\t,|:\-–]+\s*(.+)$/);
    if (m) {
      const code = m[1].trim();
      const desc = m[2].trim();
      if (desc.length >= 2) {
        items.push({
          code,
          description: correctPortugueseSpelling(desc.toUpperCase()),
          image: findKnownPhotoForCode(code) || `https://cescom.agilecdn.com.br/${code}_thumb_1.jpg`,
          source: "cescom",
        });
      }
    }
  }

  return saveItemsToPersistedCescomCatalog(items);
}

/**
 * Extrai a gramatura/volume principal de uma descrição de produto (ex: "24X170 GR" -> "170G", "1X54G" -> "54G").
 */
export function extractProductGramatura(description: string): string | null {
  if (!description) return null;
  const upper = description.toUpperCase();

  // Prioriza a unidade após multiplicador de caixa/fardo (ex: 24X170 GR, 12X1 LT, 1X54G)
  const packMatch = upper.match(/\b\d+\s*[X×]\s*(\d+(?:[.,]\d+)?)\s*(KG|GR|G|ML|LT|L)\b/);
  const rawMatch = packMatch || upper.match(/\b(\d+(?:[.,]\d+)?)\s*(KG|GR|G|ML|LT|L)\b/);
  if (!rawMatch) return null;

  const qty = rawMatch[1].replace(",", ".");
  let unit = rawMatch[2];
  if (unit === "GR") unit = "G";
  if (unit === "LT") unit = "L";
  return `${qty}${unit}`;
}

/**
 * Busca dados completos de um produto a partir de um código exato.
 * Se não existir no catálogo, verifica o cache online do site da Cescom.
 */
export function lookupProductByCode(code: string): ProductSuggestion {
  const cleanCode = code.trim();
  const all = getAllKnownProducts();
  const found = all.find(
    (item) => item.code.toLowerCase() === cleanCode.toLowerCase()
  );

  const resolvedPhoto = findKnownPhotoForCode(cleanCode);

  if (found) {
    return {
      ...found,
      packaging: found.packaging || lookupMasterProduct(cleanCode)?.packaging || undefined,
      image: found.image || resolvedPhoto,
    };
  }

  const master = lookupMasterProduct(cleanCode);
  if (master) {
    return {
      code: master.code,
      description: master.description,
      packaging: master.packaging || undefined,
      image: resolvedPhoto,
      source: "planilha",
    };
  }

  if (onlineProductCache.has(cleanCode)) {
    const online = onlineProductCache.get(cleanCode)!;
    return {
      ...online,
      image: online.image || resolvedPhoto,
    };
  }

  return {
    code: cleanCode,
    description: `PRODUTO ${cleanCode}`,
    image: resolvedPhoto,
    source: "custom",
  };
}

/**
 * Cria ou atualiza um EncarteSemanalProduct a partir de uma sugestão de código/produto.
 */
export function createSemanalProductFromSuggestion(
  suggestion: ProductSuggestion,
  existingProduct?: EncarteSemanalProduct | null
): EncarteSemanalProduct {
  const image = suggestion.image || findKnownPhotoForCode(suggestion.code);
  const isSameCode =
    Boolean(existingProduct?.code) &&
    existingProduct!.code.trim().toLowerCase() === suggestion.code.trim().toLowerCase();

  return {
    id: existingProduct?.id || `semanal-prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    code: suggestion.code,
    description: correctPortugueseSpelling(suggestion.description),
    image,
    duplicatePhoto: existingProduct ? existingProduct.duplicatePhoto : true,
    limit: existingProduct?.limit,
    scale: existingProduct?.scale ?? 1.0,
    scale2: existingProduct?.scale2 ?? 1.0,
    offsetX: existingProduct?.offsetX ?? 0,
    offsetY: existingProduct?.offsetY ?? 0,
    offsetX2: existingProduct?.offsetX2 ?? 0,
    offsetY2: existingProduct?.offsetY2 ?? 0,
    overlapY: existingProduct?.overlapY ?? 2,
    included: true,
    isPrincipal: isSameCode ? existingProduct?.isPrincipal : false,
    originalCode: isSameCode ? (existingProduct?.originalCode || suggestion.code) : suggestion.code,
    originalDescription: isSameCode ? (existingProduct?.originalDescription || suggestion.description) : suggestion.description,
    originalImage: isSameCode ? (existingProduct?.originalImage || image) : image,
    ...(existingProduct
      ? {
          photoDropShadow: existingProduct.photoDropShadow,
          photoOuterGlow: existingProduct.photoOuterGlow,
          photoOuterGlowColor: existingProduct.photoOuterGlowColor,
          photoStrokeWidth: existingProduct.photoStrokeWidth,
          photoStrokeColor: existingProduct.photoStrokeColor,
          photoBrightness: existingProduct.photoBrightness,
          photoContrast: existingProduct.photoContrast,
          photoSaturate: existingProduct.photoSaturate,
        }
      : PHOTOCRAFT_AUTO_HIGHLIGHT),
  };
}

/**
 * Limpa a descrição para produtos classificados como PRINCIPAL no Encarte Semanal.
 * Remove embalagem/fardos (ex: - 12X1 LT, 1X500 ML, 6X2 LT), gramaturas redundantes,
 * fragrâncias, sabores, aromas e variações, deixando apenas a descrição genérica pura.
 * Exemplo:
 * - "ALVEJANTE Q BOA FLORAL - 12X1 LT" -> "ALVEJANTE Q BOA"
 * - "LIMPADOR SANITARIO Q BOA FLORAL - 12X1 LT" -> "LIMPADOR SANITARIO Q BOA"
 * - "DESENGORDURANTE Q BOA COZINHA - 1X500 ML" -> "DESENGORDURANTE Q BOA"
 */
export function cleanPrincipalDescription(raw: string): string {
  if (!raw) return "";
  let s = raw
    .trim()
    .replace(/\bLIM\?O\b/gi, "LIMÃO")
    .replace(/\bSAB\?O\b/gi, "SABÃO")
    .replace(/\bFEIJ\?O\b/gi, "FEIJÃO")
    .replace(/\bMA\?\?\b/gi, "MAÇÃ");

  // Remove multiplicadores e formatos de caixa / fardo / embalagem como:
  // - 12X1 LT, 1X500 ML, 6X2 LT, 24X100G, 12X1L, CX, FD, UNID
  s = s.replace(/[-–—/]?\s*\b\d+\s*X\s*\d+[\d.,]*\s*(?:LT|L|ML|KG|G|GR|UNID|UN|CX|FD)?\b/gi, " ");
  s = s.replace(/[-–—/]?\s*\b\d+[\d.,]*\s*(?:LT|L|ML|KG|G|GR)\b/gi, " ");

  // Extrai o nome-base removendo fragrâncias, sabores e recheios
  s = extractGenericBaseName(s);

  // Remove expressões compostas de fragrâncias/variações (ex: "AROMAS DO CAMPO", "FLOR DE ROSAS", "LEITE DE AMENDOAS", "MISTERIO DO JARDIM")
  // Preserva nomes de linha/marca como "FLOR DE YPE"
  s = s.replace(
    /\b(?:aromas?|aroma|fragrância|fragrancia|essência|essencia|perfume|toque|brisa|campos?|flores?|flor|jardim|leite|misterio|mistério)\s+(?:d[aoe]s?\s+)?(?!(?:yp[eê]|nivea|dove|lux|monange|paix[aã]o|q\s*boa)\b)[a-záàâãéêíóôõúç]+\b/gi,
    " "
  );

  // Variações específicas comuns de limpeza, fragrâncias e sub-linhas
  s = s.replace(
    /\b(cozinha|banheiro|rosas|eucalipto|pinho|jasmim|orquídea|orquidea|cerejeira|hortelã|hortela|citronela|marinho|marine|oceano|camomila|talco\s*baby|talco|bambú|bambu|erva\s*doce|framboesa\s*negra|inspiradora|karite|karité|babosa|hidronutritivo|candy|incolor|cores|s\/cloro|mac[aã]\s*verde|suave|tinto|brut|carne|carnes\s*vermelho|churrasco|cookies|avel[aã]|original|verde\/lim[aã]o|amigo\s*c[aã]o|caes|cães|aquamarine|verbena|ch[aá]\s*branco|flores\s*campestre|campestre|capim\s*lim[aã]o|algod[aã]o|carinho|conforto|harmonia|pureza|baratas|formigas|mosquitos|pernilongos)\b/gi,
    " "
  );

  // Remove sobras de traços, barras e espaços repetidos
  s = s
    .replace(/[-–—/]\s*[-–—/]/g, " ")
    .replace(/\s*[-–—/]\s*$/g, "")
    .replace(/^\s*[-–—/]\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return correctPortugueseSpelling(s.toUpperCase());
}

/**
 * Retorna a volumetria/gramatura normalizada em mL/g (ex: "1L" e "1000ML" -> 1000).
 */
export function getNormalizedVolumeAmount(raw: string): number {
  if (!raw) return 0;
  const volLabel = extractSingleUnitVolumeLabel(raw) || extractProductGramatura(raw);
  return parseVolumeToBaseAmount(volLabel);
}

/**
 * Encontra variações (outros sabores, fragrâncias ou aromas) da mesma marca/família
 * para serem sugeridos como Foto 2 no Encarte Semanal.
 * Quando o item tem volumetria definida (ex: 1L) e existem variações na mesma volumetria,
 * prioriza/filtra estritamente pela mesma volumetria antes de considerar outros tamanhos.
 */
export function findSemanalVariations(
  targetDescription: string,
  targetCode?: string,
  catalogProducts?: Array<{ code: string; description: string; image?: string }>
): Array<{ code: string; description: string; image?: string }> {
  const cleanTargetCode = (targetCode || "").trim().replace(/^0+/, "") || (targetCode || "").trim();
  const masterTarget = cleanTargetCode ? lookupMasterProduct(cleanTargetCode) : undefined;
  const targetVol = getNormalizedVolumeAmount(
    targetDescription || masterTarget?.packaging || masterTarget?.description || ""
  );

  // 1) Prioridade máxima: irmãos de CODPRODPRINC no catálogo mestre (já filtrados por ESTOQUE > 0)
  if (cleanTargetCode) {
    const principalGroup = lookupPrincipalGroup(cleanTargetCode);
    if (principalGroup.length > 0) {
      const catalogImgByCode = new Map<string, string>();
      if (catalogProducts) {
        for (const cp of catalogProducts) {
          const c = (cp.code || "").trim();
          if (c && cp.image) catalogImgByCode.set(c, cp.image);
        }
      }
      const siblings = principalGroup
        .filter((sib) => {
          const sc = sib.code.trim().replace(/^0+/, "") || sib.code.trim();
          return sc && sc !== cleanTargetCode;
        })
        .map((sib) => {
          const vol = getNormalizedVolumeAmount(sib.packaging || sib.description);
          const image = catalogImgByCode.get(sib.code) || findKnownPhotoForCode(sib.code);
          return {
            code: sib.code,
            description: sib.description,
            image,
            sameVol: targetVol > 0 && vol > 0 && vol === targetVol ? 1 : 0,
          };
        })
        .sort((a, b) => b.sameVol - a.sameVol || (b.image ? 1 : 0) - (a.image ? 1 : 0));

      if (siblings.length > 0) {
        return siblings.slice(0, 8).map(({ code, description, image }) => ({ code, description, image }));
      }
    }
  }

  if (!targetDescription) return [];
  const baseTarget = cleanPrincipalDescription(targetDescription);
  if (!baseTarget || baseTarget.length < 4) return [];
  const targetFirstWord = baseTarget.split(" ")[0] || "";

  const stripAccents = (v: string) =>
    v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const stopWords = new Set(["DE", "DA", "DO", "DAS", "DOS", "COM", "PARA", "EM", "NA", "NO", "E", "A", "O"]);
  const tokenize = (v: string) =>
    stripAccents(v)
      .split(/[^A-Z0-9]+/)
      .filter((w) => w.length >= 2 && !stopWords.has(w) && !/^\d+$/.test(w));

  const targetTokens = tokenize(baseTarget);

  const candidates: Array<{
    code: string;
    description: string;
    image?: string;
    vol: number;
    exactBase: boolean;
    sharedTokens: number;
  }> = [];
  const seenCodes = new Set<string>();
  if (targetCode) seenCodes.add(targetCode.trim());

  // Combina lista fornecida com o catálogo padrão da Cescom
  const allItems: Array<{ code: string; description: string; image?: string }> = [
    ...(catalogProducts || []),
    ...CESCOM_STANDARD_CATALOG,
  ];

  for (const item of allItems) {
    const code = (item.code || "").trim();
    if (!code || seenCodes.has(code)) continue;

    const desc = item.description || "";
    const baseItem = cleanPrincipalDescription(desc);
    if (!baseItem || baseItem.length < 4) continue;
    const itemFirstWord = baseItem.split(" ")[0] || "";
    if (targetFirstWord && itemFirstWord && itemFirstWord !== targetFirstWord) continue;

    // Verifica se a base bate (ex: ambos são "ALVEJANTE Q BOA" ou compartilham marca/linha mesmo com fragrância no meio)
    const minSubLen = Math.max(6, Math.floor(baseTarget.length * 0.65));
    const exactOrSub =
      baseItem.includes(baseTarget) ||
      (baseItem.length >= minSubLen && baseTarget.includes(baseItem)) ||
      (baseTarget.length > 5 && desc.toUpperCase().includes(baseTarget));

    const itemTokens = new Set(tokenize(baseItem));
    const sharedTokens = targetTokens.filter((t) => itemTokens.has(t)).length;
    const minTokensNeeded = targetTokens.length >= 3 ? 2 : targetTokens.length;
    const matchesByTokens =
      sharedTokens >= minTokensNeeded &&
      sharedTokens / Math.max(1, targetTokens.length) >= 0.5;

    if (exactOrSub || matchesByTokens) {
      seenCodes.add(code);
      const img = item.image || findKnownPhotoForCode(code);
      candidates.push({
        code,
        description: desc,
        image: img,
        vol: getNormalizedVolumeAmount(desc),
        exactBase: baseItem === baseTarget,
        sharedTokens,
      });
    }
  }

  const sameVolume = targetVol > 0 ? candidates.filter((c) => c.vol === targetVol) : [];
  const pool = sameVolume.length > 0 ? sameVolume : candidates;

  return pool
    .sort((a, b) => {
      const scoreA = (a.exactBase ? 10 : 0) + a.sharedTokens * 3 + (a.image ? 1 : 0);
      const scoreB = (b.exactBase ? 10 : 0) + b.sharedTokens * 3 + (b.image ? 1 : 0);
      return scoreB - scoreA;
    })
    .slice(0, 8)
    .map(({ code, description, image }) => ({ code, description, image }));
}

/**
 * Busca em 2º plano (catálogo local + site Cescom) a melhor variação de um produto Principal
 * para preencher automaticamente a 2ª foto.
 */
export async function findBestPrincipalVariationOnline(
  origDesc: string,
  origCode = "",
  extraCatalog: Array<{ code?: string; description?: string; image?: string }> = []
): Promise<{ code: string; description: string; image?: string; commonDescription?: string } | null> {
  const trimmedOrig = (origDesc || "").trim();
  if (!trimmedOrig || /^PRODUTO(?:\s+\d+)?$/i.test(trimmedOrig)) {
    return null;
  }

  await preloadMasterCatalog();

  if (origCode) {
    const group = lookupPrincipalGroup(origCode);
    const cleanOrig = origCode.trim().replace(/^0+/, "") || origCode.trim();
    const hasSiblings = group.some((g) => (g.code.trim().replace(/^0+/, "") || g.code.trim()) !== cleanOrig);
    if (hasSiblings) {
      const normalizedExtra = extraCatalog
        .filter((c): c is { code: string; description: string; image?: string } => Boolean(c.code && c.description));
      const localVars = findSemanalVariations(origDesc, origCode, normalizedExtra);
      if (localVars.length > 0) {
        const best = localVars[0];
        return {
          code: best.code,
          description: best.description,
          image: best.image,
          commonDescription: buildPrincipalDescriptionFromGroup(origDesc, origCode),
        };
      }
    }
  }

  const cleanDesc = cleanPrincipalDescription(origDesc);
  if (!cleanDesc || cleanDesc.length < 3 || /^PRODUTO(?:\s+\d+)?$/i.test(cleanDesc)) {
    return null;
  }

  const stopWords = new Set(["PRODUTO", "ITEM", "PARA", "COM", "SEM", "TIPO"]);
  const words = cleanDesc
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !stopWords.has(w.toUpperCase()));
  if (words.length === 0) return null;
  const shortQuery = words.slice(0, 2).join(" ");
  const lastTwoQuery = words.length >= 2 ? words.slice(-2).join(" ") : "";
  const lastWord = words.length >= 1 && words[words.length - 1].length >= 5 ? words[words.length - 1] : "";

  const queries = Array.from(
    new Set([cleanDesc, shortQuery, lastTwoQuery, lastWord].filter((q) => q && q.length >= 3))
  );

  const [onlineLists, onlineSelf] = await Promise.all([
    Promise.all(queries.map((q) => searchCescomProductsOnline(q, 12))),
    !getNormalizedVolumeAmount(origDesc) && origCode
      ? fetchCescomProductOnline(origCode)
      : Promise.resolve(null),
  ]);

  const effectiveDesc =
    onlineSelf?.description && getNormalizedVolumeAmount(onlineSelf.description) > 0
      ? onlineSelf.description
      : origDesc;

  const prefilteredCatalog = searchProductSuggestions(shortQuery || cleanDesc, 60).map((p) => ({
    code: p.code,
    description: p.description,
    image: p.image,
  }));

  const normalizedPool = [
    ...extraCatalog,
    ...prefilteredCatalog,
    ...onlineLists.flat(),
  ].map((c) => ({
    code: c.code || "",
    description: c.description || "",
    image: c.image,
  }));

  const candidates = findSemanalVariations(effectiveDesc, origCode, normalizedPool).filter(
    (c) => c.code.trim() && c.code.trim() !== origCode.trim()
  );

  if (candidates.length === 0) return null;

  const targetVol = getNormalizedVolumeAmount(effectiveDesc);
  const sameVol =
    targetVol > 0
      ? candidates.filter((c) => getNormalizedVolumeAmount(c.description) === targetVol)
      : [];
  const pool = sameVol.length > 0 ? sameVol : candidates;

  const sorted = [...pool].sort((a, b) => {
    const aSameBase = cleanPrincipalDescription(a.description) === cleanDesc ? 2 : 0;
    const bSameBase = cleanPrincipalDescription(b.description) === cleanDesc ? 2 : 0;
    return bSameBase - aSameBase;
  });

  const best = sorted[0];
  if (!best) return null;

  // Garante que a variação encontrada realmente compartilha ao menos 1 palavra relevante (evita produtos nada a ver)
  const normWord = (w: string) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const varWords = new Set(cleanPrincipalDescription(best.description).split(/\s+/).map(normWord));
  const commonWords = cleanDesc
    .split(/\s+/)
    .filter((w) => !stopWords.has(normWord(w)) && varWords.has(normWord(w)));
  if (commonWords.length === 0) return null;
  const commonDescription = commonWords.length >= 2 ? commonWords.join(" ") : undefined;

  return {
    ...best,
    commonDescription,
  };
}

const NON_FOOD_KEYWORDS = [
  "AMACIANTE",
  "AGUA SANITARIA",
  "DETERGENTE",
  "SABAO",
  "SABONETE",
  "DESINFETANTE",
  "ALVEJANTE",
  "LIMPADOR",
  "DESENGORDURANTE",
  "MULTI-USO",
  "MULTIUSO",
  "INSETICIDA",
  "RATICIDA",
  "PEDRA SANITARIA",
  "ESPONJA",
  "BOMBRIL",
  "LA DE ACO",
  "PAPEL HIGIENICO",
  "PAPEL TOALHA",
  "GUARDANAPO",
  "FRALDA",
  "SHAMPOO",
  "CONDICIONADOR",
  "CREME DE PENTEAR",
  "HIDRATANTE",
  "DESODORANTE",
  "CREME DENTAL",
  "ESCOVA DENTAL",
  "ABSORVENTE",
  "PRENDEDOR",
  "VASSOURA",
  "RODO",
  "PANO DE CHAO",
  "SACO DE LIXO",
  "ALCOOL 46",
  "ALCOOL 70",
  "ALCOOL LIQUIDO",
  "VELA",
  "FOSFORO",
  "PILHA",
  "LAMPADA",
  "RACAO",
  "PASTA DE DENTE",
  "ANTISSEPTICO",
  "REMOVEDOR",
  "LUSTRA MOVEIS",
  "ODORIZADOR",
  "AEROSSOL",
  "CLORO",
  "LIMPA VIDRO",
  "LIMPA ALUMINIO",
  "SODA CAUSTICA",
  "TIRA LIMO",
  "TIRA MANCHAS",
  "HIDR.",
  "HIDR ",
  "SAB.",
  "SABAO TAB",
  "AP.BAR",
  "COND.",
  "CR.PENTEAR",
  "DES.AER",
  "DUREPOXI",
  "SUPER BONDER",
  "COLA ",
  "LAVA-ROUPAS",
  "LAVA ROUPAS",
  "PAPEL HIG",
  "TOALHA DE PAPEL",
  "CERA P/",
];

/**
 * Classifica se um item do Encarte Semanal é NÃO-ALIMENTO (limpeza, higiene, perfumaria, bazar, pet).
 */
export function isNonFoodSemanalProduct(description: string, category?: string): boolean {
  const cat = (category || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  if (cat) {
    if (/\b(ALIMENTO|BEBIDA|MERCEARIA|BOMBONIERE|DOCE|MATINAL|LATICINIO|FRIOS)\b/.test(cat)) {
      return false;
    }
    if (/\b(LIMPEZA|HIGIENE|PERFUMARIA|BAZAR|UTILIDADE|PET|NAO ALIMENTO)\b/.test(cat)) {
      return true;
    }
  }

  const norm = (description || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

  return NON_FOOD_KEYWORDS.some((kw) => norm.includes(kw));
}

/**
 * Extrai o volume/peso unitário normalizado (ex: "500ML", "2L", "1KG", "25G") ignorando multiplicadores de fardo (12X, 6X).
 */
export function extractSingleUnitVolumeLabel(raw: string): string | null {
  if (!raw) return null;
  const norm = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

  // Tenta capturar padrão com multiplicador primeiro (ex: "12X1 LT" -> "1L", "6X500 ML" -> "500ML")
  const packMatch = norm.match(/\b\d+\s*X\s*(\d+(?:[.,]\d+)?)\s*(LT|LITRO|LITROS|L|ML|KG|G|GR)\b/);
  const match = packMatch || norm.match(/\b(\d+(?:[.,]\d+)?)\s*(LT|LITRO|LITROS|L|ML|KG|G|GR)\b/);
  if (!match) return null;

  const num = match[1].replace(",", ".");
  let unit = match[2];
  if (unit === "LT" || unit === "LITRO" || unit === "LITROS") unit = "L";
  if (unit === "GR") unit = "G";
  return `${num}${unit}`;
}

export function parseVolumeToBaseAmount(volLabel: string | null): number {
  if (!volLabel) return 0;
  const m = volLabel.match(/^(\d+(?:\.\d+)?)(ML|L|KG|G)$/);
  if (!m) return 0;
  const num = parseFloat(m[1]);
  const unit = m[2];
  return unit === "L" || unit === "KG" ? num * 1000 : num;
}

/**
 * Monta descrição limpa de produto Principal com marca + volume(s) sem código e sem fragrância.
 * Ex: ("AMACIANTE YPÊ AZUL 500ML", ["500ML", "2L"]) -> "AMACIANTE YPÊ 500ML/2L"
 */
export function buildPrincipalDescriptionWithVolumes(
  rawDesc: string,
  volumes: Array<string | null>
): string {
  const base = cleanPrincipalDescription(rawDesc);
  const uniqueVols = Array.from(
    new Set(volumes.map((v) => (v ? v.trim().toUpperCase() : "")).filter(Boolean))
  ).sort((a, b) => parseVolumeToBaseAmount(a) - parseVolumeToBaseAmount(b));

  if (!base) return uniqueVols.join("/");
  if (uniqueVols.length === 0) return base;
  return `${base} ${uniqueVols.join("/")}`;
}

/**
 * Monta descrição limpa de produto Principal removendo automaticamente palavras de
 * fragrância/sabor/variação que diferem entre os produtos do mesmo CODPRODPRINC.
 */
export function buildPrincipalDescriptionFromGroup(
  rawDesc: string,
  targetCode?: string,
  volumes: Array<string | null> = []
): string {
  const code = (targetCode || "").trim();
  let effectiveRaw = (rawDesc || "")
    .replace(/\bLIM\?O\b/gi, "LIMÃO")
    .replace(/\bSAB\?O\b/gi, "SABÃO")
    .replace(/\bFEIJ\?O\b/gi, "FEIJÃO")
    .replace(/\bMA\?\?\b/gi, "MAÇÃ");

  if (code) {
    const group = lookupPrincipalGroup(code, { onlyInStock: false });
    if (group.length >= 2) {
      const normToken = (t: string) =>
        t
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toUpperCase()
          .replace(/[^A-Z0-9?]/g, "");
      const stop = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "COM", "SEM", "PARA", "EM"]);
      const tokenCounts = new Map<string, number>();

      for (const entry of group) {
        const seenInEntry = new Set<string>();
        for (const part of entry.description.split(/[\s./\-–—]+/)) {
          const nt = normToken(part);
          if (!nt || nt.length < 2 || /^\d+$/.test(nt) || stop.has(nt)) continue;
          if (!seenInEntry.has(nt)) {
            seenInEntry.add(nt);
            tokenCounts.set(nt, (tokenCounts.get(nt) ?? 0) + 1);
          }
        }
      }

      const commonThreshold = Math.ceil(group.length * 0.6);
      const varyingTokens = new Set<string>();
      for (const [tok, count] of tokenCounts.entries()) {
        if (count < commonThreshold) {
          varyingTokens.add(tok);
        }
      }

      if (varyingTokens.size > 0) {
        const matchesVarying = (word: string) => {
          const nw = normToken(word);
          if (!nw) return false;
          if (varyingTokens.has(nw)) return true;
          if (nw.includes("?")) {
            const re = new RegExp(`^${nw.replace(/\?/g, ".")}$`);
            for (const vt of varyingTokens) {
              if (re.test(vt)) return true;
            }
          }
          return false;
        };

        // Preserva separadores como "." em "CR.TRAT.SKALA CERAMIDAS"
        const filtered = effectiveRaw
          .split(/\s+/)
          .map((token) => {
            if (token.includes(".")) {
              const subParts = token.split(".").filter((sp) => sp && !matchesVarying(sp));
              return subParts.join(".");
            }
            return matchesVarying(token) ? "" : token;
          })
          .filter(Boolean)
          .join(" ")
          .trim();

        if (filtered.length >= 3) {
          effectiveRaw = filtered;
        }
      }
    }
  }

  const hasExplicitVol = volumes.some((v) => Boolean(v && v.trim()));
  let effectiveVolumes = volumes;
  if (!hasExplicitVol) {
    const descVol = extractSingleUnitVolumeLabel(effectiveRaw);
    const masterVol = code
      ? extractSingleUnitVolumeLabel(lookupMasterProduct(code)?.packaging || "")
      : null;
    const resolvedVol = descVol || masterVol;
    if (resolvedVol) {
      effectiveVolumes = [resolvedVol];
    }
  }

  return buildPrincipalDescriptionWithVolumes(effectiveRaw, effectiveVolumes);
}
