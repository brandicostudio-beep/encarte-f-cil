export interface MasterCatalogEntry {
  code: string;
  description: string;
  packaging: string;
}

interface IndexedMasterEntry extends MasterCatalogEntry {
  normDesc: string;
  normCode: string;
}

type MasterTuple = [string, string, string?];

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
let loadPromise: Promise<void> | null = null;

function hydrateRows(rows: MasterTuple[]): void {
  if (cachedEntries && cachedByCode) return;
  const entries: IndexedMasterEntry[] = new Array(rows.length);
  const byCode = new Map<string, IndexedMasterEntry>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const code = String(row[0] ?? "").trim();
    const description = String(row[1] ?? "").trim().toUpperCase();
    const packaging = String(row[2] ?? "").trim();
    const entry: IndexedMasterEntry = {
      code,
      description,
      packaging,
      normDesc: normalizeFast(description),
      normCode: code.toLowerCase(),
    };
    entries[i] = entry;
    if (code && !byCode.has(code)) {
      byCode.set(code, entry);
    }
  }

  cachedEntries = entries;
  cachedByCode = byCode;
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
        aliases.some((a) => item.normDesc.includes(a) || item.normCode.includes(a))
      )
    ) {
      tokenDesc.push(item);
    }
  }

  return [...exactCode, ...prefixCode, ...startsDesc, ...phraseDesc, ...tokenDesc].slice(0, limit);
}
