import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  MousePointer2,
  Move,
  BoxSelect,
  Paintbrush,
  Eraser,
  ZoomIn,
  Eye,
  EyeOff,
  Undo2,
  RotateCcw,
  AlignCenterHorizontal,
  AlignCenterVertical,
  Sparkles,
  Download,
  Layers,
  Check,
  Loader2,
  Trash2,
  Crop,
  ChevronDown,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  removePhotoBackgroundWithRembg,
  removePhotoBackgroundWithLocalAi,
  segmentSubjectMaskFromUrl,
} from "@/lib/encarte-semanal-photos";

export type PhotoCraftTool = "move" | "select" | "mask" | "eraser" | "zoom";
export type PhotoCraftViewMode = "split" | "cutout" | "mask-overlay" | "side-by-side";
export type PhotoCraftBgMode = "checker" | "white" | "black" | "bordo";

interface Props {
  originalSrc: string;
  cutoutSrc?: string;
  isProcessing: boolean;
  bgMode: PhotoCraftBgMode;
  onChangeBgMode: (mode: PhotoCraftBgMode) => void;
  onRunAiCutout: () => void;
  onUpdateCutout: (dataUrl: string) => void;
  onDownloadPng: () => void;
  onUploadMore: () => void;
  initialTool?: PhotoCraftTool;
  autoSelectSubject?: boolean;
}

interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CANVAS_SIZE = 720;

export const RecortePhotoCraftEditor: React.FC<Props> = ({
  originalSrc,
  cutoutSrc,
  isProcessing,
  bgMode,
  onChangeBgMode,
  onRunAiCutout,
  onUpdateCutout,
  onDownloadPng,
  onUploadMore,
  initialTool = "move",
  autoSelectSubject = false,
}) => {
  const [tool, setTool] = useState<PhotoCraftTool>(initialTool);
  const [viewMode, setViewMode] = useState<PhotoCraftViewMode>("cutout");
  const [showTransformControls, setShowTransformControls] = useState<boolean>(true);
  const [autoSelectLayer, setAutoSelectLayer] = useState<"camada" | "grupo">("camada");
  const [activeLayer, setActiveLayer] = useState<"cutout" | "mask" | "original">("cutout");
  const [layerVisible, setLayerVisible] = useState({ cutout: true, mask: false, original: false });
  const [cutoutOpacity, setCutoutOpacity] = useState<number>(100);
  const [brushSize, setBrushSize] = useState<number>(28);
  const [maskPaintMode, setMaskPaintMode] = useState<"restore" | "erase">("restore");
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [splitPct, setSplitPct] = useState<number>(50);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [objectLocator, setObjectLocator] = useState<boolean>(true);
  const [isSelectingSubject, setIsSelectingSubject] = useState<boolean>(false);

  // Transform state for Move tool
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [layerScale, setLayerScale] = useState<number>(1);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [hasPixelSelection, setHasPixelSelection] = useState<boolean>(false);

  // Offscreen working canvas for pixel editing (Eraser + Mask Restore) + Undo stack
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const selectionMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const selectionOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const autoSelectTriggeredRef = useRef<boolean>(false);
  const lastCommittedCutoutRef = useRef<string | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const [undoCount, setUndoCount] = useState(0);

  const imgBoxRef = useRef<{ x: number; y: number; w: number; h: number }>({
    x: 60,
    y: 60,
    w: 600,
    h: 600,
  });

  const dragRef = useRef<{
    mode: "move" | "resize" | "draw" | "select";
    startX: number;
    startY: number;
    startOffX: number;
    startOffY: number;
    startScale: number;
    lastDrawX: number;
    lastDrawY: number;
  } | null>(null);

  const loadImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const clean = src.trim();
      const proxied = /^https?:\/\//i.test(clean)
        ? `/api/proxy-image?url=${encodeURIComponent(clean)}`
        : clean;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => {
        if (proxied !== clean) {
          const fallback = new Image();
          fallback.crossOrigin = "anonymous";
          fallback.onload = () => resolve(fallback);
          fallback.onerror = reject;
          fallback.src = clean;
        } else {
          reject(new Error("Falha ao carregar imagem"));
        }
      };
      img.src = proxied;
    });

  // Render display canvas from workCanvas + origCanvas + viewMode + transform
  const renderDisplay = useCallback(() => {
    const canvas = displayCanvasRef.current;
    const work = workCanvasRef.current;
    const orig = origCanvasRef.current;
    if (!canvas || !work) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    const drawTransformed = (source: HTMLCanvasElement, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      const cx = CANVAS_SIZE / 2 + offset.x;
      const cy = CANVAS_SIZE / 2 + offset.y;
      ctx.translate(cx, cy);
      ctx.scale(layerScale, layerScale);
      ctx.drawImage(source, -CANVAS_SIZE / 2, -CANVAS_SIZE / 2);
      ctx.restore();
    };

    if (viewMode === "side-by-side" && orig) {
      if (layerVisible.original || true) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, CANVAS_SIZE / 2, CANVAS_SIZE);
        ctx.clip();
        ctx.drawImage(orig, 0, 0, CANVAS_SIZE / 2, CANVAS_SIZE);
        ctx.restore();
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(CANVAS_SIZE / 2, 0, CANVAS_SIZE / 2, CANVAS_SIZE);
      ctx.clip();
      if (layerVisible.cutout) {
        ctx.drawImage(work, CANVAS_SIZE / 2, 0, CANVAS_SIZE / 2, CANVAS_SIZE);
      }
      ctx.restore();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(CANVAS_SIZE / 2, 0);
      ctx.lineTo(CANVAS_SIZE / 2, CANVAS_SIZE);
      ctx.stroke();
    } else {
      if (orig && (layerVisible.original || viewMode === "mask-overlay")) {
        drawTransformed(orig, viewMode === "mask-overlay" ? 0.45 : 1);
      }

      if (layerVisible.cutout) {
        drawTransformed(work, cutoutOpacity / 100);
      }

      if (viewMode === "mask-overlay" || layerVisible.mask) {
        // Rubylith mask tint over transparent pixels
        ctx.save();
        ctx.fillStyle = "rgba(239, 68, 68, 0.28)";
        ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        ctx.globalCompositeOperation = "destination-over";
        ctx.restore();
      }

      if (viewMode === "split" && orig && cutoutSrc) {
        const splitX = (CANVAS_SIZE * splitPct) / 100;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, CANVAS_SIZE);
        ctx.clip();
        ctx.fillStyle = "#0a0a0a";
        ctx.fillRect(0, 0, splitX, CANVAS_SIZE);
        drawTransformed(orig, 1);
        ctx.restore();

        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, CANVAS_SIZE);
        ctx.stroke();
      }
    }

    // Transform bounding box
    if (showTransformControls && tool === "move" && viewMode !== "side-by-side") {
      const b = imgBoxRef.current;
      const cx = CANVAS_SIZE / 2 + offset.x;
      const cy = CANVAS_SIZE / 2 + offset.y;
      const bx = cx + (b.x - CANVAS_SIZE / 2) * layerScale;
      const by = cy + (b.y - CANVAS_SIZE / 2) * layerScale;
      const bw = b.w * layerScale;
      const bh = b.h * layerScale;

      ctx.save();
      ctx.strokeStyle = "#3b82f6";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, bw, bh);
      const handles = [
        [bx, by],
        [bx + bw, by],
        [bx, by + bh],
        [bx + bw, by + bh],
      ];
      for (const [hx, hy] of handles) {
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#2563eb";
        ctx.fillRect(hx - 4, hy - 4, 8, 8);
        ctx.strokeRect(hx - 4, hy - 4, 8, 8);
      }
      ctx.restore();
    }

    // Pixel selection mask overlay (contorno + área externa sombreada antes de aplicar máscara)
    if (hasPixelSelection && selectionOverlayCanvasRef.current) {
      drawTransformed(selectionOverlayCanvasRef.current, 1);
    }

    // Selection marquee (retângulo arrastado manualmente antes da detecção)
    if (!hasPixelSelection && selection && selection.w > 2 && selection.h > 2) {
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(selection.x, selection.y, selection.w, selection.h);
      ctx.strokeStyle = "#3b82f6";
      ctx.lineDashOffset = 5;
      ctx.strokeRect(selection.x, selection.y, selection.w, selection.h);
      ctx.restore();
    }
  }, [offset, layerScale, viewMode, layerVisible, cutoutOpacity, splitPct, showTransformControls, tool, selection, hasPixelSelection, cutoutSrc]);

  // Initialize offscreen canvases when image changes (skip self-triggered cutoutSrc updates)
  useEffect(() => {
    if (cutoutSrc && cutoutSrc === lastCommittedCutoutRef.current) {
      return;
    }
    autoSelectTriggeredRef.current = false;
    let active = true;
    const init = async () => {
      try {
        const [origImg, workImg] = await Promise.all([
          loadImage(originalSrc),
          loadImage(cutoutSrc || originalSrc),
        ]);
        if (!active) return;

        const pad = 48;
        const maxDim = CANVAS_SIZE - pad * 2;
        const scale = Math.min(maxDim / origImg.naturalWidth, maxDim / origImg.naturalHeight, 1);
        const w = Math.round(origImg.naturalWidth * scale);
        const h = Math.round(origImg.naturalHeight * scale);
        const x = Math.round((CANVAS_SIZE - w) / 2);
        const y = Math.round((CANVAS_SIZE - h) / 2);
        imgBoxRef.current = { x, y, w, h };

        const origC = document.createElement("canvas");
        origC.width = CANVAS_SIZE;
        origC.height = CANVAS_SIZE;
        origC.getContext("2d")?.drawImage(origImg, x, y, w, h);
        origCanvasRef.current = origC;

        const workC = document.createElement("canvas");
        workC.width = CANVAS_SIZE;
        workC.height = CANVAS_SIZE;
        workC.getContext("2d")?.drawImage(workImg, x, y, w, h);
        workCanvasRef.current = workC;

        undoStackRef.current = [];
        setUndoCount(0);
        setOffset({ x: 0, y: 0 });
        setLayerScale(1);
        selectionMaskCanvasRef.current = null;
        selectionOverlayCanvasRef.current = null;
        setHasPixelSelection(false);
        setSelection(null);
        renderDisplay();
        if (autoSelectSubject && !autoSelectTriggeredRef.current) {
          autoSelectTriggeredRef.current = true;
          setTool("select");
          void handleSelectSubject();
        }
      } catch {
        /* ignore load failure */
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [originalSrc, cutoutSrc]);

  useEffect(() => {
    renderDisplay();
  }, [renderDisplay]);

  const pushUndo = () => {
    const work = workCanvasRef.current;
    if (!work) return;
    const ctx = work.getContext("2d");
    if (!ctx) return;
    undoStackRef.current = [...undoStackRef.current.slice(-19), ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE)];
    setUndoCount(undoStackRef.current.length);
  };

  const commitWorkCanvasToParent = () => {
    const work = workCanvasRef.current;
    if (!work) return;
    const b = imgBoxRef.current;
    const out = document.createElement("canvas");
    out.width = b.w;
    out.height = b.h;
    out.getContext("2d")?.drawImage(work, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    const dataUrl = out.toDataURL("image/png");
    lastCommittedCutoutRef.current = dataUrl;
    onUpdateCutout(dataUrl);
  };

  const handleUndo = () => {
    const work = workCanvasRef.current;
    const prev = undoStackRef.current.pop();
    if (!work || !prev) return;
    work.getContext("2d")?.putImageData(prev, 0, 0);
    setUndoCount(undoStackRef.current.length);
    renderDisplay();
    commitWorkCanvasToParent();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && key === "z") {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && key === "d") || e.key === "Escape") {
        clearSelection();
        return;
      }
      if (mod && e.shiftKey && key === "i" && hasPixelSelection) {
        e.preventDefault();
        invertPixelSelection();
        return;
      }
      if (!mod && !e.altKey) {
        if (key === "v") setTool("move");
        else if (key === "w") setTool("select");
        else if (key === "b") setTool("mask");
        else if (key === "e") setTool("eraser");
        else if (key === "z") setTool("zoom");
        else if (key === "x") setMaskPaintMode((m) => (m === "restore" ? "erase" : "restore"));
        else if (e.key === "[") setBrushSize((s) => Math.max(6, s - 4));
        else if (e.key === "]") setBrushSize((s) => Math.min(80, s + 4));
        else if ((e.key === "Delete" || e.key === "Backspace") && (hasPixelSelection || (selection && selection.w > 4))) {
          e.preventDefault();
          if (hasPixelSelection) applyMaskFromSelection("erase");
          else applySelectionAction("erase");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection, hasPixelSelection]);

  const canvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_SIZE;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_SIZE;
    return { x, y };
  };

  const toWorkCoords = (cx: number, cy: number) => ({
    x: (cx - (CANVAS_SIZE / 2 + offset.x)) / layerScale + CANVAS_SIZE / 2,
    y: (cy - (CANVAS_SIZE / 2 + offset.y)) / layerScale + CANVAS_SIZE / 2,
  });

  const paintBrushAt = (x1: number, y1: number, x2: number, y2: number, mode: "erase" | "restore") => {
    const work = workCanvasRef.current;
    const orig = origCanvasRef.current;
    if (!work) return;
    const ctx = work.getContext("2d");
    if (!ctx) return;

    const p1 = toWorkCoords(x1, y1);
    const p2 = toWorkCoords(x2, y2);
    const radius = (brushSize / 2) / layerScale;

    if (mode === "erase") {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = radius * 2;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    } else if (orig) {
      const steps = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / Math.max(2, radius * 0.3)));
      for (let i = 0; i <= steps; i++) {
        const px = p1.x + ((p2.x - p1.x) * i) / steps;
        const py = p1.y + ((p2.y - p1.y) * i) / steps;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(orig, 0, 0);
        ctx.restore();
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === "zoom") {
      setZoomPct((z) => (z === 100 ? 150 : z === 150 ? 75 : 100));
      return;
    }
    const { x, y } = canvasCoords(e);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === "move") {
      const b = imgBoxRef.current;
      const cx = CANVAS_SIZE / 2 + offset.x;
      const cy = CANVAS_SIZE / 2 + offset.y;
      const brX = cx + (b.x + b.w - CANVAS_SIZE / 2) * layerScale;
      const brY = cy + (b.y + b.h - CANVAS_SIZE / 2) * layerScale;
      const nearCorner = showTransformControls && Math.hypot(x - brX, y - brY) < 18;
      dragRef.current = {
        mode: nearCorner ? "resize" : "move",
        startX: x,
        startY: y,
        startOffX: offset.x,
        startOffY: offset.y,
        startScale: layerScale,
        lastDrawX: x,
        lastDrawY: y,
      };
    } else if (tool === "select") {
      selectionMaskCanvasRef.current = null;
      selectionOverlayCanvasRef.current = null;
      setHasPixelSelection(false);
      setSelection({ x, y, w: 0, h: 0 });
      dragRef.current = {
        mode: "select",
        startX: x,
        startY: y,
        startOffX: 0,
        startOffY: 0,
        startScale: 1,
        lastDrawX: x,
        lastDrawY: y,
      };
    } else if (tool === "eraser" || tool === "mask") {
      pushUndo();
      const mode = tool === "eraser" ? "erase" : maskPaintMode;
      paintBrushAt(x, y, x, y, mode);
      renderDisplay();
      dragRef.current = {
        mode: "draw",
        startX: x,
        startY: y,
        startOffX: 0,
        startOffY: 0,
        startScale: 1,
        lastDrawX: x,
        lastDrawY: y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const { x, y } = canvasCoords(e);

    if (d.mode === "move") {
      setOffset({ x: d.startOffX + (x - d.startX), y: d.startOffY + (y - d.startY) });
    } else if (d.mode === "resize") {
      const delta = (x - d.startX + (y - d.startY)) / 260;
      setLayerScale(Math.max(0.25, Math.min(2.5, Number((d.startScale + delta).toFixed(2)))));
    } else if (d.mode === "select") {
      setSelection({
        x: Math.min(d.startX, x),
        y: Math.min(d.startY, y),
        w: Math.abs(x - d.startX),
        h: Math.abs(y - d.startY),
      });
    } else if (d.mode === "draw") {
      const mode = tool === "eraser" ? "erase" : maskPaintMode;
      paintBrushAt(d.lastDrawX, d.lastDrawY, x, y, mode);
      d.lastDrawX = x;
      d.lastDrawY = y;
      renderDisplay();
    }
  };

  const clearSelection = () => {
    selectionMaskCanvasRef.current = null;
    selectionOverlayCanvasRef.current = null;
    setHasPixelSelection(false);
    setSelection(null);
  };

  const rebuildSelectionOverlay = () => {
    const mask = selectionMaskCanvasRef.current;
    if (!mask) {
      selectionOverlayCanvasRef.current = null;
      return;
    }
    const mCtx = mask.getContext("2d");
    if (!mCtx) return;
    const src = mCtx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
    const ov = document.createElement("canvas");
    ov.width = CANVAS_SIZE;
    ov.height = CANVAS_SIZE;
    const oCtx = ov.getContext("2d");
    if (!oCtx) return;
    const out = oCtx.createImageData(CANVAS_SIZE, CANVAS_SIZE);
    const dst = out.data;
    const b = imgBoxRef.current;
    const x0 = Math.max(0, b.x);
    const y0 = Math.max(0, b.y);
    const x1 = Math.min(CANVAS_SIZE, b.x + b.w);
    const y1 = Math.min(CANVAS_SIZE, b.y + b.h);

    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * CANVAS_SIZE + x) * 4;
        const inside = src[idx + 3] >= 128;
        if (!inside) {
          // Área NÃO selecionada fica levemente escurecida em azul-violeta para destacar o assunto selecionado
          dst[idx] = 15;
          dst[idx + 1] = 23;
          dst[idx + 2] = 42;
          dst[idx + 3] = 120;
          continue;
        }
        const left = x > x0 ? src[idx - 4 + 3] >= 128 : false;
        const right = x + 1 < x1 ? src[idx + 4 + 3] >= 128 : false;
        const up = y > y0 ? src[((y - 1) * CANVAS_SIZE + x) * 4 + 3] >= 128 : false;
        const down = y + 1 < y1 ? src[((y + 1) * CANVAS_SIZE + x) * 4 + 3] >= 128 : false;
        if (!left || !right || !up || !down) {
          // Contorno estilo formigas marchando (alternando branco e azul-ciano)
          const dash = ((x + y) >> 3) & 1;
          dst[idx] = dash ? 255 : 59;
          dst[idx + 1] = dash ? 255 : 130;
          dst[idx + 2] = 246;
          dst[idx + 3] = 255;
        }
      }
    }
    oCtx.putImageData(out, 0, 0);
    selectionOverlayCanvasRef.current = ov;
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d?.mode === "draw") {
      commitWorkCanvasToParent();
    } else if (d?.mode === "select" && objectLocator && selection && selection.w > 16 && selection.h > 16) {
      void handleAiCutoutSelection(selection);
    }
  };

  const applySelectionAction = (action: "keep" | "erase") => {
    if (hasPixelSelection) {
      applyMaskFromSelection(action);
      return;
    }
    const work = workCanvasRef.current;
    if (!work || !selection || selection.w < 4 || selection.h < 4) return;
    pushUndo();
    const ctx = work.getContext("2d");
    if (!ctx) return;

    const tl = toWorkCoords(selection.x, selection.y);
    const br = toWorkCoords(selection.x + selection.w, selection.y + selection.h);
    const sx = tl.x;
    const sy = tl.y;
    const sw = br.x - tl.x;
    const sh = br.y - tl.y;

    if (action === "erase") {
      ctx.clearRect(sx, sy, sw, sh);
    } else {
      const snap = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      const tmp = document.createElement("canvas");
      tmp.width = CANVAS_SIZE;
      tmp.height = CANVAS_SIZE;
      tmp.getContext("2d")?.putImageData(snap, 0, 0);
      ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      ctx.drawImage(tmp, sx, sy, sw, sh, sx, sy, sw, sh);
    }
    clearSelection();
    renderDisplay();
    commitWorkCanvasToParent();
  };

  const detectAlphaBounds = (ctx: CanvasRenderingContext2D): SelectionRect | null => {
    const data = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
    let minX = CANVAS_SIZE;
    let minY = CANVAS_SIZE;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < CANVAS_SIZE; y++) {
      for (let x = 0; x < CANVAS_SIZE; x++) {
        if (data[(y * CANVAS_SIZE + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  };

  // Detecção instantânea (<15ms) para fotos com fundo transparente ou fundo sólido/branco de estúdio
  const tryInstantBorderSubjectMask = (): HTMLCanvasElement | null => {
    const orig = origCanvasRef.current;
    if (!orig) return null;
    const oCtx = orig.getContext("2d");
    if (!oCtx) return null;
    const b = imgBoxRef.current;
    if (b.w < 8 || b.h < 8) return null;

    const imgData = oCtx.getImageData(b.x, b.y, b.w, b.h);
    const data = imgData.data;
    const w = b.w;
    const h = b.h;

    const sampleAt = (sx: number, sy: number) => {
      const idx = (sy * w + sx) * 4;
      return [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]] as const;
    };

    const corners = [
      sampleAt(1, 1),
      sampleAt(w - 2, 1),
      sampleAt(1, h - 2),
      sampleAt(w - 2, h - 2),
    ];

    // Caso A: já possui fundo transparente
    const transparentCorners = corners.filter((c) => c[3] < 64).length;
    if (transparentCorners >= 3) {
      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = CANVAS_SIZE;
      maskCanvas.height = CANVAS_SIZE;
      const mCtx = maskCanvas.getContext("2d");
      if (!mCtx) return null;
      const out = mCtx.createImageData(w, h);
      let fgCount = 0;
      for (let i = 0; i < w * h; i++) {
        const a = data[i * 4 + 3];
        if (a >= 128) fgCount++;
        out.data[i * 4] = 255;
        out.data[i * 4 + 1] = 255;
        out.data[i * 4 + 2] = 255;
        out.data[i * 4 + 3] = a >= 128 ? 255 : 0;
      }
      if (fgCount < 20 || fgCount > w * h * 0.98) return null;
      mCtx.putImageData(out, b.x, b.y);
      return maskCanvas;
    }

    // Caso B: fundo sólido/branco conectado às bordas (ex: fotos de catálogo Cescom)
    const opaqueCorners = corners.filter((c) => c[3] >= 200);
    if (opaqueCorners.length < 3) return null;
    const ref = opaqueCorners[0];
    const similarCorners = opaqueCorners.filter(
      (c) => Math.abs(c[0] - ref[0]) + Math.abs(c[1] - ref[1]) + Math.abs(c[2] - ref[2]) <= 45
    );
    if (similarCorners.length < 3) return null;

    const bgR = Math.round(similarCorners.reduce((s, c) => s + c[0], 0) / similarCorners.length);
    const bgG = Math.round(similarCorners.reduce((s, c) => s + c[1], 0) / similarCorners.length);
    const bgB = Math.round(similarCorners.reduce((s, c) => s + c[2], 0) / similarCorners.length);

    // BFS flood-fill a partir de todas as 4 bordas (preserva áreas brancas internas do rótulo!)
    const total = w * h;
    const isBg = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;
    const tol = 58; // soma |dR|+|dG|+|dB|

    const trySeed = (x: number, y: number) => {
      const p = y * w + x;
      if (isBg[p]) return;
      const idx = p * 4;
      if (data[idx + 3] < 128) {
        isBg[p] = 1;
        queue[tail++] = p;
        return;
      }
      const dist =
        Math.abs(data[idx] - bgR) +
        Math.abs(data[idx + 1] - bgG) +
        Math.abs(data[idx + 2] - bgB);
      if (dist <= tol) {
        isBg[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      trySeed(x, 0);
      trySeed(x, h - 1);
    }
    for (let y = 1; y < h - 1; y++) {
      trySeed(0, y);
      trySeed(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) trySeed(x - 1, y);
      if (x + 1 < w) trySeed(x + 1, y);
      if (y > 0) trySeed(x, y - 1);
      if (y + 1 < h) trySeed(x, y + 1);
    }

    const fgCount = total - tail;
    // Se removeu quase tudo ou quase nada, deixa para a IA segmentar
    if (fgCount < total * 0.03 || fgCount > total * 0.97) return null;

    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = CANVAS_SIZE;
    maskCanvas.height = CANVAS_SIZE;
    const mCtx = maskCanvas.getContext("2d");
    if (!mCtx) return null;
    const out = mCtx.createImageData(w, h);
    for (let i = 0; i < total; i++) {
      out.data[i * 4] = 255;
      out.data[i * 4 + 1] = 255;
      out.data[i * 4 + 2] = 255;
      out.data[i * 4 + 3] = isBg[i] ? 0 : 255;
    }
    mCtx.putImageData(out, b.x, b.y);
    return maskCanvas;
  };

  // Passo 1 (estilo PhotoCraft): Seleciona o assunto gerando apenas a máscara de seleção, SEM remover o fundo ainda
  const handleSelectSubject = async () => {
    setIsSelectingSubject(true);
    try {
      setLayerVisible((v) => (v.cutout ? v : { ...v, cutout: true }));
      const instantMask = tryInstantBorderSubjectMask();
      if (instantMask) {
        selectionMaskCanvasRef.current = instantMask;
        rebuildSelectionOverlay();
        setHasPixelSelection(true);
        const mCtx = instantMask.getContext("2d");
        const bounds = mCtx ? detectAlphaBounds(mCtx) : null;
        if (bounds) setSelection(bounds);
        renderDisplay();
        return;
      }

      const maskUrl = await segmentSubjectMaskFromUrl(originalSrc);
      if (!maskUrl) return;

      const subjectImg = await loadImage(maskUrl);
      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = CANVAS_SIZE;
      maskCanvas.height = CANVAS_SIZE;
      const mCtx = maskCanvas.getContext("2d");
      if (!mCtx) return;

      const b = imgBoxRef.current;
      mCtx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      mCtx.drawImage(subjectImg, b.x, b.y, b.w, b.h);
      selectionMaskCanvasRef.current = maskCanvas;
      rebuildSelectionOverlay();
      setHasPixelSelection(true);
      const bounds = detectAlphaBounds(mCtx);
      if (bounds) setSelection(bounds);
      renderDisplay();
    } finally {
      setIsSelectingSubject(false);
    }
  };

  // Passo 1B (Localizador de objetos): Seleciona apenas dentro do retângulo arrastado, SEM remover o fundo ainda
  const handleAiCutoutSelection = async (rectOverride?: SelectionRect) => {
    const orig = origCanvasRef.current;
    const rect = rectOverride || selection;
    if (!orig || !rect || rect.w < 8 || rect.h < 8) return;
    setIsSelectingSubject(true);
    try {
      const tl = toWorkCoords(rect.x, rect.y);
      const br = toWorkCoords(rect.x + rect.w, rect.y + rect.h);
      const sx = Math.max(0, Math.round(tl.x));
      const sy = Math.max(0, Math.round(tl.y));
      const sw = Math.max(8, Math.min(CANVAS_SIZE - sx, Math.round(br.x - tl.x)));
      const sh = Math.max(8, Math.min(CANVAS_SIZE - sy, Math.round(br.y - tl.y)));

      const crop = document.createElement("canvas");
      crop.width = sw;
      crop.height = sh;
      crop.getContext("2d")?.drawImage(orig, sx, sy, sw, sh, 0, 0, sw, sh);
      const cropUrl = crop.toDataURL("image/png");

      const maskUrl = await segmentSubjectMaskFromUrl(cropUrl);
      if (!maskUrl) return;

      const subjectImg = await loadImage(maskUrl);
      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = CANVAS_SIZE;
      maskCanvas.height = CANVAS_SIZE;
      const mCtx = maskCanvas.getContext("2d");
      if (!mCtx) return;

      mCtx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      mCtx.drawImage(subjectImg, sx, sy, sw, sh);
      selectionMaskCanvasRef.current = maskCanvas;
      rebuildSelectionOverlay();
      setHasPixelSelection(true);
      const bounds = detectAlphaBounds(mCtx);
      if (bounds) setSelection(bounds);
      renderDisplay();
    } finally {
      setIsSelectingSubject(false);
    }
  };

  // Passo 2 (estilo PhotoCraft): Usuário escolhe aplicar a máscara da seleção para remover o fundo (ou apagar a área selecionada)
  const applyMaskFromSelection = (mode: "keep" | "erase") => {
    const work = workCanvasRef.current;
    const orig = origCanvasRef.current;
    const mask = selectionMaskCanvasRef.current;
    if (!work || !mask) return;
    pushUndo();
    const ctx = work.getContext("2d");
    if (!ctx) return;

    if (mode === "keep") {
      // Restaura da original e aplica máscara alfa apenas na área selecionada (remove o fundo fora da seleção)
      const source = orig || work;
      const tmp = document.createElement("canvas");
      tmp.width = CANVAS_SIZE;
      tmp.height = CANVAS_SIZE;
      const tCtx = tmp.getContext("2d");
      if (tCtx) {
        tCtx.drawImage(source, 0, 0);
        tCtx.globalCompositeOperation = "destination-in";
        tCtx.drawImage(mask, 0, 0);
        ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        ctx.drawImage(tmp, 0, 0);
      }
    } else {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.drawImage(mask, 0, 0);
      ctx.restore();
    }

    clearSelection();
    renderDisplay();
    commitWorkCanvasToParent();
  };

  const invertPixelSelection = () => {
    const mask = selectionMaskCanvasRef.current;
    if (!mask) return;
    const mCtx = mask.getContext("2d");
    if (!mCtx) return;
    const imgData = mCtx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    const data = imgData.data;
    const b = imgBoxRef.current;
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) {
        const idx = (y * CANVAS_SIZE + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = 255 - data[idx + 3];
      }
    }
    mCtx.putImageData(imgData, 0, 0);
    rebuildSelectionOverlay();
    const bounds = detectAlphaBounds(mCtx);
    if (bounds) setSelection(bounds);
    renderDisplay();
  };

  const bgPreviewStyle: React.CSSProperties =
    bgMode === "white"
      ? { backgroundColor: "#ffffff" }
      : bgMode === "black"
      ? { backgroundColor: "#000000" }
      : bgMode === "bordo"
      ? { backgroundColor: "#3a0408" }
      : {
          backgroundImage:
            "linear-gradient(45deg, #262626 25%, transparent 25%), linear-gradient(-45deg, #262626 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #262626 75%), linear-gradient(-45deg, transparent 75%, #262626 75%)",
          backgroundSize: "20px 20px",
          backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0",
          backgroundColor: "#171717",
        };

  const toolButtons: Array<{ id: PhotoCraftTool; label: string; key: string; icon: React.ReactNode }> = [
    { id: "move", label: "Mover Objeto (V)", key: "V", icon: <Move className="h-4 w-4" /> },
    { id: "select", label: "Seleção de Objeto (W)", key: "W", icon: <BoxSelect className="h-4 w-4" /> },
    { id: "mask", label: "Máscara para Recorte (B)", key: "B", icon: <Paintbrush className="h-4 w-4" /> },
    { id: "eraser", label: "Borracha (E)", key: "E", icon: <Eraser className="h-4 w-4" /> },
    { id: "zoom", label: "Zoom (Z)", key: "Z", icon: <ZoomIn className="h-4 w-4" /> },
  ];

  return (
    <div className="flex-1 flex flex-col bg-[#141414] border border-neutral-800 rounded-xl overflow-hidden select-none">
      {/* 1. Cabeçalho Menu PhotoCraft */}
      <div className="bg-[#1b1b1d] border-b border-neutral-800 px-3 py-1 flex items-center justify-between gap-2 text-[11px] relative">
        <div className="flex items-center gap-1">
          {(["Arquivo", "Editar", "Camada", "Selecionar", "Exibir"] as const).map((menu) => (
            <div key={menu} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === menu ? null : menu))}
                className={`px-2 py-1 rounded hover:bg-neutral-800 text-neutral-200 font-medium ${
                  openMenu === menu ? "bg-neutral-800 text-white" : ""
                }`}
              >
                {menu}
              </button>
              {openMenu === menu && (
                <div
                  onMouseLeave={() => setOpenMenu(null)}
                  className="absolute left-0 top-full mt-0.5 w-52 bg-[#232326] border border-neutral-700 rounded-md shadow-2xl z-50 py-1 text-xs"
                >
                  {menu === "Arquivo" && (
                    <>
                      <button type="button" onClick={() => { setOpenMenu(null); onUploadMore(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Subir Foto(s)...</button>
                      <button type="button" onClick={() => { setOpenMenu(null); onDownloadPng(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Exportar PNG Sem Fundo</button>
                    </>
                  )}
                  {menu === "Editar" && (
                    <>
                      <button type="button" disabled={undoCount === 0} onClick={() => { setOpenMenu(null); handleUndo(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Desfazer Edição ({undoCount})</button>
                      <button type="button" onClick={() => { setOpenMenu(null); setOffset({ x: 0, y: 0 }); setLayerScale(1); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Resetar Posição / Escala</button>
                      <button type="button" onClick={() => { setOpenMenu(null); onRunAiCutout(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Recortar Novamente com IA</button>
                    </>
                  )}
                  {menu === "Camada" && (
                    <>
                      <button type="button" onClick={() => { setOpenMenu(null); setLayerVisible((v) => ({ ...v, cutout: !v.cutout })); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">{layerVisible.cutout ? "Ocultar Recorte" : "Mostrar Recorte"}</button>
                      <button type="button" onClick={() => { setOpenMenu(null); setLayerVisible((v) => ({ ...v, original: !v.original })); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">{layerVisible.original ? "Ocultar Original" : "Mostrar Original"}</button>
                      <button type="button" onClick={() => { setOpenMenu(null); setTool("mask"); setActiveLayer("mask"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Editar Máscara de Recorte</button>
                    </>
                  )}
                  {menu === "Selecionar" && (
                    <>
                      <button type="button" onClick={() => { setOpenMenu(null); setTool("select"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Ferramenta Seleção de Objeto</button>
                      <button type="button" onClick={() => { setOpenMenu(null); setTool("select"); void handleSelectSubject(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Selecionar Assunto (IA)</button>
                      <button type="button" disabled={!hasPixelSelection} onClick={() => { setOpenMenu(null); invertPixelSelection(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Inverter Seleção (Ctrl+Shift+I)</button>
                      <button type="button" disabled={!hasPixelSelection && !selection} onClick={() => { setOpenMenu(null); applySelectionAction("keep"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Usar Máscara p/ Remover Fundo</button>
                      <button type="button" disabled={!hasPixelSelection && !selection} onClick={() => { setOpenMenu(null); applySelectionAction("erase"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Apagar Área Selecionada</button>
                      <button type="button" onClick={() => { setOpenMenu(null); clearSelection(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Limpar Seleção (Ctrl+D)</button>
                    </>
                  )}
                  {menu === "Exibir" && (
                    <>
                      <button type="button" onClick={() => { setOpenMenu(null); setViewMode("cutout"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Somente Recorte</button>
                      <button type="button" onClick={() => { setOpenMenu(null); setViewMode("split"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Comparador Antes / Depois</button>
                      <button type="button" onClick={() => { setOpenMenu(null); setViewMode("mask-overlay"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Sobreposição de Máscara</button>
                      <button type="button" onClick={() => { setOpenMenu(null); setViewMode("side-by-side"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Lado a Lado</button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-neutral-400 hidden sm:inline">Formato de Visualização:</span>
          <select
            value={viewMode}
            onChange={(e) => setViewMode(e.target.value as PhotoCraftViewMode)}
            className="h-6 rounded bg-neutral-900 border border-neutral-700 px-2 text-[11px] text-amber-300 font-semibold"
            data-testid="select-photocraft-view-mode"
          >
            <option value="cutout">Somente Recorte</option>
            <option value="split">Comparador Antes/Depois</option>
            <option value="mask-overlay">Máscara de Recorte</option>
            <option value="side-by-side">Lado a Lado</option>
          </select>
        </div>
      </div>

      {/* 2. Sub-barra de Opções Contextuais (Estilo PhotoCraft) */}
      <div className="bg-[#212124] border-b border-neutral-800 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          {tool === "move" && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-neutral-400">Seleção automática:</span>
                <select
                  value={autoSelectLayer}
                  onChange={(e) => setAutoSelectLayer(e.target.value as "camada" | "grupo")}
                  className="h-6 rounded bg-neutral-900 border border-neutral-700 px-1.5 text-[11px] text-neutral-200"
                >
                  <option value="camada">Camada</option>
                  <option value="grupo">Grupo</option>
                </select>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer text-neutral-300">
                <input
                  type="checkbox"
                  checked={showTransformControls}
                  onChange={(e) => setShowTransformControls(e.target.checked)}
                  className="accent-blue-500"
                />
                Mostrar controles de transformação
              </label>
              <div className="flex items-center gap-1 border-l border-neutral-700 pl-2">
                <button type="button" onClick={() => setOffset((o) => ({ ...o, x: 0 }))} title="Centralizar Horizontal" className="p-1 rounded hover:bg-neutral-700 text-neutral-300">
                  <AlignCenterHorizontal className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => setOffset((o) => ({ ...o, y: 0 }))} title="Centralizar Vertical" className="p-1 rounded hover:bg-neutral-700 text-neutral-300">
                  <AlignCenterVertical className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => { setOffset({ x: 0, y: 0 }); setLayerScale(1); }} title="Resetar Posição" className="p-1 rounded hover:bg-neutral-700 text-neutral-300">
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}

          {(tool === "mask" || tool === "eraser") && (
            <>
              <div className="flex items-center gap-2">
                <span className="text-neutral-400">Pincel:</span>
                <input
                  type="range"
                  min={6}
                  max={80}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="w-24 accent-blue-500"
                />
                <span className="font-mono text-amber-300 w-9">{brushSize}px</span>
              </div>
              {tool === "mask" && (
                <div className="flex items-center gap-1 border-l border-neutral-700 pl-2">
                  <button
                    type="button"
                    onClick={() => setMaskPaintMode("restore")}
                    className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                      maskPaintMode === "restore" ? "bg-emerald-600 text-white" : "bg-neutral-800 text-neutral-300"
                    }`}
                  >
                    Restaurar (Branco)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaskPaintMode("erase")}
                    className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                      maskPaintMode === "erase" ? "bg-rose-600 text-white" : "bg-neutral-800 text-neutral-300"
                    }`}
                  >
                    Ocultar (Preto)
                  </button>
                </div>
              )}
            </>
          )}

          {tool === "select" && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 cursor-pointer text-neutral-300">
                <input
                  type="checkbox"
                  checked={objectLocator}
                  onChange={(e) => setObjectLocator(e.target.checked)}
                  className="accent-blue-500"
                />
                Localizador de objetos
              </label>
              <span className="text-neutral-400 hidden sm:inline">Arraste um retângulo ao redor do objeto</span>
              <button
                type="button"
                disabled={isSelectingSubject}
                onClick={() => void handleSelectSubject()}
                data-testid="btn-select-subject"
                className="px-2.5 py-0.5 rounded-full border border-neutral-500 bg-neutral-900 hover:bg-blue-600/25 hover:border-blue-400 text-neutral-100 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {isSelectingSubject ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3 text-purple-300" />}
                Selecionar assunto
              </button>
              {hasPixelSelection ? (
                <>
                  <button
                    type="button"
                    onClick={() => applyMaskFromSelection("keep")}
                    data-testid="btn-apply-mask-remove-bg"
                    className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="h-3 w-3" /> Usar Máscara p/ Remover Fundo
                  </button>
                  <button
                    type="button"
                    onClick={invertPixelSelection}
                    className="px-2 py-0.5 rounded bg-neutral-700 hover:bg-neutral-600 text-neutral-100 font-semibold cursor-pointer"
                  >
                    Inverter
                  </button>
                  <button
                    type="button"
                    onClick={() => applyMaskFromSelection("erase")}
                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3 inline mr-1" />Apagar Seleção
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 cursor-pointer"
                  >
                    Limpar
                  </button>
                </>
              ) : (
                selection && selection.w > 4 && (
                  <>
                    <button
                      type="button"
                      disabled={isSelectingSubject}
                      onClick={() => void handleAiCutoutSelection()}
                      className="px-2 py-0.5 rounded bg-purple-600 hover:bg-purple-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" /> Detectar Assunto na Área
                    </button>
                    <button type="button" onClick={() => applySelectionAction("keep")} className="px-2 py-0.5 rounded bg-blue-600 text-white font-bold">
                      <Crop className="h-3 w-3 inline mr-1" />Manter Seleção
                    </button>
                    <button type="button" onClick={() => applySelectionAction("erase")} className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold">
                      <Trash2 className="h-3 w-3 inline mr-1" />Apagar Seleção
                    </button>
                    <button type="button" onClick={clearSelection} className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-300">
                      Limpar
                    </button>
                  </>
                )
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={undoCount === 0}
            onClick={handleUndo}
            className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 disabled:opacity-40 flex items-center gap-1"
          >
            <Undo2 className="h-3.5 w-3.5" /> Desfazer
          </button>
          <Button type="button" size="sm" variant="outline" onClick={onRunAiCutout} disabled={isProcessing} className="h-6 px-2 text-[11px] bg-neutral-900 border-neutral-700 text-amber-300">
            <Sparkles className="h-3 w-3 mr-1" /> Recortar IA
          </Button>
          <Button type="button" size="sm" onClick={onDownloadPng} disabled={!cutoutSrc} className="h-6 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
            <Download className="h-3 w-3 mr-1" /> PNG
          </Button>
        </div>
      </div>

      {/* 3. Área Principal: Barra Esquerda de Ferramentas + Canvas + Painel de Camadas */}
      <div className="flex-1 flex min-h-[460px]">
        {/* Barra de Ferramentas Vertical (Estilo PhotoCraft) */}
        <div className="w-11 bg-[#1b1b1d] border-r border-neutral-800 py-2 flex flex-col items-center gap-1 shrink-0">
          {toolButtons.map((tb) => (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTool(tb.id)}
              title={tb.label}
              data-testid={`tool-${tb.id}`}
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors relative ${
                tool === tb.id
                  ? "bg-blue-600/25 text-blue-300 border border-blue-500"
                  : "text-neutral-400 hover:text-white hover:bg-neutral-800"
              }`}
            >
              {tb.icon}
            </button>
          ))}
        </div>

        {/* Canvas Central */}
        <div className="flex-1 flex flex-col bg-[#0f0f10] overflow-hidden">
          <div className="flex-1 flex items-center justify-center p-3 overflow-auto">
            <div
              style={{ ...bgPreviewStyle, width: `${(500 * zoomPct) / 100}px`, height: `${(500 * zoomPct) / 100}px` }}
              className="relative rounded-lg border border-neutral-800 shadow-2xl overflow-hidden shrink-0"
            >
              {isProcessing && (
                <div className="absolute inset-0 bg-black/65 z-30 flex flex-col items-center justify-center gap-2">
                  <Loader2 className="h-8 w-8 text-purple-400 animate-spin" />
                  <span className="text-xs font-bold text-white">Processando recorte IA...</span>
                </div>
              )}
              <canvas
                ref={displayCanvasRef}
                width={CANVAS_SIZE}
                height={CANVAS_SIZE}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                className={`w-full h-full ${
                  tool === "move"
                    ? "cursor-move"
                    : tool === "select"
                    ? "cursor-crosshair"
                    : tool === "zoom"
                    ? "cursor-zoom-in"
                    : "cursor-crosshair"
                }`}
              />
            </div>
          </div>

          {viewMode === "split" && cutoutSrc && (
            <div className="px-4 py-1.5 bg-[#18181a] border-t border-neutral-800 flex items-center gap-3 text-xs">
              <span className="text-neutral-400">Original</span>
              <input
                type="range"
                min={0}
                max={100}
                value={splitPct}
                onChange={(e) => setSplitPct(Number(e.target.value))}
                className="flex-1 accent-amber-400"
              />
              <span className="text-emerald-400">Recortado</span>
            </div>
          )}
        </div>

        {/* Painel Direito: Camadas & Fundo */}
        <aside className="w-56 bg-[#18181a] border-l border-neutral-800 p-2.5 flex flex-col gap-3 shrink-0">
          <div className="flex items-center justify-between text-[11px] font-bold text-neutral-300 border-b border-neutral-800 pb-1.5">
            <span className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-blue-400" /> Camadas
            </span>
            <span className="text-[10px] font-mono text-neutral-400">{zoomPct}%</span>
          </div>

          <div className="space-y-1.5 text-[11px]">
            {/* Camada Produto Recortado */}
            <div
              onClick={() => setActiveLayer("cutout")}
              className={`flex items-center gap-2 p-1.5 rounded border cursor-pointer ${
                activeLayer === "cutout" ? "bg-blue-600/20 border-blue-500/60" : "bg-neutral-900 border-neutral-800"
              }`}
            >
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setLayerVisible((v) => ({ ...v, cutout: !v.cutout })); }}
                className="text-neutral-300 hover:text-white"
              >
                {layerVisible.cutout ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-neutral-600" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-neutral-100 truncate">Produto Recortado</p>
                <p className="text-[9.5px] text-neutral-400">Opacidade {cutoutOpacity}%</p>
              </div>
            </div>

            {/* Camada Máscara para Recorte */}
            <div
              onClick={() => { setActiveLayer("mask"); setTool("mask"); }}
              className={`flex items-center gap-2 p-1.5 rounded border cursor-pointer ${
                activeLayer === "mask" ? "bg-rose-600/20 border-rose-500/60" : "bg-neutral-900 border-neutral-800"
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setViewMode((m) => (m === "mask-overlay" ? "cutout" : "mask-overlay"));
                }}
                className="text-neutral-300 hover:text-white"
                title="Mostrar/Ocultar Máscara Vermelha"
              >
                {viewMode === "mask-overlay" ? <Eye className="h-3.5 w-3.5 text-rose-400" /> : <EyeOff className="h-3.5 w-3.5 text-neutral-500" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-neutral-200 truncate">Máscara de Recorte</p>
                <p className="text-[9.5px] text-neutral-400">Pincel Restaurar / Apagar</p>
              </div>
            </div>

            {/* Camada Original */}
            <div
              onClick={() => setActiveLayer("original")}
              className={`flex items-center gap-2 p-1.5 rounded border cursor-pointer ${
                activeLayer === "original" ? "bg-amber-600/20 border-amber-500/60" : "bg-neutral-900 border-neutral-800"
              }`}
            >
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setLayerVisible((v) => ({ ...v, original: !v.original })); }}
                className="text-neutral-300 hover:text-white"
              >
                {layerVisible.original ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-neutral-600" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-neutral-200 truncate">Original (Fundo)</p>
                <p className="text-[9.5px] text-neutral-400">Referência</p>
              </div>
            </div>
          </div>

          <div className="space-y-1 pt-2 border-t border-neutral-800 text-[11px]">
            <div className="flex justify-between text-neutral-400">
              <span>Opacidade</span>
              <span>{cutoutOpacity}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={cutoutOpacity}
              onChange={(e) => setCutoutOpacity(Number(e.target.value))}
              className="w-full accent-blue-500"
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-neutral-800 text-[11px]">
            <span className="text-neutral-400 font-semibold block">Fundo / Visualização</span>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: "checker", label: "Transparente" },
                  { id: "white", label: "Branco" },
                  { id: "black", label: "Preto" },
                  { id: "bordo", label: "Bordô" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeBgMode(opt.id)}
                  className={`px-2 py-1 rounded text-[10.5px] font-semibold ${
                    bgMode === opt.id ? "bg-purple-600 text-white" : "bg-neutral-900 border border-neutral-800 text-neutral-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
