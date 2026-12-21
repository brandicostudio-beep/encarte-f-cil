import React, { useEffect, useState } from "react";
import type { EncarteSemanalGridConfig, EncarteSemanalProduct } from "@/types/encarte-semanal";
import { pickColorWithEyeDropper } from "@/lib/photocraft-styles";
import type { KvPalettePreset } from "@/lib/encarte-semanal-styles";
import {
  Move,
  BoxSelect,
  Paintbrush,
  Eraser,
  Scissors,
  ZoomIn,
  Hand,
  Layers,
  AlignCenterHorizontal,
  AlignCenterVertical,
  RotateCcw,
  Sparkles,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  X,
  Check,
  Image as ImageIcon,
  Wand2,
  Settings,
  Download,
  FileArchive,
  Save,
  FolderOpen,
  Redo2,
  Undo2,
  Edit2,
  AlertTriangle,
  HardDrive,
  FileCode2,
  ArrowUpToLine,
  ArrowDownToLine,
  ChevronUp,
  ChevronDown,
  Pipette,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  RecortePhotoCraftEditor,
  type PhotoCraftBgMode,
  type PhotoCraftTool,
} from "@/components/recorte/RecortePhotoCraftEditor";

export type SemanalStudioTool = "move" | "select" | "mask" | "eraser" | "hand" | "zoom";
export type SemanalViewFormat = "editor" | "arte-final";

export interface SemanalRecentItem {
  id: string;
  name: string;
  productCount: number;
  savedAt: string | number;
}

interface TopBarProps {
  activeTool: SemanalStudioTool;
  autoSelectMode: "camada" | "grupo";
  onChangeAutoSelectMode: (m: "camada" | "grupo") => void;
  showTransformControls: boolean;
  onToggleTransformControls: (v: boolean) => void;
  viewFormat: SemanalViewFormat;
  onChangeViewFormat: (v: SemanalViewFormat) => void;
  showLayersPanel: boolean;
  onToggleLayersPanel: () => void;
  selectedProduct: EncarteSemanalProduct | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onNewFile?: () => void;
  onOpenFile: () => void;
  onSaveFile: () => void;
  onSaveAsFile?: () => void;
  onExportPng: () => void;
  onExportPsd?: () => void;
  onExportZip?: () => void;
  isExporting?: boolean;
  isSavingFile?: boolean;
  hasAnyProduct?: boolean;
  currentFileName?: string | null;
  autoSaveLabel?: string | null;
  recentFlyers?: SemanalRecentItem[];
  onOpenRecentFlyer?: (id: string) => void;
  onDeleteRecentFlyer?: (id: string) => void;
  activeTab?: "preview" | "tabela" | "pendencias";
  onChangeActiveTab?: (tab: "preview" | "tabela" | "pendencias") => void;
  totalPages?: number;
  currentPage?: number;
  totalProducts?: number;
  pendingCount?: number;
  onOpenRecorteStudio?: () => void;
  onOpenBannerStudio?: () => void;
  onOpenGlobalSettings?: () => void;
  onCenterPhotoH: () => void;
  onCenterPhotoV: () => void;
  onResetPhotoTransform: () => void;
  onOpenRetouchSelected: () => void;
  onSelectSubjectSelected?: () => void;
  onRunBgRemovalSelected: () => void;
  onTogglePrincipalSelected: () => void;
  onSelectAllTool: (t: SemanalStudioTool) => void;
  onChangeZoomPreset: (z: number | "fit") => void;
  onOpenEncarteConfig: () => void;
}

export const SemanalPhotoCraftTopBar: React.FC<TopBarProps> = ({
  activeTool,
  autoSelectMode,
  onChangeAutoSelectMode,
  showTransformControls,
  onToggleTransformControls,
  viewFormat,
  onChangeViewFormat,
  showLayersPanel,
  onToggleLayersPanel,
  selectedProduct,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNewFile,
  onOpenFile,
  onSaveFile,
  onSaveAsFile,
  onExportPng,
  onExportPsd,
  onExportZip,
  isExporting = false,
  isSavingFile = false,
  hasAnyProduct = true,
  currentFileName,
  autoSaveLabel,
  recentFlyers = [],
  onOpenRecentFlyer,
  onDeleteRecentFlyer,
  activeTab = "preview",
  onChangeActiveTab,
  totalPages = 1,
  currentPage = 1,
  totalProducts = 0,
  pendingCount = 0,
  onOpenRecorteStudio,
  onOpenBannerStudio,
  onOpenGlobalSettings,
  onCenterPhotoH,
  onCenterPhotoV,
  onResetPhotoTransform,
  onOpenRetouchSelected,
  onSelectSubjectSelected,
  onRunBgRemovalSelected,
  onTogglePrincipalSelected,
  onSelectAllTool,
  onChangeZoomPreset,
  onOpenEncarteConfig,
}) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [showRecentsSub, setShowRecentsSub] = useState<boolean>(false);

  return (
    <div className="rounded-lg border border-neutral-800 bg-[#18181b] overflow-visible shadow-sm" data-testid="semanal-photocraft-topbar">
      {/* Linha 1: Menus PhotoCraft + Arquivo Atual + Abas + Exportação (PNG / PSD) */}
      <div className="px-2.5 py-1 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1 flex-wrap">
          <div className="h-5 w-5 rounded bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center text-neutral-950 font-black text-[10px] mr-1 shrink-0" title="Encarte Semanal 1080×1920">
            ES
          </div>

          {(["Arquivo", "Editar", "Camada", "Selecionar", "Exibir", "Janela"] as const).map((menu) => (
            <div key={menu} className="relative">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu((m) => (m === menu ? null : menu));
                  setShowRecentsSub(false);
                }}
                className={`px-2 py-0.5 rounded hover:bg-neutral-800 text-neutral-200 font-medium cursor-pointer ${
                  openMenu === menu ? "bg-neutral-800 text-white" : ""
                }`}
              >
                {menu}
              </button>
              <div
                onMouseLeave={() => {
                  setOpenMenu(null);
                  setShowRecentsSub(false);
                }}
                className={
                  openMenu === menu
                    ? "absolute left-0 top-full mt-0.5 w-64 bg-[#232326] border border-neutral-700 rounded-md shadow-2xl z-50 py-1 text-xs"
                    : "hidden"
                }
              >
                {menu === "Arquivo" && (
                  <>
                    {onNewFile && (
                      <button type="button" onClick={() => { setOpenMenu(null); onNewFile(); }} data-testid="btn-top-new" className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Novo Encarte</button>
                    )}
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenFile(); }} data-testid="btn-open-from-pc" className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 flex items-center gap-2">
                      <FolderOpen className="h-3.5 w-3.5 text-blue-400" /> Abrir Projeto (.json)...
                    </button>
                    {onOpenRecentFlyer && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowRecentsSub((v) => !v)}
                          data-testid="btn-open-recent"
                          className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 flex items-center justify-between"
                        >
                          <span>Recentes ({recentFlyers.length})</span>
                          <span className="text-[10px] text-neutral-400">{showRecentsSub ? "▲" : "▼"}</span>
                        </button>
                        {showRecentsSub && (
                          <div className="bg-[#18181b] border-y border-neutral-700 max-h-48 overflow-y-auto divide-y divide-neutral-800">
                            {recentFlyers.length === 0 ? (
                              <div className="px-3 py-2 text-[11px] text-neutral-400">Nenhum encarte recente salvo.</div>
                            ) : (
                              recentFlyers.map((recent) => (
                                <div key={recent.id} className="flex items-center justify-between px-3 py-1.5 hover:bg-neutral-800/70">
                                  <button
                                    type="button"
                                    onClick={() => { setOpenMenu(null); onOpenRecentFlyer(recent.id); }}
                                    className="flex-1 text-left min-w-0 cursor-pointer"
                                  >
                                    <div className="text-[11px] font-bold text-white truncate">{recent.name}</div>
                                    <div className="text-[10px] text-neutral-400">{recent.productCount} prod.</div>
                                  </button>
                                  {onDeleteRecentFlyer && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteRecentFlyer(recent.id)}
                                      className="text-neutral-500 hover:text-red-400 px-1 cursor-pointer"
                                      title="Remover dos recentes"
                                    >
                                      ×
                                    </button>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <button type="button" disabled={isSavingFile || !hasAnyProduct} onClick={() => { setOpenMenu(null); onSaveFile(); }} data-testid="btn-save-to-pc" className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40 flex items-center gap-2">
                      <Save className="h-3.5 w-3.5 text-emerald-400" /> Salvar Projeto
                    </button>
                    <button type="button" disabled={isSavingFile || !hasAnyProduct} onClick={() => { setOpenMenu(null); (onSaveAsFile || onSaveFile)(); }} data-testid="btn-save-as-pc" className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">
                      Salvar como...
                    </button>
                    <div className="my-1 border-t border-neutral-700" />
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenEncarteConfig(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 text-amber-300">Planilha & Configurações...</button>
                    <div className="my-1 border-t border-neutral-700" />
                    <button type="button" disabled={isExporting || !hasAnyProduct} onClick={() => { setOpenMenu(null); onExportPng(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Exportar PNG (1080×1920)</button>
                    {onExportPsd && (
                      <button type="button" disabled={isExporting || !hasAnyProduct} onClick={() => { setOpenMenu(null); onExportPsd(); }} data-testid="menu-export-psd" className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40 text-sky-300 font-semibold">
                        Exportar PSD (Camadas Editáveis)
                      </button>
                    )}
                    {onExportZip && totalPages > 1 && (
                      <button type="button" disabled={isExporting} onClick={() => { setOpenMenu(null); onExportZip(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Exportar ZIP ({totalPages} págs.)</button>
                    )}
                  </>
                )}
                {menu === "Editar" && (
                  <>
                    <button type="button" disabled={!canUndo} onClick={() => { setOpenMenu(null); onUndo(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Desfazer (Ctrl+Z)</button>
                    <button type="button" disabled={!canRedo} onClick={() => { setOpenMenu(null); onRedo(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Refazer (Ctrl+Y)</button>
                    <button type="button" disabled={!selectedProduct} onClick={() => { setOpenMenu(null); onResetPhotoTransform(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Resetar Posição da Foto</button>
                    {(onOpenRecorteStudio || onOpenBannerStudio || onOpenGlobalSettings) && (
                      <div className="my-1 border-t border-neutral-700" />
                    )}
                    {onOpenRecorteStudio && (
                      <button type="button" onClick={() => { setOpenMenu(null); onOpenRecorteStudio(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 text-purple-300">Abrir Estúdio Recorte IA</button>
                    )}
                    {onOpenBannerStudio && (
                      <button type="button" onClick={() => { setOpenMenu(null); onOpenBannerStudio(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 text-amber-300">Gerar Banner (Pág. {currentPage})</button>
                    )}
                    {onOpenGlobalSettings && (
                      <button type="button" onClick={() => { setOpenMenu(null); onOpenGlobalSettings(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Configurações Globais (Grade/Página)...</button>
                    )}
                  </>
                )}
                {menu === "Camada" && (
                  <>
                    <button type="button" disabled={!selectedProduct} onClick={() => { setOpenMenu(null); onTogglePrincipalSelected(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Alternar Item Principal</button>
                    <button type="button" disabled={!selectedProduct?.image} onClick={() => { setOpenMenu(null); onRunBgRemovalSelected(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Remover Fundo da Camada (IA)</button>
                    <button type="button" disabled={!selectedProduct?.image} onClick={() => { setOpenMenu(null); onOpenRetouchSelected(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Editar Máscara / Borracha...</button>
                  </>
                )}
                {menu === "Selecionar" && (
                  <>
                    <button type="button" onClick={() => { setOpenMenu(null); onSelectAllTool("move"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Ferramenta Mover Objeto (V)</button>
                    <button type="button" onClick={() => { setOpenMenu(null); onSelectAllTool("select"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Seleção de Objeto (W)</button>
                    <button type="button" disabled={!selectedProduct?.image} onClick={() => { setOpenMenu(null); (onSelectSubjectSelected || onOpenRetouchSelected)(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Selecionar Assunto (IA)</button>
                    <button type="button" onClick={() => { setOpenMenu(null); onSelectAllTool("mask"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Selecionar Máscara p/ Recorte (B)</button>
                    <button type="button" onClick={() => { setOpenMenu(null); onSelectAllTool("eraser"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Borracha (E)</button>
                  </>
                )}
                {menu === "Exibir" && (
                  <>
                    <button type="button" onClick={() => { setOpenMenu(null); onChangeViewFormat("editor"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Editor (Com Guias de Box)</button>
                    <button type="button" onClick={() => { setOpenMenu(null); onChangeViewFormat("arte-final"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Prévia Arte Final (Limpa)</button>
                    <button type="button" onClick={() => { setOpenMenu(null); onChangeZoomPreset("fit"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Ajustar à Tela</button>
                    <button type="button" onClick={() => { setOpenMenu(null); onChangeZoomPreset(1); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Zoom 100%</button>
                  </>
                )}
                {menu === "Janela" && (
                  <>
                    <button type="button" onClick={() => { setOpenMenu(null); onToggleLayersPanel(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">
                      {showLayersPanel ? "Ocultar Painel de Camadas" : "Mostrar Painel de Camadas"}
                    </button>
                    <button type="button" onClick={() => { setOpenMenu(null); onOpenEncarteConfig(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Planilha & Configurações...</button>
                    {onOpenGlobalSettings && (
                      <button type="button" onClick={() => { setOpenMenu(null); onOpenGlobalSettings(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Configurações Globais...</button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}

          <div className="hidden xl:flex items-center gap-1.5 ml-2 pl-2 border-l border-neutral-800 text-[10px] text-neutral-400 font-mono">
            <HardDrive className="h-3 w-3 text-emerald-400 shrink-0" />
            <span className="truncate max-w-[180px] text-neutral-300">{currentFileName || "sem_titulo.json"}</span>
            {autoSaveLabel && <span className="font-sans text-neutral-500">· {autoSaveLabel}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onChangeActiveTab && (
            <div className="flex items-center gap-0.5 bg-neutral-900 border border-neutral-800 p-0.5 rounded-md">
              <button
                type="button"
                onClick={() => onChangeActiveTab("preview")}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                  activeTab === "preview" ? "bg-neutral-800 text-amber-300" : "text-neutral-400 hover:text-white"
                }`}
              >
                <ImageIcon className="h-3 w-3" />
                Visualizar Encarte ({totalPages})
              </button>
              <button
                type="button"
                onClick={() => onChangeActiveTab("tabela")}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                  activeTab === "tabela" ? "bg-neutral-800 text-amber-300" : "text-neutral-400 hover:text-white"
                }`}
              >
                <Edit2 className="h-3 w-3" />
                Lista de Produtos ({totalProducts})
              </button>
              <button
                type="button"
                onClick={() => onChangeActiveTab("pendencias")}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                  activeTab === "pendencias" ? "bg-amber-500/20 text-amber-300" : "text-neutral-400 hover:text-white"
                }`}
              >
                <AlertTriangle className="h-3 w-3 text-amber-400" />
                Pendências / Sem Foto ({pendingCount})
              </button>
            </div>
          )}

          {activeTab === "preview" && (
            <select
              value={viewFormat}
              onChange={(e) => onChangeViewFormat(e.target.value as SemanalViewFormat)}
              className="h-6 rounded bg-neutral-900 border border-neutral-700 px-2 text-[11px] text-amber-300 font-semibold"
              data-testid="select-semanal-view-format"
              title="Formato de Visualização"
            >
              <option value="editor">Essenciais (Editor)</option>
              <option value="arte-final">Arte Final (Sem Guias)</option>
            </select>
          )}

          <button
            type="button"
            disabled={isExporting || !hasAnyProduct}
            onClick={onExportPng}
            data-testid="btn-export-png"
            className="h-6 px-2.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            PNG
          </button>

          {onExportPsd && (
            <button
              type="button"
              disabled={isExporting || !hasAnyProduct}
              onClick={onExportPsd}
              data-testid="btn-export-psd"
              title="Exportar PSD com camadas editáveis (Fundo KV, cada Box e Rodapé)"
              className="h-6 px-2.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <FileCode2 className="h-3 w-3" />
              PSD
            </button>
          )}

          {onExportZip && totalPages > 1 && (
            <button
              type="button"
              disabled={isExporting}
              onClick={onExportZip}
              className="h-6 px-2 rounded bg-neutral-900 border border-neutral-700 hover:bg-neutral-800 text-neutral-200 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
              title="Exportar todas as páginas em ZIP"
            >
              <FileArchive className="h-3 w-3" />
              ZIP ({totalPages})
            </button>
          )}
        </div>
      </div>

      {/* Linha 2: Sub-barra de Opções PhotoCraft (apenas na aba Editor/Visualizar) */}
      {activeTab === "preview" && (
      <div className="px-3 py-1.5 bg-[#202024] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-0.5 border-r border-neutral-700 pr-2">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Desfazer (Ctrl+Z)"
              className="p-1 rounded hover:bg-neutral-700 text-neutral-300 disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Refazer (Ctrl+Y)"
              className="p-1 rounded hover:bg-neutral-700 text-neutral-300 disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-neutral-400">Seleção automática:</span>
            <select
              value={autoSelectMode}
              onChange={(e) => onChangeAutoSelectMode(e.target.value as "camada" | "grupo")}
              className="h-6 rounded bg-neutral-900 border border-neutral-700 px-1.5 text-[11px] text-neutral-200"
            >
              <option value="camada">Camada</option>
              <option value="grupo">Box / Grupo</option>
            </select>
          </div>

          <label className="flex items-center gap-1.5 cursor-pointer text-neutral-300">
            <input
              type="checkbox"
              checked={showTransformControls}
              onChange={(e) => onToggleTransformControls(e.target.checked)}
              className="accent-blue-500"
            />
            Mostrar controles de transformação
          </label>

          <div className="flex items-center gap-1 border-l border-neutral-700 pl-2">
            <button
              type="button"
              disabled={!selectedProduct}
              onClick={onCenterPhotoH}
              title="Centralizar foto horizontalmente"
              className="p-1 rounded hover:bg-neutral-700 text-neutral-300 disabled:opacity-35 cursor-pointer"
            >
              <AlignCenterHorizontal className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!selectedProduct}
              onClick={onCenterPhotoV}
              title="Centralizar foto verticalmente"
              className="p-1 rounded hover:bg-neutral-700 text-neutral-300 disabled:opacity-35 cursor-pointer"
            >
              <AlignCenterVertical className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!selectedProduct}
              onClick={onResetPhotoTransform}
              title="Resetar posição e escala da foto"
              className="p-1 rounded hover:bg-neutral-700 text-neutral-300 disabled:opacity-35 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          {activeTool === "select" && (
            <div className="flex items-center gap-2 border-l border-neutral-700 pl-2">
              <span className="text-neutral-300 hidden md:inline">Localizador de objetos</span>
              <button
                type="button"
                disabled={!selectedProduct?.image}
                onClick={onSelectSubjectSelected || onOpenRetouchSelected}
                data-testid="btn-semanal-select-subject"
                className="px-2.5 py-0.5 rounded-full border border-neutral-500 bg-neutral-900 hover:bg-blue-600/25 hover:border-blue-400 text-neutral-100 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Wand2 className="h-3 w-3 text-purple-300" />
                Selecionar assunto
              </button>
            </div>
          )}

          {(activeTool === "mask" || activeTool === "eraser" || activeTool === "select") && (
            <button
              type="button"
              disabled={!selectedProduct?.image}
              onClick={onOpenRetouchSelected}
              className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <Paintbrush className="h-3 w-3" />
              {selectedProduct?.image ? "Abrir Máscara / Borracha na Foto" : "Selecione um box com foto"}
            </button>
          )}
        </div>

          <div className="flex items-center gap-1.5">
            {onOpenGlobalSettings && (
              <button
                type="button"
                onClick={onOpenGlobalSettings}
                data-testid="btn-global-settings"
                title="Configurações Globais (Página, Grade e Banco de Fotos)"
                className="p-1 rounded border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleLayersPanel}
              className={`px-2 py-0.5 rounded border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                showLayersPanel
                  ? "bg-blue-600/25 border-blue-500 text-blue-200"
                  : "bg-neutral-900 border-neutral-700 text-neutral-300 hover:text-white"
              }`}
              data-testid="btn-toggle-layers-panel"
            >
              <Layers className="h-3.5 w-3.5" /> Camadas
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface ToolRailProps {
  activeTool: SemanalStudioTool;
  onSelectTool: (t: SemanalStudioTool) => void;
  onRunAiCutout: () => void;
  onToggleLayers: () => void;
  showLayersPanel: boolean;
}

export const SemanalPhotoCraftToolRail: React.FC<ToolRailProps> = ({
  activeTool,
  onSelectTool,
  onRunAiCutout,
  onToggleLayers,
  showLayersPanel,
}) => {
  const tools: Array<{ id: SemanalStudioTool; title: string; icon: React.ReactNode }> = [
    { id: "move", title: "Mover Objeto (V)", icon: <Move className="h-4 w-4" /> },
    { id: "select", title: "Seleção de Objeto (W)", icon: <BoxSelect className="h-4 w-4" /> },
    { id: "mask", title: "Selecionar Máscara para Recorte (B)", icon: <Paintbrush className="h-4 w-4" /> },
    { id: "eraser", title: "Borracha (E)", icon: <Eraser className="h-4 w-4" /> },
    { id: "hand", title: "Mão / Mover Tela (H)", icon: <Hand className="h-4 w-4" /> },
    { id: "zoom", title: "Zoom (Z)", icon: <ZoomIn className="h-4 w-4" /> },
  ];

  return (
    <div
      className="w-11 shrink-0 bg-[#1b1b1e] border border-neutral-800 rounded-lg py-2 flex flex-col items-center justify-between self-stretch"
      data-testid="semanal-photocraft-toolrail"
    >
      <div className="flex flex-col items-center gap-1">
        {tools.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelectTool(t.id)}
            title={t.title}
            data-testid={`semanal-tool-${t.id}`}
            className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
              activeTool === t.id
                ? "bg-blue-600/30 text-blue-300 border border-blue-500"
                : "text-neutral-400 hover:text-white hover:bg-neutral-800"
            }`}
          >
            {t.icon}
          </button>
        ))}
        <div className="w-6 border-t border-neutral-800 my-1" />
        <button
          type="button"
          onClick={onRunAiCutout}
          title="Recortar Fundo com IA (rembg + BiRefNet)"
          className="w-8 h-8 rounded flex items-center justify-center text-purple-300 hover:bg-purple-500/20 cursor-pointer"
        >
          <Scissors className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onToggleLayers}
          title="Painel de Camadas"
          className={`w-8 h-8 rounded flex items-center justify-center cursor-pointer ${
            showLayersPanel ? "bg-amber-500/20 text-amber-300 border border-amber-500/50" : "text-neutral-400 hover:text-white hover:bg-neutral-800"
          }`}
        >
          <Layers className="h-4 w-4" />
        </button>
      </div>

      {/* Swatches Branco/Preto estilo PhotoCraft */}
      <div className="relative w-7 h-7 mt-2" title="Cores de Máscara (Branco = Restaurar / Preto = Ocultar)">
        <div className="absolute right-0 bottom-0 w-4 h-4 rounded-xs bg-white border border-neutral-600" />
        <div className="absolute left-0 top-0 w-4 h-4 rounded-xs bg-black border border-neutral-500" />
      </div>
    </div>
  );
};

interface LayersPanelProps {
  totalSlots: number;
  getProductAtSlot: (idx: number) => EncarteSemanalProduct | null;
  selectedSlotIndex: number | null;
  onSelectSlot: (idx: number) => void;
  onOpenRetouchSlot: (idx: number) => void;
  onArrangeLayer?: (action: "bringToFront" | "bringForward" | "sendBackward" | "sendToBack") => void;
  onToggleHiddenSlot?: (idx: number) => void;
  onToggleLockSlot?: (idx: number) => void;
  gridConfig?: EncarteSemanalGridConfig;
  onUpdateBackdrop?: (patch: Partial<EncarteSemanalGridConfig>) => void;
  onSuggestPaletteFromKv?: () => void;
  palettePresets?: KvPalettePreset[];
  onApplyPalettePreset?: (preset: KvPalettePreset) => void;
  onOpenChangeBackground?: () => void;
  onClose: () => void;
}

export const SemanalPhotoCraftLayersPanel: React.FC<LayersPanelProps> = ({
  totalSlots,
  getProductAtSlot,
  selectedSlotIndex,
  onSelectSlot,
  onOpenRetouchSlot,
  onArrangeLayer,
  onToggleHiddenSlot,
  onToggleLockSlot,
  gridConfig,
  onUpdateBackdrop,
  onSuggestPaletteFromKv,
  palettePresets = [],
  onApplyPalettePreset,
  onOpenChangeBackground,
  onClose,
}) => {
  return (
    <div
      className="w-full bg-[#1b1b1e] border border-neutral-800 rounded-lg p-2.5 flex flex-col gap-2"
      data-testid="semanal-photocraft-layers"
    >
      <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5">
        <div className="flex items-center gap-2 text-[11px] font-bold">
          <span className="text-white border-b-2 border-blue-500 pb-1 flex items-center gap-1">
            <Layers className="h-3.5 w-3.5 text-blue-400" /> Camadas
          </span>
          <span className="text-neutral-500 pb-1">Canais</span>
        </div>
        <div className="flex items-center gap-1">
          {onArrangeLayer && (
            <div className="flex items-center gap-0.5 mr-1">
              <button
                type="button"
                disabled={selectedSlotIndex === null}
                onClick={() => onArrangeLayer("bringToFront")}
                title="Trazer para a frente"
                className="p-1 rounded hover:bg-neutral-800 text-neutral-300 disabled:opacity-35 cursor-pointer"
              >
                <ArrowUpToLine className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={selectedSlotIndex === null}
                onClick={() => onArrangeLayer("bringForward")}
                title="Avançar uma camada"
                className="p-1 rounded hover:bg-neutral-800 text-neutral-300 disabled:opacity-35 cursor-pointer"
              >
                <ChevronUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={selectedSlotIndex === null}
                onClick={() => onArrangeLayer("sendBackward")}
                title="Recuar uma camada"
                className="p-1 rounded hover:bg-neutral-800 text-neutral-300 disabled:opacity-35 cursor-pointer"
              >
                <ChevronDown className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={selectedSlotIndex === null}
                onClick={() => onArrangeLayer("sendToBack")}
                title="Enviar para trás"
                className="p-1 rounded hover:bg-neutral-800 text-neutral-300 disabled:opacity-35 cursor-pointer"
              >
                <ArrowDownToLine className="h-3 w-3" />
              </button>
            </div>
          )}
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-white p-0.5 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Camadas Fixas de Fundo e Barra (sempre visíveis no topo sem precisar rolar) */}
      {onUpdateBackdrop && (
        <div className="space-y-1.5 text-[11px] shrink-0">
          <div className="flex flex-wrap gap-1">
            {onSuggestPaletteFromKv && (
              <button type="button" className="rounded border border-neutral-700 px-2 py-1" onClick={onSuggestPaletteFromKv}>
                Sugerir paleta da arte
              </button>
            )}
            {onApplyPalettePreset && palettePresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="rounded px-2 py-1"
                style={{ backgroundColor: preset.barColor, color: preset.barTextColor }}
                onClick={() => onApplyPalettePreset(preset)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div
            data-testid="semanal-layer-backdrop"
            className={`px-2 py-1.5 rounded border space-y-1.5 ${
              gridConfig?.backdropEnabled
                ? "bg-purple-950/30 border-purple-500/50 text-neutral-100"
                : "bg-neutral-900/70 border-neutral-800 text-neutral-300"
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBackdrop({
                      backdropEnabled: !gridConfig?.backdropEnabled,
                      backdropColor: gridConfig?.backdropColor || "#3D060E",
                      backdropAutoFit: gridConfig?.backdropAutoFit ?? true,
                    })
                  }
                  title={
                    gridConfig?.backdropEnabled
                      ? "Ocultar retângulo de fundo"
                      : "Ativar retângulo de fundo personalizado"
                  }
                  className="p-0.5 rounded hover:bg-neutral-800 cursor-pointer shrink-0"
                >
                  {gridConfig?.backdropEnabled ? (
                    <Eye className="h-3 w-3 text-purple-300" />
                  ) : (
                    <EyeOff className="h-3 w-3 text-neutral-500" />
                  )}
                </button>
                <span className="font-bold truncate text-[10.5px]">
                  Retângulo Fundo ({gridConfig?.backdropBoxCount ?? totalSlots} boxes)
                </span>
              </div>

              <input
                type="color"
                value={gridConfig?.backdropColor || "#3D060E"}
                onChange={(e) =>
                  onUpdateBackdrop({
                    backdropEnabled: true,
                    backdropColor: e.target.value,
                    backdropOpacity:
                      (gridConfig?.backdropOpacity ?? 1) === 0 ? 1 : gridConfig?.backdropOpacity,
                  })
                }
                title="Escolher cor do retângulo de fundo"
                className="h-4 w-5 rounded border border-neutral-700 bg-transparent cursor-pointer p-0 shrink-0"
              />
            </div>

            <div className="flex items-center justify-between gap-1 text-[9.5px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBackdrop({
                      backdropEnabled: true,
                      backdropOpacity: (gridConfig?.backdropOpacity ?? 1) === 0 ? 1 : 0,
                    })
                  }
                  title="Transparente (0%)"
                  className={`w-4 h-4 rounded-xs border cursor-pointer ${
                    gridConfig?.backdropEnabled && (gridConfig?.backdropOpacity ?? 1) === 0
                      ? "ring-1 ring-white border-white"
                      : "border-neutral-600"
                  }`}
                  style={{
                    backgroundImage:
                      "linear-gradient(45deg, #52525b 25%, transparent 25%), linear-gradient(-45deg, #52525b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #52525b 75%), linear-gradient(-45deg, transparent 75%, #52525b 75%)",
                    backgroundSize: "6px 6px",
                    backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0px",
                    backgroundColor: "#27272a",
                  }}
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBackdrop({
                      backdropEnabled: true,
                      backdropColor: "#3D060E",
                      backdropOpacity: 1,
                    })
                  }
                  title="Padrão Atual (Vinho #3D060E)"
                  className={`w-4 h-4 rounded-xs border cursor-pointer ${
                    (gridConfig?.backdropOpacity ?? 1) > 0 &&
                    (gridConfig?.backdropColor || "#3D060E").toUpperCase() === "#3D060E"
                      ? "ring-1 ring-white border-white"
                      : "border-neutral-600"
                  }`}
                  style={{ backgroundColor: "#3D060E" }}
                />
                <button
                  type="button"
                  onClick={() =>
                    void pickColorWithEyeDropper((hex) =>
                      onUpdateBackdrop({
                        backdropEnabled: true,
                        backdropColor: hex,
                        backdropOpacity: 1,
                      })
                    )
                  }
                  title="Conta-Gotas (puxar cor de qualquer lugar)"
                  className="h-4 px-1 rounded border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 flex items-center justify-center cursor-pointer"
                >
                  <Pipette className="h-2.5 w-2.5" />
                </button>
              </div>

              <div className="flex items-center gap-1">
                <span className="text-neutral-400">Boxes:</span>
                <input
                  type="number"
                  min={1}
                  max={totalSlots}
                  placeholder={`Auto (${totalSlots})`}
                  value={gridConfig?.backdropBoxCount ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    onUpdateBackdrop({
                      backdropEnabled: true,
                      backdropAutoFit: true,
                      backdropBoxCount:
                        raw === ""
                          ? undefined
                          : Math.max(1, Math.min(totalSlots, Number(raw) || totalSlots)),
                    });
                  }}
                  title="Quantidade de boxes para calcular a área do retângulo (vazio = segue Boxes da página)"
                  className="w-14 h-5 rounded bg-neutral-950 border border-neutral-700 px-1 text-center text-[10px] text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 text-[9.5px] text-neutral-400 pt-0.5">
              <span className="shrink-0">
                Opacidade: {Math.round((gridConfig?.backdropOpacity ?? 1) * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round((gridConfig?.backdropOpacity ?? 1) * 100)}
                onChange={(e) =>
                  onUpdateBackdrop({
                    backdropEnabled: true,
                    backdropOpacity: Number(e.target.value) / 100,
                  })
                }
                title="Opacidade do retângulo de fundo (0% = totalmente transparente)"
                className="flex-1 accent-purple-500 h-1.5 cursor-pointer"
              />
            </div>
          </div>

          <div
            data-testid="semanal-layer-bar"
            className="px-2 py-1.5 rounded border bg-neutral-900/70 border-neutral-800 text-neutral-300 flex items-center justify-between gap-1.5"
          >
            <span className="font-bold truncate text-[10.5px]">
              Barra Descrição (Geral)
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                title="Barra Transparente"
                onClick={() =>
                  onUpdateBackdrop({
                    barColor: "transparent",
                    barTextColor: "#FFFFFF",
                  })
                }
                className={`w-4 h-4 rounded-xs border cursor-pointer ${
                  gridConfig?.barColor === "transparent"
                    ? "ring-1 ring-white border-white"
                    : "border-neutral-600"
                }`}
                style={{
                  backgroundImage:
                    "linear-gradient(45deg, #52525b 25%, transparent 25%), linear-gradient(-45deg, #52525b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #52525b 75%), linear-gradient(-45deg, transparent 75%, #52525b 75%)",
                  backgroundSize: "6px 6px",
                  backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0px",
                  backgroundColor: "#27272a",
                }}
              />
              <button
                type="button"
                title="Padrão Atual (#F6E0A6)"
                onClick={() =>
                  onUpdateBackdrop({
                    barColor: "#F6E0A6",
                    barTextColor: "#7A0D12",
                  })
                }
                className={`w-4 h-4 rounded-xs border cursor-pointer ${
                  (gridConfig?.barColor || "#F6E0A6").toUpperCase() === "#F6E0A6"
                    ? "ring-1 ring-white border-white"
                    : "border-neutral-600"
                }`}
                style={{ backgroundColor: "#F6E0A6" }}
              />
              <button
                type="button"
                onClick={() =>
                  void pickColorWithEyeDropper((hex) => onUpdateBackdrop({ barColor: hex }))
                }
                title="Conta-Gotas (puxar cor de qualquer lugar)"
                className="h-4 px-1 rounded border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 flex items-center justify-center cursor-pointer"
              >
                <Pipette className="h-2.5 w-2.5" />
              </button>
              <input
                type="color"
                value={gridConfig?.barColor && gridConfig.barColor !== "transparent" ? gridConfig.barColor : "#F6E0A6"}
                onChange={(e) => onUpdateBackdrop({ barColor: e.target.value })}
                title="Escolher cor geral da barra de descrição"
                className="h-4 w-5 rounded border border-neutral-700 bg-transparent cursor-pointer p-0"
              />
            </div>
          </div>
        </div>
      )}

      <div className="space-y-1 text-[11px] max-h-[240px] overflow-y-auto pr-0.5">
        <div className="flex items-center gap-2 px-2 py-1.5 rounded bg-neutral-900/70 border border-neutral-800 text-neutral-400">
          <Eye className="h-3 w-3 text-neutral-500" />
          <span className="truncate font-semibold">Rodapé da Oferta</span>
        </div>

        {Array.from({ length: totalSlots }, (_, idx) => {
          const p = getProductAtSlot(idx);
          const isSelected = selectedSlotIndex === idx;
          return (
            <div
              key={idx}
              onClick={() => onSelectSlot(idx)}
              className={`flex items-center gap-2 px-2 py-1.5 rounded border cursor-pointer transition-colors ${
                isSelected
                  ? "bg-blue-600/20 border-blue-500/70 text-white"
                  : "bg-neutral-900/60 border-neutral-800/80 text-neutral-300 hover:border-neutral-700"
              }`}
            >
              <button
                type="button"
                disabled={!p}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleHiddenSlot?.(idx);
                }}
                title={p?.isHidden ? "Mostrar camada" : "Ocultar camada"}
                className="p-0.5 rounded hover:bg-neutral-800 text-neutral-400 hover:text-white disabled:opacity-30 shrink-0 cursor-pointer"
              >
                {p?.isHidden ? (
                  <EyeOff className="h-3 w-3 text-rose-400" />
                ) : (
                  <Eye className="h-3 w-3 text-neutral-400" />
                )}
              </button>
              <div className="h-6 w-6 rounded bg-neutral-950 border border-neutral-800 flex items-center justify-center shrink-0 overflow-hidden">
                {p?.image ? (
                  <img src={p.image} alt="" className="max-h-full max-w-full object-contain" />
                ) : (
                  <ImageIcon className="h-3 w-3 text-neutral-600" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">
                  Box {idx + 1} {p?.code ? `· ${p.code}` : ""}
                  {p?.zIndex !== undefined && p.zIndex !== 10 ? (
                    <span className="ml-1 text-[9px] font-mono text-blue-300">(Z:{p.zIndex})</span>
                  ) : null}
                </p>
                <p className="text-[9.5px] text-neutral-400 truncate">
                  {p ? p.description : "Vazio"}
                </p>
              </div>
              {p && onToggleLockSlot && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLockSlot(idx);
                  }}
                  title={p.isLocked ? "Desbloquear box" : "Bloquear box contra edição acidental"}
                  className={`p-1 rounded hover:bg-neutral-700 shrink-0 cursor-pointer ${
                    p.isLocked ? "text-amber-400" : "text-neutral-500 hover:text-neutral-200"
                  }`}
                >
                  {p.isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                </button>
              )}
              {p?.image && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenRetouchSlot(idx);
                  }}
                  title="Editar Máscara / Borracha"
                  className="p-1 rounded hover:bg-neutral-700 text-amber-300 shrink-0"
                >
                  <Paintbrush className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-neutral-900/70 border border-neutral-800 text-neutral-400">
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="h-3 w-3 text-neutral-500 shrink-0" />
            <span className="truncate font-semibold">Arte de Fundo (KV)</span>
          </div>
          {onOpenChangeBackground && (
            <button
              type="button"
              onClick={onOpenChangeBackground}
              className="px-1.5 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-[9.5px] font-bold text-amber-300 shrink-0 cursor-pointer"
              title="Trocar imagem de fundo (KV)"
            >
              Trocar
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface RetouchModalProps {
  open: boolean;
  product: EncarteSemanalProduct | null;
  onClose: () => void;
  onRunAiCutout: () => Promise<void>;
  isProcessing: boolean;
  onApplyEditedPhoto: (newImageDataUrl: string) => void;
  initialTool?: PhotoCraftTool;
  autoSelectSubject?: boolean;
}

export const SemanalPhotoCraftRetouchModal: React.FC<RetouchModalProps> = ({
  open,
  product,
  onClose,
  onRunAiCutout,
  isProcessing,
  onApplyEditedPhoto,
  initialTool = "move",
  autoSelectSubject = false,
}) => {
  const [bgMode, setBgMode] = useState<PhotoCraftBgMode>("checker");
  const [editedUrl, setEditedUrl] = useState<string | null>(null);

  useEffect(() => {
    setEditedUrl(null);
  }, [open, product?.id]);

  if (!product?.image) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl bg-[#111113] border-neutral-800 text-neutral-100 p-3">
        <DialogHeader className="flex flex-row items-center justify-between pb-1 pr-8">
          <DialogTitle className="text-sm font-black flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-purple-400" />
            Editor PhotoCraft — {product.description || product.code}
          </DialogTitle>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (editedUrl) onApplyEditedPhoto(editedUrl);
                onClose();
              }}
              className="h-7 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Check className="h-3.5 w-3.5 mr-1" /> Aplicar no Box
            </Button>
          </div>
        </DialogHeader>

        <RecortePhotoCraftEditor
          originalSrc={product.originalImage || product.image}
          cutoutSrc={editedUrl || product.image}
          isProcessing={isProcessing}
          bgMode={bgMode}
          onChangeBgMode={setBgMode}
          onRunAiCutout={() => void onRunAiCutout()}
          onUpdateCutout={(url) => setEditedUrl(url)}
          initialTool={initialTool}
          autoSelectSubject={autoSelectSubject}
          onDownloadPng={() => {
            const src = editedUrl || product.image;
            if (!src) return;
            const a = document.createElement("a");
            a.href = src;
            a.download = `${product.code || "produto"}_recorte.png`;
            a.click();
          }}
          onUploadMore={() => {}}
        />
      </DialogContent>
    </Dialog>
  );
};
