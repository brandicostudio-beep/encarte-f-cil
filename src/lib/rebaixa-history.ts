import type { EncarteProduct } from "@/types/encarte";

export const REBAIXA_HISTORY_STORAGE_KEY = "cescom_rebaixa_history_v1";

let cachedLegacyRecords: RebaixaRecord[] | null = null;
let legacyLoadPromise: Promise<RebaixaRecord[]> | null = null;

export interface RebaixaRecord {
  id: string;
  codprod: string;
  descricao: string;
  embalagem?: string;
  unit?: string;
  precoRebaixa: string;
  precoRebaixaNum: number;
  validadeLote?: string;
  dataInicio: string; // YYYY-MM-DD
  dataFim: string;    // YYYY-MM-DD
  ativoNoEncarte: boolean;
  origem: "encarte_validade" | "exportacao" | "legado_canva";
  updatedAt: string;  // ISO timestamp
}

export function normalizeRebaixaCode(code: string): string {
  const clean = String(code ?? "").split("-")[0].trim();
  return clean.replace(/^0+/, "") || clean;
}

function normalizeCode(code: string): string {
  return normalizeRebaixaCode(code);
}

function normalizeSearchText(text: string): string {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function parsePriceNumber(priceStr?: string | null): number {
  if (!priceStr) return 0;
  const raw = String(priceStr).replace(/[^\d.,]/g, "").trim();
  if (!raw) return 0;

  let normalized = raw;
  const hasComma = raw.includes(",");
  const hasDot = raw.includes(".");

  if (hasComma && hasDot) {
    // Usa o último separador como decimal
    if (raw.lastIndexOf(",") > raw.lastIndexOf(".")) {
      normalized = raw.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = raw.replace(/,/g, "");
    }
  } else if (hasComma) {
    normalized = raw.replace(/\./g, "").replace(",", ".");
  } else if (hasDot) {
    const dotParts = raw.split(".");
    // Se houver apenas um ponto com 1 ou 2 casas decimais (ex: "12.90"), é decimal
    if (dotParts.length === 2 && dotParts[1].length <= 2) {
      normalized = raw;
    } else {
      normalized = raw.replace(/\./g, "");
    }
  }

  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

function todayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function daysBetweenIso(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00`);
  const tb = Date.parse(`${b}T00:00:00`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 999;
  return Math.round(Math.abs(tb - ta) / 86_400_000);
}

export async function preloadLegacyRebaixaHistory(): Promise<RebaixaRecord[]> {
  if (cachedLegacyRecords) return cachedLegacyRecords;
  if (!legacyLoadPromise) {
    legacyLoadPromise = import("@/data/rebaixa-legacy-history.json")
      .then((mod) => {
        const rows = (mod.default ?? mod) as RebaixaRecord[];
        cachedLegacyRecords = Array.isArray(rows) ? rows : [];
        return cachedLegacyRecords;
      })
      .catch(() => {
        cachedLegacyRecords = [];
        return [];
      });
  }
  return legacyLoadPromise;
}

export function getLegacyRebaixaRecords(): RebaixaRecord[] {
  return cachedLegacyRecords || [];
}

/**
 * Lê apenas os registros gravados em runtime no localStorage (sem os 2.6k registros legados),
 * evitando serializar ~1MB a cada edição no encarte.
 */
export function loadRuntimeRebaixaHistory(): RebaixaRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(REBAIXA_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RebaixaRecord[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r) => r && r.origem !== "legado_canva");
  } catch {
    return [];
  }
}

export function loadRebaixaHistory(): RebaixaRecord[] {
  const legacy = getLegacyRebaixaRecords();
  const safeLocal = loadRuntimeRebaixaHistory();
  if (legacy.length === 0) return safeLocal;
  const byId = new Map<string, RebaixaRecord>();
  for (const item of legacy) {
    if (item && item.id) byId.set(item.id, item);
  }
  for (const item of safeLocal) {
    if (item && item.id) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => {
    if (a.ativoNoEncarte !== b.ativoNoEncarte) return a.ativoNoEncarte ? -1 : 1;
    if (b.dataFim !== a.dataFim) return b.dataFim.localeCompare(a.dataFim);
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function saveRebaixaHistory(records: RebaixaRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    // Nunca grava registros legados estáticos no localStorage (eles já moram no JSON fixo)
    const runtimeOnly = records.filter((r) => r && r.origem !== "legado_canva");
    localStorage.setItem(REBAIXA_HISTORY_STORAGE_KEY, JSON.stringify(runtimeOnly));
  } catch {
    /* ignore storage quota */
  }
}

/**
 * Registra ou estende o período de rebaixa para cada produto incluído no Encarte de Validade.
 * - Mesmo código + mesmo preço + mesma validade (ou período contínuo até 10 dias): estende `dataFim`.
 * - Preço ou lote diferente, ou retorno após >10 dias fora: cria novo registro de período.
 * - Códigos que saíram do encarte têm `ativoNoEncarte` marcado como `false`, mantendo o histórico intacto.
 */
export function syncRebaixaHistoryFromFlyer(
  products: EncarteProduct[],
  origem: "encarte_validade" | "exportacao" = "encarte_validade",
  now = new Date()
): RebaixaRecord[] {
  const existing = loadRuntimeRebaixaHistory();
  const today = todayIsoDate(now);
  const nowIso = now.toISOString();

  const activeProducts = products.filter(
    (p) => p && p.included !== false && normalizeCode(p.code).length > 0
  );
  const activeCodeSet = new Set(activeProducts.map((p) => normalizeCode(p.code)));

  const next = existing.map((rec) =>
    activeCodeSet.has(normalizeCode(rec.codprod))
      ? { ...rec }
      : { ...rec, ativoNoEncarte: false }
  );

  for (const prod of activeProducts) {
    const codprod = normalizeCode(prod.code);
    const precoNum = parsePriceNumber(prod.price);
    const precoStr = prod.price?.trim() || (precoNum > 0 ? precoNum.toFixed(2).replace(".", ",") : "");
    // Só registra rebaixa quando o produto já tem preço definido ou está sendo exportado
    if (precoNum <= 0) continue;

    const validade = (prod.validity || "").trim();
    const desc = (prod.name || `PRODUTO ${codprod}`).trim().toUpperCase();

    // Procura registro mais recente do mesmo código com mesmo preço e mesma validade
    const matchIdx = next.findIndex((r) => {
      if (normalizeCode(r.codprod) !== codprod) return false;
      const samePrice = Math.abs(r.precoRebaixaNum - precoNum) < 0.01;
      const sameVal = (r.validadeLote || "") === validade;
      const continuous = r.ativoNoEncarte || daysBetweenIso(r.dataFim, today) <= 10;
      return samePrice && sameVal && continuous;
    });

    if (matchIdx >= 0) {
      const cur = next[matchIdx];
      next[matchIdx] = {
        ...cur,
        descricao: desc || cur.descricao,
        embalagem: prod.packaging || cur.embalagem,
        unit: prod.unit || cur.unit,
        dataFim: today > cur.dataFim ? today : cur.dataFim,
        ativoNoEncarte: true,
        origem: origem === "exportacao" ? "exportacao" : cur.origem,
        updatedAt: nowIso,
      };
    } else {
      // Marca registros anteriores desse código como inativos antes de abrir novo período
      for (let i = 0; i < next.length; i++) {
        if (normalizeCode(next[i].codprod) === codprod) {
          next[i] = { ...next[i], ativoNoEncarte: false };
        }
      }
      next.unshift({
        id: `${codprod}_${today}_${precoNum.toFixed(2)}_${Math.random().toString(36).slice(2, 6)}`,
        codprod,
        descricao: desc,
        embalagem: prod.packaging || undefined,
        unit: prod.unit || "UND",
        precoRebaixa: precoStr,
        precoRebaixaNum: precoNum,
        validadeLote: validade || undefined,
        dataInicio: today,
        dataFim: today,
        ativoNoEncarte: true,
        origem,
        updatedAt: nowIso,
      });
    }
  }

  // Ordena: ativos primeiro, depois por dataFim mais recente
  next.sort((a, b) => {
    if (a.ativoNoEncarte !== b.ativoNoEncarte) return a.ativoNoEncarte ? -1 : 1;
    if (b.dataFim !== a.dataFim) return b.dataFim.localeCompare(a.dataFim);
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  saveRebaixaHistory(next);
  return next;
}

/**
 * Busca no histórico de rebaixas por código exato/parcial ou descrição.
 */
export function searchRebaixaHistory(
  query: string,
  records: RebaixaRecord[] = loadRebaixaHistory()
): RebaixaRecord[] {
  const q = normalizeSearchText(query).trim();
  if (!q) return records;
  const cleanCodeQuery = q.replace(/^0+/, "");
  return records.filter((r) => {
    const code = normalizeCode(r.codprod).toLowerCase();
    const desc = normalizeSearchText(r.descricao || "");
    return (
      code.includes(q) ||
      (cleanCodeQuery.length > 0 && code.includes(cleanCodeQuery)) ||
      desc.includes(q)
    );
  });
}

export function formatIsoDateBR(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!m) return iso || "";
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatRebaixaSummaryForCommercial(rec: RebaixaRecord): string {
  const periodo =
    rec.dataInicio === rec.dataFim
      ? `em ${formatIsoDateBR(rec.dataInicio)}`
      : `de ${formatIsoDateBR(rec.dataInicio)} a ${formatIsoDateBR(rec.dataFim)}`;
  const status = rec.ativoNoEncarte ? "está em rebaixa ATIVA" : "esteve em rebaixa";
  const valPart = rec.validadeLote ? ` (Val. ${rec.validadeLote})` : "";
  const unitPart = rec.precoRebaixaNum > 0 && rec.unit ? `/${rec.unit}` : "";
  const pricePart = rec.precoRebaixaNum > 0 ? `por R$ ${rec.precoRebaixa}${unitPart}` : `(${rec.precoRebaixa})`;
  return `Produto ${rec.codprod} - ${rec.descricao} ${status} ${periodo} ${pricePart}${valPart}.`;
}

export function formatFullProductRebaixaSummaryForCommercial(records: RebaixaRecord[]): string {
  if (!records || records.length === 0) return "";
  if (records.length === 1) return formatRebaixaSummaryForCommercial(records[0]);
  const head = records[0];
  const sorted = [...records].sort((a, b) => b.dataFim.localeCompare(a.dataFim));
  const lines = sorted.map((rec) => {
    const periodo =
      rec.dataInicio === rec.dataFim
        ? `em ${formatIsoDateBR(rec.dataInicio)}`
        : `de ${formatIsoDateBR(rec.dataInicio)} a ${formatIsoDateBR(rec.dataFim)}`;
    const status = rec.ativoNoEncarte ? "ATIVA" : "anterior";
    const unitPart = rec.precoRebaixaNum > 0 && rec.unit ? `/${rec.unit}` : "";
    const pricePart = rec.precoRebaixaNum > 0 ? `R$ ${rec.precoRebaixa}${unitPart}` : rec.precoRebaixa;
    const valPart = rec.validadeLote ? ` (Val. ${rec.validadeLote})` : "";
    return `• ${periodo}: ${pricePart} [${status}]${valPart}`;
  });
  return `Produto ${head.codprod} - ${head.descricao} (${sorted.length} registros de rebaixa):\n${lines.join("\n")}`;
}
