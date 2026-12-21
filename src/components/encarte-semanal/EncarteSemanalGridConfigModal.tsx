import React, { useState, useEffect } from "react";
import type { EncarteSemanalGridConfig } from "@/types/encarte-semanal";
import { DEFAULT_ENCARTE_SEMANAL_GRID } from "@/types/encarte-semanal";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sliders, RotateCcw, Check } from "lucide-react";
import { saveEncarteSemanalGridConfig } from "@/lib/encarte-semanal-storage";
import type { KvPalettePreset } from "@/lib/encarte-semanal-styles";

interface EncarteSemanalGridConfigModalProps {
  gridConfig: EncarteSemanalGridConfig;
  currentPage?: number;
  palettePresets?: KvPalettePreset[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (updated: EncarteSemanalGridConfig) => void;
}

export const EncarteSemanalGridConfigModal: React.FC<EncarteSemanalGridConfigModalProps> = ({
  gridConfig,
  currentPage = 1,
  palettePresets = [],
  open,
  onOpenChange,
  onSave,
}) => {
  const [form, setForm] = useState<EncarteSemanalGridConfig>(gridConfig);

  useEffect(() => {
    setForm(gridConfig);
  }, [gridConfig, open]);

  const handleResetToDefault = () => {
    setForm(DEFAULT_ENCARTE_SEMANAL_GRID);
  };

  const handleSave = () => {
    // Se colunasCount for 4 e xStart/xEnd forem os padrões, mantém divisores exatos
    const updated = { ...form };
    if (updated.columnsCount === 4 && updated.xStart === 29 && updated.xEnd === 1051) {
      updated.columns = [29, 286, 541, 794, 1051];
    } else {
      // Recalcula divisórias proporcionais
      const step = (updated.xEnd - updated.xStart) / updated.columnsCount;
      updated.columns = Array.from(
        { length: updated.columnsCount + 1 },
        (_, i) => Math.round(updated.xStart + i * step)
      );
    }

    saveEncarteSemanalGridConfig(updated);
    onSave(updated);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg bg-neutral-900 border border-neutral-800 text-white p-6 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-amber-300 flex items-center gap-2">
            <Sliders className="h-5 w-5 text-amber-400" />
            Configuração da Grade do Encarte
          </DialogTitle>
          <DialogDescription className="text-neutral-400 text-xs">
            Ajuste os limites de topo, base, número de produtos e altura da barra para casar perfeitamente com a arte de fundo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 my-2 text-xs">
          {palettePresets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Label>Paletas da arte</Label>
              {palettePresets.map(({ label, barColor, barTextColor, backdropColor, barFontFamily }) => (
                <button
                  key={label}
                  type="button"
                  className="rounded px-2 py-1"
                  style={{ backgroundColor: barColor, color: barTextColor }}
                  onClick={() => setForm((current) => ({ ...current, barColor, barTextColor, backdropColor, barFontFamily }))}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {/* Quantidade Total de Produtos nesta Página (ajuste individual da página atual) */}
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-1.5">
            <Label className="text-amber-300 font-bold flex items-center justify-between">
              <span>Quantidade de Produtos na Tela {currentPage} (Padrão: 20)</span>
              <span className="text-[10px] font-normal text-amber-200/80">Só afeta esta página</span>
            </Label>
            <Input
              type="number"
              min={1}
              max={36}
              value={form.perPageItems?.[currentPage] ?? (form.itemsPerPage || form.columnsCount * form.rowsCount)}
              onChange={(e) => {
                const count = Math.max(1, Math.min(36, parseInt(e.target.value) || 1));
                const autoCols =
                  count <= 2 ? count : count <= 4 ? 2 : count <= 8 ? 3 : count <= 20 ? 4 : count <= 25 ? 5 : 6;
                const autoRows = Math.max(1, Math.ceil(count / autoCols));
                const nextPerPage = { ...(form.perPageItems || {}), [currentPage]: count };
                setForm({
                  ...form,
                  perPageItems: nextPerPage,
                  ...(currentPage === 1
                    ? { itemsPerPage: count, columnsCount: autoCols, rowsCount: autoRows }
                    : {}),
                });
              }}
              className="bg-neutral-900 border-amber-500/40 text-amber-300 font-bold"
              data-testid="grid-config-items-per-page"
            />
            <span className="text-[10px] text-neutral-400 block">
              Ex.: Página 1 pode ter 18 produtos e Página 2 ter 10 produtos, cada uma centralizada no seu limite.
            </span>
          </div>

          {/* Número de Linhas e Colunas */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-neutral-300 font-semibold">Colunas (Padrão: 4)</Label>
              <Input
                type="number"
                min={1}
                max={6}
                value={form.columnsCount}
                onChange={(e) => {
                  const cols = Math.max(1, Math.min(6, parseInt(e.target.value) || 1));
                  const nextItems = cols * form.rowsCount;
                  setForm({
                    ...form,
                    columnsCount: cols,
                    itemsPerPage: nextItems,
                  });
                }}
                className="bg-neutral-800 border-neutral-700 text-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-neutral-300 font-semibold">Linhas (Padrão: 5)</Label>
              <Input
                type="number"
                min={1}
                max={8}
                value={form.rowsCount}
                onChange={(e) => {
                  const rows = Math.max(1, Math.min(8, parseInt(e.target.value) || 1));
                  const nextItems = form.columnsCount * rows;
                  setForm({
                    ...form,
                    rowsCount: rows,
                    itemsPerPage: nextItems,
                  });
                }}
                className="bg-neutral-800 border-neutral-700 text-white"
              />
            </div>
          </div>

          {/* Topo e Base (Y) */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-neutral-300 font-semibold">Topo da Grade (Y Inicial px)</Label>
              <Input
                type="number"
                value={form.yStart}
                onChange={(e) =>
                  setForm({ ...form, yStart: parseInt(e.target.value) || 0 })
                }
                className="bg-neutral-800 border-neutral-700 text-white"
              />
              <span className="text-[10px] text-neutral-400">Padrão da arte: 475px</span>
            </div>
            <div className="space-y-1">
              <Label className="text-neutral-300 font-semibold">Base da Grade (Y Final px)</Label>
              <Input
                type="number"
                value={form.yEnd}
                onChange={(e) =>
                  setForm({ ...form, yEnd: parseInt(e.target.value) || 0 })
                }
                className="bg-neutral-800 border-neutral-700 text-white"
              />
              <span className="text-[10px] text-neutral-400">Padrão da arte: 1850px</span>
            </div>
          </div>

          {/* Laterais (X) */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-neutral-300 font-semibold">Margem Esquerda (X Inicial px)</Label>
              <Input
                type="number"
                value={form.xStart}
                onChange={(e) =>
                  setForm({ ...form, xStart: parseInt(e.target.value) || 0 })
                }
                className="bg-neutral-800 border-neutral-700 text-white"
              />
              <span className="text-[10px] text-neutral-400">Padrão: 29px</span>
            </div>
            <div className="space-y-1">
              <Label className="text-neutral-300 font-semibold">Margem Direita (X Final px)</Label>
              <Input
                type="number"
                value={form.xEnd}
                onChange={(e) =>
                  setForm({ ...form, xEnd: parseInt(e.target.value) || 0 })
                }
                className="bg-neutral-800 border-neutral-700 text-white"
              />
              <span className="text-[10px] text-neutral-400">Padrão: 1051px</span>
            </div>
          </div>

          {/* Altura da Barra Inferior */}
          <div className="space-y-1">
            <Label className="text-neutral-300 font-semibold">
              Altura da Barra Amarela/Bege (px)
            </Label>
            <Input
              type="number"
              value={form.barHeight}
              onChange={(e) =>
                setForm({ ...form, barHeight: parseInt(e.target.value) || 54 })
              }
              className="bg-neutral-800 border-neutral-700 text-white"
            />
            <span className="text-[10px] text-neutral-400">
              Padrão: 54px (área para Código à esquerda e Descrição centralizada)
            </span>
          </div>

          {/* Cores e Fonte (mantém configuração atual como padrão e permite personalizar) */}
          <div className="p-3 bg-neutral-950/60 rounded-lg border border-neutral-800 space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-neutral-200 font-bold">Cores do Box, Barra e Fonte</Label>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    boxBgColor: undefined,
                    barColor: "#F6E0A6",
                    barTextColor: "#7A0D12",
                    barFontFamily: undefined,
                  })
                }
                className="text-[10px] text-amber-300 hover:underline cursor-pointer"
              >
                Restaurar cores e fonte padrão
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-[11px] text-neutral-300">Fundo do Box</Label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Cor de fundo do box"
                    value={form.boxBgColor || "#42050A"}
                    onChange={(e) => setForm({ ...form, boxBgColor: e.target.value })}
                    className="h-8 w-10 rounded border border-neutral-700 bg-neutral-900 cursor-pointer p-0.5"
                  />
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, boxBgColor: undefined })}
                    className={`text-[10px] px-1.5 py-1 rounded border cursor-pointer ${
                      !form.boxBgColor
                        ? "bg-amber-500/20 border-amber-500/50 text-amber-300 font-bold"
                        : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-white"
                    }`}
                  >
                    {form.boxBgColor ? "Resetar" : "Padrão"}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-neutral-300">Barra Descrição</Label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Cor da barra de descrição"
                    value={form.barColor || "#F6E0A6"}
                    onChange={(e) => setForm({ ...form, barColor: e.target.value })}
                    className="h-8 w-10 rounded border border-neutral-700 bg-neutral-900 cursor-pointer p-0.5"
                  />
                  <span className="text-[10px] font-mono text-neutral-400 uppercase">
                    {form.barColor || "#F6E0A6"}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-neutral-300">Cor da Fonte</Label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Cor do texto da descrição"
                    value={form.barTextColor || "#7A0D12"}
                    onChange={(e) => setForm({ ...form, barTextColor: e.target.value })}
                    className="h-8 w-10 rounded border border-neutral-700 bg-neutral-900 cursor-pointer p-0.5"
                  />
                  <span className="text-[10px] font-mono text-neutral-400 uppercase">
                    {form.barTextColor || "#7A0D12"}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="semanal-font-family" className="text-[11px] text-neutral-300">
                Fonte da Descrição (Padrão: Inter)
              </Label>
              <select
                id="semanal-font-family"
                value={form.barFontFamily || ""}
                onChange={(e) =>
                  setForm({ ...form, barFontFamily: e.target.value || undefined })
                }
                className="w-full h-8 rounded-md bg-neutral-900 border border-neutral-700 text-white text-xs px-2 cursor-pointer"
              >
                <option value="">Inter (Padrão Atual)</option>
                <option value="Montserrat, sans-serif">Montserrat</option>
                <option value="Roboto, sans-serif">Roboto</option>
                <option value="Oswald, sans-serif">Oswald</option>
                <option value="Poppins, sans-serif">Poppins</option>
                <option value="Arial, sans-serif">Arial</option>
              </select>
            </div>
          </div>

          <div className="p-3 bg-neutral-950/60 rounded-lg border border-neutral-800 text-[11px] text-neutral-400">
            <strong>Resumo:</strong> {form.columnsCount} colunas × {form.rowsCount} linhas ={" "}
            <span className="text-amber-300 font-bold">
              {form.itemsPerPage || form.columnsCount * form.rowsCount} produtos por tela
            </span>
            . Altura total útil da grade: {form.yEnd - form.yStart}px (
            {Math.round((form.yEnd - form.yStart) / Math.max(1, form.rowsCount))}px por linha).
          </div>
        </div>

        <DialogFooter className="mt-4 border-t border-neutral-800 pt-3 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={handleResetToDefault}
            className="text-neutral-400 hover:text-white text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1" />
            Restaurar Padrão
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="bg-neutral-800 border-neutral-700 text-white"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              className="bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold"
            >
              <Check className="h-4 w-4 mr-1.5" />
              Salvar Grade
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
