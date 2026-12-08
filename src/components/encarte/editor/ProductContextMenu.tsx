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

/**
 * Abre uma imagem no PhotoCraft Desktop e monitora alterações salvas (Ctrl+S)
 * atualizando o produto automaticamente como Objeto Inteligente.
 */
export async function launchPhotoCraftSmartObject(params: {
  image: string;
  name?: string;
  onUpdated: (newDataUrl: string) => void;
  onStatus?: (msg: string) => void;
  onNotInstalled?: () => void;
}): Promise<() => void> {
  try {
    const res = await fetch("/api/photocraft/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: params.image, name: params.name }),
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
    params.onStatus?.("PhotoCraft aberto! Edite e salve (Ctrl+S) no PhotoCraft para atualizar aqui automaticamente.");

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
        if (pollData?.ok && pollData.updated && pollData.dataUrl) {
          params.onUpdated(pollData.dataUrl);
          params.onStatus?.("✅ Imagem atualizada do PhotoCraft (Objeto Inteligente)!");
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
