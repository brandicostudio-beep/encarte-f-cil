import React, { useMemo, useState } from "react";
import {
  BarChart3,
  TrendingDown,
  Repeat,
  AlertCircle,
  CheckCircle2,
  Clock,
  Activity,
} from "lucide-react";
import {
  getMonthlyRebaixaVolume,
  getTopRebaixaProducts,
  type RebaixaProductBehavior,
} from "@/lib/rebaixa-analytics";
import { formatIsoDateBR, type RebaixaRecord } from "@/lib/rebaixa-history";

interface RebaixasAnalyticsPanelProps {
  records: RebaixaRecord[];
  behaviors: Map<string, RebaixaProductBehavior>;
  selectedProductCode: string | null;
  onSelectProduct: (codprod: string) => void;
  onFilterByProduct?: (codprod: string) => void;
}

export const RebaixasAnalyticsPanel: React.FC<RebaixasAnalyticsPanelProps> = ({
  records,
  behaviors,
  selectedProductCode,
  onSelectProduct,
  onFilterByProduct,
}) => {
  const [rankingTab, setRankingTab] = useState<"reincidencia" | "encalhe">("reincidencia");

  const stats = useMemo(() => {
    const all = Array.from(behaviors.values());
    const uniqueProducts = all.length;
    const repeatBuyers = all.filter((b) => b.distinctLotsCount >= 3).length;
    const withDrop = all.filter((b) => b.priceDropPercent > 0);
    const avgDrop =
      withDrop.length > 0
        ? Math.round(withDrop.reduce((s, b) => s + b.priceDropPercent, 0) / withDrop.length)
        : 0;
    const avgDays =
      all.length > 0
        ? Math.round(all.reduce((s, b) => s + b.avgDaysInRebaixa, 0) / all.length)
        : 0;
    return { uniqueProducts, repeatBuyers, avgDrop, avgDays };
  }, [behaviors]);

  const monthlyVolume = useMemo(() => getMonthlyRebaixaVolume(records), [records]);
  const topProducts = useMemo(
    () => getTopRebaixaProducts(behaviors, rankingTab, 8),
    [behaviors, rankingTab]
  );

  const selectedBehavior = useMemo(() => {
    if (selectedProductCode && behaviors.has(selectedProductCode)) {
      return behaviors.get(selectedProductCode) || null;
    }
    return topProducts[0] || null;
  }, [selectedProductCode, behaviors, topProducts]);

  if (records.length === 0) return null;

  const maxMonthCount = Math.max(1, ...monthlyVolume.map((m) => m.totalRecords));

  // Dados do gráfico de preço do produto selecionado
  const pricedPoints = (selectedBehavior?.timeline || []).filter((p) => p.precoNum > 0);
  const maxChartPrice = pricedPoints.length > 0 ? Math.max(...pricedPoints.map((p) => p.precoNum)) : 10;
  const minChartPrice = pricedPoints.length > 0 ? Math.min(...pricedPoints.map((p) => p.precoNum)) : 0;
  const priceSpan = Math.max(0.5, maxChartPrice - minChartPrice);

  return (
    <div className="space-y-3">
      {/* Faixa de KPIs compacta estilo ERP/BI */}
      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-2xs grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
        <div className="px-4 py-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Produtos Analisados
          </div>
          <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
            {stats.uniqueProducts}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Reincidentes (3+ lotes)
          </div>
          <div className="text-lg font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
            {stats.repeatBuyers}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Queda Média de Preço
          </div>
          <div className="text-lg font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
            -{stats.avgDrop}%
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Permanência Média / Lote
          </div>
          <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
            {stats.avgDays} dias
          </div>
        </div>
      </div>

      {/* Master-Detail: Ranking (Esquerda) + Curva do Produto (Direita) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Ranking */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/50">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Repeat className="h-3.5 w-3.5 text-amber-500" />
              <span>Top Reincidentes</span>
            </h3>
            <div className="inline-flex rounded bg-slate-200/70 dark:bg-slate-800 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setRankingTab("reincidencia")}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                  rankingTab === "reincidencia"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                Mais Lotes
              </button>
              <button
                type="button"
                onClick={() => setRankingTab("encalhe")}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                  rankingTab === "encalhe"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                Maior Queda %
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto max-h-[380px]">
            {topProducts.map((item, idx) => {
              const isSelected = selectedBehavior?.codprod === item.codprod;
              return (
                <button
                  key={item.codprod}
                  type="button"
                  onClick={() => onSelectProduct(item.codprod)}
                  className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-amber-50 dark:bg-amber-950/30 border-l-2 border-l-amber-500"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-400 w-4 shrink-0 tabular-nums">
                      {idx + 1}.
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          {item.codprod}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {item.descricao}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 tabular-nums">
                        <span>{item.totalEntries}x</span>
                        <span>•</span>
                        <span>{item.distinctLotsCount} lotes</span>
                        {item.lastClearingPriceStr && (
                          <>
                            <span>•</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              Saída: R$ {item.lastClearingPriceStr}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right tabular-nums">
                    {rankingTab === "reincidencia" ? (
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-extrabold ${
                          item.distinctLotsCount >= 5
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                        }`}
                      >
                        {item.distinctLotsCount} lotes
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                        -{item.priceDropPercent}%
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Detalhe e Gráfico do Produto Selecionado */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-2xs p-4 flex flex-col justify-between space-y-3">
              {selectedBehavior ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                          {selectedBehavior.codprod}
                        </span>
                        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {selectedBehavior.descricao}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 ${
                            selectedBehavior.classification === "excesso_compra"
                              ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                              : selectedBehavior.classification === "encalhe_preco"
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                              : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {selectedBehavior.classification === "excesso_compra"
                            ? "Alerta: Excesso de Compra"
                            : selectedBehavior.classification === "encalhe_preco"
                            ? "Ajuste de Preço / Encalhe"
                            : "Ocorrência Pontual"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-semibold">
                          <Clock className="h-3 w-3 text-slate-400" />
                          Média {selectedBehavior.avgDaysInRebaixa}d por lote
                        </span>
                        {selectedBehavior.lastClearingPriceStr && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                            <CheckCircle2 className="h-3 w-3" />
                            Último preço que saiu: R$ {selectedBehavior.lastClearingPriceStr}/
                            {selectedBehavior.lastClearingUnit || "UND"}
                          </span>
                        )}
                      </div>
                    </div>

                    {onFilterByProduct && (
                      <button
                        type="button"
                        onClick={() => onFilterByProduct(selectedBehavior.codprod)}
                        className="ux-pressable px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                      >
                        Filtrar na lista abaixo
                      </button>
                    )}
                  </div>

                  {/* SVG Curva de Preço e Comportamento */}
                  {pricedPoints.length >= 2 ? (
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 mb-2">
                        <span className="font-bold uppercase tracking-wider flex items-center gap-1">
                          <TrendingDown className="h-3 w-3 text-amber-500" />
                          Curva de Preço em Rebaixa ({pricedPoints.length} registros com preço)
                        </span>
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                            Travou (baixou depois)
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                            Último antes de sair
                          </span>
                        </div>
                      </div>

                      <svg
                        viewBox="0 0 560 150"
                        className="w-full h-36 overflow-visible"
                        role="img"
                        aria-label={`Gráfico de comportamento de preço de ${selectedBehavior.descricao}`}
                      >
                        {/* Linha base */}
                        <line x1="36" y1="120" x2="540" y2="120" stroke="#e2e8f0" strokeWidth="1" />
                        <line x1="36" y1="20" x2="540" y2="20" stroke="#f1f5f9" strokeDasharray="3 3" strokeWidth="1" />

                        <text x="2" y="24" fontSize="9" fill="#94a3b8" fontWeight="700">
                          R$ {maxChartPrice.toFixed(2).replace(".", ",")}
                        </text>
                        <text x="2" y="122" fontSize="9" fill="#94a3b8" fontWeight="700">
                          R$ {minChartPrice.toFixed(2).replace(".", ",")}
                        </text>

                        {(() => {
                          const displayPts = pricedPoints.slice(-14);
                          const coords = displayPts.map((pt, i) => {
                            const x =
                              displayPts.length === 1
                                ? 280
                                : 56 + (i * (520 - 56)) / (displayPts.length - 1);
                            const y =
                              115 - ((pt.precoNum - minChartPrice) / priceSpan) * 90;
                            return { x, y, pt };
                          });
                          const poly = coords.map((c) => `${c.x},${c.y}`).join(" ");
                          return (
                            <>
                              <polyline
                                fill="none"
                                stroke="#f59e0b"
                                strokeWidth="2.5"
                                strokeLinejoin="round"
                                points={poly}
                              />
                              {coords.map(({ x, y, pt }) => {
                                const fill =
                                  pt.outcome === "travou"
                                    ? "#f43f5e"
                                    : pt.outcome === "escoou" || pt.outcome === "unico"
                                    ? "#10b981"
                                    : "#3b82f6";
                                return (
                                  <g key={pt.id}>
                                    <circle
                                      cx={x}
                                      cy={y}
                                      r="5"
                                      fill={fill}
                                      stroke="#ffffff"
                                      strokeWidth="1.5"
                                    >
                                      <title>
                                        {`${formatIsoDateBR(pt.dataInicio)}: R$ ${pt.precoStr} (${pt.outcome === "travou" ? "Travou/voltou depois" : "Saiu após este preço"})`}
                                      </title>
                                    </circle>
                                    <text
                                      x={x}
                                      y={y - 9}
                                      textAnchor="middle"
                                      fontSize="9"
                                      fontWeight="700"
                                      fill="#334155"
                                      className="dark:fill-slate-200"
                                    >
                                      {pt.precoNum.toFixed(2).replace(".", ",")}
                                    </text>
                                    <text
                                      x={x}
                                      y="136"
                                      textAnchor="middle"
                                      fontSize="8.5"
                                      fill="#64748b"
                                    >
                                      {formatIsoDateBR(pt.dataInicio).slice(0, 5)}
                                    </text>
                                  </g>
                                );
                              })}
                            </>
                          );
                        })()}
                      </svg>
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-amber-500 shrink-0" />
                      <span>
                        Este produto possui {selectedBehavior.totalEntries} entrada(s) registrada(s), mas precisa de ao menos 2 entradas com preço numérico para traçar a curva de queda.
                      </span>
                    </div>
                  )}

                  {/* Mini linha do tempo resumida */}
                  <div className="flex flex-wrap gap-1.5">
                    {selectedBehavior.timeline.slice(-6).map((pt) => (
                      <div
                        key={pt.id}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center gap-1.5"
                      >
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {formatIsoDateBR(pt.dataInicio).slice(0, 5)}
                        </span>
                        <span className="font-extrabold text-slate-900 dark:text-white">
                          {pt.precoNum > 0 ? `R$ ${pt.precoStr}` : pt.precoStr}
                        </span>
                        {pt.dropFromPrevPercent ? (
                          <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                            (-{pt.dropFromPrevPercent}%)
                          </span>
                        ) : null}
                        <span
                          className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                            pt.outcome === "travou"
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                              : pt.outcome === "escoou" || pt.outcome === "unico"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {pt.outcome === "travou"
                            ? "Travou"
                            : pt.outcome === "escoou"
                            ? "Escoou"
                            : pt.outcome === "ativo"
                            ? "Ativo"
                            : "Saiu"}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </div>

          {/* Gráfico de Volume Mensal */}
          {monthlyVolume.length > 1 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-2xs p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <BarChart3 className="h-3.5 w-3.5 text-amber-500" />
                  <span>Volume Mensal de Rebaixas ({monthlyVolume.length} meses)</span>
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Total de entradas registradas por mês
                </span>
              </div>

              <div className="flex items-end gap-1.5 h-24 overflow-x-auto pb-1">
                {monthlyVolume.map((m) => {
                  const pct = Math.max(8, Math.round((m.totalRecords / maxMonthCount) * 100));
                  return (
                    <div
                      key={m.month}
                      className="flex-1 min-w-[28px] flex flex-col items-center justify-end h-full group"
                      title={`${m.label}: ${m.totalRecords} entradas (${m.uniqueProducts} produtos únicos)`}
                    >
                      <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 mb-0.5 tabular-nums">
                        {m.totalRecords}
                      </span>
                      <div
                        style={{ height: `${pct}%` }}
                        className="w-full max-w-[26px] rounded-t bg-gradient-to-t from-amber-600 to-amber-400 group-hover:from-rose-600 group-hover:to-amber-500 transition-colors"
                      />
                      <span className="text-[9px] font-semibold text-slate-500 dark:text-slate-400 mt-1 whitespace-nowrap">
                        {m.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
    </div>
  );
};
