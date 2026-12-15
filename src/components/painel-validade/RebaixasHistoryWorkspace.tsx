import React, { useState, useEffect, useMemo } from "react";
import {
  History,
  Search,
  Copy,
  Check,
  X,
  ChevronLeft,
  CalendarClock,
  Sparkles,
  LayoutGrid,
  Printer,
} from "lucide-react";
import { printRebaixaReport } from "@/lib/rebaixa-print";
import {
  loadRebaixaHistory,
  preloadLegacyRebaixaHistory,
  searchRebaixaHistory,
  syncRebaixaHistoryFromFlyer,
  formatIsoDateBR,
  formatRebaixaSummaryForCommercial,
  type RebaixaRecord,
} from "@/lib/rebaixa-history";

interface RebaixasHistoryWorkspaceProps {
  onNavigate?: (to: string) => void;
}

export const RebaixasHistoryWorkspace: React.FC<RebaixasHistoryWorkspaceProps> = ({
  onNavigate,
}) => {
  const [records, setRecords] = useState<RebaixaRecord[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"todas" | "ativas" | "anteriores">("todas");
  const [yearFilter, setYearFilter] = useState<"todos" | "2026" | "2025">("todos");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let mounted = true;
    try {
      const raw = localStorage.getItem("encarte-products-v2");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecords(syncRebaixaHistoryFromFlyer(parsed, "encarte_validade"));
        } else {
          setRecords(loadRebaixaHistory());
        }
      } else {
        setRecords(loadRebaixaHistory());
      }
    } catch {
      setRecords(loadRebaixaHistory());
    }

    void preloadLegacyRebaixaHistory().then(() => {
      if (mounted) {
        setRecords(loadRebaixaHistory());
      }
    });

    return () => {
      mounted = false;
    };
  }, []);

  const hasExplicitFilter =
    query.trim().length > 0 ||
    statusFilter !== "todas" ||
    yearFilter !== "todos" ||
    Boolean(dateFrom || dateTo);

  const filtered = useMemo(() => {
    if (!hasExplicitFilter) {
      // Sem busca: exibe apenas as rebaixas ativas/recentes para manter a tela leve
      const actives = records.filter((r) => r.ativoNoEncarte);
      if (actives.length > 0) return actives;
      return records.filter((r) => r.origem !== "legado_canva").slice(0, 20);
    }
    const byQuery = searchRebaixaHistory(query, records);
    return byQuery.filter((r) => {
      if (statusFilter === "ativas" && !r.ativoNoEncarte) return false;
      if (statusFilter === "anteriores" && r.ativoNoEncarte) return false;
      if (yearFilter === "2026" && !r.dataInicio.startsWith("2026")) return false;
      if (yearFilter === "2025" && !r.dataInicio.startsWith("2025")) return false;
      if (dateFrom && r.dataFim < dateFrom) return false;
      if (dateTo && r.dataInicio > dateTo) return false;
      return true;
    });
  }, [query, records, statusFilter, yearFilter, dateFrom, dateTo, hasExplicitFilter]);

  const go = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
    } else if (typeof window !== "undefined") {
      window.location.href = path;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Cabeçalho */}
      <header className="bg-neutral-950 text-white border-b border-neutral-800 shadow-md">
        <div className="h-0.5 w-full bg-gradient-to-r from-[#3D0A14] via-[#C91E2A] to-[#3D0A14]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => go("/")}
              className="ux-pressable min-h-[40px] px-3 rounded-lg font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-[#5B0E1E] to-[#8C142B] border border-red-500/50 hover:bg-[#751227] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Menu Principal</span>
            </button>

            <div className="hidden sm:flex h-9 px-2.5 items-center justify-center rounded-xl bg-gradient-to-r from-[#3D0A14] via-[#5B0E1E] to-[#780D21] border border-red-500/30 shrink-0">
              <img
                src="/logo-cescom-trimmed.png"
                alt="Cescom Distribuidor"
                className="h-5 w-auto object-contain"
              />
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2">
                  <History className="h-4 w-4 text-amber-400" />
                  <span>Histórico de Rebaixas (Comercial)</span>
                </h1>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {records.length} registros
                </span>
              </div>
              <p className="text-xs text-neutral-400">
                Consulte se um produto entrou em encarte de validade curta, o período exato e o valor.
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 bg-neutral-900/90 border border-neutral-800 rounded-xl p-1 text-xs">
            <button
              type="button"
              onClick={() => go("/")}
              className="ux-pressable px-2.5 py-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-neutral-800 inline-flex items-center gap-1.5 cursor-pointer font-semibold"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-red-400" />
              <span>Validade</span>
            </button>
            <button
              type="button"
              onClick={() => go("/encarte-semanal")}
              className="ux-pressable px-2.5 py-1.5 rounded-lg text-neutral-300 hover:text-amber-300 hover:bg-neutral-800 inline-flex items-center gap-1.5 cursor-pointer font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span>Semanal</span>
            </button>
            <button
              type="button"
              onClick={() => go("/painel-validade")}
              className="ux-pressable px-2.5 py-1.5 rounded-lg text-neutral-300 hover:text-blue-300 hover:bg-neutral-800 inline-flex items-center gap-1.5 cursor-pointer font-semibold"
            >
              <CalendarClock className="h-3.5 w-3.5 text-blue-400" />
              <span>Acompanhamento</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Barra de Busca + Filtros */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 sm:p-5 space-y-4">
          <div className="relative">
            <Search className="h-5 w-5 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Digite o código ou nome do produto (ex: 18921, BATATA PALHA, DOVE)..."
              autoFocus
              data-testid="input-search-rebaixa-page"
              className="w-full h-12 pl-11 pr-10 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm sm:text-base font-medium text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer p-1"
                title="Limpar busca"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "todas", label: "Todas" },
                  { id: "ativas", label: "Em rebaixa ativa" },
                  { id: "anteriores", label: "Rebaixa anterior" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`ux-pressable px-3 py-1.5 rounded-full font-semibold border cursor-pointer ${
                    statusFilter === f.id
                      ? "bg-amber-500 text-neutral-950 border-amber-500"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}

              <span className="mx-1 text-slate-300 dark:text-slate-700">|</span>

              {(
                [
                  { id: "todos", label: "Todos os anos" },
                  { id: "2026", label: "2026" },
                  { id: "2025", label: "2025" },
                ] as const
              ).map((y) => (
                <button
                  key={y.id}
                  type="button"
                  onClick={() => setYearFilter(y.id)}
                  className={`ux-pressable px-3 py-1.5 rounded-full font-semibold border cursor-pointer ${
                    yearFilter === y.id
                      ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {y.label}
                </button>
              ))}

              <span className="mx-1 text-slate-300 dark:text-slate-700">|</span>

              <label className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-semibold">
                <span>De:</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
                />
              </label>
              <label className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-semibold">
                <span>Até:</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
                />
              </label>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom("");
                    setDateTo("");
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer"
                >
                  Limpar data
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                {hasExplicitFilter ? (
                  <>
                    Exibindo <strong className="text-slate-800 dark:text-white">{filtered.length}</strong>{" "}
                    {filtered.length === 1 ? "resultado" : "resultados"}
                  </>
                ) : (
                  <>
                    Mostrando <strong className="text-slate-800 dark:text-white">{filtered.length}</strong>{" "}
                    ativas recentes · Digite acima para buscar nos <strong>{records.length}</strong> registros
                  </>
                )}
              </span>

              {filtered.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const labelParts: string[] = [];
                    if (query.trim()) labelParts.push(`Busca "${query.trim()}"`);
                    if (statusFilter !== "todas") labelParts.push(statusFilter);
                    if (yearFilter !== "todos") labelParts.push(yearFilter);
                    if (dateFrom) labelParts.push(`De ${formatIsoDateBR(dateFrom)}`);
                    if (dateTo) labelParts.push(`Até ${formatIsoDateBR(dateTo)}`);
                    printRebaixaReport({
                      records: filtered,
                      queryLabel: labelParts.join(" • ") || "Rebaixas Ativas Recentes",
                    });
                  }}
                  className="ux-pressable inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-neutral-950 font-bold text-xs cursor-pointer shadow-xs"
                  title="Imprimir relatório A4 dos resultados exibidos"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Imprimir Relatório ({filtered.length})</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Lista de Resultados */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {query.trim()
                  ? `Nenhum registro de rebaixa encontrado para "${query.trim()}".`
                  : "Nenhum registro encontrado com os filtros selecionados."}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Isso indica que esse produto não entrou nos encartes de validade curta registrados.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.slice(0, 120).map((rec, idx) => {
                const periodoLabel =
                  rec.dataInicio === rec.dataFim
                    ? formatIsoDateBR(rec.dataInicio)
                    : `${formatIsoDateBR(rec.dataInicio)} até ${formatIsoDateBR(rec.dataFim)}`;
                return (
                  <div
                    key={rec.id}
                    style={{ "--ux-stagger": Math.min(idx, 10) } as React.CSSProperties}
                    className="ux-stagger-item p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-xs text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                          {rec.codprod}
                        </span>
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {rec.descricao}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            rec.ativoNoEncarte
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {rec.ativoNoEncarte ? "Em rebaixa ativa" : "Rebaixa anterior"}
                        </span>
                        {rec.origem === "legado_canva" && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                            Arte Antiga
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          Período: <strong className="text-slate-800 dark:text-slate-200">{periodoLabel}</strong>
                        </span>
                        <span>
                          Valor:{" "}
                          <strong className="text-emerald-700 dark:text-emerald-400 text-sm">
                            {rec.precoRebaixaNum > 0 ? `R$ ${rec.precoRebaixa}` : rec.precoRebaixa}
                          </strong>
                          {rec.precoRebaixaNum > 0 && rec.unit ? ` / ${rec.unit}` : ""}
                        </span>
                        {rec.validadeLote && (
                          <span>
                            Validade lote:{" "}
                            <strong className="text-slate-800 dark:text-slate-200">{rec.validadeLote}</strong>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const text = formatRebaixaSummaryForCommercial(rec);
                        if (typeof navigator !== "undefined" && navigator.clipboard) {
                          void navigator.clipboard.writeText(text);
                        }
                        setCopiedId(rec.id);
                        setTimeout(() => setCopiedId(null), 2000);
                      }}
                      className="ux-pressable shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      title="Copiar resposta pronta para o comercial"
                    >
                      {copiedId === rec.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          <span className="text-emerald-600 dark:text-emerald-400">Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copiar p/ Comercial</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const productRecords = records.filter(
                          (item) => item.codprod === rec.codprod
                        );
                        printRebaixaReport({
                          records: productRecords.length > 0 ? productRecords : [rec],
                          queryLabel: `Produto ${rec.codprod} - ${rec.descricao}`,
                        });
                      }}
                      className="ux-pressable shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      title={`Imprimir histórico completo do produto ${rec.codprod}`}
                    >
                      <Printer className="h-3.5 w-3.5 text-amber-500" />
                      <span>Imprimir</span>
                    </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
