import masterCatalogRaw from "@/data/cescom-master-catalog.json";

export interface MasterCatalogEntry {
  code: string;
  description: string;
  packaging: string;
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

let cachedEntries: MasterCatalogEntry[] | null = null;
let cachedByCode: Map<string, MasterCatalogEntry> | null = null;

function ensureLoaded(): void {
  if (cachedEntries && cachedByCode) return;
  const rows = masterCatalogRaw as MasterTuple[];
  const entries: MasterCatalogEntry[] = new Array(rows.length);
  const byCode = new Map<string, MasterCatalogEntry>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const code = String(row[0] ?? "").trim();
    const description = String(row[1] ?? "").trim();
    const packaging = String(row[2] ?? "").trim();
    const entry: MasterCatalogEntry = { code, description, packaging };
    entries[i] = entry;
    if (code && !byCode.has(code)) {
      byCode.set(code, entry);
    }
  }

  cachedEntries = entries;
  cachedByCode = byCode;
}

export function getMasterCatalogEntries(): MasterCatalogEntry[] {
  ensureLoaded();
  return cachedEntries!;
}

export function lookupMasterProduct(code: string): MasterCatalogEntry | undefined {
  const clean = String(code ?? "").trim().replace(/^0+/, "") || String(code ?? "").trim();
  if (!clean) return undefined;
  ensureLoaded();
  return cachedByCode!.get(String(code ?? "").trim()) ?? cachedByCode!.get(clean);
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
