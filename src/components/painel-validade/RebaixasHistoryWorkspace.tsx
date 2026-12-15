import React, { useState, useEffect, useMemo, useRef } from "react";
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
  AlertTriangle,
  Loader2,
  Activity,
} from "lucide-react";
import { printRebaixaReport } from "@/lib/rebaixa-print";
import {
  buildRebaixaProductBehaviors,
} from "@/lib/rebaixa-analytics";
import { RebaixasAnalyticsPanel } from "./RebaixasAnalyticsPanel";
import {
  loadRebaixaHistory,
  preloadLegacyRebaixaHistory,
  searchRebaixaHistory,
  syncRebaixaHistoryFromFlyer,
  normalizeRebaixaCode,
  formatIsoDateBR,
  formatRebaixaSummaryForCommercial,
  formatFullProductRebaixaSummaryForCommercial,
  type RebaixaRecord,
} from "@/lib/rebaixa-history";

interface RebaixasHistoryWorkspaceProps {
  onNavigate?: (to: string) => void;
}

export const RebaixasHistoryWorkspace: React.FC<RebaixasHistoryWorkspaceProps> = ({
  onNavigate,
}) => {
  const [records, setRecords] = useState<RebaixaRecord[]>([]);
  const [loadingLegacy, setLoadingLegacy] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"todas" | "ativas" | "anteriores">("todas");
  const [yearFilter, setYearFilter] = useState<string>("todos");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(120);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [activeTab, setActiveTab] = useState<"consulta" | "inteligencia">("consulta");
  const [selectedChartCode, setSelectedChartCode] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
        setLoadingLegacy(false);
      }
    });

    return () => {
      mounted = false;
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Atalhos de teclado: '/' foca na busca, 'Esc' limpa a busca
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (e.key === "/" && !isInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "Escape" && query) {
        setQuery("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [query]);

  // Resetar paginação ao mudar filtros
  useEffect(() => {
    setVisibleLimit(120);
  }, [query, statusFilter, yearFilter, dateFrom, dateTo]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const r of records) {
      if (r.dataInicio && r.dataInicio.length >= 4) years.add(r.dataInicio.slice(0, 4));
      if (r.dataFim && r.dataFim.length >= 4) years.add(r.dataFim.slice(0, 4));
    }
    return Array.from(years)
      .filter((y) => /^\d{4}$/.test(y))
      .sort((a, b) => b.localeCompare(a));
  }, [records]);

  const behaviors = useMemo(() => buildRebaixaProductBehaviors(records), [records]);

  const effectiveSelectedChartCode = useMemo(() => {
    const trimmed = normalizeRebaixaCode(query);
    if (trimmed && behaviors.has(trimmed)) return trimmed;
    return selectedChartCode;
  }, [query, behaviors, selectedChartCode]);

  const countByNormalizedCode = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of records) {
      const code = normalizeRebaixaCode(r.codprod);
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    return counts;
  }, [records]);

  const hasExplicitFilter =
    query.trim().length > 0 ||
    statusFilter !== "todas" ||
    yearFilter !== "todos" ||
    Boolean(dateFrom || dateTo);

  const { filtered, showingActivesOnly } = useMemo(() => {
    if (!hasExplicitFilter) {
      // Sem busca: exibe apenas as rebaixas ativas/recentes para manter a tela leve
      const actives = records.filter((r) => r.ativoNoEncarte);
      if (actives.length > 0) {
        return { filtered: actives, showingActivesOnly: true };
      }
      return {
        filtered: records.filter((r) => r.origem !== "legado_canva").slice(0, 20),
        showingActivesOnly: false,
      };
    }
    const byQuery = searchRebaixaHistory(query, records);
    const result = byQuery.filter((r) => {
      if (statusFilter === "ativas" && !r.ativoNoEncarte) return false;
      if (statusFilter === "anteriores" && r.ativoNoEncarte) return false;
      if (
        yearFilter !== "todos" &&
        !r.dataInicio.startsWith(yearFilter) &&
        !r.dataFim.startsWith(yearFilter)
      ) {
        return false;
      }
      if (dateFrom && r.dataFim < dateFrom) return false;
      if (dateTo && r.dataInicio > dateTo) return false;
      return true;
    });
    return { filtered: result, showingActivesOnly: false };
  }, [query, records, statusFilter, yearFilter, dateFrom, dateTo, hasExplicitFilter]);

  const handleCopy = (id: string, text: string) => {
    if (!text) return;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {
        /* fallback abaixo se necessário */
      });
    } else if (typeof document !== "undefined") {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
      } catch {
        /* ignore */
      }
      document.body.removeChild(textarea);
    }
    setCopiedId(id);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedId(null);
    }, 2000);
  };

  const handlePrint = (recs: RebaixaRecord[], label: string) => {
    const ok = printRebaixaReport({
      records: recs,
      queryLabel: label,
    });
    setPopupBlocked(!ok);
  };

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
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1.5">
                  {loadingLegacy && <Loader2 className="h-3 w-3 animate-spin" />}
                  <span>
                    {records.length} registros{loadingLegacy ? " (carregando antigo...)" : ""}
                  </span>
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
        {/* Sub-abas: Consulta Rápida vs Inteligência & Gráficos */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveTab("consulta")}
              className={`ux-pressable inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                activeTab === "consulta"
                  ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-neutral-950 shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Search className="h-4 w-4" />
              <span>Consulta Rápida</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("inteligencia")}
              className={`ux-pressable inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                activeTab === "inteligencia"
                  ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-neutral-950 shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Activity className="h-4 w-4" />
              <span>Inteligência & Gráficos</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full font-extrabold ${
                  activeTab === "inteligencia"
                    ? "bg-amber-500/20 text-amber-300 dark:bg-neutral-900/20 dark:text-neutral-950"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                }`}
              >
                Top Reincidentes
              </span>
            </button>
          </div>
        </div>

        {popupBlocked && (
          <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                O navegador bloqueou a janela de impressão. Permita pop-ups para este site e tente novamente.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPopupBlocked(false)}
              className="text-amber-700 dark:text-amber-300 hover:underline font-bold cursor-pointer shrink-0"
            >
              Fechar
            </button>
          </div>
        )}

        {activeTab === "inteligencia" ? (
          <RebaixasAnalyticsPanel
            records={records}
            behaviors={behaviors}
            selectedProductCode={effectiveSelectedChartCode}
            onSelectProduct={(code) => setSelectedChartCode(code)}
            onFilterByProduct={(code) => {
              setQuery(code);
              setActiveTab("consulta");
            }}
          />
        ) : (
          <>
            {/* Barra de Busca + Filtros */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 sm:p-5 space-y-4">
          <div className="relative">
            <Search className="h-5 w-5 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Digite o código ou nome do produto (ex: 18921, BATATA PALHA, DOVE)... [Atalho: /]"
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

              {[
                { id: "todos", label: "Todos os anos" },
                ...availableYears.map((y) => ({ id: y, label: y })),
              ].map((y) => (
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
                    {showingActivesOnly ? "ativas recentes" : "recentes"} · Digite acima para buscar nos{" "}
                    <strong>{records.length}</strong> registros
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
                    handlePrint(
                      filtered,
                      labelParts.join(" • ") ||
                        (showingActivesOnly ? "Rebaixas Ativas Recentes" : "Rebaixas Recentes")
                    );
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
                {loadingLegacy
                  ? "Carregando histórico completo de rebaixas..."
                  : query.trim()
                  ? `Nenhum registro de rebaixa encontrado para "${query.trim()}".`
                  : "Nenhum registro encontrado com os filtros selecionados."}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {loadingLegacy
                  ? "Aguarde um instante enquanto os registros antigos são carregados."
                  : "Isso indica que esse produto não entrou nos encartes de validade curta registrados."}
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.slice(0, visibleLimit).map((rec, idx) => {
                  const periodoLabel =
                    rec.dataInicio === rec.dataFim
                      ? formatIsoDateBR(rec.dataInicio)
                      : `${formatIsoDateBR(rec.dataInicio)} até ${formatIsoDateBR(rec.dataFim)}`;
                  const normCode = normalizeRebaixaCode(rec.codprod);
                  const totalForProduct = countByNormalizedCode.get(normCode) || 1;
                  const fullCopyId = `${rec.id}__full`;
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

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(rec.id, formatRebaixaSummaryForCommercial(rec))}
                          className="ux-pressable shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          title="Copiar resposta deste período para o comercial"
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

                        {totalForProduct > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const productRecords = records.filter(
                                (item) => normalizeRebaixaCode(item.codprod) === normCode
                              );
                              handleCopy(
                                fullCopyId,
                                formatFullProductRebaixaSummaryForCommercial(productRecords)
                              );
                            }}
                            className="ux-pressable shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                            title={`Copiar todos os ${totalForProduct} períodos deste produto para o comercial`}
                          >
                            {copiedId === fullCopyId ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span className="text-emerald-600 dark:text-emerald-400">Tudo copiado!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copiar Tudo ({totalForProduct})</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedChartCode(normCode);
                            setActiveTab("inteligencia");
                            if (typeof window !== "undefined") {
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }
                          }}
                          className="ux-pressable shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          title={`Ver gráfico e comportamento de ${rec.codprod}`}
                        >
                          <Activity className="h-3.5 w-3.5 text-blue-500" />
                          <span>Gráfico</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const productRecords = records.filter(
                              (item) => normalizeRebaixaCode(item.codprod) === normCode
                            );
                            handlePrint(
                              productRecords.length > 0 ? productRecords : [rec],
                              `Produto ${rec.codprod} - ${rec.descricao}`
                            );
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

              {filtered.length > visibleLimit && (
                <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Exibindo <strong>{visibleLimit}</strong> de <strong>{filtered.length}</strong> resultados
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 120)}
                    className="ux-pressable px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-neutral-950 font-bold cursor-pointer"
                  >
                    Mostrar mais ({Math.min(120, filtered.length - visibleLimit)} restantes)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
          </>
        )}
      </main>
    </div>
  );
};
