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

      {/* Conteúdo Principal — Layout de Sistema */}
      <main className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-3">
        {/* Barra de Ferramentas Unificada (Abas + Busca + Filtros + Ações) */}
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-2xs">
          {/* Linha 1: Navegação de Sub-abas + Status + Ação de Impressão */}
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-md">
              <button
                type="button"
                onClick={() => setActiveTab("consulta")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold cursor-pointer transition-colors ${
                  activeTab === "consulta"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                <Search className="h-3.5 w-3.5 text-amber-500" />
                <span>Consulta Rápida</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("inteligencia")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold cursor-pointer transition-colors ${
                  activeTab === "inteligencia"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                <Activity className="h-3.5 w-3.5 text-blue-500" />
                <span>Inteligência & Gráficos</span>
              </button>
            </div>

            {activeTab === "consulta" && (
              <div className="flex items-center gap-2.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {hasExplicitFilter ? (
                    <>
                      <strong className="text-slate-900 dark:text-white">{filtered.length}</strong>{" "}
                      {filtered.length === 1 ? "resultado" : "resultados"}
                    </>
                  ) : (
                    <>
                      <strong className="text-slate-900 dark:text-white">{filtered.length}</strong>{" "}
                      {showingActivesOnly ? "ativas" : "recentes"} de{" "}
                      <strong className="text-slate-700 dark:text-slate-200">{records.length}</strong>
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
                    className="ux-pressable inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900 dark:bg-amber-500 text-white dark:text-neutral-950 font-bold text-xs cursor-pointer"
                    title="Imprimir relatório A4 dos resultados exibidos"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Imprimir ({filtered.length})</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Linha 2 (somente Consulta Rápida): Busca + Filtros em uma linha */}
          {activeTab === "consulta" && (
            <div className="px-3 py-2.5 flex flex-wrap items-center gap-2 text-xs">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar por código ou descrição (ex: 18921, BATATA PALHA)... [/]"
                  autoFocus
                  data-testid="input-search-rebaixa-page"
                  className="w-full h-8 pl-8 pr-7 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    title="Limpar busca"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
                {(
                  [
                    { id: "todas", label: "Todas" },
                    { id: "ativas", label: "Ativas" },
                    { id: "anteriores", label: "Anteriores" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 h-8 font-semibold cursor-pointer transition-colors ${
                      statusFilter === f.id
                        ? "bg-amber-500 text-neutral-950"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                aria-label="Filtrar por ano"
                className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="todos">Todos os anos</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Ano {y}
                  </option>
                ))}
              </select>

              <div className="inline-flex items-center gap-1.5">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  aria-label="Data inicial"
                  className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                />
                <span className="text-slate-400">–</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  aria-label="Data final"
                  className="h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                />
                {(dateFrom || dateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom("");
                      setDateTo("");
                    }}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer px-1"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {popupBlocked && (
          <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-3 text-xs font-medium">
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
          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            {filtered.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-1.5">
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
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-3 w-20">Cód.</th>
                        <th className="py-2.5 px-3">Produto</th>
                        <th className="py-2.5 px-3 w-28">Status</th>
                        <th className="py-2.5 px-3 w-44">Período</th>
                        <th className="py-2.5 px-3 w-28 text-right">Valor</th>
                        <th className="py-2.5 px-3 w-28">Val. Lote</th>
                        <th className="py-2.5 px-3 w-24">Origem</th>
                        <th className="py-2.5 px-3 w-56 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {filtered.slice(0, visibleLimit).map((rec) => {
                        const periodoLabel =
                          rec.dataInicio === rec.dataFim
                            ? formatIsoDateBR(rec.dataInicio)
                            : `${formatIsoDateBR(rec.dataInicio)} a ${formatIsoDateBR(rec.dataFim)}`;
                        const normCode = normalizeRebaixaCode(rec.codprod);
                        const totalForProduct = countByNormalizedCode.get(normCode) || 1;
                        const fullCopyId = `${rec.id}__full`;
                        return (
                          <tr
                            key={rec.id}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-2 px-3 font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                              {rec.codprod}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white max-w-xs truncate" title={rec.descricao}>
                              {rec.descricao}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  rec.ativoNoEncarte
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                              >
                                {rec.ativoNoEncarte ? "Ativa" : "Anterior"}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                              {periodoLabel}
                            </td>
                            <td className="py-2 px-3 text-right font-bold tabular-nums whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                              {rec.precoRebaixaNum > 0 ? `R$ ${rec.precoRebaixa}` : rec.precoRebaixa}
                              {rec.precoRebaixaNum > 0 && rec.unit ? (
                                <span className="text-[10px] font-normal text-slate-400 ml-0.5">/{rec.unit}</span>
                              ) : null}
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                              {rec.validadeLote || "—"}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {rec.origem === "legado_canva" ? (
                                <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                  Arte Antiga
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold text-slate-500">
                                  Encarte
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleCopy(rec.id, formatRebaixaSummaryForCommercial(rec))}
                                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                                  title="Copiar resposta deste período para o comercial"
                                >
                                  {copiedId === rec.id ? (
                                    <>
                                      <Check className="h-3 w-3 text-emerald-500" />
                                      <span className="text-emerald-600 dark:text-emerald-400">Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      <span>Copiar</span>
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
                                    className="px-2 py-1 rounded border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 text-[11px] font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                                    title={`Copiar todos os ${totalForProduct} períodos deste produto`}
                                  >
                                    {copiedId === fullCopyId ? (
                                      <Check className="h-3 w-3 text-emerald-500" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                    <span>Tudo ({totalForProduct})</span>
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
                                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400 cursor-pointer"
                                  title={`Ver gráfico de comportamento (${rec.codprod})`}
                                  aria-label={`Ver gráfico de ${rec.codprod}`}
                                >
                                  <Activity className="h-3.5 w-3.5" />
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
                                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-600 dark:text-amber-400 cursor-pointer"
                                  title={`Imprimir histórico completo do produto ${rec.codprod}`}
                                  aria-label={`Imprimir ${rec.codprod}`}
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {filtered.length > visibleLimit && (
                  <div className="px-3 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      Exibindo <strong>{visibleLimit}</strong> de <strong>{filtered.length}</strong> resultados
                    </span>
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((prev) => prev + 120)}
                      className="px-3 py-1.5 rounded-md bg-slate-900 dark:bg-amber-500 text-white dark:text-neutral-950 font-bold cursor-pointer"
                    >
                      Mostrar mais ({Math.min(120, filtered.length - visibleLimit)} restantes)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
