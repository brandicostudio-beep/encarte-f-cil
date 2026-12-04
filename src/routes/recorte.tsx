import React, { useState, useRef, useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Scissors,
  Upload,
  Download,
  ArrowLeft,
  Loader2,
  Sparkles,
  CheckCircle2,
  Trash2,
  Layers,
  Archive,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  removePhotoBackgroundWithRembg,
  removePhotoBackgroundWithLocalAi,
  type RembgModelName,
} from "@/lib/encarte-semanal-photos";
import { removeWhiteBackground } from "@/lib/colecoes-image-processor";
import {
  loadEncarteSemanalProducts,
  saveEncarteSemanalProducts,
  loadStoredCatalog,
  saveStoredCatalog,
} from "@/lib/encarte-semanal-storage";

export const Route = createFileRoute("/recorte")({
  component: RecorteStudioPage,
});

interface RecorteItem {
  id: string;
  productId?: string;
  slot?: "primary" | "secondary";
  code?: string;
  name: string;
  originalSrc: string;
  cutoutSrc?: string;
  selected: boolean;
  status: "idle" | "processing" | "done" | "error";
  engineUsed?: string;
  error?: string;
}

type PreviewBgMode = "checker" | "white" | "black" | "bordo";

function RecorteStudioPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [model, setModel] = useState<RembgModelName>("isnet-general-use");
  const [items, setItems] = useState<RecorteItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sliderPct, setSliderPct] = useState<number>(50);
  const [bgMode, setBgMode] = useState<PreviewBgMode>("checker");
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);

  // Pré-carrega automaticamente todas as fotos que já estão no Encarte Semanal (memória, storage ou catálogo)
  useEffect(() => {
    const win =
      typeof window !== "undefined"
        ? (window as unknown as { __RECORTE_HANDOFF__?: ReturnType<typeof loadEncarteSemanalProducts> })
        : {};
    const handoff = Array.isArray(win.__RECORTE_HANDOFF__) ? win.__RECORTE_HANDOFF__ : [];
    const fromStorage = loadEncarteSemanalProducts();
    const fromCatalog = loadStoredCatalog();
    const semanalProducts =
      handoff.length > 0 ? handoff : fromStorage.length > 0 ? fromStorage : fromCatalog;

    const preloaded: RecorteItem[] = [];
    for (const p of semanalProducts) {
      if (p.image && p.image.trim()) {
        const needsCut = !p.image.startsWith("data:image/png");
        preloaded.push({
          id: `enc_${p.id}_1`,
          productId: p.id,
          slot: "primary",
          code: p.code || p.originalCode,
          name: p.description || p.code || "Produto",
          originalSrc: p.image,
          selected: needsCut,
          status: "idle",
        });
      }
      if (p.secondaryImage && p.secondaryImage.trim() && p.secondaryImage !== p.image) {
        const needsCut = !p.secondaryImage.startsWith("data:image/png");
        preloaded.push({
          id: `enc_${p.id}_2`,
          productId: p.id,
          slot: "secondary",
          code: p.secondaryCode || p.code,
          name: `${p.description || "Produto"} (Foto 2)`,
          originalSrc: p.secondaryImage,
          selected: needsCut,
          status: "idle",
        });
      }
    }
    if (preloaded.length > 0) {
      setItems(preloaded);
      setSelectedId(preloaded[0].id);
    }
  }, []);

  const selectedItem = items.find((it) => it.id === selectedId) || items[0] || null;

  const processSingleImage = async (
    itemId: string,
    src: string,
    selectedModel: RembgModelName
  ) => {
    setItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, status: "processing", error: undefined } : it))
    );

    try {
      const rembgRes = await removePhotoBackgroundWithRembg(src, selectedModel);
      if (rembgRes?.dataUrl) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === itemId
              ? {
                  ...it,
                  cutoutSrc: rembgRes.dataUrl,
                  status: "done",
                  engineUsed: `rembg (${rembgRes.model})`,
                }
              : it
          )
        );
        return;
      }

      const browserAi = await removePhotoBackgroundWithLocalAi(src);
      if (browserAi) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === itemId
              ? { ...it, cutoutSrc: browserAi, status: "done", engineUsed: "IA Navegador" }
              : it
          )
        );
        return;
      }

      const fallback = await removeWhiteBackground(src);
      if (fallback && fallback.startsWith("data:image/png")) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === itemId
              ? { ...it, cutoutSrc: fallback, status: "done", engineUsed: "Recorte Branco" }
              : it
          )
        );
        return;
      }

      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId ? { ...it, status: "error", error: "Falha ao recortar imagem." } : it
        )
      );
    } catch (err: any) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...it, status: "error", error: err?.message || "Erro no recorte" }
            : it
        )
      );
    }
  };

  const handleRunSelectedBatch = async () => {
    const targets = items.filter((it) => it.selected);
    if (targets.length === 0) return;
    setIsBatchRunning(true);
    try {
      for (const it of targets) {
        await processSingleImage(it.id, it.originalSrc, model);
      }
    } finally {
      setIsBatchRunning(false);
    }
  };

  const handleApplyToEncarte = () => {
    const cutoutByProduct = new Map<string, { primary?: string; secondary?: string }>();
    for (const it of items) {
      if (it.status === "done" && it.cutoutSrc && it.productId) {
        const cur = cutoutByProduct.get(it.productId) || {};
        if (it.slot === "secondary") cur.secondary = it.cutoutSrc;
        else cur.primary = it.cutoutSrc;
        cutoutByProduct.set(it.productId, cur);
      }
    }
    if (cutoutByProduct.size === 0) return;

    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>)['__RECORTE_APPLIED__'] = cutoutByProduct;
    }

    const applyUpdate = <T extends { id: string; image?: string; secondaryImage?: string }>(
      list: T[]
    ): T[] =>
      list.map((p) => {
        const hit = cutoutByProduct.get(p.id);
        if (!hit) return p;
        return {
          ...p,
          image: hit.primary || p.image,
          secondaryImage: hit.secondary || p.secondaryImage,
        };
      });

    saveEncarteSemanalProducts(applyUpdate(loadEncarteSemanalProducts()));
    const catalog = loadStoredCatalog();
    if (catalog.length > 0) {
      saveStoredCatalog(applyUpdate(catalog));
    }
    void navigate({ to: "/encarte-semanal" });
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;

    const newEntries: RecorteItem[] = await Promise.all(
      files.map(
        (file, idx) =>
          new Promise<RecorteItem>((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({
                id: `cut_${Date.now()}_${idx}`,
                name: file.name.replace(/\.[^.]+$/, "") + ".png",
                originalSrc: String(reader.result || ""),
                selected: true,
                status: "processing",
              });
            reader.readAsDataURL(file);
          })
      )
    );

    setItems((prev) => [...newEntries, ...prev]);
    setSelectedId(newEntries[0].id);

    for (const entry of newEntries) {
      await processSingleImage(entry.id, entry.originalSrc, model);
    }
  };

  const handleDownloadPng = (item: RecorteItem) => {
    if (!item.cutoutSrc) return;
    const a = document.createElement("a");
    a.href = item.cutoutSrc;
    a.download = item.name.endsWith(".png") ? item.name : `${item.name}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadZip = async () => {
    const doneItems = items.filter((it) => it.status === "done" && it.cutoutSrc);
    if (doneItems.length === 0) return;
    setIsExportingZip(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (const it of doneItems) {
        const b64 = (it.cutoutSrc || "").split(",")[1];
        const fname = it.name.endsWith(".png") ? it.name : `${it.name}.png`;
        if (b64) zip.file(fname, b64, { base64: true });
      }
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `recortes-${doneItems.length}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    } finally {
      setIsExportingZip(false);
    }
  };

  const bgPreviewStyle: React.CSSProperties =
    bgMode === "white"
      ? { backgroundColor: "#ffffff" }
      : bgMode === "black"
      ? { backgroundColor: "#0a0a0a" }
      : bgMode === "bordo"
      ? { backgroundColor: "#3a0408" }
      : {
          backgroundImage:
            "linear-gradient(45deg, #262626 25%, transparent 25%), linear-gradient(-45deg, #262626 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #262626 75%), linear-gradient(-45deg, transparent 75%, #262626 75%)",
          backgroundSize: "24px 24px",
          backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0",
          backgroundColor: "#171717",
        };

  const doneCount = items.filter((it) => it.status === "done").length;
  const selectedCount = items.filter((it) => it.selected).length;
  const doneEncarteCount = items.filter((it) => it.status === "done" && it.productId).length;

  return (
    <div className="min-h-screen bg-[#0c0c0c] text-neutral-100 flex flex-col">
      {/* Header estilo PhotoRoom */}
      <header className="border-b border-neutral-800 bg-[#141414] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void navigate({ to: "/encarte-semanal" })}
            className="h-8 px-2.5 bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
            Voltar
          </Button>
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-purple-500 to-amber-500 flex items-center justify-center text-white shadow">
              <Scissors className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-black text-white tracking-wide flex items-center gap-2">
                Estúdio de Recorte IA
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40">
                  IS-Net / BiRefNet + rembg
                </span>
              </h1>
              <p className="text-[11px] text-neutral-400">
                Fotos do encarte pré-carregadas • Recorte apenas as que quiser e aplique de volta
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as RembgModelName)}
            className="h-8 rounded-lg bg-neutral-900 border border-neutral-700 px-2.5 text-xs text-amber-300 font-semibold"
            title="Modelo de IA para recorte"
          >
            <option value="isnet-general-use">IS-Net Produtos (Rápido)</option>
            <option value="u2net">U2-Net (Ultra Rápido)</option>
            <option value="birefnet-general">BiRefNet (Alta Precisão)</option>
          </select>

          {doneEncarteCount > 0 && (
            <Button
              type="button"
              size="sm"
              onClick={handleApplyToEncarte}
              className="h-8 bg-amber-500 hover:bg-amber-600 text-neutral-950 text-xs font-black"
            >
              <Check className="h-3.5 w-3.5 mr-1.5" />
              Aplicar no Encarte ({doneEncarteCount})
            </Button>
          )}

          {doneCount > 1 && (
            <Button
              type="button"
              size="sm"
              onClick={() => void handleDownloadZip()}
              disabled={isExportingZip}
              className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              {isExportingZip ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5 mr-1.5" />
              )}
              Baixar ZIP ({doneCount})
            </Button>
          )}
        </div>
      </header>

      {/* Corpo Principal */}
      <div className="flex-1 flex flex-col lg:flex-row gap-3 p-3 max-w-[1600px] w-full mx-auto">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => void handleFilesSelected(e.target.files)}
        />

        {/* Sidebar Esquerda: Seleção das Fotos do Encarte + Upload */}
        <aside className="w-full lg:w-80 shrink-0 bg-[#141414] border border-neutral-800 rounded-xl p-3 space-y-3">
          <div className="grid grid-cols-1 gap-2">
            <Button
              type="button"
              onClick={() => void handleRunSelectedBatch()}
              disabled={isBatchRunning || selectedCount === 0}
              className="w-full h-9 bg-gradient-to-r from-purple-600 to-amber-500 hover:from-purple-500 hover:to-amber-400 text-white font-bold text-xs shadow-md"
            >
              {isBatchRunning ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Scissors className="h-4 w-4 mr-2" />
              )}
              {isBatchRunning
                ? "Recortando selecionadas..."
                : `Remover Fundo (${selectedCount} selecionada${selectedCount !== 1 ? "s" : ""})`}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-8 bg-neutral-900 border-neutral-700 text-neutral-300 hover:text-white text-xs"
            >
              <Upload className="h-3.5 w-3.5 mr-1.5" />
              Subir Fotos Extras do PC
            </Button>
          </div>

          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-neutral-800">
            <button
              type="button"
              onClick={() => setItems((prev) => prev.map((it) => ({ ...it, selected: true })))}
              className="text-amber-300 hover:underline cursor-pointer font-semibold"
            >
              Marcar todas
            </button>
            <button
              type="button"
              onClick={() => setItems((prev) => prev.map((it) => ({ ...it, selected: false })))}
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              Desmarcar todas
            </button>
          </div>

          <div className="space-y-1.5 max-h-[500px] overflow-y-auto">
            <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
              <Layers className="h-3 w-3" />
              Fotos ({items.length})
            </p>
            {items.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center">
                Nenhuma foto no encarte ainda. Suba fotos ou carregue uma planilha no Encarte Semanal.
              </p>
            ) : (
              items.map((it) => (
                <div
                  key={it.id}
                  onClick={() => setSelectedId(it.id)}
                  className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
                    selectedItem?.id === it.id
                      ? "bg-neutral-800 border-purple-500/60"
                      : "bg-neutral-900/60 border-neutral-800 hover:bg-neutral-800/60"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={it.selected}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) => (x.id === it.id ? { ...x, selected: e.target.checked } : x))
                      )
                    }
                    className="accent-purple-500 shrink-0 cursor-pointer"
                  />
                  <img
                    src={it.cutoutSrc || it.originalSrc}
                    alt={it.name}
                    className="h-10 w-10 rounded object-contain bg-neutral-950 border border-neutral-800 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{it.name}</div>
                    <div className="text-[10px] flex items-center gap-1">
                      {it.status === "processing" ? (
                        <span className="text-amber-300 flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" /> Recortando...
                        </span>
                      ) : it.status === "done" ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> {it.engineUsed}
                        </span>
                      ) : it.status === "error" ? (
                        <span className="text-red-400">{it.error || "Erro"}</span>
                      ) : (
                        <span className="text-neutral-400">
                          {it.originalSrc.startsWith("data:image/png") ? "PNG" : "Com fundo"}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setItems((prev) => prev.filter((x) => x.id !== it.id));
                    }}
                    className="text-neutral-500 hover:text-red-400 p-1"
                    title="Remover da lista"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Área Central: Comparador Antes / Depois + Controles de Fundo */}
        <main className="flex-1 bg-[#141414] border border-neutral-800 rounded-xl p-4 flex flex-col justify-between gap-4">
          {!selectedItem ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFilesSelected(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 min-h-[420px] border-2 border-dashed border-neutral-700 hover:border-purple-400 rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer transition-colors bg-neutral-950/50"
            >
              <div className="h-14 w-14 rounded-2xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-300">
                <Scissors className="h-7 w-7" />
              </div>
              <p className="text-sm font-bold text-white">
                Arraste suas fotos aqui ou clique para selecionar
              </p>
              <p className="text-xs text-neutral-400 max-w-md text-center">
                Recorte automático com <strong>danielgatis/rembg</strong> e{" "}
                <strong>ZhengPeng7/BiRefNet</strong> preservando o interior da embalagem.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-neutral-400 mr-1">Fundo:</span>
                  {(
                    [
                      { id: "checker", label: "Transparente" },
                      { id: "white", label: "Branco" },
                      { id: "black", label: "Preto" },
                      { id: "bordo", label: "Bordô Cescom" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBgMode(opt.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        bgMode === opt.id
                          ? "bg-purple-600 text-white"
                          : "bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void processSingleImage(selectedItem.id, selectedItem.originalSrc, model)
                    }
                    disabled={selectedItem.status === "processing"}
                    className="h-8 bg-neutral-900 border-neutral-700 text-amber-300 hover:text-white text-xs"
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                    Recortar Esta
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleDownloadPng(selectedItem)}
                    disabled={!selectedItem.cutoutSrc}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-8"
                  >
                    <Download className="h-3.5 w-3.5 mr-1.5" />
                    Baixar PNG
                  </Button>
                </div>
              </div>

              <div
                style={bgPreviewStyle}
                className="relative flex-1 min-h-[420px] rounded-xl border border-neutral-800 overflow-hidden flex items-center justify-center select-none"
              >
                {selectedItem.status === "processing" && (
                  <div className="absolute inset-0 bg-black/60 z-30 flex flex-col items-center justify-center gap-2">
                    <Loader2 className="h-8 w-8 text-purple-400 animate-spin" />
                    <span className="text-xs font-bold text-white">
                      Recortando com {model}...
                    </span>
                  </div>
                )}

                <img
                  src={selectedItem.cutoutSrc || selectedItem.originalSrc}
                  alt="Recortada"
                  className="max-h-[500px] max-w-full object-contain pointer-events-none"
                />

                {selectedItem.cutoutSrc && (
                  <div
                    style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                    className="absolute inset-0 flex items-center justify-center bg-neutral-950/95 pointer-events-none"
                  >
                    <img
                      src={selectedItem.originalSrc}
                      alt="Original"
                      className="max-h-[500px] max-w-full object-contain"
                    />
                  </div>
                )}

                {selectedItem.cutoutSrc && (
                  <div
                    style={{ left: `${sliderPct}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)] z-20 pointer-events-none"
                  />
                )}
              </div>

              {selectedItem.cutoutSrc && (
                <div className="flex items-center gap-3 text-xs text-neutral-400">
                  <span className="font-semibold text-neutral-300">Original</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sliderPct}
                    onChange={(e) => setSliderPct(Number(e.target.value))}
                    className="flex-1 accent-purple-500 cursor-pointer"
                  />
                  <span className="font-semibold text-emerald-400">Sem Fundo</span>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
