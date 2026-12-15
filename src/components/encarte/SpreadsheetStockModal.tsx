import React, { useState, useMemo, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { EncarteProduct } from "@/types/encarte";
import type { ValidadeLoteRaw } from "@/types/painel-validade";
import { parseWinthorCsv, parseWinthorXlsx } from "@/lib/painel-validade-parser";
import {
  buildValidadeStockMatches,
  type StockSpreadsheetMatch,
} from "@/lib/validade-stock-spreadsheet";
import {
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ClipboardPaste,
} from "lucide-react";

interface SpreadsheetStockModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: EncarteProduct[];
  onApplyMatches: (selectedMatches: StockSpreadsheetMatch[]) => void;
}

export const SpreadsheetStockModal: React.FC<SpreadsheetStockModalProps> = ({
  open,
  onOpenChange,
  products,
  onApplyMatches,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sheetRows, setSheetRows] = useState<ValidadeLoteRaw[]>([]);
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [uncheckedIds, setUncheckedIds] = useState<Set<string>>(() => new Set());

  const crossResult = useMemo(() => {
    if (sheetRows.length === 0) return null;
    return buildValidadeStockMatches(products, sheetRows);
  }, [products, sheetRows]);

  const selectedMatches = useMemo(() => {
    if (!crossResult) return [];
    return crossResult.matches.filter((m) => !uncheckedIds.has(m.productId));
  }, [crossResult, uncheckedIds]);

  const zeroStockCount = useMemo(
    () => selectedMatches.filter((m) => m.newQuantity === 0).length,
    [selectedMatches]
  );

  const resetState = () => {
    setSheetRows([]);
    setSourceLabel("");
    setParseError(null);
    setPasteMode(false);
    setPasteText("");
    setUncheckedIds(new Set());
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetState();
    }
    onOpenChange(nextOpen);
  };

  const handleFile = async (file: File) => {
    setIsLoading(true);
    setParseError(null);
    setUncheckedIds(new Set());
    try {
      const lower = file.name.toLowerCase();
      let preview;
      if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
        const buffer = await file.arrayBuffer();
        preview = await parseWinthorXlsx(buffer, file.name);
      } else {
        const buffer = await file.arrayBuffer();
        preview = parseWinthorCsv(buffer, file.name);
      }

      if (preview.lotesValidos.length === 0) {
        setParseError(
          preview.linhasComErro[0]?.erro ||
            "Nenhuma linha válida encontrada. Verifique se a planilha possui as colunas CODPROD e QTEST_WINTHOR."
        );
        setSheetRows([]);
      } else {
        setSheetRows(preview.lotesValidos);
        setSourceLabel(file.name);
      }
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Erro ao ler a planilha."
      );
      setSheetRows([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleParsePasted = () => {
    setParseError(null);
    setUncheckedIds(new Set());
    const trimmed = pasteText.trim();
    if (!trimmed) {
      setParseError("Cole os dados da planilha (incluindo o cabeçalho CODPROD;...;QTEST_WINTHOR).");
      return;
    }
    const preview = parseWinthorCsv(trimmed, "texto-colado.csv");
    if (preview.lotesValidos.length === 0) {
      setParseError(
        preview.linhasComErro[0]?.erro ||
          "Nenhuma linha válida encontrada. Verifique se copiou o cabeçalho com CODPROD e QTEST_WINTHOR."
      );
      setSheetRows([]);
      return;
    }
    setSheetRows(preview.lotesValidos);
    setSourceLabel("Dados colados");
  };

  const toggleItem = (productId: string) => {
    setUncheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    if (selectedMatches.length === 0) return;
    onApplyMatches(selectedMatches);
    handleClose(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            Atualizar Estoque Disponível por Planilha (QTEST_WINTHOR)
          </DialogTitle>
          <DialogDescription>
            Suba a planilha Winthor (.csv ou .xlsx) ou cole os dados para atualizar o estoque
            disponível (<strong>QTEST_WINTHOR</strong>) de cada código correspondente no encarte,
            preservando preços, fotos e unidades.
          </DialogDescription>
        </DialogHeader>

        {/* Seletor de arquivo ou colagem */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            className="font-semibold"
          >
            <UploadCloud className="h-4 w-4 mr-1.5 text-emerald-600" />
            {isLoading ? "Lendo planilha..." : "Selecionar arquivo (.csv / .xlsx)"}
          </Button>

          <Button
            type="button"
            variant={pasteMode ? "secondary" : "ghost"}
            onClick={() => setPasteMode((v) => !v)}
            className="text-xs font-semibold"
          >
            <ClipboardPaste className="h-4 w-4 mr-1.5" />
            {pasteMode ? "Ocultar campo de colagem" : "Ou colar texto da planilha"}
          </Button>

          {sourceLabel && (
            <span className="ml-auto text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
              {sourceLabel} ({sheetRows.length} linhas)
            </span>
          )}
        </div>

        {pasteMode && (
          <div className="space-y-2 border rounded-lg p-3 bg-neutral-50">
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={5}
              placeholder="Cole aqui as linhas copiadas (ex: CODPROD;DESCRICAO;...;QTEST_WINTHOR;...)"
              className="w-full rounded-md border border-neutral-300 bg-white p-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={handleParsePasted}>
                Ler dados colados
              </Button>
            </div>
          </div>
        )}

        {parseError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <span>{parseError}</span>
          </div>
        )}

        {/* Prévia dos cruzamentos */}
        {crossResult && (
          <div className="flex-1 min-h-0 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {crossResult.matches.length} produto(s) do encarte encontrados
              </span>
              {zeroStockCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {zeroStockCount} com QTEST_WINTHOR = 0
                </span>
              )}
              {crossResult.unmatchedProductCodes.length > 0 && (
                <span className="text-neutral-500">
                  {crossResult.unmatchedProductCodes.length} do encarte não constam na planilha (serão mantidos como estão)
                </span>
              )}
            </div>

            {crossResult.matches.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Nenhum código do encarte atual foi encontrado nesta planilha.
              </div>
            ) : (
              <div className="border rounded-lg overflow-auto max-h-[42vh]">
                <table className="w-full text-xs">
                  <thead className="bg-neutral-100 sticky top-0 border-b">
                    <tr>
                      <th className="p-2 text-left w-8"></th>
                      <th className="p-2 text-left">Cód.</th>
                      <th className="p-2 text-left">Produto</th>
                      <th className="p-2 text-right">Estoque Atual</th>
                      <th className="p-2 text-center w-8"></th>
                      <th className="p-2 text-right">Novo Estoque (QTEST_WINTHOR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {crossResult.matches.map((m) => {
                      const checked = !uncheckedIds.has(m.productId);
                      return (
                        <tr
                          key={m.productId}
                          className={checked ? "hover:bg-neutral-50" : "opacity-50 bg-neutral-50"}
                        >
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleItem(m.productId)}
                              className="cursor-pointer"
                            />
                          </td>
                          <td className="p-2 font-mono font-bold">{m.code}</td>
                          <td className="p-2 truncate max-w-[240px]" title={m.name}>
                            {m.name}
                          </td>
                          <td className="p-2 text-right font-mono text-neutral-500">
                            {m.currentStock || "—"}
                          </td>
                          <td className="p-2 text-center text-neutral-400">
                            <ArrowRight className="h-3.5 w-3.5 inline" />
                          </td>
                          <td
                            className={`p-2 text-right font-mono font-bold ${
                              m.newQuantity === 0 ? "text-red-600" : "text-emerald-700"
                            }`}
                          >
                            {m.newStock}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t">
          <Button type="button" variant="outline" onClick={() => handleClose(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={selectedMatches.length === 0}
            onClick={handleConfirm}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
          >
            Atualizar Estoque ({selectedMatches.length})
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
