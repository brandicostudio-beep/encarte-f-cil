import React, { useState } from "react";
import type { EncarteSemanalProduct } from "@/types/encarte-semanal";
import {
  Move,
  BoxSelect,
  Paintbrush,
  Eraser,
  Scissors,
  ZoomIn,
  Layers,
  AlignCenterHorizontal,
  AlignCenterVertical,
  RotateCcw,
  Sparkles,
  Eye,
  X,
  Check,
  Image as ImageIcon,
  Wand2,
  Settings,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  RecortePhotoCraftEditor,
  type PhotoCraftBgMode,
} from "@/components/recorte/RecortePhotoCraftEditor";

export type SemanalStudioTool = "move" | "select" | "mask" | "eraser" | "zoom";
export type SemanalViewFormat = "editor" | "arte-final";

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
  onOpenFile: () => void;
  onSaveFile: () => void;
  onExportPng: () => void;
  onCenterPhotoH: () => void;
  onCenterPhotoV: () => void;
  onResetPhotoTransform: () => void;
  onOpenRetouchSelected: () => void;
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
  onOpenFile,
  onSaveFile,
  onExportPng,
  onCenterPhotoH,
  onCenterPhotoV,
  onResetPhotoTransform,
  onOpenRetouchSelected,
  onRunBgRemovalSelected,
  onTogglePrincipalSelected,
  onSelectAllTool,
  onChangeZoomPreset,
  onOpenEncarteConfig,
}) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  return (
    <div className="rounded-lg border border-neutral-800 bg-[#18181b] overflow-visible shadow-sm" data-testid="semanal-photocraft-topbar">
      {/* Linha 1: Menus PhotoCraft + Formato de Visualização */}
      <div className="px-3 py-1 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-0.5 flex-wrap">
          {(["Arquivo", "Editar", "Camada", "Selecionar", "Exibir", "Janela"] as const).map((menu) => (
            <div key={menu} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === menu ? null : menu))}
                className={`px-2 py-0.5 rounded hover:bg-neutral-800 text-neutral-200 font-medium cursor-pointer ${
                  openMenu === menu ? "bg-neutral-800 text-white" : ""
                }`}
              >
                {menu}
              </button>
              {openMenu === menu && (
                <div
                  onMouseLeave={() => setOpenMenu(null)}
                  className="absolute left-0 top-full mt-0.5 w-56 bg-[#232326] border border-neutral-700 rounded-md shadow-2xl z-50 py-1 text-xs"
                >
                  {menu === "Arquivo" && (
                    <>
                      <button type="button" onClick={() => { setOpenMenu(null); onOpenEncarteConfig(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Planilha & Configurações...</button>
                      <button type="button" onClick={() => { setOpenMenu(null); onOpenFile(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Abrir Projeto (.json)...</button>
                      <button type="button" onClick={() => { setOpenMenu(null); onSaveFile(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Salvar Projeto</button>
                      <button type="button" onClick={() => { setOpenMenu(null); onExportPng(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Exportar PNG</button>
                    </>
                  )}
                  {menu === "Editar" && (
                    <>
                      <button type="button" disabled={!canUndo} onClick={() => { setOpenMenu(null); onUndo(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Desfazer (Ctrl+Z)</button>
                      <button type="button" disabled={!canRedo} onClick={() => { setOpenMenu(null); onRedo(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Refazer (Ctrl+Y)</button>
                      <button type="button" disabled={!selectedProduct} onClick={() => { setOpenMenu(null); onResetPhotoTransform(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Resetar Posição da Foto</button>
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
                      <button type="button" disabled={!selectedProduct?.image} onClick={() => { setOpenMenu(null); onRunBgRemovalSelected(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Selecionar Assunto (IA)</button>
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
                    <button type="button" onClick={() => { setOpenMenu(null); onToggleLayersPanel(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">
                      {showLayersPanel ? "Ocultar Painel de Camadas" : "Mostrar Painel de Camadas"}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-neutral-400">Formato de Visualização:</span>
          <select
            value={viewFormat}
            onChange={(e) => onChangeViewFormat(e.target.value as SemanalViewFormat)}
            className="h-6 rounded bg-neutral-900 border border-neutral-700 px-2 text-[11px] text-amber-300 font-semibold"
            data-testid="select-semanal-view-format"
          >
            <option value="editor">Essenciais (Editor)</option>
            <option value="arte-final">Arte Final (Sem Guias)</option>
          </select>
        </div>
      </div>

      {/* Linha 2: Sub-barra de Opções PhotoCraft */}
      <div className="px-3 py-1.5 bg-[#202024] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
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
                onClick={onRunBgRemovalSelected}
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
          <button
            type="button"
            onClick={onOpenEncarteConfig}
            className="px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            data-testid="btn-open-encarte-config"
            title="Planilha, Modo Auto/Manual, Trocar Fundo (KV), Remoção em Massa e Rodapé"
          >
            <Settings className="h-3.5 w-3.5" /> Planilha & Config.
          </button>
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
  onClose: () => void;
}

export const SemanalPhotoCraftLayersPanel: React.FC<LayersPanelProps> = ({
  totalSlots,
  getProductAtSlot,
  selectedSlotIndex,
  onSelectSlot,
  onOpenRetouchSlot,
  onClose,
}) => {
  return (
    <div
      className="w-full bg-[#1b1b1e] border border-neutral-800 rounded-lg p-2.5 flex flex-col gap-2 max-h-[320px] overflow-y-auto"
      data-testid="semanal-photocraft-layers"
    >
      <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5">
        <div className="flex items-center gap-2 text-[11px] font-bold">
          <span className="text-white border-b-2 border-blue-500 pb-1 flex items-center gap-1">
            <Layers className="h-3.5 w-3.5 text-blue-400" /> Camadas
          </span>
          <span className="text-neutral-500 pb-1">Canais</span>
        </div>
        <button type="button" onClick={onClose} className="text-neutral-400 hover:text-white p-0.5 cursor-pointer">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-1 text-[11px]">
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
              <Eye className="h-3 w-3 shrink-0 text-neutral-400" />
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
                </p>
                <p className="text-[9.5px] text-neutral-400 truncate">
                  {p ? p.description : "Vazio"}
                </p>
              </div>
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

        <div className="flex items-center gap-2 px-2 py-1.5 rounded bg-neutral-900/70 border border-neutral-800 text-neutral-400">
          <Eye className="h-3 w-3 text-neutral-500" />
          <span className="truncate font-semibold">Arte de Fundo (KV)</span>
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
}

export const SemanalPhotoCraftRetouchModal: React.FC<RetouchModalProps> = ({
  open,
  product,
  onClose,
  onRunAiCutout,
  isProcessing,
  onApplyEditedPhoto,
}) => {
  const [bgMode, setBgMode] = useState<PhotoCraftBgMode>("checker");
  const [editedUrl, setEditedUrl] = useState<string | null>(null);

  if (!product?.image) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl bg-[#111113] border-neutral-800 text-neutral-100 p-3">
        <DialogHeader className="flex flex-row items-center justify-between pb-1">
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
