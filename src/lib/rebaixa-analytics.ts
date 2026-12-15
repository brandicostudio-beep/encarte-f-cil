import {
  formatIsoDateBR,
  normalizeRebaixaCode,
  type RebaixaRecord,
} from "./rebaixa-history";
import type { ValidadeSnapshot } from "@/types/painel-validade";

export type RebaixaTimelineOutcome =
  | "ativo"
  | "travou"
  | "escoou"
  | "unico"
  | "sem_preco";

export interface RebaixaTimelinePoint {
  id: string;
  dataInicio: string;
  dataFim: string;
  validadeLote: string;
  precoNum: number;
  precoStr: string;
  unit: string;
  duracaoDias: number;
  outcome: RebaixaTimelineOutcome;
  dropFromPrevPercent: number | null;
}

export type RebaixaBehaviorClassification =
  | "excesso_compra"
  | "encalhe_preco"
  | "pontual";

export interface RebaixaProductBehavior {
  codprod: string;
  descricao: string;
  totalEntries: number;
  distinctLotsCount: number;
  avgDaysInRebaixa: number;
  maxPrice: number;
  minPrice: number;
  priceDropPercent: number;
  lastClearingPrice: number | null;
  lastClearingPriceStr: string | null;
  lastClearingUnit: string | null;
  stalledPricesCount: number;
  classification: RebaixaBehaviorClassification;
  lastEntryDate: string;
  timeline: RebaixaTimelinePoint[];
}

export interface MonthlyRebaixaVolume {
  month: string; // YYYY-MM
  label: string; // MMM/YY
  totalRecords: number;
  uniqueProducts: number;
}

export interface RebaixaSnapshotVelocity {
  snapshotsCompared: number;
  avgDailySalesInRebaixa: number;
  avgDailySalesBaseline: number;
  accelerationFactor: number | null;
}

function daysInclusive(startIso: string, endIso: string): number {
  const ta = Date.parse(`${startIso}T00:00:00`);
  const tb = Date.parse(`${endIso}T00:00:00`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 1;
  return Math.max(1, Math.round((tb - ta) / 86_400_000) + 1);
}

const MONTH_ABBR = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

function formatMonthLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const idx = Number(m[2]) - 1;
  const abbr = MONTH_ABBR[idx] || m[2];
  return `${abbr}/${m[1].slice(2)}`;
}

/**
 * Agrupa registros por código normalizado e infere comportamento de saída
 * comparando datas, validadeLote e evolução de preço.
 */
export function buildRebaixaProductBehaviors(
  records: RebaixaRecord[]
): Map<string, RebaixaProductBehavior> {
  const grouped = new Map<string, RebaixaRecord[]>();
  for (const r of records) {
    if (!r || !r.codprod) continue;
    const code = normalizeRebaixaCode(r.codprod);
    if (!code) continue;
    const list = grouped.get(code);
    if (list) list.push(r);
    else grouped.set(code, [r]);
  }

  const result = new Map<string, RebaixaProductBehavior>();

  for (const [code, rawList] of grouped.entries()) {
    const sorted = [...rawList].sort((a, b) => {
      if (a.dataInicio !== b.dataInicio) return a.dataInicio.localeCompare(b.dataInicio);
      return a.dataFim.localeCompare(b.dataFim);
    });

    const lotsMap = new Map<string, RebaixaRecord[]>();
    for (const item of sorted) {
      const lotKey = (item.validadeLote || "SEM_VALIDADE").trim() || "SEM_VALIDADE";
      const lotList = lotsMap.get(lotKey);
      if (lotList) lotList.push(item);
      else lotsMap.set(lotKey, [item]);
    }

    const distinctLots = Array.from(lotsMap.keys()).filter((k) => k !== "SEM_VALIDADE");
    const distinctLotsCount = Math.max(1, distinctLots.length || lotsMap.size);

    // Duração média por lote (da primeira à última data do lote no encarte)
    let lotDaysSum = 0;
    for (const lotRecs of lotsMap.values()) {
      const firstStart = lotRecs[0].dataInicio;
      let lastEnd = lotRecs[0].dataFim;
      for (const lr of lotRecs) {
        if (lr.dataFim > lastEnd) lastEnd = lr.dataFim;
      }
      lotDaysSum += daysInclusive(firstStart, lastEnd);
    }
    const avgDaysInRebaixa = Math.round(lotDaysSum / lotsMap.size);

    // Classifica cada ponto da linha do tempo comparando com o próximo registro do mesmo lote
    const timeline: RebaixaTimelinePoint[] = [];
    let stalledPricesCount = 0;
    let lastClearingPrice: number | null = null;
    let lastClearingPriceStr: string | null = null;
    let lastClearingUnit: string | null = null;

    for (let i = 0; i < sorted.length; i++) {
      const cur = sorted[i];
      const curLot = (cur.validadeLote || "").trim();
      const duracaoDias = daysInclusive(cur.dataInicio, cur.dataFim);

      // Procura próximo registro posterior do mesmo lote (ou próximo até 30 dias se sem validade)
      let nextSameLot: RebaixaRecord | undefined;
      for (let j = i + 1; j < sorted.length; j++) {
        const cand = sorted[j];
        const candLot = (cand.validadeLote || "").trim();
        if (curLot && candLot) {
          if (curLot === candLot) {
            nextSameLot = cand;
            break;
          }
        } else if (daysInclusive(cur.dataFim, cand.dataInicio) <= 30) {
          nextSameLot = cand;
          break;
        }
      }

      let prevSameLot: RebaixaRecord | undefined;
      for (let j = i - 1; j >= 0; j--) {
        const cand = sorted[j];
        const candLot = (cand.validadeLote || "").trim();
        if (curLot && candLot && curLot === candLot) {
          prevSameLot = cand;
          break;
        }
      }

      let outcome: RebaixaTimelineOutcome = "unico";
      if (cur.ativoNoEncarte) {
        outcome = "ativo";
      } else if (cur.precoRebaixaNum <= 0) {
        outcome = "sem_preco";
      } else if (nextSameLot) {
        // Se voltou no mesmo lote (com preço igual ou menor), o preço anterior travou / precisou insistir
        if (
          nextSameLot.precoRebaixaNum > 0 &&
          nextSameLot.precoRebaixaNum <= cur.precoRebaixaNum
        ) {
          outcome = "travou";
          stalledPricesCount++;
        } else {
          outcome = "travou";
          stalledPricesCount++;
        }
      } else {
        // Última aparição daquele lote antes de sair do encarte
        const hadEarlierInLot = Boolean(prevSameLot);
        outcome = hadEarlierInLot ? "escoou" : "unico";
        lastClearingPrice = cur.precoRebaixaNum;
        lastClearingPriceStr = cur.precoRebaixa;
        lastClearingUnit = cur.unit || "UND";
      }

      let dropFromPrevPercent: number | null = null;
      if (
        prevSameLot &&
        prevSameLot.precoRebaixaNum > 0 &&
        cur.precoRebaixaNum > 0 &&
        cur.precoRebaixaNum < prevSameLot.precoRebaixaNum
      ) {
        dropFromPrevPercent = Math.round(
          ((prevSameLot.precoRebaixaNum - cur.precoRebaixaNum) /
            prevSameLot.precoRebaixaNum) *
            100
        );
      }

      timeline.push({
        id: cur.id,
        dataInicio: cur.dataInicio,
        dataFim: cur.dataFim,
        validadeLote: cur.validadeLote || "",
        precoNum: cur.precoRebaixaNum,
        precoStr: cur.precoRebaixa,
        unit: cur.unit || "UND",
        duracaoDias,
        outcome,
        dropFromPrevPercent,
      });
    }

    const priced = sorted.filter((r) => r.precoRebaixaNum > 0);
    const maxPrice = priced.length > 0 ? Math.max(...priced.map((r) => r.precoRebaixaNum)) : 0;
    const minPrice = priced.length > 0 ? Math.min(...priced.map((r) => r.precoRebaixaNum)) : 0;
    const priceDropPercent =
      maxPrice > 0 && minPrice < maxPrice
        ? Math.round(((maxPrice - minPrice) / maxPrice) * 100)
        : 0;

    let classification: RebaixaBehaviorClassification = "pontual";
    if (distinctLotsCount >= 3) {
      classification = "excesso_compra";
    } else if (stalledPricesCount >= 1 || sorted.length >= 2) {
      classification = "encalhe_preco";
    }

    const latest = sorted[sorted.length - 1];

    result.set(code, {
      codprod: code,
      descricao: latest.descricao,
      totalEntries: sorted.length,
      distinctLotsCount,
      avgDaysInRebaixa,
      maxPrice,
      minPrice,
      priceDropPercent,
      lastClearingPrice,
      lastClearingPriceStr,
      lastClearingUnit,
      stalledPricesCount,
      classification,
      lastEntryDate: latest.dataFim,
      timeline,
    });
  }

  return result;
}

export function getTopRebaixaProducts(
  behaviors: Map<string, RebaixaProductBehavior>,
  mode: "reincidencia" | "encalhe",
  limit = 10
): RebaixaProductBehavior[] {
  const list = Array.from(behaviors.values());
  if (mode === "reincidencia") {
    return list
      .filter((b) => b.totalEntries >= 2)
      .sort((a, b) => {
        if (b.distinctLotsCount !== a.distinctLotsCount) {
          return b.distinctLotsCount - a.distinctLotsCount;
        }
        return b.totalEntries - a.totalEntries;
      })
      .slice(0, limit);
  }
  return list
    .filter((b) => b.stalledPricesCount > 0 || b.priceDropPercent > 0)
    .sort((a, b) => {
      if (b.priceDropPercent !== a.priceDropPercent) {
        return b.priceDropPercent - a.priceDropPercent;
      }
      if (b.avgDaysInRebaixa !== a.avgDaysInRebaixa) {
        return b.avgDaysInRebaixa - a.avgDaysInRebaixa;
      }
      return b.totalEntries - a.totalEntries;
    })
    .slice(0, limit);
}

export function getMonthlyRebaixaVolume(
  records: RebaixaRecord[]
): MonthlyRebaixaVolume[] {
  const byMonth = new Map<string, { count: number; codes: Set<string> }>();
  for (const r of records) {
    if (!r.dataInicio || r.dataInicio.length < 7) continue;
    const ym = r.dataInicio.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    let bucket = byMonth.get(ym);
    if (!bucket) {
      bucket = { count: 0, codes: new Set() };
      byMonth.set(ym, bucket);
    }
    bucket.count++;
    bucket.codes.add(normalizeRebaixaCode(r.codprod));
  }

  return Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, info]) => ({
      month,
      label: formatMonthLabel(month),
      totalRecords: info.count,
      uniqueProducts: info.codes.size,
    }));
}

/**
 * Cruza snapshots salvos no Acompanhamento de Validade com os períodos de rebaixa
 * para medir a velocidade real de venda quando o produto está em rebaixa vs ritmo normal.
 */
export function getRebaixaVelocityFromSnapshots(
  codprod: string,
  snapshots: ValidadeSnapshot[],
  rebaixaRecords: RebaixaRecord[]
): RebaixaSnapshotVelocity | null {
  const normCode = normalizeRebaixaCode(codprod);
  if (!normCode || snapshots.length < 2) return null;

  const prodRebaixas = rebaixaRecords.filter(
    (r) => normalizeRebaixaCode(r.codprod) === normCode
  );
  if (prodRebaixas.length === 0) return null;

  const sortedSnaps = [...snapshots].sort((a, b) =>
    (a.referenceDate || a.criadoEm).localeCompare(b.referenceDate || b.criadoEm)
  );

  const rebaixaRates: number[] = [];
  const baselineRates: number[] = [];
  let compared = 0;

  for (let i = 1; i < sortedSnaps.length; i++) {
    const prev = sortedSnaps[i - 1];
    const cur = sortedSnaps[i];
    const prevIso = (prev.referenceDate || prev.criadoEm).slice(0, 10);
    const curIso = (cur.referenceDate || cur.criadoEm).slice(0, 10);
    const diffDays = daysInclusive(prevIso, curIso) - 1;
    if (diffDays <= 0 || diffDays > 45) continue;

    const prevLots = prev.lotes.filter(
      (l) => normalizeRebaixaCode(l.codprod) === normCode
    );
    const curLots = cur.lotes.filter(
      (l) => normalizeRebaixaCode(l.codprod) === normCode
    );
    if (prevLots.length === 0 || curLots.length === 0) continue;

    const prevStock = prevLots.reduce((s, l) => s + (l.qtdisp_wms || 0), 0);
    const curStock = curLots.reduce((s, l) => s + (l.qtdisp_wms || 0), 0);
    const delta = prevStock - curStock;
    if (delta < 0) continue; // Houve entrada de estoque, não dá pra medir saída pura

    compared++;
    const dailyRate = delta / diffDays;

    const wasInRebaixa = prodRebaixas.some(
      (r) => r.dataInicio <= curIso && r.dataFim >= prevIso
    );
    if (wasInRebaixa) {
      rebaixaRates.push(dailyRate);
    } else {
      baselineRates.push(dailyRate);
    }

    // Também usa média fechada dos lotes como baseline se não houver janela fora de rebaixa
    const avgClosed =
      curLots[0].vendaM1 || curLots[0].vendaM2 || curLots[0].vendaM3;
    if (!wasInRebaixa && typeof avgClosed === "number" && avgClosed > 0) {
      baselineRates.push(avgClosed / 30);
    }
  }

  if (rebaixaRates.length === 0) return null;

  const avgDailySalesInRebaixa =
    rebaixaRates.reduce((a, b) => a + b, 0) / rebaixaRates.length;
  const avgDailySalesBaseline =
    baselineRates.length > 0
      ? baselineRates.reduce((a, b) => a + b, 0) / baselineRates.length
      : 0;

  const accelerationFactor =
    avgDailySalesBaseline > 0
      ? Math.round((avgDailySalesInRebaixa / avgDailySalesBaseline) * 10) / 10
      : null;

  return {
    snapshotsCompared: compared,
    avgDailySalesInRebaixa: Math.round(avgDailySalesInRebaixa * 100) / 100,
    avgDailySalesBaseline: Math.round(avgDailySalesBaseline * 100) / 100,
    accelerationFactor,
  };
}

export function formatBehaviorSummaryLine(b: RebaixaProductBehavior): string {
  const parts: string[] = [
    `${b.totalEntries} ${b.totalEntries === 1 ? "entrada" : "entradas"}`,
    `${b.distinctLotsCount} ${b.distinctLotsCount === 1 ? "lote" : "lotes"}`,
    `média ${b.avgDaysInRebaixa}d em rebaixa`,
  ];
  if (b.lastClearingPriceStr && b.lastClearingPrice && b.lastClearingPrice > 0) {
    parts.push(`último preço de saída: R$ ${b.lastClearingPriceStr}/${b.lastClearingUnit || "UND"}`);
  }
  if (b.priceDropPercent > 0) {
    parts.push(`queda de ${b.priceDropPercent}%`);
  }
  if (b.timeline.length > 0) {
    parts.push(`última vez em ${formatIsoDateBR(b.lastEntryDate)}`);
  }
  return parts.join(" • ");
}
