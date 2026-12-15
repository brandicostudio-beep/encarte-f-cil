export interface MasterCatalogEntry {
  code: string;
  description: string;
  packaging: string;
  principalCode?: string;
  supplier?: string;
  stock?: number;
  saleUnit?: string;
}

interface IndexedMasterEntry extends MasterCatalogEntry {
  normDesc: string;
  normCode: string;
  normSupplier: string;
}

type MasterTuple = [string, string, string?, string?, string?, number?, string?];

export function normalizeWinthorSaleUnit(raw?: string | null): string {
  const u = String(raw ?? "").trim().toUpperCase();
  if (!u) return "";
  if (/^CXA?$|^CAIXA$/.test(u)) return "CX";
  if (/^PCTE?$|^PC$|^PACOTE$/.test(u)) return "PCT";
  if (/^FD$|^FARDO$|^FRD$/.test(u)) return "FD";
  if (/^DISP$|^DSP$|^DISPLAY$|^DP$/.test(u)) return "DISP";
  if (/^UND?$|^UN$|^UNIDADE$|^UNID$/.test(u)) return "UND";
  if (/^EB$|^EMB$|^EMBALAGEM$/.test(u)) return "EMB";
  if (/^BD$|^BLD$|^BALDE$/.test(u)) return "BLD";
  return u;
}

const WINTHOR_SEARCH_ALIASES: Record<string, string[]> = {
  amaciante: ["amac"],
  amac: ["amaciante"],
  shampoo: ["sh"],
  sh: ["shampoo"],
  condicionador: ["cond"],
  cond: ["condicionador"],
  biscoito: ["bisc"],
  bisc: ["biscoito"],
  sabonete: ["sab"],
  sab: ["sabonete"],
  desodorante: ["des", "desod"],
  des: ["desodorante"],
  desod: ["desodorante"],
  creme: ["cr"],
  cr: ["creme"],
  extrato: ["ext"],
  ext: ["extrato"],
  refresco: ["ref"],
  ref: ["refresco"],
  bebida: ["beb"],
  beb: ["bebida"],
  limpador: ["limp"],
  limp: ["limpador"],
  detergente: ["det", "deterg"],
  deterg: ["detergente"],
  amendoim: ["amend"],
  amend: ["amendoim"],
  chocolate: ["choc"],
  choc: ["chocolate"],
  havaianas: ["hav"],
  hav: ["havaianas"],
  margarina: ["marg"],
  marg: ["margarina"],
  absorvente: ["abs"],
  abs: ["absorvente"],
  macarrao: ["mac"],
  mac: ["macarrao"],
  papel: ["pap"],
  pap: ["papel"],
  refrigerante: ["refrig"],
  refrig: ["refrigerante"],
};

function normalizeFast(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

let cachedEntries: IndexedMasterEntry[] | null = null;
let cachedByCode: Map<string, IndexedMasterEntry> | null = null;
let cachedByPrincipal: Map<string, IndexedMasterEntry[]> | null = null;
let cachedSuppliers: string[] = [];
let loadPromise: Promise<void> | null = null;

function hydrateRows(rows: MasterTuple[]): void {
  if (cachedEntries && cachedByCode) return;
  const entries: IndexedMasterEntry[] = new Array(rows.length);
  const byCode = new Map<string, IndexedMasterEntry>();
  const byPrincipal = new Map<string, IndexedMasterEntry[]>();
  const supplierSet = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const code = String(row[0] ?? "").trim();
    const description = String(row[1] ?? "").trim().toUpperCase();
    const packaging = String(row[2] ?? "").trim();
    const principalCode = String(row[3] ?? "").trim() || code;
    const supplier = String(row[4] ?? "").trim().toUpperCase();
    const stock = typeof row[5] === "number" && Number.isFinite(row[5]) ? row[5] : undefined;
    const saleUnit = normalizeWinthorSaleUnit(row[6]) || undefined;
    const entry: IndexedMasterEntry = {
      code,
      description,
      packaging,
      principalCode,
      supplier: supplier || undefined,
      stock,
      saleUnit,
      normDesc: normalizeFast(description),
      normCode: code.toLowerCase(),
      normSupplier: supplier ? normalizeFast(supplier) : "",
    };
    entries[i] = entry;
    if (code && !byCode.has(code)) {
      byCode.set(code, entry);
    }
    if (principalCode) {
      const group = byPrincipal.get(principalCode);
      if (group) group.push(entry);
      else byPrincipal.set(principalCode, [entry]);
    }
    if (supplier) {
      supplierSet.add(supplier);
    }
  }

  cachedEntries = entries;
  cachedByCode = byCode;
  cachedByPrincipal = byPrincipal;
  cachedSuppliers = Array.from(supplierSet).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
 * Substitui o catálogo mestre em memória (ex.: após importar a planilha atualizada de estoque).
 */
export function replaceMasterCatalogRows(rows: MasterTuple[]): number {
  cachedEntries = null;
  cachedByCode = null;
  cachedByPrincipal = null;
  cachedSuppliers = [];
  loadPromise = Promise.resolve();
  hydrateRows(rows);
  return cachedEntries ? (cachedEntries as IndexedMasterEntry[]).length : 0;
}

/**
 * Carrega o catálogo mestre (24.8k produtos) de forma assíncrona em chunk separado
 * para não pesar o carregamento inicial da aplicação.
 */
export function preloadMasterCatalog(): Promise<void> {
  if (cachedEntries && cachedByCode) return Promise.resolve();
  if (!loadPromise) {
    loadPromise = import("@/data/cescom-master-catalog.json")
      .then((mod) => {
        const rows = (mod.default ?? mod) as MasterTuple[];
        if (Array.isArray(rows)) {
          hydrateRows(rows);
        }
      })
      .catch(() => {
        /* ignore load failures */
      });
  }
  return loadPromise;
}

export function isMasterCatalogReady(): boolean {
  return cachedEntries !== null;
}

export function getMasterCatalogCount(): number {
  return cachedEntries ? cachedEntries.length : 0;
}

export function getMasterCatalogEntries(): MasterCatalogEntry[] {
  if (!cachedEntries) {
    void preloadMasterCatalog();
    return [];
  }
  return cachedEntries;
}

export function lookupMasterProduct(code: string): MasterCatalogEntry | undefined {
  if (!cachedByCode) {
    void preloadMasterCatalog();
    return undefined;
  }
  const raw = String(code ?? "").trim();
  const clean = raw.replace(/^0+/, "") || raw;
  if (!clean) return undefined;
  return cachedByCode.get(raw) ?? cachedByCode.get(clean);
}

export function lookupMasterPackaging(code: string): string {
  return lookupMasterProduct(code)?.packaging ?? "";
}

export function lookupMasterSaleUnit(code: string): string {
  return lookupMasterProduct(code)?.saleUnit ?? "";
}

export function isMasterProductInStock(entry: Pick<MasterCatalogEntry, "stock">): boolean {
  return entry.stock === undefined || entry.stock > 0;
}

/**
 * Retorna todos os produtos do catálogo que compartilham o mesmo CODPRODPRINC
 * (útil para agrupar variações/sabores/tamanhos exatamente como no WinThor).
 * Por padrão filtra produtos sem estoque (`stock <= 0`).
 */
export function lookupPrincipalGroup(
  code: string,
  options?: { onlyInStock?: boolean }
): MasterCatalogEntry[] {
  if (!cachedByCode || !cachedByPrincipal) {
    void preloadMasterCatalog();
    return [];
  }
  const raw = String(code ?? "").trim();
  const clean = raw.replace(/^0+/, "") || raw;
  if (!clean) return [];
  const item = cachedByCode.get(raw) ?? cachedByCode.get(clean);
  const principalKey = item?.principalCode || clean;
  const list = cachedByPrincipal.get(principalKey) ?? cachedByPrincipal.get(raw) ?? [];
  const onlyInStock = options?.onlyInStock ?? true;
  return onlyInStock ? list.filter(isMasterProductInStock) : list;
}

/**
 * Lista os nomes de fornecedores distintos disponíveis no catálogo mestre.
 */
export function listMasterSuppliers(query = "", limit = 25): string[] {
  if (!cachedEntries) {
    void preloadMasterCatalog();
    return [];
  }
  const q = normalizeFast(query);
  if (!q) return cachedSuppliers.slice(0, limit);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const s of cachedSuppliers) {
    const ns = normalizeFast(s);
    if (ns.startsWith(q)) starts.push(s);
    else if (ns.includes(q)) contains.push(s);
    if (starts.length + contains.length >= limit * 2) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

/**
 * Busca produtos por fornecedor (FORNECEDOR) e opcionalmente filtra por texto/marca.
 * Quando `distinctPrincipal` é true, prioriza produtos com CODPRODPRINC distintos.
 * Por padrão filtra produtos sem estoque (`stock <= 0`).
 */
export function searchMasterBySupplier(
  supplierQuery: string,
  options?: { brandOrText?: string; limit?: number; distinctPrincipal?: boolean; onlyInStock?: boolean }
): MasterCatalogEntry[] {
  if (!cachedEntries) {
    void preloadMasterCatalog();
    return [];
  }
  const normSup = normalizeFast(supplierQuery);
  const normText = normalizeFast(options?.brandOrText || "");
  const limit = options?.limit ?? 30;
  const distinctPrincipal = options?.distinctPrincipal ?? false;
  const onlyInStock = options?.onlyInStock ?? true;
  if (!normSup && !normText) return [];

  const results: MasterCatalogEntry[] = [];
  const seenPrincipals = new Set<string>();

  for (let i = 0; i < cachedEntries.length; i++) {
    const item = cachedEntries[i];
    if (onlyInStock && !isMasterProductInStock(item)) continue;
    const supMatch = !normSup || item.normSupplier.includes(normSup);
    const textMatch = !normText || item.normDesc.includes(normText) || item.normSupplier.includes(normText);
    if (!supMatch || !textMatch) continue;

    if (distinctPrincipal) {
      const pKey = item.principalCode || item.code;
      if (seenPrincipals.has(pKey)) continue;
      seenPrincipals.add(pKey);
    }
    results.push(item);
    if (results.length >= limit) break;
  }
  return results;
}

/**
 * Expands each normalized query token into acceptable Winthor abbreviations or
 * full words (e.g. `["amaciante"]` -> `[["amaciante", "amac"]]`) so users can
 * search either the full Portuguese word or the Winthor abbreviation.
 */
export function expandWinthorSearchAliases(tokens: string[]): string[][] {
  return tokens.map((token) => {
    const aliases = WINTHOR_SEARCH_ALIASES[token];
    if (!aliases || aliases.length === 0) return [token];
    return [token, ...aliases];
  });
}

/**
 * Busca rápida no catálogo mestre pré-normalizado (sem re-normalizar a cada tecla).
 */
export function searchMasterCatalog(query: string, limit = 15): MasterCatalogEntry[] {
  if (!cachedEntries || !cachedByCode) {
    void preloadMasterCatalog();
    return [];
  }
  const rawQuery = query.trim();
  if (!rawQuery) return cachedEntries.slice(0, limit);

  const normQuery = normalizeFast(rawQuery);
  const tokens = normQuery.split(/\s+/).filter(Boolean);
  const tokenGroups = expandWinthorSearchAliases(tokens);
  const isNumeric = /^\d+$/.test(rawQuery);

  // Atalho O(1) para código exato quando a busca é numérica
  if (isNumeric) {
    const exact = cachedByCode.get(rawQuery) ?? cachedByCode.get(rawQuery.replace(/^0+/, "") || rawQuery);
    if (exact && limit <= 1) return [exact];
  }

  const exactCode: MasterCatalogEntry[] = [];
  const prefixCode: MasterCatalogEntry[] = [];
  const startsDesc: MasterCatalogEntry[] = [];
  const phraseDesc: MasterCatalogEntry[] = [];
  const tokenDesc: MasterCatalogEntry[] = [];

  for (let i = 0; i < cachedEntries.length; i++) {
    const item = cachedEntries[i];
    if (item.code === rawQuery) {
      exactCode.push(item);
      if (exactCode.length >= limit) break;
    } else if (isNumeric && item.code.startsWith(rawQuery)) {
      if (prefixCode.length < limit) prefixCode.push(item);
    } else if (item.code.includes(rawQuery)) {
      if (prefixCode.length < limit) prefixCode.push(item);
    } else if (item.normDesc.startsWith(normQuery)) {
      if (startsDesc.length < limit) startsDesc.push(item);
    } else if (item.normDesc.includes(normQuery)) {
      if (phraseDesc.length < limit) phraseDesc.push(item);
    } else if (
      tokenDesc.length < limit &&
      tokenGroups.length > 0 &&
      tokenGroups.every((aliases) =>
        aliases.some(
          (a) =>
            item.normDesc.includes(a) ||
            item.normCode.includes(a) ||
            (item.normSupplier && item.normSupplier.includes(a))
        )
      )
    ) {
      tokenDesc.push(item);
    }
  }

  return [...exactCode, ...prefixCode, ...startsDesc, ...phraseDesc, ...tokenDesc].slice(0, limit);
}
