import React from "react";
import type { ValidadeLoteCalculado } from "@/types/painel-validade";
import {
  Package,
  PackageX,
  Clock,
  Sparkles,
  ChevronRight,
  Zap,
  Eye,
  Printer,
} from "lucide-react";
import {
  gerarExplicacaoSobraLinha,
  formatarPrecoBR,
  formatRitmoBR,
  getMetricasPorModo,
} from "@/lib/painel-validade-analytics";
import {
  formatBehaviorSummaryLine,
  type RebaixaProductBehavior,
} from "@/lib/rebaixa-analytics";
import { PainelValidadeProductImage } from "./PainelValidadeProductImage";

interface PainelValidadeCardProps {
  lote: ValidadeLoteCalculado;
  encartePhotos?: ReadonlyMap<string, string>;
  modoMedia?: "fechada_3m" | "ponderada_atual";
  rebaixaBehavior?: RebaixaProductBehavior;
  onOpenDetail?: (lote: ValidadeLoteCalculado) => void;
  onClick?: () => void;
  onToggleEncarte?: (lote: ValidadeLoteCalculado) => void;
  isSelectedForPrint?: boolean;
  onTogglePrintSelect?: (lote: ValidadeLoteCalculado) => void;
  onPrintSingle?: (lote: ValidadeLoteCalculado) => void;
}

export const PainelValidadeCard: React.FC<PainelValidadeCardProps> = ({
  lote,
  encartePhotos,
  modoMedia = "fechada_3m",
  rebaixaBehavior,
  onOpenDetail,
  onClick,
  onToggleEncarte,
  isSelectedForPrint = false,
  onTogglePrintSelect,
  onPrintSingle,
}) => {
  const motivoLinha = gerarExplicacaoSobraLinha(lote);
  const metricasModo = getMetricasPorModo(lote, modoMedia);

  const handleOpenDetail = () => {
    if (onOpenDetail) {
      onOpenDetail(lote);
    } else if (onClick) {
      onClick();
    }
  };

  // Cores da barra de Escoa a Tempo
  const getEscoaBarColors = () => {
    if (metricasModo.escoaTempoPercent >= 100) {
      return {
        barBg: "bg-emerald-500",
        textClass: "text-emerald-700",
        label: "100% Escoa a tempo",
      };
    }
    if (metricasModo.escoaTempoPercent >= 60) {
      return {
        barBg: "bg-amber-500",
        textClass: "text-amber-800",
        label: `${Math.round(metricasModo.escoaTempoPercent)}% No limite`,
      };
    }
    return {
      barBg: "bg-red-600",
      textClass: "text-red-700",
      label: `${Math.round(metricasModo.escoaTempoPercent)}% Vai sobrar`,
    };
  };

  const escoaBar = getEscoaBarColors();

  // Destaque de borda para casos críticos e sem estoque
  const isReservadoTotal = Boolean(lote.isTotalmenteReservado);
  const isSemEstoque = !isReservadoTotal && (lote.isSemEstoque || lote.estoque === 0);
  const isCritico =
    !isSemEstoque &&
    !isReservadoTotal &&
    lote.diasParaVencer <= 30 &&
    metricasModo.escoaTempoPercent < 60 &&
    !lote.isVencido;

  return (
    <div
      role="button"
      tabIndex={0}
      data-motivo-sobra={motivoLinha}
      aria-label={`${lote.descricao}. ${motivoLinha}`}
      onClick={handleOpenDetail}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleOpenDetail();
        }
      }}
      className={`rounded-2xl border bg-white p-4 shadow-xs hover:shadow-md transition-all cursor-pointer text-left flex flex-col justify-between gap-3 group ${
        isSelectedForPrint
          ? "ring-2 ring-blue-500 border-blue-400"
          : isSemEstoque
          ? "border-neutral-200 bg-neutral-50/50 opacity-90"
          : lote.isVencido
          ? "border-red-900/50 bg-red-50/20"
          : isCritico
          ? "border-l-8 border-l-red-600 border-neutral-200"
          : lote.diasParaVencer <= 7
          ? "border-l-8 border-l-orange-500 border-neutral-200"
          : "border-neutral-200 hover:border-neutral-400"
      }`}
    >
      {/* 1. TOPO: CÓDIGO, PREÇO, STATUS E BOTÃO ENCARTE */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {onTogglePrintSelect && (
            <label
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center justify-center cursor-pointer"
              title={
                isSelectedForPrint
                  ? "Remover da seleção para impressão"
                  : "Selecionar produto para impressão"
              }
            >
              <input
                type="checkbox"
                checked={isSelectedForPrint}
                onChange={() => onTogglePrintSelect(lote)}
                aria-label={`Selecionar ${lote.codprod} para impressão`}
                className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
            </label>
          )}
          {/* Código do produto */}
          <span className="font-mono font-bold text-sm bg-neutral-100 dark:bg-slate-800 text-neutral-800 dark:text-neutral-200 px-2.5 py-0.5 rounded-md border border-neutral-200 dark:border-slate-700">
            {lote.codprod}
          </span>
          {rebaixaBehavior && rebaixaBehavior.totalEntries >= 2 && (
            <span
              title={formatBehaviorSummaryLine(rebaixaBehavior)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${
                rebaixaBehavior.distinctLotsCount >= 3
                  ? "bg-rose-50 text-rose-800 border-rose-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {rebaixaBehavior.distinctLotsCount >= 3
                ? `Reincidente (${rebaixaBehavior.distinctLotsCount} lotes)`
                : `${rebaixaBehavior.totalEntries}x em rebaixa`}
            </span>
          )}

          {/* Preço de venda */}
          {lote.precoVenda > 0 && (
            <span
              className="font-mono font-black text-xs sm:text-sm bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-2.5 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/60"
              title="Preço de venda na planilha"
            >
              {formatarPrecoBR(lote.precoVenda)}
            </span>
          )}

          {/* Selo RESERVADO quando todo o lote está comprometido em pedido */}
          {isReservadoTotal && (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-black bg-indigo-100 text-indigo-900 border border-indigo-300 shadow-2xs uppercase tracking-wider"
              title={`Todas as ${lote.estoqueFisico ?? lote.qtreserv} unidades do WMS estão reservadas em pedido`}
            >
              🔒 RESERVADO ({lote.qtreserv ?? lote.estoqueFisico})
            </span>
          )}

          {/* Selo SEM ESTOQUE quando estoque for zero no Winthor */}
          {isSemEstoque && (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-black bg-neutral-200 text-neutral-800 border border-neutral-300 shadow-2xs uppercase tracking-wider"
              title="Produto sem estoque disponível no Winthor"
            >
              <PackageX className="h-3.5 w-3.5 text-neutral-600 shrink-0" />
              SEM ESTOQUE
            </span>
          )}
        </div>

        {/* Ação 1 Clique: NO ENCARTE / + ENCARTE */}
        {lote.noEncarte ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleEncarte?.(lote);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs sm:text-sm font-black bg-yellow-400 hover:bg-yellow-500 text-yellow-950 border border-yellow-500 shadow-xs uppercase tracking-wider transition-all active:scale-95 cursor-pointer shrink-0"
            title="Produto incluído no encarte mais recente. Clique para gerenciar ou remover"
          >
            <Sparkles className="h-4 w-4 text-yellow-900 shrink-0" />
            NO ENCARTE
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleEncarte?.(lote);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs sm:text-sm font-black bg-neutral-900 hover:bg-red-700 text-white border border-neutral-800 shadow-xs uppercase tracking-wider transition-all active:scale-95 cursor-pointer hover:shadow-md shrink-0"
            title="Enviar lote para o encarte mais recente com 1 clique"
          >
            <Zap className="h-3.5 w-3.5 text-yellow-400 shrink-0" />
            + ENCARTE
          </button>
        )}
      </div>

            {/* 2. NOME DO PRODUTO COM FOTO (>= 22px em negrito para 70+ e clareza visual) */}
            <div className="flex items-start gap-3 sm:gap-4">
              <PainelValidadeProductImage
                src={lote.foto}
                encartePhotos={encartePhotos}
                alt={lote.descricao}
                codprod={lote.codprod}
                size="md"
              />
              <div className="flex-1 min-w-0">
                <h2
                  className="font-black text-neutral-900 dark:text-white tracking-tight leading-snug line-clamp-2 group-hover:text-red-700 transition-colors"
                  style={{ fontSize: "22px" }}
                  title={lote.descricao}
                >
                  {lote.descricao}
                </h2>
              </div>
            </div>

            {/* 3. AS DUAS INFORMAÇÕES MAIS PRINCIPAIS EM EVIDÊNCIA IMEDIATA (ESTOQUE ATUAL & DIAS PARA VENCER) */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* Estoque Atual */}
              <div className="bg-neutral-50 dark:bg-slate-800/60 p-3 rounded-xl border border-neutral-200/90 dark:border-slate-700 flex items-center gap-3">
                <div
                  className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${
                    isSemEstoque
                      ? "bg-neutral-200 dark:bg-slate-700 text-neutral-500"
                      : "bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                  }`}
                >
                  {isSemEstoque ? <PackageX className="h-5 w-5" /> : <Package className="h-5 w-5" />}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400 uppercase font-black tracking-wider">
                    {isReservadoTotal
                      ? "Reservado (WMS)"
                      : (lote.qtreserv ?? 0) > 0
                      ? "Estoque Livre"
                      : "Estoque Atual"}
                  </div>
                  <div className="text-lg sm:text-xl font-black text-neutral-900 dark:text-white font-mono leading-tight truncate">
                    {isReservadoTotal ? (
                      <>
                        {lote.qtreserv ?? lote.estoqueFisico}{" "}
                        <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 block truncate">
                          100% reservado • {lote.embalagem}
                        </span>
                      </>
                    ) : isSemEstoque ? (
                      <span className="text-xs font-bold text-neutral-500">Sem Estoque</span>
                    ) : (
                      <>
                        {lote.estoque}{" "}
                        <span className="text-xs font-bold text-neutral-500 block truncate">
                          {lote.embalagem}
                          {(lote.qtreserv ?? 0) > 0 && ` • ${lote.qtreserv} reserv.`}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Dias até Vencer */}
              <div
                className={`p-3 rounded-xl border flex items-center gap-3 ${
                  lote.isVencido
                    ? "bg-red-50/70 border-red-200 text-red-950 dark:bg-red-950/30 dark:border-red-900/60 dark:text-red-300"
                    : lote.diasParaVencer <= 7
                    ? "bg-orange-50/70 border-orange-200 text-orange-950 dark:bg-orange-950/30 dark:border-orange-900/60 dark:text-orange-300"
                    : lote.diasParaVencer <= 30
                    ? "bg-amber-50/70 border-amber-200 text-amber-950 dark:bg-amber-950/30 dark:border-amber-900/60 dark:text-amber-300"
                    : "bg-emerald-50/70 border-emerald-200 text-emerald-950 dark:bg-emerald-950/30 dark:border-emerald-900/60 dark:text-emerald-300"
                }`}
              >
                <div
                  className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${
                    lote.isVencido
                      ? "bg-red-700 text-white"
                      : lote.diasParaVencer <= 7
                      ? "bg-orange-500 text-white"
                      : lote.diasParaVencer <= 30
                      ? "bg-amber-500 text-white"
                      : "bg-emerald-600 text-white"
                  }`}
                >
                  <Clock className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] uppercase font-black tracking-wider opacity-80">
                    Validade
                  </div>
                  <div className="text-lg sm:text-xl font-black font-mono leading-tight truncate">
                    {lote.isVencido ? "Vencido" : `${lote.diasParaVencer} dias`}
                  </div>
                  <div className="text-[11px] font-sans opacity-75 font-medium truncate">
                    até {lote.dtval}
                  </div>
                  {lote.abaixoTolerancia && lote.percentValidadeRestante !== null && lote.percentValidadeRestante !== undefined && (
                    <div className="text-[10px] font-bold text-red-700 dark:text-red-300 truncate">
                      ⚠️ {lote.percentValidadeRestante}% rest. (mín. {lote.percentTolerancia}%)
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 4. RESUMO LIMPO DA PREVISÃO NO CARD */}
            <div
              className={`px-3 py-2.5 rounded-xl border space-y-1 ${
                lote.acelerouPosAcao &&
                lote.diasParaZerarRitmoRecente !== undefined &&
                lote.diasParaZerarRitmoRecente <= lote.diasParaVencer
                  ? "bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50"
                  : "bg-neutral-50/80 dark:bg-slate-800/40 border-neutral-200/80 dark:border-slate-700/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-amber-500 shrink-0" />
                  Previsão
                </span>
                {!isSemEstoque && !isReservadoTotal && (
                  <span className={`font-mono font-bold ${escoaBar.textClass}`}>
                    {Math.round(metricasModo.escoaTempoPercent)}% escoa
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300 leading-snug line-clamp-2">
                {isReservadoTotal
                  ? `Lote com ${lote.qtreserv ?? lote.estoqueFisico} un já reservadas em pedido.`
                  : isSemEstoque
                  ? "Sem estoque disponível no Winthor."
                  : motivoLinha}
              </p>
            </div>

            {/* 5. RODAPÉ DO CARD: BOTÃO SIMPLES PARA ABRIR DETALHES E IMPRIMIR */}
            <div className="flex items-center justify-between pt-2.5 border-t border-neutral-100 dark:border-slate-800 text-xs sm:text-sm">
              <div className="inline-flex items-center gap-2 font-bold text-neutral-700 dark:text-neutral-300 group-hover:text-red-700 dark:group-hover:text-red-400 transition-colors">
                <span className="h-7 w-7 rounded-lg bg-neutral-100 dark:bg-slate-800 group-hover:bg-red-700 group-hover:text-white flex items-center justify-center transition-all shadow-2xs">
                  <Eye className="h-4 w-4" />
                </span>
                <span>Ver detalhes</span>
              </div>

              <div className="flex items-center gap-1.5">
                {onPrintSingle && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPrintSingle(lote);
                    }}
                    title="Imprimir ficha deste produto"
                    aria-label={`Imprimir produto ${lote.codprod}`}
                    className="h-7 px-2 rounded-lg border border-neutral-200 dark:border-slate-700 bg-neutral-50 hover:bg-neutral-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-neutral-600 dark:text-neutral-300 inline-flex items-center gap-1 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Imprimir</span>
                  </button>
                )}
                <ChevronRight className="h-4 w-4 text-neutral-400 group-hover:text-neutral-800 dark:group-hover:text-white" />
              </div>
            </div>
    </div>
  );
};
