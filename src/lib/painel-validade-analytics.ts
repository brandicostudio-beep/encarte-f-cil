/**
 * Motor de Análise e Métricas do Painel de Validade
 *
 * Visão de Gestor de Distribuição e Comprador:
 * - Escoa a tempo (%)
 * - Ritmo necessário x Ritmo atual (unidades/dia)
 * - Cobertura em meses
 * - Sobra prevista no vencimento
 * - Ritmo do mês atual vs esperado
 * - Faixas de urgência e Alertas operacionais
 * - Pino "NO ENCARTE"
 */

import type {
  ValidadeLoteRaw,
  ValidadeLoteCalculado,
  ValidadeSnapshot,
  ValidadeFilterParams,
  ValidadeAlertCounts,
  ValidadeKpiCounts,
  ValidadeDiagnosticoSobra,
  FaixaVencimento,
  FaixaEscoaTempo,
  FaixaGiroMes,
  FaixaCobertura,
  RitmoMesStatus,
} from "@/types/painel-validade";
import { getThumbnailFallbackUrl } from "./parse-product";
import { getCachedPhoto } from "./drive-cache";

/**
 * Normaliza código de produto para comparação robusta
 * Remove zeros à esquerda caso seja numérico (ex: "022743" -> "22743")
 */
export function normalizeProductCode(code: string | number | undefined | null): string {
  if (code === undefined || code === null) return "";
  const str = String(code).trim();
  if (!str) return "";
  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    return isNaN(num) ? str : String(num);
  }
  return str.toUpperCase();
}

/**
 * Resolve a melhor foto disponível para um produto
 * Prioridades:
 * 1. Foto explícita informada na planilha/raw
 * 2. Foto vinculada no último encarte feito (seja upload, dataURL ou link)
 * 3. Foto no cache local do Google Drive / Nuvem / Banco de Fotos
 * 4. Fallback padrão Cescom AgileCDN por código do produto
 */
export function resolverFotoProduto(
  codprod: string,
  rawFoto?: string,
  encartePhotoMap?: ReadonlyMap<string, string>
): string | undefined {
  return listarFontesFotoProduto(codprod, rawFoto, encartePhotoMap)[0];
}

export function listarFontesFotoProduto(
  codprod: string,
  rawFoto?: string,
  encartePhotoMap?: ReadonlyMap<string, string>
): string[] {
  const clean = (codprod || "").trim();
  const normalized = normalizeProductCode(clean);
  const storedPhoto = typeof rawFoto === "string" ? rawFoto.trim() : "";
  const isCdnPhoto = /^https?:\/\/cescom\.agilecdn\.com\.br\//i.test(storedPhoto);
  const safeImage = /^(?:https?:\/\/|\/(?!\/|\\)|blob:|data:image\/(?:png|jpe?g|webp|gif|avif);base64,)/i;
  const sources = [
    isCdnPhoto ? "" : storedPhoto,
    encartePhotoMap?.get(clean),
    encartePhotoMap?.get(normalized),
    getCachedPhoto(clean)?.dataUrl,
    getCachedPhoto(normalized)?.dataUrl,
    getThumbnailFallbackUrl(normalized),
    getThumbnailFallbackUrl(clean),
    isCdnPhoto ? storedPhoto : "",
  ];
  return [...new Set(sources.map((source) => source?.trim()).filter((source): source is string =>
    Boolean(source && safeImage.test(source))
  ))];
}

/**
 * Converte data em formato brasileiro "dd/mm/aaaa" para objeto Date à meia-noite
 */
export function parseDateBR(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const clean = String(dateStr).trim();
  const match = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!match) return null;
  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1;
  const year = parseInt(match[3], 10);

  const d = new Date(year, month, day, 0, 0, 0, 0);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Normaliza qualquer data para meia-noite local para cálculo exato de dias
 */
export function toLocalMidnight(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

/**
 * Converte string de data brasileira (dd/mm/aaaa) ou ISO para Date
 */
export function parseAnyDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const br = parseDateBR(dateStr);
  if (br) return br;
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Calcula a diferença em dias entre a data de validade e a data de referência
 */
export function calcDaysToExpiry(validityStr?: string | null, referenceDate: Date = new Date()): number {
  const targetDate = parseDateBR(validityStr);
  if (!targetDate) return 999;

  const targetMid = toLocalMidnight(targetDate);
  const refMid = toLocalMidnight(referenceDate);

  const diffMs = targetMid.getTime() - refMid.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Classifica os dias em faixas de vencimento
 */
export function classifyFaixaVencimento(dias: number | null | undefined): FaixaVencimento {
  if (dias === null || dias === undefined || isNaN(dias)) return "sem_validade";
  if (dias < 0) return "vencido";
  if (dias <= 7) return "ate_7d";
  if (dias <= 30) return "8_a_30d";
  if (dias <= 60) return "31_a_60d";
  if (dias <= 90) return "61_a_90d";
  return "acima_90d";
}

/**
 * Classifica a porcentagem de escoamento a tempo
 */
export function classifyFaixaEscoaTempo(escoaPercent: number, estoque: number = 1): FaixaEscoaTempo {
  if (estoque <= 0) return "sem_estoque";
  if (escoaPercent < 60) return "vai_sobrar";
  if (escoaPercent < 100) return "no_limite";
  return "escoa_tempo";
}

/**
 * Classifica o giro mensal em relação ao estoque
 */
export function classifyFaixaGiroMes(giroPercent: number): FaixaGiroMes {
  if (giroPercent <= 0) return "parado";
  if (giroPercent < 10) return "baixo";
  if (giroPercent <= 30) return "medio";
  return "alto";
}

/**
 * Classifica a cobertura de estoque em meses
 */
export function classifyFaixaCobertura(cobertura: number | null): FaixaCobertura {
  if (cobertura === null) return "sem_venda";
  if (cobertura <= 2) return "ate_2_meses";
  if (cobertura <= 6) return "2_a_6_meses";
  return "acima_6_meses";
}

/**
 * Avalia o ritmo do mês parcial em curso (QTVENDMES) contra o esperado para o dia do mês
 */
export function evaluateRitmoMes(
  vendaMesAtual: number,
  mediaMensalFechada: number,
  referenceDate: Date = new Date()
): RitmoMesStatus {
  if (mediaMensalFechada <= 0) return "sem_base";

  const diaDaImportacao = referenceDate.getDate();
  const diasDoMes = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth() + 1,
    0
  ).getDate();

  const fracMes = Math.max(0.03, diaDaImportacao / diasDoMes);
  const esperadoAteHoje = mediaMensalFechada * fracMes;

  if (esperadoAteHoje <= 0) return "sem_base";

  const ratio = vendaMesAtual / esperadoAteHoje;
  if (ratio > 1.2) return "acima_normal";
  if (ratio < 0.8) return "abaixo_normal";
  return "normal";
}

/**
 * Detecta venda irregular nos 3 meses fechados
 */
export function isVendaIrregular(m1: number, m2: number, m3: number): boolean {
  const vals = [m1, m2, m3];
  const min = Math.min(...vals);
  const max = Math.max(...vals);

  // Um mês zero e outro positivo
  if (min === 0 && max > 0) return true;

  // Maior mês é 3x ou mais que o menor
  if (min > 0 && max >= min * 3) return true;

  return false;
}

/**
 * Calcula métricas comparativas de ritmo recente pós-ação entre dois snapshots.
 */
export function computeRitmoRecenteComparativo(params: {
  estoque: number;
  diasParaVencer: number;
  isSemEstoque: boolean;
  isVencido: boolean;
  noEncarte: boolean;
  ritmoAtualDia: number;
  ritmoNecessarioDia: number;
  vendaMesAtual: number;
  vendaMesAtualRaw?: number | null;
  currentDate: Date;
  previousLote: ValidadeLoteCalculado;
  previousDate: Date;
}): {
  ritmoRecenteDia: number;
  vendasNoIntervalo: number;
  diasIntervaloSnapshots: number;
  acelerouPosAcao: boolean;
  diasParaZerarRitmoRecente?: number;
} {
  const {
    estoque,
    ritmoAtualDia,
    vendaMesAtual,
    vendaMesAtualRaw,
    currentDate,
    previousLote,
    previousDate,
  } = params;

  const diffMs =
    toLocalMidnight(currentDate).getTime() -
    toLocalMidnight(previousDate).getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const diasIntervaloSnapshots = Math.max(1, diffDays);

  const hasQtvendmesConfiavel =
    vendaMesAtualRaw !== undefined &&
    vendaMesAtualRaw !== null &&
    previousLote.vendaMesAtualRaw !== undefined &&
    previousLote.vendaMesAtualRaw !== null &&
    vendaMesAtual >= previousLote.vendaMesAtual;

  let vendasNoIntervalo = 0;
  if (hasQtvendmesConfiavel) {
    const deltaMes = vendaMesAtual - previousLote.vendaMesAtual;
    if (
      deltaMes === 0 &&
      vendaMesAtual === 0 &&
      previousLote.vendaMesAtual === 0 &&
      previousLote.estoque > estoque
    ) {
      vendasNoIntervalo = Math.max(0, previousLote.estoque - estoque);
    } else {
      vendasNoIntervalo = deltaMes;
    }
  } else {
    vendasNoIntervalo = Math.max(0, previousLote.estoque - estoque);
  }

  const ritmoRecenteDia =
    Math.round((vendasNoIntervalo / diasIntervaloSnapshots) * 100) / 100;
  const acelerouPosAcao = ritmoRecenteDia > ritmoAtualDia && ritmoRecenteDia > 0;

  let diasParaZerarRitmoRecente: number | undefined;
  if (ritmoRecenteDia > 0 && estoque > 0) {
    diasParaZerarRitmoRecente = Math.round((estoque / ritmoRecenteDia) * 10) / 10;
  } else if (estoque === 0) {
    diasParaZerarRitmoRecente = 0;
  }

  return {
    ritmoRecenteDia,
    vendasNoIntervalo,
    diasIntervaloSnapshots,
    acelerouPosAcao,
    diasParaZerarRitmoRecente,
  };
}

/**
 * Enriquece um snapshot já salvo comparando seus lotes com os do snapshot anterior.
 * Garante que importações feitas antes desta funcionalidade também exibam o ritmo recente pós-ação.
 */
export function enrichSnapshotWithPreviousComparison(
  snapshot: ValidadeSnapshot,
  previousSnapshot?: ValidadeSnapshot | null
): ValidadeSnapshot {
  if (!previousSnapshot || !Array.isArray(previousSnapshot.lotes)) {
    return snapshot;
  }

  const prevMapById = new Map<string, ValidadeLoteCalculado>();
  const prevMapByProdVal = new Map<string, ValidadeLoteCalculado>();
  for (const prev of previousSnapshot.lotes) {
    prevMapById.set(prev.id, prev);
    const prodValKey = `${normalizeProductCode(prev.codprod)}_${prev.dtval}`;
    if (!prevMapByProdVal.has(prodValKey)) {
      prevMapByProdVal.set(prodValKey, prev);
    }
  }

  const currentDate =
    parseAnyDate(snapshot.referenceDate) ||
    parseAnyDate(snapshot.criadoEm) ||
    new Date();
  const previousDate =
    parseAnyDate(previousSnapshot.referenceDate) ||
    parseAnyDate(previousSnapshot.criadoEm) ||
    currentDate;

  const updatedLotes = snapshot.lotes.map((lote) => {
    const prodValKey = `${normalizeProductCode(lote.codprod)}_${lote.dtval}`;
    const previousLote = prevMapById.get(lote.id) || prevMapByProdVal.get(prodValKey);
    if (!previousLote) return lote;

    const comp =
      lote.ritmoRecenteDia !== undefined
        ? {
            ritmoRecenteDia: lote.ritmoRecenteDia,
            vendasNoIntervalo: lote.vendasNoIntervalo ?? 0,
            diasIntervaloSnapshots: lote.diasIntervaloSnapshots ?? 1,
            acelerouPosAcao: Boolean(lote.acelerouPosAcao),
            diasParaZerarRitmoRecente: lote.diasParaZerarRitmoRecente,
          }
        : computeRitmoRecenteComparativo({
            estoque: lote.estoque,
            diasParaVencer: lote.diasParaVencer,
            isSemEstoque: lote.isSemEstoque,
            isVencido: lote.isVencido,
            noEncarte: lote.noEncarte,
            ritmoAtualDia: lote.ritmoAtualDia,
            ritmoNecessarioDia: lote.ritmoNecessarioDia,
            vendaMesAtual: lote.vendaMesAtual,
            vendaMesAtualRaw: lote.vendaMesAtualRaw,
            currentDate,
            previousLote,
            previousDate,
          });

    const isAceleradoSucesso =
      !lote.isSemEstoque &&
      !lote.isVencido &&
      comp.acelerouPosAcao &&
      comp.diasParaZerarRitmoRecente !== undefined &&
      comp.diasParaZerarRitmoRecente <= lote.diasParaVencer;

    if (isAceleradoSucesso) {
      return {
        ...lote,
        ...comp,
        escoaTempoPercent: 100,
        sobraPrevistaUnidades: 0,
        valorEmRisco: 0,
        prejuizoPrevistoSobra: 0,
        faixaEscoaTempo: "escoa_tempo" as const,
        nivelEsforco: "normal" as const,
        recomendacaoComercial: `Ação comercial com sucesso! Ritmo recente de ${formatRitmoBR(comp.ritmoRecenteDia)} un/dia liquidará o estoque de ${lote.estoque} un em ~${Math.round(comp.diasParaZerarRitmoRecente!)} dias (antes dos ${lote.diasParaVencer} dias de validade).`,
      };
    }

    if (
      lote.noEncarte &&
      !lote.isSemEstoque &&
      !lote.isVencido &&
      !comp.acelerouPosAcao &&
      comp.ritmoRecenteDia < lote.ritmoNecessarioDia
    ) {
      return {
        ...lote,
        ...comp,
        nivelEsforco: "critico_queima" as const,
        recomendacaoComercial: `Mesmo após a ação/rebaixa, o ritmo recente (${formatRitmoBR(comp.ritmoRecenteDia)} un/dia) continua abaixo do necessário (${formatRitmoBR(lote.ritmoNecessarioDia)} un/dia). Recomenda-se corte de preço mais agressivo ou bonificação comercial.`,
      };
    }

    return {
      ...lote,
      ...comp,
    };
  });

  return {
    ...snapshot,
    lotes: updatedLotes,
  };
}

/**
 * Processa um lote bruto da planilha aplicando todas as regras de negócio
 */
export function processarLote(
  raw: ValidadeLoteRaw,
  referenceDate: Date = new Date(),
  activeEncarteCodes: Set<string> = new Set(),
  previousBatchKeys?: Set<string>,
  previousEncarteBatchKeys?: Set<string>,
  encartePhotoMap?: Map<string, string>,
  previousLote?: ValidadeLoteCalculado,
  previousReferenceDate?: Date
): ValidadeLoteCalculado {
  const codprod = String(raw.codprod).trim();
  const dtval = raw.dtval;
  const dtvalDate = parseDateBR(dtval);
  const diasParaVencer = calcDaysToExpiry(dtval, referenceDate);
  const isVencido = diasParaVencer < 0;

  // Estoque atual considerado: QTDISP_WMS, QTRESERV e QTEST_WINTHOR
  // Regra da planilha Rotina 8230: QTDISP_WMS - QTRESERV = QTEST_WINTHOR (em lote único)
  const hasWinthor = raw.qtest_winthor !== undefined && raw.qtest_winthor !== null;
  const hasWms = raw.qtdisp_wms !== undefined && raw.qtdisp_wms !== null;
  const estoqueWinthor = hasWinthor ? raw.qtest_winthor! : null;
  const estoqueWms = hasWms ? raw.qtdisp_wms! : null;
  const qtreserv = Math.max(0, raw.qtreserv ?? 0);
  const estoqueFisico = hasWms
    ? Math.max(0, estoqueWms!)
    : hasWinthor
    ? Math.max(0, estoqueWinthor!)
    : 0;
  const isTotalmenteReservado = estoqueFisico > 0 && qtreserv >= estoqueFisico;

  let estoque = 0;
  if (hasWinthor) {
    // Se o Winthor está zerado (QEST_WINTHOR <= 0), não há estoque livre para venda
    if (estoqueWinthor! <= 0) {
      estoque = 0;
    } else if (hasWms && estoqueWms! > 0) {
      const livreWms = Math.max(0, estoqueWms! - qtreserv);
      estoque = Math.min(estoqueWinthor!, livreWms);
    } else {
      estoque = Math.max(0, estoqueWinthor!);
    }
  } else if (hasWms) {
    estoque = Math.max(0, estoqueWms! - qtreserv);
  }

  const isSemEstoque = !isTotalmenteReservado && (estoque === 0 || (hasWinthor && estoqueWinthor! <= 0));
  const precoVenda = Math.max(0, raw.preco_venda || 0);
  const precoTotalPlanilha =
    raw.preco_total !== undefined
      ? raw.preco_total
      : Math.round(precoVenda * estoqueFisico * 100) / 100;

  // Vendas com preservação de ausência de dados (null) vs zero numérico (0)
  const vendaMesAtualRaw = raw.qtvendmes !== undefined ? raw.qtvendmes : null;
  const vendaM1Raw = raw.qtvendmes1 !== undefined ? raw.qtvendmes1 : null;
  const vendaM2Raw = raw.qtvendmes2 !== undefined ? raw.qtvendmes2 : null;
  const vendaM3Raw = raw.qtvendmes3 !== undefined ? raw.qtvendmes3 : null;

  const vendaMesAtual = Math.max(0, vendaMesAtualRaw || 0);
  const vendaM1 = Math.max(0, vendaM1Raw || 0);
  const vendaM2 = Math.max(0, vendaM2Raw || 0);
  const vendaM3 = Math.max(0, vendaM3Raw || 0);

  // 1) Média dos 3 meses fechados (M1, M2, M3) — não sofre queda artificial quando QTVENDMES=0 no início do mês
  const somaFechada = vendaM1 + vendaM2 + vendaM3;
  const mesesFechadosComDados = [vendaM1Raw, vendaM2Raw, vendaM3Raw].filter((v) => v !== null);
  let mediaMensalFechada = 0;
  if (mesesFechadosComDados.length > 0) {
    mediaMensalFechada = Math.round((somaFechada / mesesFechadosComDados.length) * 10) / 10;
  } else if (vendaMesAtualRaw !== null) {
    mediaMensalFechada = Math.round(vendaMesAtual * 10) / 10;
  }

  // 2) Média ponderada incluindo os dias corridos do mês atual (QTVENDMES)
  const diaDaImportacao = Math.max(1, referenceDate.getDate());
  const diasDoMes = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0).getDate();
  const fracaoMesAtual = Math.min(1, diaDaImportacao / diasDoMes);
  const qtdBasePonderada = mesesFechadosComDados.length > 0 ? mesesFechadosComDados.length : 3;
  const mediaMensalPonderada =
    Math.round(((somaFechada + vendaMesAtual) / (qtdBasePonderada + fracaoMesAtual)) * 10) / 10;
  const ritmoAtualDiaPonderado = Math.round((mediaMensalPonderada / 30) * 100) / 100;

  const isSemVenda = somaFechada === 0 && vendaMesAtual === 0;

  // Ritmo atual de vendas (unidades / dia)
  const ritmoAtualDia = Math.round((mediaMensalFechada / 30) * 100) / 100;

  // Ritmo necessário para escoar todo o lote (unidades / dia)
  const ritmoNecessarioDia =
    diasParaVencer > 0 && estoque > 0
      ? Math.round((estoque / diasParaVencer) * 100) / 100
      : 0;

  // Escoa a tempo (%)
  let escoaTempoPercent = 0;
  if (estoque > 0) {
    if (diasParaVencer <= 0) {
      escoaTempoPercent = 0;
    } else {
      const vendaProjetada = ritmoAtualDia * diasParaVencer;
      const pct = (vendaProjetada / estoque) * 100;
      escoaTempoPercent = Math.min(100, Math.round(pct * 10) / 10);
    }
  }

  // Sobra prevista (unidades)
  let sobraPrevistaUnidades = 0;
  if (estoque > 0) {
    if (diasParaVencer <= 0) {
      sobraPrevistaUnidades = estoque;
    } else {
      const vendaAteVencer = ritmoAtualDia * diasParaVencer;
      sobraPrevistaUnidades = Math.max(
        0,
        Math.round((estoque - vendaAteVencer) * 10) / 10
      );
    }
  }

  // Cobertura em meses
  const coberturaMeses =
    mediaMensalFechada > 0
      ? Math.round((estoque / mediaMensalFechada) * 10) / 10
      : null;

  // Giro no mês (%)
  const giroMesPercent =
    estoque > 0
      ? Math.min(100, Math.round((mediaMensalFechada / estoque) * 100 * 10) / 10)
      : 0;

  // Ritmo do mês e irregularidade
  const ritmoMesStatus = evaluateRitmoMes(
    vendaMesAtual,
    mediaMensalFechada,
    referenceDate
  );
  const vendaIrregular = isVendaIrregular(vendaM1, vendaM2, vendaM3);

  // Valor financeiro em risco focado na sobra prevista
  let valorEmRisco = Math.round(precoVenda * sobraPrevistaUnidades * 100) / 100;
  let prejuizoPrevistoSobra = valorEmRisco;

  // Integração com Encarte (Pino NO ENCARTE considerando o último encarte feito)
  const noEncarte =
    activeEncarteCodes.has(codprod) ||
    activeEncarteCodes.has(normalizeProductCode(codprod));

  // Comparativo entre Importações & Ritmo Recente Pós-Ação
  const comparativo = previousLote
    ? computeRitmoRecenteComparativo({
        estoque,
        diasParaVencer,
        isSemEstoque,
        isVencido,
        noEncarte,
        ritmoAtualDia,
        ritmoNecessarioDia,
        vendaMesAtual,
        vendaMesAtualRaw,
        currentDate: parseAnyDate(raw.datafinal) || parseAnyDate(raw.datainicial) || referenceDate,
        previousLote,
        previousDate: previousReferenceDate || referenceDate,
      })
    : undefined;

  const ritmoRecenteDia = comparativo?.ritmoRecenteDia;
  const vendasNoIntervalo = comparativo?.vendasNoIntervalo;
  const diasIntervaloSnapshots = comparativo?.diasIntervaloSnapshots;
  const acelerouPosAcao = comparativo?.acelerouPosAcao;
  const diasParaZerarRitmoRecente = comparativo?.diasParaZerarRitmoRecente;

  // Multiplicador de Esforço Comercial e Recomendação Acionável
  let multiplicadorEsforco: number | null = null;
  if (!isVencido && diasParaVencer > 0 && estoque > 0) {
    if (ritmoAtualDia > 0) {
      multiplicadorEsforco = Math.round((ritmoNecessarioDia / ritmoAtualDia) * 10) / 10;
    }
  }

  let nivelEsforco: "normal" | "atencao" | "alerta_promocao" | "critico_queima" = "normal";
  let recomendacaoComercial = "Demanda suficiente para escoar todo o lote no ritmo natural.";

  if (isSemEstoque || estoque === 0) {
    nivelEsforco = "normal";
    recomendacaoComercial = "Produto sem estoque disponível no Winthor. Não há sobra prevista para este lote.";
  } else if (isVencido || diasParaVencer < 0) {
    nivelEsforco = "critico_queima";
    recomendacaoComercial = "Lote vencido. Retirar da área de venda e providenciar descarte ou devolução.";
  } else if (
    acelerouPosAcao &&
    ritmoRecenteDia !== undefined &&
    diasParaZerarRitmoRecente !== undefined &&
    diasParaZerarRitmoRecente <= diasParaVencer
  ) {
    // Ação comercial com sucesso: ritmo recente liquida todo o estoque antes do vencimento
    escoaTempoPercent = 100;
    sobraPrevistaUnidades = 0;
    valorEmRisco = 0;
    prejuizoPrevistoSobra = 0;
    nivelEsforco = "normal";
    recomendacaoComercial = `Ação comercial com sucesso! Ritmo recente de ${formatRitmoBR(ritmoRecenteDia)} un/dia liquidará o estoque de ${estoque} un em ~${Math.round(diasParaZerarRitmoRecente)} dias (antes dos ${diasParaVencer} dias de validade).`;
  } else if (
    noEncarte &&
    ritmoRecenteDia !== undefined &&
    !acelerouPosAcao &&
    ritmoRecenteDia < ritmoNecessarioDia
  ) {
    nivelEsforco = "critico_queima";
    recomendacaoComercial = `Mesmo após a ação/rebaixa, o ritmo recente (${formatRitmoBR(ritmoRecenteDia)} un/dia) continua abaixo do necessário (${formatRitmoBR(ritmoNecessarioDia)} un/dia). Recomenda-se corte de preço mais agressivo ou bonificação comercial.`;
  } else if (isSemVenda || mediaMensalFechada === 0) {
    nivelEsforco = "critico_queima";
    recomendacaoComercial = "Sem saída nos últimos 3 meses. Requer queima agressiva imediata no encarte ou negociação de devolução.";
  } else if (escoaTempoPercent >= 100 || sobraPrevistaUnidades <= 0) {
    nivelEsforco = "normal";
    recomendacaoComercial = "Demanda suficiente para escoar 100% do lote dentro do prazo no ritmo normal.";
  } else if (multiplicadorEsforco !== null && multiplicadorEsforco <= 1.5) {
    nivelEsforco = "atencao";
    recomendacaoComercial = `Necessita aceleração leve (${multiplicadorEsforco}x). Recomenda-se destaque de ponta de gôndola ou cartazeamento.`;
  } else if (multiplicadorEsforco !== null && multiplicadorEsforco <= 2.5) {
    nivelEsforco = "alerta_promocao";
    recomendacaoComercial = `Necessita acelerar ${multiplicadorEsforco}x o giro. Recomenda-se incluir no Encarte com desconto promocional leve (15% a 20%).`;
  } else {
    const multTxt = multiplicadorEsforco ? `${multiplicadorEsforco}x` : "muito elevado";
    nivelEsforco = "critico_queima";
    recomendacaoComercial = `Situação crítica (precisa acelerar ${multTxt}). Recomenda-se super queima de validade (30% a 50%) ou repasse comercial urgente.`;
  }

  // Proporcional esperado do mês em curso (QTVENDMES)
  const vendaEsperadaMesAtual = Math.round(mediaMensalFechada * (diaDaImportacao / diasDoMes) * 10) / 10;

  // Tolerância de validade exigida pelo cliente (%TOLERANCIA vs PRAZOVAL)
  let percentValidadeRestante: number | null = null;
  let abaixoTolerancia = false;
  if (raw.prazoval !== undefined && raw.prazoval > 0) {
    percentValidadeRestante = isVencido
      ? 0
      : Math.min(100, Math.round((diasParaVencer / raw.prazoval) * 1000) / 10);
    if (raw.percentTolerancia !== undefined && raw.percentTolerancia > 0) {
      abaixoTolerancia = percentValidadeRestante < raw.percentTolerancia;
    }
  }

  const deltaEstoqueSnapshot = previousLote ? previousLote.estoque - estoque : undefined;

  // Faixas
  const faixaVencimento = classifyFaixaVencimento(diasParaVencer);
  const faixaEscoaTempo = classifyFaixaEscoaTempo(escoaTempoPercent, estoque);
  const faixaGiroMes = classifyFaixaGiroMes(giroMesPercent);
  const faixaCobertura = classifyFaixaCobertura(coberturaMeses);

  // Foto do produto (Planilha > Último Encarte > Cache Drive > AgileCDN)
  const foto = resolverFotoProduto(codprod, raw.foto, encartePhotoMap);

  // Chave única do lote
  const loteId = `${codprod}_${dtval}_${raw.loteNumero || "0"}`;
  const isNovoLote = previousBatchKeys
    ? !previousBatchKeys.has(loteId)
    : false;
  const saiuDoEncarte = previousEncarteBatchKeys
    ? previousEncarteBatchKeys.has(codprod) && !noEncarte
    : false;

  return {
    id: loteId,
    codprod,
    descricao: raw.descricao || `PRODUTO ${codprod}`,
    embalagem: raw.embalagem || "UND",
    dtval,
    dtvalDate,
    diasParaVencer,
    isVencido,
    estoque,
    estoqueFisico,
    qtreserv,
    isTotalmenteReservado,
    isSemEstoque,
    qtdisp_wms: estoqueWms !== null ? estoqueWms : undefined,
    qtest_winthor: estoqueWinthor !== null ? estoqueWinthor : undefined,
    precoVenda,
    precoTotalPlanilha,
    valorEmRisco,
    vendaMesAtual,
    vendaM1,
    vendaM2,
    vendaM3,
    vendaMesAtualRaw,
    vendaM1Raw,
    vendaM2Raw,
    vendaM3Raw,
    mediaMensalFechada,
    mediaMensalPonderada,
    ritmoAtualDiaPonderado,
    isSemVenda,
    ritmoAtualDia,
    ritmoNecessarioDia,
    escoaTempoPercent,
    sobraPrevistaUnidades,
    coberturaMeses,
    giroMesPercent,
    ritmoMesStatus,
    vendaIrregular,
    faixaVencimento,
    faixaEscoaTempo,
    faixaGiroMes,
    faixaCobertura,
    noEncarte,
    codcomprador: raw.codcomprador || "",
    nomeComprador: raw.nomeComprador || "Não informado",
    prazoval: raw.prazoval,
    percentTolerancia: raw.percentTolerancia,
    percentValidadeRestante,
    abaixoTolerancia,
    foto,
    multiplicadorEsforco,
    nivelEsforco,
    recomendacaoComercial,
    prejuizoPrevistoSobra,
    vendaEsperadaMesAtual,
    isNovoLote,
    saiuDoEncarte,
    ritmoRecenteDia,
    vendasNoIntervalo,
    diasIntervaloSnapshots,
    acelerouPosAcao,
    diasParaZerarRitmoRecente,
    deltaEstoqueSnapshot,
  };
}

/**
 * Processa uma lista de lotes brutos com fila FEFO para múltiplos lotes do mesmo produto
 */
export function processarListaLotes(
  rawList: ValidadeLoteRaw[],
  referenceDate: Date = new Date(),
  activeEncarteCodes: Set<string> = new Set(),
  previousBatchKeys?: Set<string>,
  previousEncarteBatchKeys?: Set<string>,
  encartePhotoMap?: Map<string, string>,
  previousSnapshot?: ValidadeSnapshot | null
): ValidadeLoteCalculado[] {
  const prevMapById = new Map<string, ValidadeLoteCalculado>();
  const prevMapByProdVal = new Map<string, ValidadeLoteCalculado>();
  let prevRefDate: Date | undefined;

  if (previousSnapshot && Array.isArray(previousSnapshot.lotes)) {
    prevRefDate =
      parseAnyDate(previousSnapshot.referenceDate) ||
      parseAnyDate(previousSnapshot.criadoEm) ||
      undefined;

    for (const prev of previousSnapshot.lotes) {
      prevMapById.set(prev.id, prev);
      const prodValKey = `${normalizeProductCode(prev.codprod)}_${prev.dtval}`;
      if (!prevMapByProdVal.has(prodValKey)) {
        prevMapByProdVal.set(prodValKey, prev);
      }
    }
  }

  const lotes = rawList.map((raw) => {
    const codprod = String(raw.codprod).trim();
    const loteId = `${codprod}_${raw.dtval}_${raw.loteNumero || "0"}`;
    const prodValKey = `${normalizeProductCode(codprod)}_${raw.dtval}`;
    const prevLote = prevMapById.get(loteId) || prevMapByProdVal.get(prodValKey);

    return processarLote(
      raw,
      referenceDate,
      activeEncarteCodes,
      previousBatchKeys,
      previousEncarteBatchKeys,
      encartePhotoMap,
      prevLote,
      prevRefDate
    );
  });

  // Fila FEFO: quando o mesmo produto tem múltiplos lotes ativos, o lote seguinte só gira após zerar o anterior
  const gruposPorProduto = new Map<string, number[]>();
  lotes.forEach((lote, idx) => {
    if (lote.estoque > 0 && !lote.isVencido && lote.diasParaVencer > 0 && lote.ritmoAtualDia > 0) {
      const chave = normalizeProductCode(lote.codprod);
      const arr = gruposPorProduto.get(chave) ?? [];
      arr.push(idx);
      gruposPorProduto.set(chave, arr);
    }
  });

  for (const indices of gruposPorProduto.values()) {
    if (indices.length <= 1) continue;
    indices.sort((a, b) => lotes[a]!.diasParaVencer - lotes[b]!.diasParaVencer);

    let diasAcumulados = 0;
    for (const idx of indices) {
      const lote = lotes[idx]!;
      const diasAtrasoFefo = Math.round(diasAcumulados * 10) / 10;
      const diasUteisVendaFefo = Math.max(
        0,
        Math.round((lote.diasParaVencer - diasAcumulados) * 10) / 10
      );

      if (diasAtrasoFefo > 0) {
        const vendaProjetada = lote.ritmoAtualDia * diasUteisVendaFefo;
        const escoaTempoPercent = Math.min(
          100,
          Math.round((vendaProjetada / lote.estoque) * 100 * 10) / 10
        );
        const sobraPrevistaUnidades = Math.max(
          0,
          Math.round((lote.estoque - vendaProjetada) * 10) / 10
        );
        const valorEmRisco = Math.round(lote.precoVenda * sobraPrevistaUnidades * 100) / 100;

        lotes[idx] = {
          ...lote,
          diasAtrasoFefo,
          diasUteisVendaFefo,
          escoaTempoPercent,
          sobraPrevistaUnidades,
          valorEmRisco,
          prejuizoPrevistoSobra: valorEmRisco,
          faixaEscoaTempo: classifyFaixaEscoaTempo(escoaTempoPercent, lote.estoque),
        };
      } else {
        lotes[idx] = {
          ...lote,
          diasAtrasoFefo: 0,
          diasUteisVendaFefo: lote.diasParaVencer,
        };
      }

      diasAcumulados += lote.estoque / lote.ritmoAtualDia;
    }
  }

  return lotes;
}

/**
 * Calcula os contadores dos cartões de KPI por faixa de vencimento
 */
export function calcularKpiCounts(lotes: ValidadeLoteCalculado[]): ValidadeKpiCounts {
  let vencidos = 0;
  let ate7d = 0;
  let de8a30d = 0;
  let de31a60d = 0;
  let de61a90d = 0;
  let acima90d = 0;
  let semValidade = 0;

  for (const lote of lotes) {
    switch (lote.faixaVencimento) {
      case "vencido":
        vencidos++;
        break;
      case "ate_7d":
        ate7d++;
        break;
      case "8_a_30d":
        de8a30d++;
        break;
      case "31_a_60d":
        de31a60d++;
        break;
      case "61_a_90d":
        de61a90d++;
        break;
      case "acima_90d":
        acima90d++;
        break;
      case "sem_validade":
        semValidade++;
        break;
      default:
        if (typeof lote.diasParaVencer === "number" && !isNaN(lote.diasParaVencer)) {
          if (lote.diasParaVencer < 0) vencidos++;
          else if (lote.diasParaVencer <= 7) ate7d++;
          else if (lote.diasParaVencer <= 30) de8a30d++;
          else if (lote.diasParaVencer <= 60) de31a60d++;
          else if (lote.diasParaVencer <= 90) de61a90d++;
          else acima90d++;
        } else {
          semValidade++;
        }
        break;
    }
  }

  return {
    vencidos,
    ate7d,
    de8a30d,
    de31a60d,
    de61a90d,
    acima90d,
    semValidade,
    total: lotes.length,
  };
}

/**
 * Calcula os alertas do painel de avisos no topo
 */
export function calcularAlertCounts(lotes: ValidadeLoteCalculado[]): ValidadeAlertCounts {
  let critico = 0;
  let urgente = 0;
  let parado = 0;
  let ritmoCaiu = 0;
  let novoLote = 0;
  let saiuDoEncarte = 0;

  for (const lote of lotes) {
    // Produtos sem estoque no Winthor não disparam alertas operacionais
    if (lote.isSemEstoque || lote.estoque <= 0) {
      continue;
    }

    // Crítico: vence em até 30 dias E escoa a tempo abaixo de 60%
    if (lote.diasParaVencer >= 0 && lote.diasParaVencer <= 30 && lote.escoaTempoPercent < 60) {
      critico++;
    }

    // Urgente: vence em até 7 dias E escoa a tempo abaixo de 100%
    if (lote.diasParaVencer >= 0 && lote.diasParaVencer <= 7 && lote.escoaTempoPercent < 100) {
      urgente++;
    }

    // Parado: sem venda nos 3 meses fechados E vence em até 90 dias
    if (lote.isSemVenda && lote.diasParaVencer >= 0 && lote.diasParaVencer <= 90) {
      parado++;
    }

    // Ritmo caiu: mês parcial abaixo do normal E escoa a tempo abaixo de 100%
    if (lote.ritmoMesStatus === "abaixo_normal" && lote.escoaTempoPercent < 100 && !lote.isVencido) {
      ritmoCaiu++;
    }

    if (lote.isNovoLote) novoLote++;
    if (lote.saiuDoEncarte) saiuDoEncarte++;
  }

  return {
    critico,
    urgente,
    parado,
    ritmoCaiu,
    novoLote,
    saiuDoEncarte,
  };
}

export const calcularContadoresAlertas = calcularAlertCounts;
export const calcularContadoresKpi = calcularKpiCounts;

/**
 * Filtra e ordena a lista de lotes segundo os parâmetros da barra de filtros
 */
export function filtrarLotes(
  lotes: ValidadeLoteCalculado[],
  params: ValidadeFilterParams
): ValidadeLoteCalculado[] {
  const busca = (params.busca || "").toLowerCase().trim();

  const filtrados = lotes.filter((l) => {
    // 1. Busca textual (código, descrição ou comprador)
    if (busca) {
      const matchCod = l.codprod.toLowerCase().includes(busca);
      const matchDesc = l.descricao.toLowerCase().includes(busca);
      const matchComp = l.nomeComprador.toLowerCase().includes(busca);
      if (!matchCod && !matchDesc && !matchComp) return false;
    }

    // 1b. Ocultar itens sem estoque (quando ativado, despolui a lista excluindo itens zerados)
    // Exceto se o filtro rápido selecionado for explicitamente "sem_estoque"
    if (params.ocultarSemEstoque && params.filtroRapido !== "sem_estoque") {
      if (l.isSemEstoque || l.estoque <= 0) return false;
    }

    // 2. Filtro Rápido Principal
    if (params.filtroRapido === "critico") {
      if (l.isSemEstoque || l.estoque <= 0) return false;
      if (!(l.diasParaVencer >= 0 && l.diasParaVencer <= 30 && l.escoaTempoPercent < 60)) {
        return false;
      }
    } else if (params.filtroRapido === "vence_7d") {
      if (l.isSemEstoque || l.estoque <= 0) return false;
      if (!(l.diasParaVencer >= 0 && l.diasParaVencer <= 7)) {
        return false;
      }
    } else if (params.filtroRapido === "vai_sobrar") {
      if (l.isSemEstoque || l.estoque <= 0) return false;
      if (!(l.escoaTempoPercent < 60 && !l.isVencido && l.sobraPrevistaUnidades > 0)) {
        return false;
      }
    } else if (params.filtroRapido === "parado" || params.filtroRapido === "sem_vendas_3m") {
      if (l.isSemEstoque || l.estoque <= 0) return false;
      if (!(l.isSemVenda && l.diasParaVencer >= 0 && l.diasParaVencer <= 90)) {
        return false;
      }
    } else if (params.filtroRapido === "sem_estoque") {
      if (!l.isSemEstoque && l.estoque > 0) return false;
    }

    // 3. Faixa de Vencimento
    if (params.faixaVencimento && params.faixaVencimento !== "todas") {
      if (l.faixaVencimento !== params.faixaVencimento) return false;
    }

    // 4. Faixa de Escoamento
    if (params.faixaEscoaTempo && params.faixaEscoaTempo !== "todas") {
      if (l.faixaEscoaTempo !== params.faixaEscoaTempo) return false;
    }

    // 5. Faixa de Giro no Mês
    if (params.faixaGiroMes && params.faixaGiroMes !== "todas") {
      if (l.faixaGiroMes !== params.faixaGiroMes) return false;
    }

    // 6. Faixa de Cobertura
    if (params.faixaCobertura && params.faixaCobertura !== "todas") {
      if (l.faixaCobertura !== params.faixaCobertura) return false;
    }

    // 7. Ritmo do Mês
    if (params.ritmoMes && params.ritmoMes !== "todas") {
      if (l.ritmoMesStatus !== params.ritmoMes) return false;
    }

    // 8. No Encarte
    if (params.noEncarte === "sim" && !l.noEncarte) return false;
    if (params.noEncarte === "nao" && l.noEncarte) return false;

    // 9. Comprador
    if (params.comprador && params.comprador !== "todos") {
      if (
        l.codcomprador !== params.comprador &&
        l.nomeComprador !== params.comprador
      ) {
        return false;
      }
    }

    return true;
  });

  // Ordenação
  const ord = params.ordenacao || "critico_primeiro";

  return filtrados.sort((a, b) => {
    if (ord === "critico_primeiro") {
      // Vencidos primeiro
      if (a.isVencido && !b.isVencido) return -1;
      if (!a.isVencido && b.isVencido) return 1;

      // Depois críticos (<= 30d e < 60%)
      const aCrit = a.diasParaVencer <= 30 && a.escoaTempoPercent < 60 ? 1 : 0;
      const bCrit = b.diasParaVencer <= 30 && b.escoaTempoPercent < 60 ? 1 : 0;
      if (aCrit !== bCrit) return bCrit - aCrit;

      // Depois menor escoamento
      if (a.escoaTempoPercent !== b.escoaTempoPercent) {
        return a.escoaTempoPercent - b.escoaTempoPercent;
      }

      // Depois menos dias para vencer
      if (a.diasParaVencer !== b.diasParaVencer) {
        return a.diasParaVencer - b.diasParaVencer;
      }

      return b.estoque - a.estoque;
    }

    if (ord === "escoa_tempo_asc") {
      return a.escoaTempoPercent - b.escoaTempoPercent;
    }

    if (ord === "vencimento_asc") {
      return a.diasParaVencer - b.diasParaVencer;
    }

    if (ord === "estoque_desc") {
      return b.estoque - a.estoque;
    }

    if (ord === "nome_asc") {
      return a.descricao.localeCompare(b.descricao);
    }

    return 0;
  });
}

/**
 * Formata o ritmo de vendas diário com vírgula decimal no padrão brasileiro (ex: 0,54 ou 2)
 */
export function formatRitmoBR(ritmo: number): string {
  if (ritmo === 0 || isNaN(ritmo)) return "0";
  const str = ritmo.toFixed(2).replace(".", ",");
  return str.replace(/,00$/, "").replace(/,(\d)0$/, ",$1");
}

/**
 * Gera a explicação de sobra em uma única linha para o balão (tooltip)
 *
 * Regras:
 * - Exemplo com sobra: "Em 23 dias, no ritmo de 0,54 un/dia, vende ~12 un. Sobram ~215 un."
 * - Venda zero nos 3 meses: "Sem venda nos últimos 3 meses (ritmo 0 un/dia). Em X dias, todo o estoque de Y un deve sobrar." (mostra 'sem venda' e não divide por zero)
 * - Escoa 100%: "Em X dias, no ritmo de Y un/dia, vende todo o estoque de Z un (escoa 100%)." (NÃO mostra 'sobra')
 * - Vencido: "Lote vencido há X dias. Todo o estoque de Y un sobrou."
 */
export function gerarExplicacaoSobraLinha(lote: ValidadeLoteCalculado): string {
  const estoque = lote.estoque;
  const dias = lote.diasParaVencer;
  const ritmoStr = formatRitmoBR(lote.ritmoAtualDia);

  // 1. Caso Sem Estoque (QEST_WINTHOR = 0 ou estoque = 0)
  if (lote.isSemEstoque || estoque <= 0) {
    return `Produto sem estoque no Winthor (0 un). Não há sobra prevista para este lote.`;
  }

  // 2. Caso Vencido (< 0 dias)
  if (lote.isVencido || dias < 0) {
    const diasAtras = Math.abs(dias);
    return `Lote vencido há ${diasAtras} dia${diasAtras === 1 ? "" : "s"}. Todo o estoque de ${estoque} un sobrou.`;
  }

  // 2b. Caso Ação Comercial com Sucesso (ritmo recente pós-ação liquida o estoque antes do vencimento)
  if (
    lote.acelerouPosAcao &&
    lote.ritmoRecenteDia &&
    lote.diasParaZerarRitmoRecente !== undefined &&
    lote.diasParaZerarRitmoRecente <= dias
  ) {
    const diasZerarTxt = Math.round(lote.diasParaZerarRitmoRecente);
    return `🚀 Vendas aceleradas pós-ação (${formatRitmoBR(lote.ritmoRecenteDia)} un/dia nos últimos ${lote.diasIntervaloSnapshots || 1}d): estoque zera em ~${diasZerarTxt}d (escoa 100%).`;
  }

  // 3. Caso Venda Zero nos 3 meses fechados (sem venda)
  // Regra: "Lote com venda zero nos 3 meses mostra 'sem venda' e não divide por zero."
  if (lote.isSemVenda || lote.mediaMensalFechada === 0 || lote.ritmoAtualDia === 0) {
    if (dias === 0) {
      return `Sem venda nos últimos meses (ritmo 0 un/dia). Vence hoje e todo o estoque de ${estoque} un deve sobrar.`;
    }
    const diasTxt = dias === 1 ? "Em 1 dia" : `Em ${dias} dias`;
    return `Sem venda nos últimos meses (ritmo 0 un/dia). ${diasTxt}, todo o estoque de ${estoque} un deve sobrar.`;
  }

  // 4. Caso Histórico Ausente (todos os 3 meses com null)
  const semDadosHistorico =
    lote.vendaM1Raw === null &&
    lote.vendaM2Raw === null &&
    lote.vendaM3Raw === null;
  if (semDadosHistorico) {
    const diasTxt = dias === 1 ? "Em 1 dia" : `Em ${dias} dias`;
    return `Sem dados de vendas nos últimos meses. ${diasTxt}, estoque de ${estoque} un pode sobrar.`;
  }

  // 5. Caso Escoa 100% (sobra 0)
  // Regra: "Lote que escoa 100% não mostra 'sobra'."
  if (lote.escoaTempoPercent >= 100 || lote.sobraPrevistaUnidades <= 0) {
    const diasTxt = dias === 1 ? "Em 1 dia" : `Em ${dias} dias`;
    return `${diasTxt}, no ritmo de ${ritmoStr} un/dia, vende todo o estoque de ${estoque} un (escoa 100%).`;
  }

  // 6. Caso Normal com Previsão de Sobra
  // Exemplo do prompt: "Em 23 dias, no ritmo de 0,54 un/dia, vende ~12 un. Sobram ~215 un."
  const vendaPrevista = Math.round(lote.ritmoAtualDia * Math.max(0, dias));
  const sobraPrevista = Math.round(lote.sobraPrevistaUnidades);

  if (dias === 0) {
    return `Vence hoje. No ritmo de ${ritmoStr} un/dia, vende ~${vendaPrevista} un. Sobram ~${sobraPrevista} un.`;
  }

  const diasTxt = dias === 1 ? "Em 1 dia" : `Em ${dias} dias`;
  return `${diasTxt}, no ritmo de ${ritmoStr} un/dia, vende ~${vendaPrevista} un. Sobram ~${sobraPrevista} un.`;
}

/**
 * Gera os dados completos da seção "Por que vai sobrar" para o modal de detalhe
 */
export function gerarDiagnosticoSobraCompleto(
  lote: ValidadeLoteCalculado
): ValidadeDiagnosticoSobra {
  const estoque = lote.estoque;
  const dias = lote.diasParaVencer;
  const isSemEstoque = lote.isSemEstoque || estoque <= 0;
  const isEscoa100 = !isSemEstoque && (lote.escoaTempoPercent >= 100 || lote.sobraPrevistaUnidades <= 0);
  const isSemVenda = !isSemEstoque && (lote.isSemVenda || lote.mediaMensalFechada === 0);
  const ritmoStr = formatRitmoBR(lote.ritmoAtualDia);
  const mediaStr = lote.mediaMensalFechada.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const vendaPrevista = isSemEstoque ? 0 : Math.round(lote.ritmoAtualDia * Math.max(0, dias));
  const sobraPrevista = isSemEstoque ? 0 : Math.round(lote.sobraPrevistaUnidades);

  const mesesFechados = [
    {
      rotulo: "M-3",
      subtitulo: "3 meses atrás",
      valor: lote.vendaM3Raw !== undefined ? lote.vendaM3Raw : lote.vendaM3,
      textoFormatado:
        lote.vendaM3Raw === null
          ? "sem dados"
          : `${lote.vendaM3} un`,
      semDados: lote.vendaM3Raw === null,
    },
    {
      rotulo: "M-2",
      subtitulo: "2 meses atrás",
      valor: lote.vendaM2Raw !== undefined ? lote.vendaM2Raw : lote.vendaM2,
      textoFormatado:
        lote.vendaM2Raw === null
          ? "sem dados"
          : `${lote.vendaM2} un`,
      semDados: lote.vendaM2Raw === null,
    },
    {
      rotulo: "M-1",
      subtitulo: "mês passado",
      valor: lote.vendaM1Raw !== undefined ? lote.vendaM1Raw : lote.vendaM1,
      textoFormatado:
        lote.vendaM1Raw === null
          ? "sem dados"
          : `${lote.vendaM1} un`,
      semDados: lote.vendaM1Raw === null,
    },
    {
      rotulo: "Mês Atual",
      subtitulo: "mês em curso",
      valor: lote.vendaMesAtualRaw !== undefined ? lote.vendaMesAtualRaw : lote.vendaMesAtual,
      textoFormatado:
        lote.vendaMesAtualRaw === null
          ? "sem dados"
          : `${lote.vendaMesAtual} un`,
      semDados: lote.vendaMesAtualRaw === null,
    },
  ];

  const isAceleradoSucesso =
    !isSemEstoque &&
    !lote.isVencido &&
    Boolean(lote.acelerouPosAcao) &&
    Boolean(lote.ritmoRecenteDia) &&
    lote.diasParaZerarRitmoRecente !== undefined &&
    lote.diasParaZerarRitmoRecente <= dias;

  // Cálculo escrito em frases simples, sem fórmulas
  let explicacaoSimples = "";
  if (isSemEstoque) {
    explicacaoSimples = `Este produto está sem estoque disponível no Winthor (0 unidades). Como não há unidades em estoque no centro de distribuição, não há sobra prevista para este lote na data de validade (${lote.dtval}).`;
  } else if (lote.isVencido) {
    const diasAtras = Math.abs(dias);
    explicacaoSimples = `Este lote venceu há ${diasAtras} dia${diasAtras === 1 ? "" : "s"}. Como a data de validade já expirou, todo o estoque restante de ${estoque} unidades no centro de distribuição sobrou e requer descarte ou devolução imediata.`;
  } else if (isAceleradoSucesso && lote.ritmoRecenteDia && lote.diasParaZerarRitmoRecente !== undefined) {
    const ritmoRecenteStr = formatRitmoBR(lote.ritmoRecenteDia);
    const diasZerarArredondado = Math.round(lote.diasParaZerarRitmoRecente);
    explicacaoSimples = `Com a rebaixa/ação recente, o ritmo saltou para ${ritmoRecenteStr} un/dia. Nesse ritmo atual de queima, o estoque de ${estoque} un será liquidado em ~${diasZerarArredondado} dias (bem antes dos ${dias} dias restantes de validade). Sobra prevista no vencimento: 0 unidades.`;
  } else if (isSemVenda) {
    explicacaoSimples = `Este produto não registrou nenhuma venda no histórico recente (sem venda). Com o ritmo diário zerado, todo o estoque atual de ${estoque} unidades deverá sobrar ao final dos ${dias} dias até o vencimento se nenhuma ação comercial for realizada.`;
  } else if (isEscoa100) {
    explicacaoSimples = `Com base no histórico recente de vendas (mês atual e últimos meses), este produto vende em média ${mediaStr} unidades por mês (${ritmoStr} unidades por dia). Nos ${dias} dias até a validade, a demanda prevista de cerca de ${vendaPrevista} unidades supera o estoque atual de ${estoque} unidades, portanto todo o lote deve ser vendido a tempo (100% escoado).`;
  } else {
    explicacaoSimples = `Com base no histórico recente de vendas (mês atual e últimos meses), este produto vende em média ${mediaStr} unidades por mês, o que dá um ritmo de ${ritmoStr} unidades por dia. Como faltam ${dias} dias para o lote vencer, a previsão é vender cerca de ${vendaPrevista} unidades. Como o estoque atual no CD é de ${estoque} unidades, sobram cerca de ${sobraPrevista} unidades sem vender até a data de validade (${lote.escoaTempoPercent}% escoado).`;
  }

  const avisoIrregularidade = lote.vendaIrregular && !isSemEstoque
    ? "As vendas oscilaram bastante nos últimos 3 meses (venda irregular: um mês zerado ou 3x maior que outro). Por isso, o ritmo real de saída e a previsão de sobra podem variar."
    : null;

  const titulo = isSemEstoque
    ? "Situação do Estoque"
    : isAceleradoSucesso
    ? "Ação Comercial com Sucesso"
    : isEscoa100
    ? "Previsão de Saída do Lote"
    : "Por que vai sobrar?";

  return {
    titulo,
    resumoLinha: gerarExplicacaoSobraLinha(lote),
    explicacaoSimples,
    mesesFechados,
    mediaMensalFechada: lote.mediaMensalFechada,
    ritmoAtualDia: lote.ritmoAtualDia,
    estoque,
    diasParaVencer: dias,
    vendaPrevista: isAceleradoSucesso ? estoque : vendaPrevista,
    sobraPrevista: isAceleradoSucesso ? 0 : sobraPrevista,
    escoaTempoPercent: isSemEstoque ? 0 : isAceleradoSucesso ? 100 : lote.escoaTempoPercent,
    isSemVenda,
    isSemEstoque,
    isEscoa100: isAceleradoSucesso || isEscoa100,
    isVencido: lote.isVencido,
    vendaIrregular: lote.vendaIrregular,
    avisoIrregularidade,
    multiplicadorEsforco: lote.multiplicadorEsforco ?? null,
    nivelEsforco: lote.nivelEsforco ?? "normal",
    recomendacaoComercial: lote.recomendacaoComercial || "",
    prejuizoPrevistoSobra: isAceleradoSucesso ? 0 : (lote.prejuizoPrevistoSobra ?? lote.valorEmRisco ?? 0),
    vendaEsperadaMesAtual: lote.vendaEsperadaMesAtual ?? 0,
    ritmoRecenteDia: lote.ritmoRecenteDia,
    vendasNoIntervalo: lote.vendasNoIntervalo,
    diasIntervaloSnapshots: lote.diasIntervaloSnapshots,
    acelerouPosAcao: lote.acelerouPosAcao,
    diasParaZerarRitmoRecente: lote.diasParaZerarRitmoRecente,
  };
}

/**
 * Formata valor monetário em R$ 0,00
 */
export function formatarPrecoBR(valor: number): string {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Retorna métricas de giro/escoamento conforme o modo de média selecionado:
 * - "fechada_3m": média estável dos 3 meses fechados (M1, M2, M3)
 * - "ponderada_atual": média ponderada incluindo dias corridos de QTVENDMES
 */
export function getMetricasPorModo(
  lote: ValidadeLoteCalculado,
  modoMedia: "fechada_3m" | "ponderada_atual" = "fechada_3m"
): {
  mediaMensal: number;
  ritmoAtualDia: number;
  escoaTempoPercent: number;
  sobraPrevistaUnidades: number;
} {
  if (
    modoMedia === "ponderada_atual" &&
    lote.mediaMensalPonderada !== undefined &&
    lote.ritmoAtualDiaPonderado !== undefined
  ) {
    const diasUteis = lote.diasUteisVendaFefo ?? lote.diasParaVencer;
    if (lote.estoque <= 0 || diasUteis <= 0) {
      return {
        mediaMensal: lote.mediaMensalPonderada,
        ritmoAtualDia: lote.ritmoAtualDiaPonderado,
        escoaTempoPercent: 0,
        sobraPrevistaUnidades: lote.estoque,
      };
    }
    const vendaProjetada = lote.ritmoAtualDiaPonderado * diasUteis;
    const escoaTempoPercent = Math.min(
      100,
      Math.round((vendaProjetada / lote.estoque) * 100 * 10) / 10
    );
    const sobraPrevistaUnidades = Math.max(
      0,
      Math.round((lote.estoque - vendaProjetada) * 10) / 10
    );
    return {
      mediaMensal: lote.mediaMensalPonderada,
      ritmoAtualDia: lote.ritmoAtualDiaPonderado,
      escoaTempoPercent,
      sobraPrevistaUnidades,
    };
  }

  return {
    mediaMensal: lote.mediaMensalFechada,
    ritmoAtualDia: lote.ritmoAtualDia,
    escoaTempoPercent: lote.escoaTempoPercent,
    sobraPrevistaUnidades: lote.sobraPrevistaUnidades,
  };
}
