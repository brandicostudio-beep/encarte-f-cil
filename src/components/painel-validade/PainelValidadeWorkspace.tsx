import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  FileSpreadsheet,
  UploadCloud,
  Sparkles,
  Inbox,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  X,
  Zap,
  Printer,
  CheckSquare,
  Square,
  Search,
  History,
  Copy,
  Check,
} from "lucide-react";
import {
  loadRebaixaHistory,
  searchRebaixaHistory,
  syncRebaixaHistoryFromFlyer,
  formatIsoDateBR,
  formatRebaixaSummaryForCommercial,
  type RebaixaRecord,
} from "@/lib/rebaixa-history";
import type {
  ValidadeFilterParams,
  ValidadeLoteCalculado,
  ValidadeSnapshot,
  FaixaVencimento,
} from "@/types/painel-validade";
import {
  getActiveSnapshot,
  loadSnapshotsList,
  setActiveSnapshotId,
  createSnapshotFromRaw,
  refreshEncartePinsOnActiveSnapshot,
  syncLastEncarteData,
  addLoteToEncarte,
  removeLoteFromEncarte,
  getActiveEncarteInfo,
} from "@/lib/painel-validade-storage";
import { printPainelValidadeLotes } from "@/lib/painel-validade-print";
import {
  filtrarLotes,
  calcularContadoresAlertas,
  calcularContadoresKpi,
  normalizeProductCode,
} from "@/lib/painel-validade-analytics";
import { PainelValidadeHeader } from "./PainelValidadeHeader";
import { PainelValidadeFilters } from "./PainelValidadeFilters";
import { PainelValidadeCard } from "./PainelValidadeCard";
import { PainelValidadeItemDetailModal } from "./PainelValidadeItemDetailModal";
import { PainelValidadeImportModal } from "./PainelValidadeImportModal";

interface PainelValidadeWorkspaceProps {
  initialFilters?: Partial<ValidadeFilterParams>;
  onFiltersChange?: (filters: ValidadeFilterParams) => void;
}

const DEFAULT_FILTERS: ValidadeFilterParams = {
  busca: "",
  filtroRapido: "todos",
  faixaVencimento: "todas",
  faixaEscoaTempo: "todas",
  faixaGiroMes: "todas",
  faixaCobertura: "todas",
  ritmoMes: "todas",
  noEncarte: "todos",
  comprador: "todos",
  ordenacao: "critico_primeiro",
  ocultarSemEstoque: true,
  modoMedia: "ponderada_atual",
};

export function PainelValidadeWorkspace({
  initialFilters,
  onFiltersChange,
}: PainelValidadeWorkspaceProps) {
  const [snapshot, setSnapshot] = useState<ValidadeSnapshot | null>(null);
  const [snapshotsList, setSnapshotsList] = useState<ValidadeSnapshot[]>([]);
  const [filters, setFilters] = useState<ValidadeFilterParams>({
    ...DEFAULT_FILTERS,
    ...initialFilters,
  });

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [selectedLote, setSelectedLote] = useState<ValidadeLoteCalculado | null>(null);
  const [selectedForPrintIds, setSelectedForPrintIds] = useState<Set<string>>(() => new Set());
  const [rebaixaHistory, setRebaixaHistory] = useState<RebaixaRecord[]>([]);
  const [rebaixaQuery, setRebaixaQuery] = useState("");
  const [rebaixaOpen, setRebaixaOpen] = useState(false);
  const [copiedRebaixaId, setCopiedRebaixaId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem("encarte-products-v2");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRebaixaHistory(syncRebaixaHistoryFromFlyer(parsed, "encarte_validade"));
          return;
        }
      }
    } catch {
      /* ignore */
    }
    setRebaixaHistory(loadRebaixaHistory());
  }, []);

  const rebaixaResults = useMemo(
    () => searchRebaixaHistory(rebaixaQuery, rebaixaHistory),
    [rebaixaQuery, rebaixaHistory]
  );
  const [toastNotice, setToastNotice] = useState<{
    show: boolean;
    message: string;
    action: "added" | "removed";
    encarteName?: string;
  } | null>(null);

  // Auto-dismiss do toast após 6 segundos
  useEffect(() => {
    if (!toastNotice?.show) return;
    const timer = setTimeout(() => {
      setToastNotice(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [toastNotice]);

  // Ação de 1 clique: Enviar ou remover lote do encarte
  const handleToggleEncarte = useCallback((loteToToggle: ValidadeLoteCalculado) => {
    const isCurrentlyInEncarte = Boolean(loteToToggle.noEncarte);
    const newNoEncarteState = !isCurrentlyInEncarte;

    // 1. Atualização OTIMISTA e SÍNCRONA do estado do React imediatamente (sem esperar I/O)
    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        lotes: prev.lotes.map((l) => {
          if (
            l.codprod === loteToToggle.codprod ||
            normalizeProductCode(l.codprod) === normalizeProductCode(loteToToggle.codprod)
          ) {
            return { ...l, noEncarte: newNoEncarteState };
          }
          return l;
        }),
      };
    });

    setSelectedLote((prev) => {
      if (!prev) return prev;
      if (
        prev.codprod === loteToToggle.codprod ||
        normalizeProductCode(prev.codprod) === normalizeProductCode(loteToToggle.codprod)
      ) {
        return { ...prev, noEncarte: newNoEncarteState };
      }
      return prev;
    });

    // 2. Persistência e sincronização de storage e segundo plano
    if (isCurrentlyInEncarte) {
      removeLoteFromEncarte(loteToToggle.codprod);
      setToastNotice({
        show: true,
        message: `Produto ${loteToToggle.codprod} removido do encarte.`,
        action: "removed",
      });
    } else {
      const res = addLoteToEncarte(loteToToggle);
      setToastNotice({
        show: true,
        message: `⚡ ${loteToToggle.descricao} adicionado ao encarte com sucesso!`,
        action: "added",
        encarteName: res.encarteName,
      });
    }
  }, []);

  // Carrega snapshot inicial e lista
  const reloadData = useCallback(() => {
    // Sincroniza pinos e fotos de forma síncrona imediatamente
    refreshEncartePinsOnActiveSnapshot();
    const active = getActiveSnapshot();
    const list = loadSnapshotsList();
    setSnapshot(active);
    setSnapshotsList(list);

    // E sincroniza com o IndexedDB de forma assíncrona para buscar o último encarte salvo
    if (typeof window !== "undefined") {
      syncLastEncarteData()
        .then(() => {
          const refreshed = getActiveSnapshot();
          if (refreshed) {
            setSnapshot(refreshed);
          }
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    reloadData();
  }, [reloadData]);

  // Sincronização ao focar a janela ou detectar alteração no localStorage (ex: salvou encarte em outra aba)
  useEffect(() => {
    const handleSync = () => {
      reloadData();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleSync);
      window.addEventListener("storage", handleSync);
      return () => {
        window.removeEventListener("focus", handleSync);
        window.removeEventListener("storage", handleSync);
      };
    }
    return undefined;
  }, [reloadData]);

  // Atualização periódica a cada 4 minutos para checar alterações de encarte
  useEffect(() => {
    const interval = setInterval(() => {
      reloadData();
    }, 240000);
    return () => clearInterval(interval);
  }, [reloadData]);

  // Atualiza filtros informando o container pai quando houver callback
  const handleUpdateFilters = useCallback(
    (newFilters: ValidadeFilterParams) => {
      setFilters(newFilters);
      if (onFiltersChange) {
        onFiltersChange(newFilters);
      }
    },
    [onFiltersChange]
  );

  const handleSelectSnapshot = (snapId: string) => {
    setActiveSnapshotId(snapId);
    reloadData();
  };

  const handleImportSuccess = (newSnap: ValidadeSnapshot) => {
    setActiveSnapshotId(newSnap.id);
    setSnapshot(newSnap);
    setSnapshotsList((prev) => [newSnap, ...prev.filter((s) => s.id !== newSnap.id)]);
    reloadData();
    setFilters({ ...DEFAULT_FILTERS });
  };

  // Carregar dados de demonstração para teste imediato
  const handleLoadDemoData = () => {
    const hoje = new Date();
    const addDays = (d: number) => {
      const dt = new Date(hoje);
      dt.setDate(dt.getDate() + d);
      const dd = String(dt.getDate()).padStart(2, "0");
      const mm = String(dt.getMonth() + 1).padStart(2, "0");
      const yyyy = dt.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    };

    const demoRaw = [
      {
        codprod: "22292",
        descricao: "BATATA PALHA BELLA PALHA 80G",
        embalagem: "UNIDADE 1X80 GR",
        dtval: addDays(20),
        qtdisp_wms: 36,
        preco_venda: 4.9,
        qtvendmes: 5,
        qtvendmes1: 12,
        qtvendmes2: 14,
        qtvendmes3: 10,
        codcomprador: "10",
        nomeComprador: "JOAO SILVA",
      },
      {
        codprod: "10452",
        descricao: "SABONETE YPE SUAVE 85G",
        embalagem: "CX C/ 12 UND",
        dtval: addDays(5),
        qtdisp_wms: 500,
        preco_venda: 2.19,
        qtvendmes: 2,
        qtvendmes1: 30,
        qtvendmes2: 25,
        qtvendmes3: 35,
        codcomprador: "12",
        nomeComprador: "MARIA OLIVEIRA",
      },
      {
        codprod: "10884",
        descricao: "DETERGENTE YPE MACA 500ML",
        embalagem: "FD C/ 24",
        dtval: addDays(15),
        qtdisp_wms: 50,
        preco_venda: 2.79,
        qtvendmes: 80,
        qtvendmes1: 150,
        qtvendmes2: 140,
        qtvendmes3: 160,
        codcomprador: "12",
        nomeComprador: "MARIA OLIVEIRA",
      },
      {
        codprod: "30112",
        descricao: "ARROZ TIO JOAO TIPO 1 5KG",
        embalagem: "FD C/ 6",
        dtval: addDays(45),
        qtdisp_wms: 200,
        preco_venda: 32.9,
        qtvendmes: 0,
        qtvendmes1: 0,
        qtvendmes2: 0,
        qtvendmes3: 0,
        codcomprador: "15",
        nomeComprador: "CARLOS SOUZA",
      },
      {
        codprod: "44510",
        descricao: "BISCOITO RECHEADO OREO 90G",
        embalagem: "CX C/ 36",
        dtval: addDays(-2),
        qtdisp_wms: 120,
        preco_venda: 3.99,
        qtvendmes: 10,
        qtvendmes1: 50,
        qtvendmes2: 40,
        qtvendmes3: 45,
        codcomprador: "10",
        nomeComprador: "JOAO SILVA",
      },
    ];

    createSnapshotFromRaw(demoRaw, "demonstracao-winthor.csv", "Demonstração Sistema");
    reloadData();
  };

  const lotes = snapshot ? snapshot.lotes : [];

  // Cálculos de métricas e filtros
  const lotesFiltrados = useMemo(() => {
    return filtrarLotes(lotes, filters);
  }, [lotes, filters]);

  const alertCounts = useMemo(() => {
    return calcularContadoresAlertas(lotes);
  }, [lotes]);

  const kpiCounts = useMemo(() => {
    return calcularContadoresKpi(lotes);
  }, [lotes]);

  // Lista única de compradores para o dropdown
  const compradoresDisponiveis = useMemo(() => {
    const set = new Set<string>();
    lotes.forEach((l) => {
      if (l.nomeComprador && l.nomeComprador.trim()) {
        set.add(l.nomeComprador.trim());
      }
    });
    return Array.from(set).sort();
  }, [lotes]);

  // Contagens dinâmicas para os 5 botões principais (mantendo os demais filtros ativos)
  const mainFilterCounts = useMemo(() => {
    const baseWithoutQuick = { ...filters, filtroRapido: "todos" as const };
    const allFiltered = filtrarLotes(lotes, baseWithoutQuick);

    const semVendasCount = allFiltered.filter(
      (l) => !l.isSemEstoque && l.estoque > 0 && l.isSemVenda && l.diasParaVencer >= 0 && l.diasParaVencer <= 90
    ).length;

    return {
      todos: allFiltered.length,
      critico: allFiltered.filter(
        (l) => !l.isSemEstoque && l.estoque > 0 && l.diasParaVencer >= 0 && l.diasParaVencer <= 30 && l.escoaTempoPercent < 60
      ).length,
      vence7d: allFiltered.filter(
        (l) => !l.isSemEstoque && l.estoque > 0 && l.diasParaVencer >= 0 && l.diasParaVencer <= 7
      ).length,
      vaiSobrar: allFiltered.filter(
        (l) => !l.isSemEstoque && l.estoque > 0 && l.diasParaVencer >= 0 && l.escoaTempoPercent < 60 && l.sobraPrevistaUnidades > 0
      ).length,
      semVendas3M: semVendasCount,
      parado: semVendasCount,
    };
  }, [lotes, filters]);

  // Handler para cliques nos cards de KPI superiores
  const handleKpiCardClick = (faixa: FaixaVencimento) => {
    handleUpdateFilters({
      ...filters,
      filtroRapido: "todos",
      faixaVencimento: filters.faixaVencimento === faixa ? "todas" : faixa,
    });
  };

  // Handler para cliques nos cards de alerta de topo
  const handleAlertCardClick = (tipo: keyof typeof alertCounts) => {
    if (tipo === "critico") {
      handleUpdateFilters({ ...filters, filtroRapido: "critico" });
    } else if (tipo === "urgente") {
      handleUpdateFilters({ ...filters, filtroRapido: "vence_7d" });
    } else if (tipo === "parado") {
      handleUpdateFilters({ ...filters, filtroRapido: "parado" });
    } else if (tipo === "ritmoCaiu") {
      handleUpdateFilters({
        ...filters,
        filtroRapido: "todos",
        ritmoMes: "abaixo_normal",
        faixaEscoaTempo: "vai_sobrar",
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Header */}
      <PainelValidadeHeader
        activeSnapshot={snapshot}
        snapshotsList={snapshotsList}
        onSelectSnapshot={handleSelectSnapshot}
        onOpenImport={() => setImportModalOpen(true)}
      />

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Consulta de Histórico de Rebaixas (Comercial) */}
        <section
          aria-label="Consulta de Histórico de Rebaixas"
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <History className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>Consultar Histórico de Rebaixas (Comercial)</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {rebaixaHistory.length} {rebaixaHistory.length === 1 ? "registro" : "registros"}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pesquise por código ou descrição para confirmar se o produto entrou no encarte de validade, o período e o valor.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-80">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={rebaixaQuery}
                  onChange={(e) => {
                    setRebaixaQuery(e.target.value);
                    if (e.target.value.trim()) setRebaixaOpen(true);
                  }}
                  placeholder="Buscar código ou produto em rebaixa..."
                  data-testid="input-search-rebaixa"
                  className="w-full h-9 pl-9 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                />
                {rebaixaQuery && (
                  <button
                    type="button"
                    onClick={() => setRebaixaQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    title="Limpar busca"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setRebaixaOpen((v) => !v)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer ux-pressable"
              >
                {rebaixaOpen ? "Ocultar" : "Ver todos"}
              </button>
            </div>
          </div>

          {(rebaixaOpen || rebaixaQuery.trim().length > 0) && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              {rebaixaResults.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  {rebaixaQuery.trim()
                    ? `Nenhum registro de rebaixa encontrado para "${rebaixaQuery.trim()}" — este produto não entrou no encarte de validade.`
                    : "Ainda não há registros de rebaixa salvos. Assim que produtos com preço entrarem no Encarte de Validade, eles aparecerão aqui automaticamente."}
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {rebaixaResults.slice(0, 40).map((rec) => {
                    const periodoLabel =
                      rec.dataInicio === rec.dataFim
                        ? formatIsoDateBR(rec.dataInicio)
                        : `${formatIsoDateBR(rec.dataInicio)} até ${formatIsoDateBR(rec.dataFim)}`;
                    return (
                      <div
                        key={rec.id}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                              {rec.codprod}
                            </span>
                            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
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
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>
                              Período: <strong className="text-slate-700 dark:text-slate-200">{periodoLabel}</strong>
                            </span>
                            <span>
                              Valor: <strong className="text-emerald-700 dark:text-emerald-400">R$ {rec.precoRebaixa}</strong>
                              {rec.unit ? ` / ${rec.unit}` : ""}
                            </span>
                            {rec.validadeLote && (
                              <span>
                                Validade lote: <strong className="text-slate-700 dark:text-slate-200">{rec.validadeLote}</strong>
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const text = formatRebaixaSummaryForCommercial(rec);
                            if (typeof navigator !== "undefined" && navigator.clipboard) {
                              void navigator.clipboard.writeText(text);
                            }
                            setCopiedRebaixaId(rec.id);
                            setTimeout(() => setCopiedRebaixaId(null), 2000);
                          }}
                          className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer ux-pressable"
                          title="Copiar resposta pronta para o comercial"
                        >
                          {copiedRebaixaId === rec.id ? (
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
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Empty State when no snapshot is loaded */}
        {!snapshot || lotes.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 sm:p-14 shadow-lg border border-slate-200 dark:border-slate-800 text-center space-y-6 max-w-2xl mx-auto my-12">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-inner">
              <Inbox className="w-10 h-10" />
            </div>

            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                Nenhuma planilha de validade carregada
              </h2>
              <p className="text-base text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                Importe a planilha exportada da Rotina 8230 do Winthor (.csv delimitado por ponto e vírgula ou .xlsx) para visualizar o giro e validade por lote.
              </p>
              <div className="pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Sincronizado com Rotina 8230
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center pt-4">
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="w-full sm:w-auto min-h-[56px] px-8 text-lg font-bold rounded-2xl bg-blue-600 hover:bg-blue-700 text-white shadow-md active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <UploadCloud className="w-6 h-6" />
                Importar Planilha Winthor
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Faixa única e simplificada de filtros, busca e faixas de validade */}
            <PainelValidadeFilters
              filters={filters}
              onFiltersChange={handleUpdateFilters}
              counts={mainFilterCounts}
              validityCounts={kpiCounts}
              totalLotes={lotes.length}
              totalFiltrados={lotesFiltrados.length}
              compradores={compradoresDisponiveis}
            />

            {/* Resumo Comparativo entre Importações */}
            {snapshot.resumoComparativo && (
              <div className="rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/80 dark:bg-blue-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="flex items-center gap-2 font-bold text-blue-950 dark:text-blue-200">
                  <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
                  <span>
                    Evolução desde{" "}
                    {new Date(snapshot.resumoComparativo.dataAnterior).toLocaleDateString("pt-BR")}:
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-blue-900 dark:text-blue-200 font-semibold">
                  <span>
                    {snapshot.resumoComparativo.unidadesVendidasNoPeriodo} un vendidas no período
                  </span>
                  <span>•</span>
                  <span>
                    {snapshot.resumoComparativo.lotesQueBaixaramEstoque} lotes baixaram estoque
                  </span>
                  {snapshot.resumoComparativo.lotesAcelerados > 0 && (
                    <>
                      <span>•</span>
                      <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                        {snapshot.resumoComparativo.lotesAcelerados} lotes aceleraram
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Products / Lots Grid */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-base sm:text-lg font-bold text-slate-700 dark:text-slate-300">
                  Mostrando {lotesFiltrados.length} {lotesFiltrados.length === 1 ? "lote" : "lotes"}
                  {lotesFiltrados.length < lotes.length && (
                    <span className="text-sm font-normal text-slate-500 ml-1">
                      (de um total de {lotes.length})
                    </span>
                  )}
                </span>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-1.5">
                    {selectedForPrintIds.size < lotesFiltrados.length ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedForPrintIds(new Set(lotesFiltrados.map((l) => l.id)));
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                        title="Selecionar todos os produtos filtrados para impressão"
                      >
                        <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                        <span>Selecionar todos</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedForPrintIds(new Set())}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                        title="Desmarcar todos os produtos selecionados"
                      >
                        <Square className="h-3.5 w-3.5 text-slate-500" />
                        <span>Desmarcar todos</span>
                      </button>
                    )}

                    {selectedForPrintIds.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedForPrintIds(new Set())}
                        className="px-2 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer"
                        title="Limpar seleção para impressão"
                      >
                        Limpar ({selectedForPrintIds.size})
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const selected = lotesFiltrados.filter((l) =>
                          selectedForPrintIds.has(l.id)
                        );
                        const lotesToPrint = selected.length > 0 ? selected : lotesFiltrados;
                        const encarteInfo = getActiveEncarteInfo();
                        printPainelValidadeLotes({
                          lotes: lotesToPrint,
                          snapshotName: snapshot?.nomeArquivo,
                          referenceDate: snapshot?.referenceDate,
                          modoMedia: filters.modoMedia ?? "ponderada_atual",
                          encartePrices: encarteInfo.priceByCode,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                      title={
                        selectedForPrintIds.size > 0
                          ? `Imprimir ${selectedForPrintIds.size} produto(s) selecionado(s)`
                          : `Imprimir todos os ${lotesFiltrados.length} produtos filtrados`
                      }
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>
                        {selectedForPrintIds.size > 0
                          ? `Imprimir Selecionados (${selectedForPrintIds.size})`
                          : `Imprimir Lista (${lotesFiltrados.length})`}
                      </span>
                    </button>
                  </div>

                  <div
                    className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs"
                    role="group"
                    aria-label="Modo de cálculo da média mensal"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateFilters({ ...filters, modoMedia: "ponderada_atual" })
                      }
                      title="Considera os 3 meses anteriores + as vendas proporcionais deste mês"
                      className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                        (filters.modoMedia ?? "ponderada_atual") === "ponderada_atual"
                          ? "bg-blue-600 text-white"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                      }`}
                    >
                      Incluindo este mês
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateFilters({ ...filters, modoMedia: "fechada_3m" })}
                      title="Olha apenas os 3 meses fechados anteriores, ignorando o mês atual"
                      className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                        filters.modoMedia === "fechada_3m"
                          ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                      }`}
                    >
                      Só 3 meses anteriores
                    </button>
                  </div>
                </div>
              </div>

              {lotesFiltrados.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-3xl p-12 text-center border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                    <AlertTriangle className="w-8 h-8" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-800 dark:text-slate-200">
                    Nenhum lote com esses filtros
                  </h3>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    Tente relaxar os filtros ou clique no botão abaixo para restaurar todos os lotes do snapshot.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleUpdateFilters({ ...DEFAULT_FILTERS })}
                    className="min-h-[50px] px-6 text-base font-bold rounded-xl bg-blue-600 text-white hover:bg-blue-700 active:scale-95 transition-all inline-flex items-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Limpar tudo
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {lotesFiltrados.map((lote, idx) => (
                    <div
                      key={lote.id}
                      className="ux-stagger-item ux-card-surface rounded-2xl"
                      style={{ "--ux-stagger": idx } as React.CSSProperties}
                    >
                      <PainelValidadeCard
                        lote={lote}
                        modoMedia={filters.modoMedia ?? "ponderada_atual"}
                        onClick={() => setSelectedLote(lote)}
                        onToggleEncarte={handleToggleEncarte}
                        isSelectedForPrint={selectedForPrintIds.has(lote.id)}
                        onTogglePrintSelect={(l) => {
                          setSelectedForPrintIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(l.id)) {
                              next.delete(l.id);
                            } else {
                              next.add(l.id);
                            }
                            return next;
                          });
                        }}
                        onPrintSingle={(l) => {
                          const encarteInfo = getActiveEncarteInfo();
                          printPainelValidadeLotes({
                            lotes: [l],
                            snapshotName: snapshot?.nomeArquivo,
                            referenceDate: snapshot?.referenceDate,
                            modoMedia: filters.modoMedia ?? "ponderada_atual",
                            encartePrices: encarteInfo.priceByCode,
                          });
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Rodapé discreto */}
      <footer className="mt-10 border-t border-slate-200 dark:border-neutral-800 bg-white/70 dark:bg-neutral-900/50 py-4 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto text-center text-xs text-neutral-500 dark:text-neutral-400">
          Uso Interno • Rotina 8230 (Winthor) • Cescom Distribuidor
        </div>
      </footer>

      {/* Item Detail Modal */}
      <PainelValidadeItemDetailModal
        lote={selectedLote}
        open={Boolean(selectedLote)}
        onClose={() => setSelectedLote(null)}
        onToggleEncarte={handleToggleEncarte}
        onOpenEncarteEditor={() => {
          if (typeof window !== "undefined") {
            const q = selectedLote?.codprod ? `?code=${encodeURIComponent(selectedLote.codprod)}` : "";
            window.location.href = `/${q}`;
          }
        }}
        onPrintLote={(l) => {
          const encarteInfo = getActiveEncarteInfo();
          printPainelValidadeLotes({
            lotes: [l],
            snapshotName: snapshot?.nomeArquivo,
            referenceDate: snapshot?.referenceDate,
            modoMedia: filters.modoMedia ?? "ponderada_atual",
            encartePrices: encarteInfo.priceByCode,
          });
        }}
      />

      {/* Import Spreadsheet Modal */}
      <PainelValidadeImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImportSuccess={handleImportSuccess}
      />

      {/* Notificação Flutuante de 1-Clique */}
      {toastNotice?.show && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[92vw] sm:w-auto bg-neutral-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-neutral-700 flex items-center justify-between gap-3 ux-peak-feedback"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {toastNotice.action === "added" ? (
              <Sparkles className="h-5 w-5 text-yellow-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
            )}
            <span className="text-xs sm:text-sm font-semibold truncate">
              {toastNotice.message}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {toastNotice.action === "added" && (
              <a
                href="/"
                className="px-3 py-1.5 rounded-lg text-xs font-black bg-yellow-400 hover:bg-yellow-500 text-yellow-950 transition-colors shadow-2xs"
                title="Abrir editor de encartes com este produto incluído"
              >
                Ver no Encarte
              </a>
            )}
            <button
              type="button"
              onClick={() => setToastNotice(null)}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white transition-colors cursor-pointer"
              aria-label="Fechar notificação"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
