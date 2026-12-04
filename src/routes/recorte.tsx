import React, { useState, useRef } from "react";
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  removePhotoBackgroundWithRembg,
  removePhotoBackgroundWithLocalAi,
  type RembgModelName,
} from "@/lib/encarte-semanal-photos";
import { removeWhiteBackground } from "@/lib/colecoes-image-processor";

export const Route = createFileRoute("/recorte")({
  component: RecorteStudioPage,
});

interface RecorteItem {
  id: string;
  name: string;
  originalSrc: string;
  cutoutSrc?: string;
  status: "processing" | "done" | "error";
  engineUsed?: string;
  error?: string;
}

type PreviewBgMode = "checker" | "white" | "black" | "bordo";

function RecorteStudioPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [model, setModel] = useState<RembgModelName>("birefnet-general");
  const [items, setItems] = useState<RecorteItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sliderPct, setSliderPct] = useState<number>(50);
  const [bgMode, setBgMode] = useState<PreviewBgMode>("checker");
  const [isExportingZip, setIsExportingZip] = useState(false);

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
    a.download = item.name;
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
        if (b64) zip.file(it.name, b64, { base64: true });
      }
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `recortes-birefnet-${doneItems.length}.zip`;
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
                  BiRefNet + rembg
                </span>
              </h1>
              <p className="text-[11px] text-neutral-400">
                Remoção de fundo ilimitada sem cota e sem marca d&apos;água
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
            <option value="birefnet-general">BiRefNet (Alta Precisão)</option>
            <option value="isnet-general-use">IS-Net (Produtos &amp; Embalagens)</option>
            <option value="u2net">U2-Net (Rápido)</option>
          </select>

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

        {/* Sidebar Esquerda: Upload + Fila */}
        <aside className="w-full lg:w-72 shrink-0 bg-[#141414] border border-neutral-800 rounded-xl p-3 space-y-3">
          <Button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full h-10 bg-gradient-to-r from-purple-600 to-amber-500 hover:from-purple-500 hover:to-amber-400 text-white font-bold text-xs shadow-md"
          >
            <Upload className="h-4 w-4 mr-2" />
            Subir Foto(s) para Recortar
          </Button>

          {selectedItem && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void processSingleImage(selectedItem.id, selectedItem.originalSrc, model)
              }
              disabled={selectedItem.status === "processing"}
              className="w-full h-8 bg-neutral-900 border-neutral-700 text-amber-300 hover:text-white text-xs"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1.5" />
              Reprocessar com {model}
            </Button>
          )}

          <div className="space-y-1.5 max-h-[520px] overflow-y-auto pt-2 border-t border-neutral-800">
            <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
              <Layers className="h-3 w-3" />
              Fila de Recortes ({items.length})
            </p>
            {items.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center">
                Envie uma ou várias fotos para recortar com BiRefNet.
              </p>
            ) : (
              items.map((it) => (
                <div
                  key={it.id}
                  onClick={() => setSelectedId(it.id)}
                  className={`flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                    selectedItem?.id === it.id
                      ? "bg-neutral-800 border-purple-500/60"
                      : "bg-neutral-900/60 border-neutral-800 hover:bg-neutral-800/60"
                  }`}
                >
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
                      ) : (
                        <span className="text-red-400">{it.error || "Erro"}</span>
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
                    title="Remover"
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
                Recorte automático com <strong>ZhengPeng7/BiRefNet</strong> e{" "}
                <strong>danielgatis/rembg</strong> em alta definição e PNG transparente.
              </p>
            </div>
          ) : (
            <>
              {/* Barra de Fundo e Ação */}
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

                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleDownloadPng(selectedItem)}
                  disabled={!selectedItem.cutoutSrc}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-8"
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" />
                  Baixar PNG Sem Fundo
                </Button>
              </div>

              {/* Comparador Antes / Depois */}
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

                {/* Imagem Recortada (Direita / Base) */}
                <img
                  src={selectedItem.cutoutSrc || selectedItem.originalSrc}
                  alt="Recortada"
                  className="max-h-[500px] max-w-full object-contain pointer-events-none"
                />

                {/* Imagem Original (Esquerda, recortada pelo slider) */}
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

                {/* Linha divisória do slider */}
                {selectedItem.cutoutSrc && (
                  <div
                    style={{ left: `${sliderPct}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)] z-20 pointer-events-none"
                  />
                )}
              </div>

              {/* Controle do Slider Antes / Depois */}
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
