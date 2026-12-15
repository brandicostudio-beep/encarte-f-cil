import React, { useState, useEffect } from "react";
import {
  Sparkles,
  CalendarClock,
  ArrowRight,
  Check,
  X,
  LayoutGrid,
  Plus,
  Clock,
  FolderOpen,
  Home,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  listRecentSemanalFlyers,
  loadSemanalAutoDraftIdb,
  loadEncarteSemanalProducts,
  loadEncarteSemanalTemplate,
  loadEncarteSemanalFooterText,
  loadEncarteSemanalGridConfig,
  saveEncarteSemanalProducts,
  saveEncarteSemanalTemplate,
  saveEncarteSemanalFooterText,
  saveEncarteSemanalGridConfig,
  saveSemanalAutoDraftIdb,
  type RecentSemanalFlyer,
} from "@/lib/encarte-semanal-storage";
import { listAllProjectsUnified } from "@/lib/project-sync-manager";
import { loadProjectLocal } from "@/lib/project-indexeddb";
import type { ProjectIndexItem } from "@/types/project";

export const WELCOME_DISMISSED_KEY = "encarte_welcome_dismissed_v1";

interface WelcomeHubModalProps {
  open: boolean;
  onClose: () => void;
  onSelectFlow: (flow: "encarte" | "validade") => void;
  onNavigateSemanal?: () => void;
  onNewValidade?: () => void;
  onOpenValidadeProject?: (id: string) => void;
  onOpenProjects?: () => void;
}

type RecentUnifiedItem =
  | {
      kind: "semanal";
      id: string;
      name: string;
      updatedAt: number;
      count: number;
      thumb?: string;
      raw: RecentSemanalFlyer;
    }
  | {
      kind: "validade";
      id: string;
      name: string;
      updatedAt: number;
      count: number;
      thumb?: string;
      raw: ProjectIndexItem;
    };

function parseRecentTimestamp(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  const str = String(val ?? "").trim();
  if (!str) return 0;
  if (/^\d+$/.test(str)) return Number(str) || 0;
  const ms = new Date(str).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export const WelcomeHubModal: React.FC<WelcomeHubModalProps> = ({
  open,
  onClose,
  onSelectFlow,
  onNavigateSemanal,
  onNewValidade,
  onOpenValidadeProject,
  onOpenProjects,
}) => {
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [activeTab, setActiveTab] = useState<"home" | "new">("home");
  const [recents, setRecents] = useState<RecentUnifiedItem[]>([]);
  const [loadingRecents, setLoadingRecents] = useState(false);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const isDismissed = localStorage.getItem(WELCOME_DISMISSED_KEY) === "true";
    setDontShowAgain(isDismissed);

    let active = true;
    setLoadingRecents(true);
    Promise.all([
      listRecentSemanalFlyers().catch(() => [] as RecentSemanalFlyer[]),
      loadSemanalAutoDraftIdb().catch(() => null),
      listAllProjectsUnified().catch(() => [] as ProjectIndexItem[]),
    ])
      .then(async ([semanalList, autoDraft, validadeList]) => {
        if (!active) return;
        const semanalEntries = [...semanalList];
        // Garante que o rascunho ativo (salvo automaticamente no Semanal) também apareça em Recentes
        const draftProducts =
          autoDraft?.products && autoDraft.products.length > 0
            ? autoDraft.products
            : loadEncarteSemanalProducts();
        const hasActiveDraft = draftProducts.length > 0 || Boolean(autoDraft?.templateImage);
        const alreadyHasDraft = semanalEntries.some(
          (s) => s.id === "semanal-active-draft" || (s.productCount === draftProducts.length && draftProducts.length > 0)
        );
        if (hasActiveDraft && !alreadyHasDraft) {
          semanalEntries.unshift({
            id: "semanal-active-draft",
            name: "Encarte Semanal (Rascunho Atual)",
            savedAt: String(autoDraft?.savedAt || new Date().toISOString()),
            productCount: draftProducts.length,
            products: draftProducts,
            templateImage: autoDraft?.templateImage || loadEncarteSemanalTemplate(),
            footerText: autoDraft?.footerText || loadEncarteSemanalFooterText(),
            gridConfig: autoDraft?.gridConfig || loadEncarteSemanalGridConfig(),
          });
        }

        // Deduplica múltiplos "Novo Encarte" automáticos do mesmo dia (mantém o mais recente de cada dia)
        const rawValidade = (Array.isArray(validadeList) ? validadeList : validadeList?.items || [])
          .filter((v) => !v.isTrashed)
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

        const seenGenericDay = new Set<string>();
        const dedupedValidade = rawValidade.filter((v) => {
          const cleanName = (v.name || "").trim().toLowerCase();
          if (cleanName && cleanName !== "novo encarte") return true;
          const dayKey = new Date(v.updatedAt).toISOString().slice(0, 10);
          if (seenGenericDay.has(dayKey)) return false;
          seenGenericDay.add(dayKey);
          return true;
        });

        // Carrega miniatura real (template 9:16 ou 1ª foto de produto) para os cards de Validade
        const validadeWithThumbs = await Promise.all(
          dedupedValidade.slice(0, 6).map(async (v) => {
            let thumb: string | undefined;
            try {
              const full = await loadProjectLocal(v.id);
              thumb =
                full.project?.campaign?.template916Image ||
                full.project?.products?.find((p) => Boolean(p.image))?.image ||
                undefined;
            } catch {
              /* ignore */
            }
            const ts = new Date(v.updatedAt).getTime() || 0;
            const dateLabel = ts
              ? new Date(ts).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
              : "";
            const isGeneric = !v.name || v.name.trim().toLowerCase() === "novo encarte";
            return {
              kind: "validade" as const,
              id: `val-${v.id}`,
              name: isGeneric && dateLabel ? `Validade · ${dateLabel}` : v.name || "Encarte de Validade",
              updatedAt: ts,
              count: v.itemCount || 0,
              thumb,
              raw: v,
            };
          })
        );

        const merged: RecentUnifiedItem[] = [
          ...semanalEntries.map((s) => ({
            kind: "semanal" as const,
            id: `sem-${s.id}`,
            name: s.name || "Encarte Semanal",
            updatedAt: parseRecentTimestamp(s.savedAt),
            count: s.productCount || s.products?.length || 0,
            thumb: s.templateImage,
            raw: s,
          })),
          ...validadeWithThumbs,
        ]
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(0, 8);
        if (active) setRecents(merged);
      })
      .finally(() => {
        if (active) setLoadingRecents(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const persistDismiss = () => {
    if (typeof window === "undefined") return;
    if (dontShowAgain) {
      localStorage.setItem(WELCOME_DISMISSED_KEY, "true");
    } else {
      localStorage.removeItem(WELCOME_DISMISSED_KEY);
    }
  };

  const handleChooseFlow = (flow: "encarte" | "validade") => {
    persistDismiss();
    if (flow === "encarte" && onNewValidade) {
      onNewValidade();
    } else {
      onSelectFlow(flow);
    }
    onClose();
  };

  const handleOpenSemanal = async (recent?: RecentSemanalFlyer) => {
    persistDismiss();
    if (recent) {
      saveEncarteSemanalProducts(recent.products || []);
      if (recent.templateImage) saveEncarteSemanalTemplate(recent.templateImage);
      if (recent.footerText) saveEncarteSemanalFooterText(recent.footerText);
      if (recent.gridConfig) saveEncarteSemanalGridConfig(recent.gridConfig);
      await saveSemanalAutoDraftIdb({
        products: recent.products || [],
        storedCatalog: [],
        footerText: recent.footerText || "",
        templateImage: recent.templateImage || "",
        gridConfig: recent.gridConfig,
      });
    }
    onClose();
    if (onNavigateSemanal) {
      onNavigateSemanal();
    } else if (typeof window !== "undefined") {
      window.location.href = "/encarte-semanal";
    }
  };

  const handleToggleDontShow = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    setDontShowAgain(checked);
    if (typeof window !== "undefined") {
      if (checked) {
        localStorage.setItem(WELCOME_DISMISSED_KEY, "true");
      } else {
        localStorage.removeItem(WELCOME_DISMISSED_KEY);
      }
    }
  };

  const formatSavedDate = (ts: number) => {
    if (!ts) return "Recente";
    try {
      return new Date(ts).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "Recente";
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-hub-title"
      className="fixed inset-x-0 bottom-0 top-[57px] z-30 flex bg-[#0f0f12]/95 backdrop-blur-md animate-in fade-in duration-150"
    >
      {/* Sidebar esquerda estilo PhotoCraft / Photoshop Home */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col justify-between bg-[#18181b] border-r border-neutral-800 p-5 text-white">
        <div className="space-y-6">
          {/* Logo & Identidade */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 px-2.5 items-center justify-center rounded-xl bg-gradient-to-r from-[#3D0A14] via-[#5B0E1E] to-[#780D21] border border-red-500/30 shadow-md shrink-0">
              <img
                src="/logo-cescom-trimmed.png"
                alt="Cescom Distribuidor"
                className="h-5 w-auto object-contain"
              />
            </div>
            <div className="min-w-0">
              <h2
                id="welcome-hub-title"
                className="text-sm font-extrabold tracking-tight text-white truncate"
              >
                Controle de Validade
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                Marketing e Acompanhamento
              </p>
            </div>
          </div>

          {/* Botão principal Criar Novo */}
          <Button
            type="button"
            onClick={() => setActiveTab("new")}
            className="w-full h-10 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-full shadow-lg shadow-blue-600/20 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Novo</span>
          </Button>

          {/* Navegação da Tela Inicial */}
          <nav className="space-y-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("home")}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === "home"
                  ? "bg-neutral-800 text-white"
                  : "text-neutral-400 hover:text-white hover:bg-neutral-800/50"
              }`}
            >
              <Home className="w-4 h-4 text-neutral-300" />
              <span>Início &amp; Recentes</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("new")}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === "new"
                  ? "bg-neutral-800 text-white"
                  : "text-neutral-400 hover:text-white hover:bg-neutral-800/50"
              }`}
            >
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Novo (Validade / Semanal)</span>
            </button>

            <button
              type="button"
              onClick={() => handleChooseFlow("validade")}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-semibold text-neutral-400 hover:text-white hover:bg-neutral-800/50 transition-colors cursor-pointer"
            >
              <CalendarClock className="w-4 h-4 text-blue-400" />
              <span>Acompanhamento (8230)</span>
            </button>

            {onOpenProjects && (
              <button
                type="button"
                onClick={() => {
                  persistDismiss();
                  onOpenProjects();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-semibold text-neutral-400 hover:text-white hover:bg-neutral-800/50 transition-colors cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-emerald-400" />
                <span>Gerenciador de Arquivos</span>
              </button>
            )}
          </nav>
        </div>

        {/* Rodapé da Sidebar */}
        <div className="space-y-3 pt-4 border-t border-neutral-800 text-[11px] text-neutral-400">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-red-500/10 text-red-400 border border-red-500/20">
            <Sparkles className="w-3 h-3" />
            Central Comercial &amp; Estoque
          </div>
          <label className="flex items-start gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={handleToggleDontShow}
              className="rounded border-neutral-700 bg-neutral-800 text-red-600 focus:ring-0 cursor-pointer h-3.5 w-3.5 mt-0.5"
            />
            <span>Não exibir esta tela automaticamente ao entrar</span>
          </label>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-white underline underline-offset-4 text-[11px] font-medium cursor-pointer block"
          >
            Continuar para o editor atual
          </button>
        </div>
      </aside>

      {/* Área Principal: Criar Novo + Projetos Recentes */}
      <div className="flex-1 min-w-0 overflow-y-auto p-5 sm:p-8 space-y-8 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar boas-vindas"
          className="absolute top-4 right-5 p-2 rounded-full text-neutral-400 hover:text-white bg-neutral-800/70 hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Cabeçalho mobile */}
        <div className="flex md:hidden items-center justify-between pr-10">
          <div className="flex items-center gap-2.5">
            <img src="/logo-cescom-trimmed.png" alt="Cescom Distribuidor" className="h-6 w-auto object-contain" />
            <span className="text-sm font-bold text-white">Bem-vindo</span>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setActiveTab(activeTab === "new" ? "home" : "new")}
            className="bg-blue-600 hover:bg-blue-500 text-white text-xs h-8 rounded-full"
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            Criar Novo
          </Button>
        </div>

        {/* Seção: Criar Novo (Validade, Semanal e Acompanhamento) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                {activeTab === "new" ? "Escolha o tipo de novo encarte" : "Criar Novo"}
              </h3>
              <p className="text-xs text-neutral-400">
                Inicie um novo encarte de Validade, Ofertas da Semana ou abra o painel de Acompanhamento.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Opção 1: Encarte de Validade (9:16) */}
            <div
              onClick={() => handleChooseFlow("encarte")}
              className="group cursor-pointer rounded-2xl border border-[#5B0E1E]/60 hover:border-[#C91E2A] bg-gradient-to-b from-[#25060C] to-neutral-900/90 p-5 transition-all hover:shadow-xl hover:shadow-red-500/15 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#5B0E1E] to-[#C91E2A] text-white flex items-center justify-center shadow-md">
                    <LayoutGrid className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/30">
                    Criação &amp; Marketing
                  </span>
                </div>
                <div>
                  <h4 className="text-base font-bold text-white group-hover:text-red-400 transition-colors">
                    Gerador de Encartes
                  </h4>
                  <p className="text-xs text-neutral-400 mt-1">
                    Encarte de Validade — Design em alta resolução no formato Story 9:16 com preço, validade e estoque.
                  </p>
                </div>
              </div>
              <div className="pt-4">
                <Button
                  type="button"
                  className="w-full h-9 bg-gradient-to-r from-[#6B1124] to-[#C91E2A] hover:from-[#570E1D] hover:to-[#B31A25] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Entrar no Gerador de Encartes</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>

            {/* Opção 2: Encarte Semanal (4x5) */}
            <div
              onClick={() => void handleOpenSemanal()}
              className="group cursor-pointer rounded-2xl border border-amber-500/30 hover:border-amber-400 bg-gradient-to-b from-[#241b0b] to-neutral-900/90 p-5 transition-all hover:shadow-xl hover:shadow-amber-500/10 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center justify-center shadow-md">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    Ofertas 4×5
                  </span>
                </div>
                <div>
                  <h4 className="text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                    Encarte Semanal
                  </h4>
                  <p className="text-xs text-neutral-400 mt-1">
                    Ofertas da Semana (1080×1920) com até 20 produtos por tela, recortes PhotoCraft e exportação PSD/PNG.
                  </p>
                </div>
              </div>
              <div className="pt-4">
                <Button
                  type="button"
                  className="w-full h-9 bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Acessar Encarte Semanal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>

            {/* Opção 3: Painel de Validade & Giro (Acompanhamento) */}
            <div
              onClick={() => handleChooseFlow("validade")}
              className="group cursor-pointer rounded-2xl border border-neutral-800 hover:border-blue-500/60 bg-neutral-900/90 p-5 transition-all hover:shadow-xl hover:shadow-blue-500/10 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-xl bg-blue-600/15 border border-blue-500/30 text-blue-400 flex items-center justify-center">
                    <CalendarClock className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                    Rotina 8230 • Winthor
                  </span>
                </div>
                <div>
                  <h4 className="text-base font-bold text-white group-hover:text-blue-400 transition-colors">
                    Painel de Validade &amp; Giro
                  </h4>
                  <p className="text-xs text-neutral-400 mt-1 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Sincronizado diretamente com a Rotina 8230</span>
                  </p>
                </div>
              </div>
              <div className="pt-4">
                <Button
                  type="button"
                  className="w-full h-9 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Acessar Painel de Validade</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* Seção: Projetos Recentes (estilo PhotoCraft / Photoshop) */}
        {activeTab === "home" && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-neutral-400" />
                <h3 className="text-sm sm:text-base font-bold text-white">
                  Projetos Recentes
                </h3>
              </div>
              {onOpenProjects && (
                <button
                  type="button"
                  onClick={() => {
                    persistDismiss();
                    onOpenProjects();
                  }}
                  className="text-xs text-blue-400 hover:text-blue-300 font-semibold cursor-pointer"
                >
                  Ver todos os arquivos →
                </button>
              )}
            </div>

            {loadingRecents ? (
              <div className="text-xs text-neutral-500 py-8 text-center border border-dashed border-neutral-800 rounded-2xl">
                Carregando projetos recentes...
              </div>
            ) : recents.length === 0 ? (
              <div className="text-xs text-neutral-500 py-8 text-center border border-dashed border-neutral-800 rounded-2xl">
                Nenhum projeto recente salvo ainda. Escolha um modelo acima para começar!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {recents.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    style={{ "--ux-stagger": idx } as React.CSSProperties}
                    onClick={() => {
                      if (item.kind === "semanal") {
                        void handleOpenSemanal(item.raw);
                      } else if (onOpenValidadeProject) {
                        persistDismiss();
                        onOpenValidadeProject(item.raw.id);
                        onClose();
                      }
                    }}
                    className="ux-stagger-item ux-card-surface ux-pressable group text-left rounded-xl border border-neutral-800 hover:border-neutral-600 bg-neutral-900/90 hover:bg-neutral-800/80 overflow-hidden cursor-pointer flex flex-col"
                  >
                    <div className="h-28 w-full bg-neutral-950 relative overflow-hidden flex items-center justify-center border-b border-neutral-800">
                      {item.thumb ? (
                        <img
                          src={item.thumb}
                          alt={item.name}
                          className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-200"
                        />
                      ) : (
                        <LayoutGrid className="w-7 h-7 text-neutral-600 group-hover:text-neutral-400" />
                      )}
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded text-[9.5px] font-black uppercase ${
                          item.kind === "semanal"
                            ? "bg-amber-500 text-neutral-950"
                            : "bg-red-600 text-white"
                        }`}
                      >
                        {item.kind === "semanal" ? "Semanal" : "Validade"}
                      </span>
                    </div>
                    <div className="p-3 space-y-1">
                      <p className="text-xs font-bold text-white truncate group-hover:text-amber-300 transition-colors">
                        {item.name}
                      </p>
                      <div className="flex items-center justify-between text-[10px] text-neutral-400">
                        <span>{item.count} itens</span>
                        <span>{formatSavedDate(item.updatedAt)}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
