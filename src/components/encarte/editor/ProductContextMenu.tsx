import React, { useEffect } from "react";
import {
  ArrowUpToLine,
  ArrowDownToLine,
  ChevronUp,
  ChevronDown,
  ExternalLink,
  Sparkles,
  Paintbrush,
  Scissors,
  Copy,
  Trash2,
} from "lucide-react";

export interface ProductContextMenuProps {
  x: number;
  y: number;
  title?: string;
  hasImage?: boolean;
  onClose: () => void;
  onArrangeLayer: (action: "bringToFront" | "bringForward" | "sendBackward" | "sendToBack") => void;
  onOpenInPhotoCraft?: () => void;
  onRemoveBg?: () => void;
  onOpenRetouch?: () => void;
  onAutoHighlight?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
}

/**
 * Menu de contexto (botão direito) compartilhado entre Encarte Semanal e Encarte de Validade.
 * Permite ordenar camadas, abrir imagem no PhotoCraft Desktop como Objeto Inteligente e aplicar efeitos rápidos.
 */
export const ProductContextMenu: React.FC<ProductContextMenuProps> = ({
  x,
  y,
  title,
  hasImage = true,
  onClose,
  onArrangeLayer,
  onOpenInPhotoCraft,
  onRemoveBg,
  onOpenRetouch,
  onAutoHighlight,
  onDuplicate,
  onDelete,
}) => {
  useEffect(() => {
    const handleGlobalClick = () => onClose();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("click", handleGlobalClick);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("click", handleGlobalClick);
      window.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  const safeLeft =
    typeof window !== "undefined" ? Math.min(x, window.innerWidth - 260) : x;
  const safeTop =
    typeof window !== "undefined" ? Math.min(y, window.innerHeight - 360) : y;

  return (
    <div
      data-testid="product-context-menu"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: `${Math.max(8, safeLeft)}px`, top: `${Math.max(8, safeTop)}px` }}
      className="fixed z-[9999] w-60 rounded-lg border border-neutral-700 bg-[#1a1a1d] text-neutral-100 shadow-2xl py-1 text-xs select-none"
    >
      {title && (
        <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400 border-b border-neutral-800 truncate">
          {title}
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          onArrangeLayer("bringToFront");
          onClose();
        }}
        className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 flex items-center gap-2 cursor-pointer"
      >
        <ArrowUpToLine className="h-3.5 w-3.5 text-blue-300" />
        Trazer para Frente
      </button>
      <button
        type="button"
        onClick={() => {
          onArrangeLayer("bringForward");
          onClose();
        }}
        className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 flex items-center gap-2 cursor-pointer"
      >
        <ChevronUp className="h-3.5 w-3.5 text-blue-300" />
        Avançar uma Camada
      </button>
      <button
        type="button"
        onClick={() => {
          onArrangeLayer("sendBackward");
          onClose();
        }}
        className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 flex items-center gap-2 cursor-pointer"
      >
        <ChevronDown className="h-3.5 w-3.5 text-blue-300" />
        Recuar uma Camada
      </button>
      <button
        type="button"
        onClick={() => {
          onArrangeLayer("sendToBack");
          onClose();
        }}
        className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 flex items-center gap-2 cursor-pointer"
      >
        <ArrowDownToLine className="h-3.5 w-3.5 text-blue-300" />
        Enviar para Trás
      </button>

      <div className="my-1 border-t border-neutral-800" />

      {onOpenInPhotoCraft && (
        <button
          type="button"
          disabled={!hasImage}
          onClick={() => {
            onOpenInPhotoCraft();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left hover:bg-purple-600/30 text-purple-200 font-semibold flex items-center gap-2 disabled:opacity-40 cursor-pointer"
        >
          <ExternalLink className="h-3.5 w-3.5 text-purple-300" />
          Abrir no PhotoCraft (Obj. Inteligente)
        </button>
      )}
      {onRemoveBg && (
        <button
          type="button"
          disabled={!hasImage}
          onClick={() => {
            onRemoveBg();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left hover:bg-amber-600/25 text-amber-200 flex items-center gap-2 disabled:opacity-40 cursor-pointer"
        >
          <Scissors className="h-3.5 w-3.5 text-amber-300" />
          Remover Fundo (IA)
        </button>
      )}
      {onOpenRetouch && (
        <button
          type="button"
          disabled={!hasImage}
          onClick={() => {
            onOpenRetouch();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 flex items-center gap-2 disabled:opacity-40 cursor-pointer"
        >
          <Paintbrush className="h-3.5 w-3.5 text-cyan-300" />
          Máscara / Borracha na Foto
        </button>
      )}
      {onAutoHighlight && (
        <button
          type="button"
          onClick={() => {
            onAutoHighlight();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left hover:bg-amber-600/25 flex items-center gap-2 cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          Auto-Destaque PhotoCraft
        </button>
      )}

      {(onDuplicate || onDelete) && <div className="my-1 border-t border-neutral-800" />}

      {onDuplicate && (
        <button
          type="button"
          onClick={() => {
            onDuplicate();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left hover:bg-neutral-800 flex items-center gap-2 cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5 text-neutral-300" />
          Duplicar
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          onClick={() => {
            onDelete();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left hover:bg-rose-600/30 text-rose-300 flex items-center gap-2 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5 text-rose-400" />
          Remover / Excluir
        </button>
      )}
    </div>
  );
};

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function loadDrawableImage(src: string): Promise<HTMLImageElement> {
  const loadOnce = (url: string, withCors: boolean) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (withCors && /^https?:\/\//i.test(url)) {
        img.crossOrigin = "anonymous";
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Falha ao carregar imagem."));
      img.src = url;
    });

  try {
    return await loadOnce(src, true);
  } catch {
    if (/^https?:\/\//i.test(src)) {
      const res = await fetch(`/api/photocraft/fetch-image?url=${encodeURIComponent(src)}`);
      const data = await res.json().catch(() => null);
      if (data?.ok && data.dataUrl) {
        return await loadOnce(data.dataUrl, false);
      }
    }
    throw new Error("Não foi possível carregar a imagem.");
  }
}

async function buildPsdBase64FromImage(imageSrc: string): Promise<string | undefined> {
  if (typeof document === "undefined") return undefined;
  try {
    const img = await loadDrawableImage(imageSrc);
    const width = Math.max(1, img.naturalWidth || img.width || 1);
    const height = Math.max(1, img.naturalHeight || img.height || 1);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, width, height);

    const { writePsd } = await import("ag-psd");
    const buffer = writePsd({
      width,
      height,
      channels: 4,
      bitsPerChannel: 8,
      colorMode: 3,
      canvas,
      children: [{ name: "Produto", canvas }],
    });
    return arrayBufferToBase64(buffer);
  } catch {
    return undefined;
  }
}

async function psdBase64ToPngDataUrl(psdBase64: string): Promise<string | null> {
  if (typeof document === "undefined") return null;
  try {
    const { readPsd } = await import("ag-psd");
    const bytes = base64ToUint8Array(psdBase64);
    const psd = readPsd(bytes);
    if (psd.canvas) {
      return psd.canvas.toDataURL("image/png");
    }
    if (psd.width && psd.height && psd.children?.length) {
      const out = document.createElement("canvas");
      out.width = psd.width;
      out.height = psd.height;
      const ctx = out.getContext("2d");
      if (ctx) {
        for (const layer of psd.children) {
          if (layer.hidden || !layer.canvas) continue;
          ctx.save();
          ctx.globalAlpha = layer.opacity ?? 1;
          ctx.drawImage(layer.canvas, layer.left ?? 0, layer.top ?? 0);
          ctx.restore();
        }
        return out.toDataURL("image/png");
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Abre uma imagem como PSD no PhotoCraft Desktop (Objeto Inteligente) e monitora
 * alterações salvas (Ctrl+S) sem abrir "Salvar como", atualizando o encarte automaticamente.
 */
export async function launchPhotoCraftSmartObject(params: {
  image: string;
  name?: string;
  onUpdated: (newDataUrl: string) => void;
  onStatus?: (msg: string) => void;
  onNotInstalled?: () => void;
}): Promise<() => void> {
  try {
    const psdBase64 = await buildPsdBase64FromImage(params.image);
    const res = await fetch("/api/photocraft/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: params.image, psdBase64, name: params.name }),
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok) {
      if (data?.reason === "not_installed") {
        params.onStatus?.("PhotoCraft Desktop não encontrado neste servidor — abrindo editor interno.");
        params.onNotInstalled?.();
      } else {
        params.onStatus?.(data?.error || "Não foi possível abrir no PhotoCraft.");
      }
      return () => {};
    }

    const sessionId = String(data.sessionId);
    params.onStatus?.("PhotoCraft aberto! Edite (camadas/máscara) e dê Ctrl+S para atualizar aqui automaticamente.");

    let stopped = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };

    const startedAt = Date.now();
    timer = setInterval(async () => {
      if (stopped) return;
      if (Date.now() - startedAt > 10 * 60 * 1000) {
        stop();
        return;
      }
      try {
        const pollRes = await fetch(`/api/photocraft/poll?sessionId=${encodeURIComponent(sessionId)}`);
        const pollData = await pollRes.json().catch(() => null);
        if (pollData?.ok && pollData.updated) {
          if (pollData.dataUrl) {
            params.onUpdated(pollData.dataUrl);
            params.onStatus?.("✅ Imagem atualizada do PhotoCraft (Objeto Inteligente)!");
          } else if (pollData.psdBase64) {
            const newDataUrl = await psdBase64ToPngDataUrl(pollData.psdBase64);
            if (newDataUrl) {
              params.onUpdated(newDataUrl);
              params.onStatus?.("✅ Imagem atualizada do PhotoCraft (Objeto Inteligente)!");
            }
          }
        }
      } catch {
        /* ignora falha momentânea de rede */
      }
    }, 1500);

    return stop;
  } catch {
    params.onNotInstalled?.();
    return () => {};
  }
}
