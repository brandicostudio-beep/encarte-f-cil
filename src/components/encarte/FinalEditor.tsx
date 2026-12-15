import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from "react";
import type {
  EncarteProduct,
  StoreConfig,
  CampaignConfig,
  ProductCustomStyle,
  CampaignGlobalStyle,
} from "@/types/encarte";
import { StoryPage916 } from "./StoryPage916";
import { CanvasRulers } from "./editor/CanvasRulers";
import { TransformBoundingBox } from "./editor/TransformBoundingBox";
import { LayersPanel } from "./editor/LayersPanel";
import { PropertiesPanel } from "./editor/PropertiesPanel";
import { PreflightModal } from "./editor/PreflightModal";
import { ShortcutsHelpModal } from "./editor/ShortcutsHelpModal";
import { ProductContextMenu, launchPhotoCraftSmartObject } from "./editor/ProductContextMenu";
import {
  removePhotoBgSmart,
  PHOTOCRAFT_AUTO_HIGHLIGHT,
} from "@/lib/photocraft-core";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Move,
  Layers,
  Smartphone,
  Maximize2,
  Grid,
  Ruler,
  Magnet,
  Keyboard,
  MousePointer,
  Hand,
  CheckCircle2,
  AlertTriangle,
  BoxSelect,
  Paintbrush,
  Eraser,
  Wand2,
  Check,
  Loader2,
  FileCode2,
} from "lucide-react";
import { exportEncarteValidadePageAsPsd } from "@/lib/encarte-validade-psd";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  RecortePhotoCraftEditor,
  type PhotoCraftBgMode,
  type PhotoCraftTool,
} from "@/components/recorte/RecortePhotoCraftEditor";
import {
  SelectedTarget,
  TargetElementType,
  BoundingBox,
  GuideLine,
  SmartGuide,
  ChangeScope,
  PreflightIssue,
} from "@/types/editor";

interface FinalEditorProps {
  products: EncarteProduct[];
  store: StoreConfig;
  campaign: CampaignConfig;
  onUpdateProducts: (products: EncarteProduct[]) => void;
  onUpdateCampaign: (campaign: CampaignConfig) => void;
  onProceedToExport: () => void;
  onBackToCampaign: () => void;
}

interface HistoryState {
  products: EncarteProduct[];
  campaign: CampaignConfig;
}

export const FinalEditor: React.FC<FinalEditorProps> = ({
  products,
  store,
  campaign,
  onUpdateProducts,
  onUpdateCampaign,
  onProceedToExport,
  onBackToCampaign,
}) => {
  // Navigation & Page state
  const [activePage, setActivePage] = useState<number>(1);
  const [leftTab, setLeftTab] = useState<"pages" | "layers">("pages");

  // Selection state
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedElement, setSelectedElement] = useState<TargetElementType | null>(null);
  const [selectedTargets, setSelectedTargets] = useState<SelectedTarget[]>([]);

  // Editor tools: 'select' (V), 'hand' (H), 'zoom' (Z) + PhotoCraft studio tool
  const [activeTool, setActiveTool] = useState<"select" | "hand" | "zoom">("select");
  const [studioTool, setStudioTool] = useState<"move" | "select" | "mask" | "eraser" | "hand" | "zoom">("move");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [autoSelectMode, setAutoSelectMode] = useState<"camada" | "grupo">("camada");
  const [showTransformControls, setShowTransformControls] = useState<boolean>(true);
  const [retouchModalOpen, setRetouchModalOpen] = useState<boolean>(false);
  const [retouchAutoSelect, setRetouchAutoSelect] = useState<boolean>(false);
  const [retouchEditedUrl, setRetouchEditedUrl] = useState<string | null>(null);
  const [retouchBgMode, setRetouchBgMode] = useState<PhotoCraftBgMode>("checker");
  const [isRetouchAiProcessing, setIsRetouchAiProcessing] = useState<boolean>(false);
  const [isExportingPsd, setIsExportingPsd] = useState<boolean>(false);

  // Scope: 'product' | 'page' | 'all'
  const [scope, setScope] = useState<ChangeScope>("product");

  // Zoom & Pan state
  const [zoom, setZoom] = useState<number>(0.35);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);

  // Rulers, Guides & Grid
  const [showRulers, setShowRulers] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [gridSpacing, setGridSpacing] = useState(50);
  const [snapToGuides, setSnapToGuides] = useState(true);
  const [guides, setGuides] = useState<GuideLine[]>([
    { id: "g-center-x", orientation: "vertical", position: 540 },
    { id: "g-safe-left", orientation: "vertical", position: 46 },
    { id: "g-safe-right", orientation: "vertical", position: 1034 },
  ]);
  const [smartGuides, setSmartGuides] = useState<SmartGuide[]>([]);

  // Modals
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showPreflightModal, setShowPreflightModal] = useState(false);

  // Refs
  const mainRef = useRef<HTMLElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number }>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
  });

  // Marquee selection ref
  const [marqueeBox, setMarqueeBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const isMarqueeRef = useRef(false);
  const marqueeOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const clipboardProductRef = useRef<EncarteProduct | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    productId: string;
  } | null>(null);
  const [smartObjectStatus, setSmartObjectStatus] = useState<string | null>(null);
  const smartObjectCancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => smartObjectCancelRef.current?.(), []);

  // History stack (up to 100 states)
  const [history, setHistory] = useState<HistoryState[]>([]);
  const [future, setFuture] = useState<HistoryState[]>([]);

  // Record change
  const recordChange = useCallback(
    (newProducts: EncarteProduct[], newCampaign: CampaignConfig) => {
      setHistory((prev) => [...prev.slice(-99), { products, campaign }]);
      setFuture([]);
      onUpdateProducts(newProducts);
      onUpdateCampaign(newCampaign);

      // Auto-save to localStorage
      try {
        localStorage.setItem("encarte-products-v2", JSON.stringify(newProducts));
        localStorage.setItem("encarte-campaign-v2", JSON.stringify(newCampaign));
      } catch {
        // Ignore quota
      }
    },
    [products, campaign, onUpdateProducts, onUpdateCampaign]
  );

  // Undo (Ctrl+Z)
  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((prev) => prev.slice(0, prev.length - 1));
    setFuture((prev) => [{ products, campaign }, ...prev]);
    onUpdateProducts(previous.products);
    onUpdateCampaign(previous.campaign);
  }, [history, products, campaign, onUpdateProducts, onUpdateCampaign]);

  // Redo (Ctrl+Y / Ctrl+Shift+Z)
  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setHistory((prev) => [...prev, { products, campaign }]);
    onUpdateProducts(next.products);
    onUpdateCampaign(next.campaign);
  }, [future, products, campaign, onUpdateProducts, onUpdateCampaign]);

  // Flyer products
  const flyerProducts = useMemo(
    () => (products || []).filter((p) => p && p.included),
    [products]
  );

  const perPage = campaign?.productsPerPage || 10;
  const totalPages = Math.max(1, Math.ceil(flyerProducts.length / perPage));

  useEffect(() => {
    if (activePage > totalPages) {
      setActivePage(totalPages);
    }
  }, [activePage, totalPages]);

  // Products on current page
  const pageProducts = useMemo(() => {
    const start = (activePage - 1) * perPage;
    return flyerProducts.slice(start, start + perPage);
  }, [flyerProducts, activePage, perPage]);

  // Selected product
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const currentCustom = useMemo(
    () => selectedProduct?.customStyle || {},
    [selectedProduct?.customStyle]
  );
  const currentGlobalStyle = campaign.globalStyle || {};

  // Auto-select first product once on initial load
  const hasAutoSelectedRef = useRef(false);
  useEffect(() => {
    if (!hasAutoSelectedRef.current && !selectedProductId && pageProducts.length > 0) {
      hasAutoSelectedRef.current = true;
      const firstId = pageProducts[0].id;
      setSelectedProductId(firstId);
      setSelectedElement("box");
      setSelectedTargets([{ productId: firstId, element: "box" }]);
    }
  }, [pageProducts, selectedProductId]);

  // Auto-fit zoom to available canvas space
  const handleAutoFit = useCallback(() => {
    if (!mainRef.current) return;
    const clientWidth = mainRef.current.clientWidth - (showRulers ? 24 : 0);
    const clientHeight = mainRef.current.clientHeight - (showRulers ? 24 : 0);

    const availableW = Math.max(160, clientWidth - 48);
    const availableH = Math.max(160, clientHeight - 48);

    const fitZoomW = availableW / 1080;
    const fitZoomH = availableH / 1920;

    const bestZoom = Math.min(fitZoomW, fitZoomH);
    const clamped = Math.max(0.18, Math.min(0.9, Number(bestZoom.toFixed(2))));
    setZoom(clamped);
    setPanOffset({ x: 0, y: 0 });
  }, [showRulers]);

  useEffect(() => {
    const timer = setTimeout(handleAutoFit, 60);
    const onResize = () => handleAutoFit();
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [handleAutoFit]);

  // Update product custom styles with scope
  const updateCustomStyle = useCallback(
    (updates: Partial<ProductCustomStyle>) => {
      if (scope === "product" && selectedProductId) {
        const updated = products.map((p) => {
          if (p.id === selectedProductId) {
            const nextCustom: ProductCustomStyle = {
              ...(p.customStyle || {}),
              ...updates,
              isCustomized: true,
            };
            return { ...p, customStyle: nextCustom };
          }
          return p;
        });
        recordChange(updated, campaign);
      } else if (scope === "page") {
        const pageProductIds = new Set(pageProducts.map((p) => p.id));
        const updated = products.map((p) => {
          if (pageProductIds.has(p.id)) {
            return {
              ...p,
              customStyle: {
                ...(p.customStyle || {}),
                ...updates,
                isCustomized: true,
              },
            };
          }
          return p;
        });
        const nextPageStyles = {
          ...(campaign.pageStyles || {}),
          [activePage]: {
            ...(campaign.pageStyles?.[activePage] || {}),
            ...updates,
          },
        };
        recordChange(updated, { ...campaign, pageStyles: nextPageStyles });
      } else if (scope === "all") {
        const updated = products.map((p) => ({
          ...p,
          customStyle: {
            ...(p.customStyle || {}),
            ...updates,
            isCustomized: true,
          },
        }));
        const nextGlobalStyle: CampaignGlobalStyle = {
          ...(campaign.globalStyle || {}),
          ...updates,
        };
        recordChange(updated, { ...campaign, globalStyle: nextGlobalStyle });
      } else if (scope === "text_type") {
        const updated = products.map((p) => ({
          ...p,
          customStyle: {
            ...(p.customStyle || {}),
            ...updates,
            isCustomized: true,
          },
        }));
        recordChange(updated, campaign);
      }
    },
    [scope, selectedProductId, products, campaign, activePage, pageProducts, recordChange]
  );

  // Duplicate product(s)
  const handleDuplicateProduct = useCallback(
    (productId?: string) => {
      const targetIds = productId
        ? [productId]
        : selectedTargets.length > 1
        ? Array.from(new Set(selectedTargets.map((t) => t.productId)))
        : selectedProductId
        ? [selectedProductId]
        : [];
      if (targetIds.length === 0) return;

      const updated = [...products];
      const newIds: string[] = [];
      let offset = 0;
      for (const tid of targetIds) {
        const idx = updated.findIndex((p) => p.id === tid);
        if (idx === -1) continue;
        const target = updated[idx];
        const duplicated: EncarteProduct = {
          ...target,
          id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: `${target.name} (Cópia)`,
          customStyle: target.customStyle ? { ...target.customStyle } : undefined,
        };
        updated.splice(idx + 1 + offset, 0, duplicated);
        newIds.push(duplicated.id);
        offset += 1;
      }

      if (newIds.length === 0) return;
      recordChange(updated, campaign);
      setSelectedProductId(newIds[0]);
      setSelectedTargets(newIds.map((id) => ({ productId: id, element: "box" })));
      setSelectedElement("box");
    },
    [products, campaign, selectedProductId, selectedTargets, recordChange]
  );

  // Arrange Z-order (PhotoCraft: layer.arrange.*)
  const handleArrangeLayer = useCallback(
    (action: "bringToFront" | "bringForward" | "sendBackward" | "sendToBack") => {
      const targetIds =
        selectedTargets.length > 0
          ? Array.from(new Set(selectedTargets.map((t) => t.productId)))
          : selectedProductId
          ? [selectedProductId]
          : [];
      if (targetIds.length === 0) return;

      const allZ = pageProducts.map((p) => p.customStyle?.zIndex ?? 0);
      const maxZ = Math.max(0, ...allZ);
      const minZ = Math.min(0, ...allZ);
      const targetSet = new Set(targetIds);

      const updated = products.map((p) => {
        if (!targetSet.has(p.id)) return p;
        const curZ = p.customStyle?.zIndex ?? 0;
        let nextZ = curZ;
        if (action === "bringToFront") nextZ = maxZ + 1;
        else if (action === "bringForward") nextZ = curZ + 1;
        else if (action === "sendBackward") nextZ = curZ - 1;
        else if (action === "sendToBack") nextZ = minZ - 1;
        return {
          ...p,
          customStyle: {
            ...(p.customStyle || {}),
            zIndex: nextZ,
            isCustomized: true,
          },
        };
      });
      recordChange(updated, campaign);
    },
    [products, pageProducts, campaign, selectedProductId, selectedTargets, recordChange]
  );

  // Invert selection on current page (PhotoCraft: select.inverse)
  const handleInvertSelection = useCallback(() => {
    const selectedSet = new Set(selectedTargets.map((t) => t.productId));
    if (selectedProductId && selectedSet.size === 0) selectedSet.add(selectedProductId);
    const inverted: SelectedTarget[] = pageProducts
      .filter((p) => !selectedSet.has(p.id))
      .map((p) => ({ productId: p.id, element: "box" }));
    setSelectedTargets(inverted);
    setSelectedProductId(inverted[0]?.productId || null);
    setSelectedElement(inverted.length > 0 ? "box" : null);
  }, [pageProducts, selectedTargets, selectedProductId]);

  // Delete product(s)
  const handleDeleteProduct = useCallback(
    (productId?: string) => {
      const targetIds = productId
        ? [productId]
        : selectedTargets.length > 1
        ? Array.from(new Set(selectedTargets.map((t) => t.productId)))
        : selectedProductId
        ? [selectedProductId]
        : [];
      if (targetIds.length === 0) return;

      const targetSet = new Set(targetIds);
      const updated = products.map((p) =>
        targetSet.has(p.id) ? { ...p, included: false } : p
      );
      recordChange(updated, campaign);

      const remaining = updated.filter((p) => p.included);
      if (remaining.length > 0) {
        setSelectedProductId(remaining[0].id);
        setSelectedTargets([{ productId: remaining[0].id, element: "box" }]);
      } else {
        setSelectedProductId(null);
        setSelectedTargets([]);
      }
      setSelectedElement("box");
    },
    [products, campaign, selectedProductId, selectedTargets, recordChange]
  );

  // Copy product
  const handleCopyProduct = useCallback(
    (productId?: string) => {
      const targetId = productId || selectedProductId;
      if (!targetId) return;
      const target = products.find((p) => p.id === targetId);
      if (target) {
        clipboardProductRef.current = JSON.parse(JSON.stringify(target));
      }
    },
    [products, selectedProductId]
  );

  // Paste product
  const handlePasteProduct = useCallback(() => {
    if (!clipboardProductRef.current) return;
    const pasted: EncarteProduct = {
      ...clipboardProductRef.current,
      id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${clipboardProductRef.current.name} (Colado)`,
      included: true,
    };

    const targetStart = (activePage - 1) * perPage;
    const targetProductAtStart = flyerProducts[targetStart];
    const insertIdx = targetProductAtStart
      ? products.findIndex((p) => p.id === targetProductAtStart.id)
      : products.length;

    const updated = [...products];
    updated.splice(Math.max(0, insertIdx), 0, pasted);

    recordChange(updated, campaign);
    setSelectedProductId(pasted.id);
    setSelectedElement("box");
  }, [flyerProducts, activePage, perPage, products, campaign, recordChange]);

  // Update direct product data fields
  const handleUpdateProductData = (productId: string, updates: Partial<EncarteProduct>) => {
    const updated = products.map((p) => (p.id === productId ? { ...p, ...updates } : p));
    recordChange(updated, campaign);
  };

  // Reset product styling
  const handleResetProduct = () => {
    if (!selectedProductId) return;
    const updated = products.map((p) => {
      if (p.id === selectedProductId) {
        const { customStyle, ...rest } = p;
        return { ...rest, customStyle: undefined };
      }
      return p;
    });
    recordChange(updated, campaign);
  };

  // Move product between pages
  const handleMoveToPage = (targetPage: number) => {
    if (!selectedProductId || targetPage < 1 || targetPage > totalPages || targetPage === activePage) return;
    const currentIdx = products.findIndex((p) => p.id === selectedProductId);
    if (currentIdx === -1) return;

    const targetStart = (targetPage - 1) * perPage;
    const targetProductAtStart = flyerProducts[targetStart];
    const targetIndexInAll = targetProductAtStart
      ? products.findIndex((p) => p.id === targetProductAtStart.id)
      : products.length - 1;

    const newProducts = [...products];
    const [moved] = newProducts.splice(currentIdx, 1);
    newProducts.splice(targetIndexInAll, 0, moved);

    recordChange(newProducts, campaign);
    setActivePage(targetPage);
  };

  // Reorder product in list
  const handleReorderProduct = (fromIndex: number, toIndex: number) => {
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= pageProducts.length || toIndex >= pageProducts.length) return;
    const p1 = pageProducts[fromIndex];
    const p2 = pageProducts[toIndex];
    if (!p1 || !p2) return;

    const idx1 = products.findIndex((p) => p.id === p1.id);
    const idx2 = products.findIndex((p) => p.id === p2.id);
    if (idx1 === -1 || idx2 === -1) return;

    const newProducts = [...products];
    const [moved] = newProducts.splice(idx1, 1);
    newProducts.splice(idx2, 0, moved);
    recordChange(newProducts, campaign);
  };

  // Toggle lock state
  const handleToggleLock = (productId: string, isLocked: boolean) => {
    const updated = products.map((p) => {
      if (p.id === productId) {
        return {
          ...p,
          customStyle: {
            ...(p.customStyle || {}),
            isLocked,
          },
        };
      }
      return p;
    });
    recordChange(updated, campaign);
  };

  // Toggle element visibility
  const handleToggleVisibility = (
    productId: string,
    element: TargetElementType,
    isVisible: boolean
  ) => {
    const updated = products.map((p) => {
      if (p.id === productId) {
        const nextStyle = { ...(p.customStyle || {}) };
        if (element === "name") nextStyle.showName = isVisible;
        if (element === "header") nextStyle.showCode = isVisible;
        if (element === "validity") nextStyle.showValidity = isVisible;
        if (element === "stock") nextStyle.showStock = isVisible;
        return { ...p, customStyle: nextStyle };
      }
      return p;
    });
    recordChange(updated, campaign);
  };

  // Calculate bounding box for active target in 1080x1920 coordinates AFTER DOM commit
  const [currentBoundingBox, setCurrentBoundingBox] = useState<BoundingBox | null>(null);
  const transformStartRef = useRef<{
    box: BoundingBox;
    photoScale: number;
    photoOffsetX: number;
    photoOffsetY: number;
    nameFontSize: number;
    boxOffsetX: number;
    boxOffsetY: number;
    boxScale: number;
    multiBoxes?: Record<
      string,
      {
        boxOffsetX: number;
        boxOffsetY: number;
        boxScale: number;
        cardCenterX: number;
        cardCenterY: number;
      }
    >;
  } | null>(null);

  const measureCurrentBoundingBox = useCallback(() => {
    if (typeof document === "undefined") {
      setCurrentBoundingBox((prev) => (prev === null ? prev : null));
      return;
    }

    const storyPageEl = document.getElementById(`story-page-editor-${activePage}`);
    if (!storyPageEl) {
      setCurrentBoundingBox((prev) => (prev === null ? prev : null));
      return;
    }

    const pageRect = storyPageEl.getBoundingClientRect();
    if (pageRect.width === 0 || pageRect.height === 0) {
      setCurrentBoundingBox((prev) => (prev === null ? prev : null));
      return;
    }

    const scaleX = 1080 / pageRect.width;
    const scaleY = 1920 / pageRect.height;

    const uniqueMultiIds = Array.from(new Set(selectedTargets.map((t) => t.productId)));
    if (uniqueMultiIds.length > 1) {
      let minLeft = Infinity;
      let minTop = Infinity;
      let maxRight = -Infinity;
      let maxBottom = -Infinity;

      for (const pid of uniqueMultiIds) {
        const el = document.getElementById(`product-card-${pid}`);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        minLeft = Math.min(minLeft, r.left);
        minTop = Math.min(minTop, r.top);
        maxRight = Math.max(maxRight, r.right);
        maxBottom = Math.max(maxBottom, r.bottom);
      }

      if (!Number.isFinite(minLeft)) {
        setCurrentBoundingBox((prev) => (prev === null ? prev : null));
        return;
      }

      const nextBox = {
        x: Math.round((minLeft - pageRect.left) * scaleX),
        y: Math.round((minTop - pageRect.top) * scaleY),
        width: Math.max(20, Math.round((maxRight - minLeft) * scaleX)),
        height: Math.max(16, Math.round((maxBottom - minTop) * scaleY)),
        rotation: 0,
      };
      setCurrentBoundingBox((prev) =>
        prev &&
        prev.x === nextBox.x &&
        prev.y === nextBox.y &&
        prev.width === nextBox.width &&
        prev.height === nextBox.height &&
        prev.rotation === nextBox.rotation
          ? prev
          : nextBox
      );
      return;
    }

    if (!selectedProductId) {
      setCurrentBoundingBox((prev) => (prev === null ? prev : null));
      return;
    }

    const cardEl = document.getElementById(`product-card-${selectedProductId}`);
    if (!cardEl) {
      setCurrentBoundingBox((prev) => (prev === null ? prev : null));
      return;
    }

    let targetEl: HTMLElement | null = cardEl;
    if (selectedElement && selectedElement !== "box") {
      const sub = cardEl.querySelector(`[data-element-type="${selectedElement}"]`) as HTMLElement;
      if (sub) targetEl = sub;
    }

    const targetRect = targetEl.getBoundingClientRect();
    const x = Math.round((targetRect.left - pageRect.left) * scaleX);
    const y = Math.round((targetRect.top - pageRect.top) * scaleY);
    const width = Math.round(targetRect.width * scaleX);
    const height = Math.round(targetRect.height * scaleY);

    const nextBox = {
      x,
      y,
      width: Math.max(20, width),
      height: Math.max(16, height),
      rotation: currentCustom.photoRotation || 0,
    };
    setCurrentBoundingBox((prev) =>
      prev &&
      prev.x === nextBox.x &&
      prev.y === nextBox.y &&
      prev.width === nextBox.width &&
      prev.height === nextBox.height &&
      prev.rotation === nextBox.rotation
        ? prev
        : nextBox
    );
  }, [selectedProductId, selectedTargets, selectedElement, activePage, currentCustom.photoRotation]);

  useLayoutEffect(() => {
    measureCurrentBoundingBox();
    const rafId = requestAnimationFrame(measureCurrentBoundingBox);
    const timerId = setTimeout(measureCurrentBoundingBox, 90);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [measureCurrentBoundingBox, currentCustom, zoom, panOffset, pageProducts]);

  // Handle bounding box transformation without compounding scale on pointermove
  const handleTransformBox = (newBox: BoundingBox) => {
    const uniqueMultiIds = Array.from(new Set(selectedTargets.map((t) => t.productId)));
    const isMulti = uniqueMultiIds.length > 1;
    if (!selectedProductId && !isMulti) return;

    if (!transformStartRef.current && currentBoundingBox) {
      const multiBoxes: Record<
        string,
        {
          boxOffsetX: number;
          boxOffsetY: number;
          boxScale: number;
          cardCenterX: number;
          cardCenterY: number;
        }
      > = {};
      if (isMulti && typeof document !== "undefined") {
        const storyPageEl = document.getElementById(`story-page-editor-${activePage}`);
        const pageRect = storyPageEl?.getBoundingClientRect();
        const scaleX = pageRect && pageRect.width > 0 ? 1080 / pageRect.width : 1;
        const scaleY = pageRect && pageRect.height > 0 ? 1920 / pageRect.height : 1;

        for (const pid of uniqueMultiIds) {
          const prod = products.find((p) => p.id === pid);
          const cardEl = document.getElementById(`product-card-${pid}`);
          const cr = cardEl?.getBoundingClientRect();
          const cardCenterX =
            cr && pageRect
              ? (cr.left + cr.width / 2 - pageRect.left) * scaleX
              : currentBoundingBox.x + currentBoundingBox.width / 2;
          const cardCenterY =
            cr && pageRect
              ? (cr.top + cr.height / 2 - pageRect.top) * scaleY
              : currentBoundingBox.y + currentBoundingBox.height / 2;
          multiBoxes[pid] = {
            boxOffsetX: prod?.customStyle?.boxOffsetX || 0,
            boxOffsetY: prod?.customStyle?.boxOffsetY || 0,
            boxScale: prod?.customStyle?.boxScale ?? 1,
            cardCenterX,
            cardCenterY,
          };
        }
      }
      transformStartRef.current = {
        box: currentBoundingBox,
        photoScale: currentCustom.photoScale ?? currentCustom.imageScale ?? 1.0,
        photoOffsetX: currentCustom.photoOffsetX ?? currentCustom.imageOffsetX ?? 0,
        photoOffsetY: currentCustom.photoOffsetY ?? currentCustom.imageOffsetY ?? 0,
        nameFontSize: currentCustom.nameFontSize || 30,
        boxOffsetX: currentCustom.boxOffsetX || 0,
        boxOffsetY: currentCustom.boxOffsetY || 0,
        boxScale: currentCustom.boxScale ?? 1,
        multiBoxes,
      };
    }

    const start = transformStartRef.current;
    const baseBox = start?.box || currentBoundingBox;

    // Multi-selection group move & resize (with PhotoCraft Smart Guides snap to canvas center)
    if (isMulti && baseBox && start?.multiBoxes) {
      const dwRatio = baseBox.width > 0 ? newBox.width / baseBox.width : 1;
      const dhRatio = baseBox.height > 0 ? newBox.height / baseBox.height : 1;
      const ratio = Math.abs(dwRatio - 1) >= Math.abs(dhRatio - 1) ? dwRatio : dhRatio;
      const isResizing = Math.abs(ratio - 1) > 0.005;

      const baseCenterX = baseBox.x + baseBox.width / 2;
      const baseCenterY = baseBox.y + baseBox.height / 2;
      let newCenterX = newBox.x + newBox.width / 2;
      let newCenterY = newBox.y + newBox.height / 2;

      const guides: SmartGuide[] = [];
      if (!isResizing && snapToGuides) {
        if (Math.abs(newCenterX - 540) <= 10) {
          newCenterX = 540;
          guides.push({ orientation: "vertical", position: 540, start: 0, end: 1920, label: "Centro H" });
        }
        if (Math.abs(newCenterY - 960) <= 10) {
          newCenterY = 960;
          guides.push({ orientation: "horizontal", position: 960, start: 0, end: 1080, label: "Centro V" });
        }
      }
      setSmartGuides(guides);

      const multiSet = new Set(uniqueMultiIds);
      const updated = products.map((p) => {
        if (!multiSet.has(p.id)) return p;
        const initial = start.multiBoxes![p.id];
        if (!initial) return p;
        const relX = initial.cardCenterX - baseCenterX;
        const relY = initial.cardCenterY - baseCenterY;
        const targetCenterX = newCenterX + relX * ratio;
        const targetCenterY = newCenterY + relY * ratio;
        const cardDx = targetCenterX - initial.cardCenterX;
        const cardDy = targetCenterY - initial.cardCenterY;
        const nextScale = isResizing
          ? Math.max(0.4, Math.min(2.5, Number((initial.boxScale * ratio).toFixed(2))))
          : initial.boxScale;

        return {
          ...p,
          customStyle: {
            ...(p.customStyle || {}),
            boxOffsetX: Math.round(initial.boxOffsetX + cardDx),
            boxOffsetY: Math.round(initial.boxOffsetY + cardDy),
            boxScale: nextScale,
            isCustomized: true,
          },
        };
      });
      recordChange(updated, campaign);
      return;
    }

    if (selectedElement === "image") {
      const origW = baseBox?.width || 160;
      const ratio = origW > 0 ? newBox.width / origW : 1.0;
      const baseScale = start?.photoScale ?? currentCustom.photoScale ?? currentCustom.imageScale ?? 1.0;
      const newScale = Math.max(0.4, Math.min(2.5, Number((baseScale * ratio).toFixed(2))));

      const dx = baseBox ? newBox.x - baseBox.x : 0;
      const dy = baseBox ? newBox.y - baseBox.y : 0;
      const baseOffX = start?.photoOffsetX ?? currentCustom.photoOffsetX ?? currentCustom.imageOffsetX ?? 0;
      const baseOffY = start?.photoOffsetY ?? currentCustom.photoOffsetY ?? currentCustom.imageOffsetY ?? 0;

      updateCustomStyle({
        photoScale: newScale,
        imageScale: newScale,
        photoOffsetX: Math.round(baseOffX + dx),
        photoOffsetY: Math.round(baseOffY + dy),
        imageOffsetX: Math.round(baseOffX + dx),
        imageOffsetY: Math.round(baseOffY + dy),
        photoRotation: newBox.rotation,
      });
    } else if (selectedElement === "price") {
      updateCustomStyle({
        pillRadius: Math.min(9999, Math.round(newBox.height / 2)),
      });
    } else if (selectedElement === "name") {
      const scale = newBox.height / (baseBox?.height || 50);
      const baseSize = start?.nameFontSize ?? currentCustom.nameFontSize ?? 30;
      updateCustomStyle({
        nameFontSize: Math.max(12, Math.min(60, Math.round(baseSize * scale))),
      });
    } else if (baseBox) {
      const dwRatio = baseBox.width > 0 ? newBox.width / baseBox.width : 1;
      const dhRatio = baseBox.height > 0 ? newBox.height / baseBox.height : 1;
      const ratio = Math.abs(dwRatio - 1) >= Math.abs(dhRatio - 1) ? dwRatio : dhRatio;
      const isResizing = Math.abs(ratio - 1) > 0.005;

      let dx = (newBox.x + newBox.width / 2) - (baseBox.x + baseBox.width / 2);
      let dy = (newBox.y + newBox.height / 2) - (baseBox.y + baseBox.height / 2);
      const guides: SmartGuide[] = [];
      if (!isResizing && snapToGuides) {
        const nextCenterX = baseBox.x + dx + baseBox.width / 2;
        const nextCenterY = baseBox.y + dy + baseBox.height / 2;
        if (Math.abs(nextCenterX - 540) <= 10) {
          dx += Math.round(540 - nextCenterX);
          guides.push({ orientation: "vertical", position: 540, start: 0, end: 1920, label: "Centro H" });
        }
        if (Math.abs(nextCenterY - 960) <= 10) {
          dy += Math.round(960 - nextCenterY);
          guides.push({ orientation: "horizontal", position: 960, start: 0, end: 1080, label: "Centro V" });
        }
      }
      setSmartGuides(guides);
      const baseX = start?.boxOffsetX ?? currentCustom.boxOffsetX ?? 0;
      const baseY = start?.boxOffsetY ?? currentCustom.boxOffsetY ?? 0;
      const baseBoxScale = start?.boxScale ?? currentCustom.boxScale ?? 1;
      const nextBoxScale = isResizing
        ? Math.max(0.4, Math.min(2.5, Number((baseBoxScale * ratio).toFixed(2))))
        : baseBoxScale;
      updateCustomStyle({
        boxOffsetX: Math.round(baseX + dx),
        boxOffsetY: Math.round(baseY + dy),
        boxScale: nextBoxScale,
      });
    }
  };

  // Keyboard navigation & shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") {
        return;
      }

      // Help modal: ?
      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setShowShortcutsModal(true);
        return;
      }

      // Tools: V, H, Z
      if (e.key.toLowerCase() === "v" && !e.ctrlKey && !e.metaKey) {
        setActiveTool("select");
      } else if (e.key.toLowerCase() === "h" && !e.ctrlKey && !e.metaKey) {
        setActiveTool("hand");
      } else if (e.key.toLowerCase() === "z" && !e.ctrlKey && !e.metaKey) {
        setActiveTool("zoom");
      } else if (e.key.toLowerCase() === "g" && !e.ctrlKey && !e.metaKey) {
        setShowGrid((v) => !v);
      } else if (e.key.toLowerCase() === "r" && !e.ctrlKey && !e.metaKey) {
        setShowRulers((v) => !v);
      } else if (e.key.toLowerCase() === "u" && !e.ctrlKey && !e.metaKey) {
        setSnapToGuides((v) => !v);
      }

      // Space key for temporary hand pan
      if (e.code === "Space" && !isSpacePressed) {
        setIsSpacePressed(true);
      }

      // Undo / Redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }

      // Fit to screen: Ctrl+0
      else if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        handleAutoFit();
      }
      // 100% zoom: Ctrl+1
      else if ((e.ctrlKey || e.metaKey) && e.key === "1") {
        e.preventDefault();
        setZoom(1.0);
        setPanOffset({ x: 0, y: 0 });
      }
      // Select all: Ctrl+A
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        const allTargets: SelectedTarget[] = pageProducts.map((p) => ({
          productId: p.id,
          element: "box",
        }));
        setSelectedTargets(allTargets);
        if (allTargets.length > 0) {
          setSelectedProductId(allTargets[0].productId);
          setSelectedElement("box");
        }
      }
      // Invert selection: Ctrl+Shift+I (PhotoCraft select.inverse)
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        handleInvertSelection();
      }
      // Duplicate: Ctrl+D
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handleDuplicateProduct();
      }
      // Copy: Ctrl+C
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        e.preventDefault();
        handleCopyProduct();
      }
      // Paste: Ctrl+V
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        e.preventDefault();
        handlePasteProduct();
      }
      // Delete: Delete or Backspace
      else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        handleDeleteProduct();
      }
      // Deselect all: Esc
      else if (e.key === "Escape") {
        e.preventDefault();
        setSelectedTargets([]);
        setSelectedProductId(null);
        setSelectedElement(null);
      }
      // Arrow keys (1px or 10px with Shift) — supports single and multi-selection
      else if (
        (selectedProductId || selectedTargets.length > 0) &&
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const deltaX = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const deltaY = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;

        if (selectedTargets.length > 1) {
          const multiSet = new Set(selectedTargets.map((t) => t.productId));
          const updated = products.map((p) => {
            if (!multiSet.has(p.id)) return p;
            return {
              ...p,
              customStyle: {
                ...(p.customStyle || {}),
                boxOffsetX: (p.customStyle?.boxOffsetX || 0) + deltaX,
                boxOffsetY: (p.customStyle?.boxOffsetY || 0) + deltaY,
                isCustomized: true,
              },
            };
          });
          recordChange(updated, campaign);
        } else {
          updateCustomStyle({
            boxOffsetX: (currentCustom.boxOffsetX || 0) + deltaX,
            boxOffsetY: (currentCustom.boxOffsetY || 0) + deltaY,
          });
        }
      }
      // Tab / Shift+Tab to cycle elements
      else if (e.key === "Tab") {
        e.preventDefault();
        if (pageProducts.length === 0) return;
        const currentIndex = pageProducts.findIndex((p) => p.id === selectedProductId);
        const nextIndex = e.shiftKey
          ? (currentIndex - 1 + pageProducts.length) % pageProducts.length
          : (currentIndex + 1) % pageProducts.length;
        setSelectedProductId(pageProducts[nextIndex].id);
        setSelectedElement("box");
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpacePressed(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [
    handleUndo,
    handleRedo,
    handleAutoFit,
    isSpacePressed,
    pageProducts,
    selectedProductId,
    selectedTargets,
    products,
    campaign,
    recordChange,
    currentCustom,
    updateCustomStyle,
    handleDuplicateProduct,
    handleDeleteProduct,
    handleCopyProduct,
    handlePasteProduct,
    handleInvertSelection,
  ]);

  // Mouse wheel zoom centered on cursor
  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      setZoom((prev) => Math.max(0.15, Math.min(2.5, Number((prev + delta).toFixed(2)))));
    } else if (isSpacePressed || activeTool === "hand") {
      // Pan with wheel
      setPanOffset((prev) => ({
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    }
  };

  // Pan, Zoom (Z) & Marquee mouse down
  const handleMouseDownCanvas = (e: React.MouseEvent) => {
    if (activeTool === "zoom" && e.button === 0) {
      e.preventDefault();
      const delta = e.altKey ? -0.12 : 0.12;
      setZoom((prev) => Math.max(0.15, Math.min(2.5, Number((prev + delta).toFixed(2)))));
      return;
    }

    if (isSpacePressed || activeTool === "hand" || e.button === 1) {
      e.preventDefault();
      setIsPanning(true);
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: panOffset.x,
        panY: panOffset.y,
      };
      return;
    }

    const targetEl = e.target as HTMLElement | null;
    const clickedCard = targetEl?.closest("[data-product-id]");
    const clickedHandle = targetEl?.closest("[data-handle]");
    if (activeTool === "select" && e.button === 0 && !clickedCard && !clickedHandle) {
      // Clicked on empty canvas/page space -> Start Marquee box selection
      isMarqueeRef.current = true;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const startX = e.clientX - rect.left;
      const startY = e.clientY - rect.top;
      marqueeOriginRef.current = { x: startX, y: startY };
      setMarqueeBox({ x: startX, y: startY, width: 0, height: 0 });
    }
  };

  const handleMouseMoveCanvas = (e: React.MouseEvent) => {
    if (isPanning) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setPanOffset({
        x: dragStartRef.current.panX + dx,
        y: dragStartRef.current.panY + dy,
      });
    } else if (isMarqueeRef.current) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const currentX = e.clientX - rect.left;
      const currentY = e.clientY - rect.top;

      const x = Math.min(marqueeOriginRef.current.x, currentX);
      const y = Math.min(marqueeOriginRef.current.y, currentY);
      const width = Math.abs(currentX - marqueeOriginRef.current.x);
      const height = Math.abs(currentY - marqueeOriginRef.current.y);

      setMarqueeBox({ x, y, width, height });
    }
  };

  const handleMouseUpCanvas = (e: React.MouseEvent) => {
    if (isPanning) {
      setIsPanning(false);
    }
    if (isMarqueeRef.current) {
      isMarqueeRef.current = false;
      const box = marqueeBox;
      setMarqueeBox(null);

      if (box && (box.width > 4 || box.height > 4) && mainRef.current) {
        const mainRect = mainRef.current.getBoundingClientRect();
        const mLeft = mainRect.left + box.x;
        const mTop = mainRect.top + box.y;
        const mRight = mLeft + box.width;
        const mBottom = mTop + box.height;

        const storyPageEl = document.getElementById(`story-page-editor-${activePage}`);
        const cardEls = storyPageEl
          ? Array.from(storyPageEl.querySelectorAll<HTMLElement>("[data-product-id]"))
          : [];

        const matchedTargets: SelectedTarget[] = [];
        for (const el of cardEls) {
          const pid = el.getAttribute("data-product-id");
          if (!pid) continue;
          const r = el.getBoundingClientRect();
          const intersects = !(r.right < mLeft || r.left > mRight || r.bottom < mTop || r.top > mBottom);
          if (intersects) {
            matchedTargets.push({ productId: pid, element: "box" });
          }
        }

        if (e.shiftKey) {
          setSelectedTargets((prev) => {
            const existingIds = new Set(prev.map((t) => t.productId));
            const merged = [...prev];
            for (const m of matchedTargets) {
              if (!existingIds.has(m.productId)) merged.push(m);
            }
            if (merged.length > 0 && !selectedProductId) {
              setSelectedProductId(merged[0].productId);
              setSelectedElement("box");
            }
            return merged;
          });
        } else if (matchedTargets.length > 0) {
          setSelectedTargets(matchedTargets);
          setSelectedProductId(matchedTargets[0].productId);
          setSelectedElement("box");
        } else {
          setSelectedTargets([]);
          setSelectedProductId(null);
          setSelectedElement(null);
        }
      } else if (!e.shiftKey) {
        setSelectedTargets([]);
        setSelectedProductId(null);
        setSelectedElement(null);
      }
    }
  };

  // Selection target handler
  const handleSelectTarget = (target: SelectedTarget, multiSelect?: boolean) => {
    setSelectedProductId(target.productId);
    setSelectedElement(target.element);

    if (multiSelect) {
      setSelectedTargets((prev) => {
        const exists = prev.some(
          (t) => t.productId === target.productId && t.element === target.element
        );
        if (exists) {
          return prev.filter(
            (t) => !(t.productId === target.productId && t.element === target.element)
          );
        }
        return [...prev, target];
      });
    } else {
      setSelectedTargets([target]);
    }
  };

  // Pre-flight check generator
  const preflightIssues = useMemo<PreflightIssue[]>(() => {
    const issues: PreflightIssue[] = [];

    products.forEach((p, index) => {
      if (!p.included) return;
      const pageNum = Math.floor(index / perPage) + 1;

      // 1. Missing Photo
      if (!p.image || String(p.image).trim() === "") {
        issues.push({
          id: `missing-photo-${p.id}`,
          type: "missing_photo",
          title: "Produto sem foto",
          description: `"${p.name || p.code || "Item"}" está sem imagem cadastrada.`,
          page: pageNum,
          productId: p.id,
        });
      }

      // 2. Empty or Zero Price
      if (!p.price || String(p.price).trim() === "" || p.price === "0" || p.price === "0,00") {
        issues.push({
          id: `empty-price-${p.id}`,
          type: "empty_price",
          title: "Preço zerado ou vazio",
          description: `"${p.name || p.code || "Item"}" está sem preço definido.`,
          page: pageNum,
          productId: p.id,
        });
      }

      // 3. Font Below Min Legibility
      const cs = p.customStyle || {};
      if (typeof cs.nameFontSize === "number" && cs.nameFontSize < 20) {
        issues.push({
          id: `font-min-${p.id}`,
          type: "font_below_min",
          title: "Fonte abaixo do tamanho mínimo",
          description: `Nome de "${p.name}" está com ${cs.nameFontSize}px (mínimo recomendado: 24px).`,
          page: pageNum,
          productId: p.id,
        });
      }
    });

    return issues;
  }, [products, perPage]);

  // Font warnings for current page
  const fontWarnings = useMemo(() => {
    const warnings: string[] = [];
    pageProducts.forEach((p) => {
      const nameSize = p.customStyle?.nameFontSize;
      if (typeof nameSize === "number" && nameSize < 24) {
        warnings.push(`"${p.name}": fonte do nome em ${nameSize}px (mínimo recomendado: 24px)`);
      }
      const headerSize = p.customStyle?.headerFontSize;
      if (typeof headerSize === "number" && headerSize < 20) {
        warnings.push(`"${p.name}": fonte do cabeçalho em ${headerSize}px (mínimo recomendado: 20px)`);
      }
    });
    return warnings;
  }, [pageProducts]);

  // Proceed button click
  const handleProceedClick = () => {
    if (preflightIssues.length > 0) {
      setShowPreflightModal(true);
    } else {
      onProceedToExport();
    }
  };

  const handleFixIssue = (issue: PreflightIssue) => {
    setActivePage(issue.page);
    if (issue.productId) {
      setSelectedProductId(issue.productId);
      setSelectedElement("box");
    }
  };

  useEffect(() => {
    setRetouchEditedUrl(null);
  }, [retouchModalOpen, selectedProductId]);

  const applyRetouchedImage = (newDataUrl: string) => {
    if (!selectedProductId || !newDataUrl) return;
    const nextProducts = products.map((p) =>
      p.id === selectedProductId ? { ...p, image: newDataUrl } : p
    );
    recordChange(nextProducts, campaign);
  };

  const runAiCutoutSelected = async () => {
    if (!selectedProduct?.image) return;
    setIsRetouchAiProcessing(true);
    try {
      const nextImg = await removePhotoBgSmart(selectedProduct.image);
      if (nextImg) {
        applyRetouchedImage(nextImg);
        setRetouchEditedUrl(nextImg);
      }
    } finally {
      setIsRetouchAiProcessing(false);
    }
  };

  const selectPhotoCraftTool = (
    t: "move" | "select" | "mask" | "eraser" | "hand" | "zoom"
  ) => {
    setStudioTool(t);
    if (t === "hand") setActiveTool("hand");
    else if (t === "zoom") setActiveTool("zoom");
    else setActiveTool("select");

    if ((t === "mask" || t === "eraser") && selectedProduct?.image) {
      setRetouchAutoSelect(false);
      setRetouchModalOpen(true);
    }
  };

  const handleExportPsd = async () => {
    if (pageProducts.length === 0 || isExportingPsd) return;
    setIsExportingPsd(true);
    try {
      await exportEncarteValidadePageAsPsd({
        pageProducts,
        store,
        campaign,
        pageNumber: activePage,
      });
    } finally {
      setIsExportingPsd(false);
    }
  };

  return (
    <div
      data-testid="final-editor-container"
      className="flex flex-col h-[calc(100vh-140px)] min-h-[640px] bg-neutral-900 rounded-xl border border-border overflow-hidden shadow-2xl select-none"
    >
      {/* 1. CABEÇALHO ESTILO PHOTOCRAFT + BARRA DE OPÇÕES */}
      <header className="bg-[#18181b] border-b border-neutral-800 shrink-0 z-30" data-testid="validade-photocraft-topbar">
        {/* Linha 1: Menus PhotoCraft + Página + Voltar / Avançar */}
        <div className="px-3 py-1 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1 flex-wrap">
            <div
              className="h-5 w-5 rounded bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center text-neutral-950 font-black text-[10px] mr-1 shrink-0"
              title="Encarte de Validade — Estúdio PhotoCraft"
            >
              EV
            </div>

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
                    className="absolute left-0 top-full mt-0.5 w-60 bg-[#232326] border border-neutral-700 rounded-md shadow-2xl z-50 py-1 text-xs text-neutral-100"
                  >
                    {menu === "Arquivo" && (
                      <>
                        <button type="button" onClick={() => { setOpenMenu(null); onBackToCampaign(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Voltar para Campanha</button>
                        <button type="button" disabled={isExportingPsd || pageProducts.length === 0} onClick={() => { setOpenMenu(null); void handleExportPsd(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 text-sky-300 font-semibold disabled:opacity-40">Exportar PSD (Camadas Editáveis)</button>
                        <button type="button" onClick={() => { setOpenMenu(null); handleProceedClick(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 text-emerald-300 font-semibold">Avançar para Exportação</button>
                      </>
                    )}
                    {menu === "Editar" && (
                      <>
                        <button type="button" disabled={history.length === 0} onClick={() => { setOpenMenu(null); handleUndo(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Desfazer (Ctrl+Z)</button>
                        <button type="button" disabled={future.length === 0} onClick={() => { setOpenMenu(null); handleRedo(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Refazer (Ctrl+Y)</button>
                        <button type="button" onClick={() => { setOpenMenu(null); setShowShortcutsModal(true); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Atalhos de Teclado (?)</button>
                      </>
                    )}
                    {menu === "Camada" && (
                      <>
                        <button type="button" disabled={!selectedProduct?.image || isRetouchAiProcessing} onClick={() => { setOpenMenu(null); void runAiCutoutSelected(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Remover Fundo da Foto (IA)</button>
                        <button type="button" disabled={!selectedProduct?.image} onClick={() => { setOpenMenu(null); setRetouchAutoSelect(false); setRetouchModalOpen(true); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Editar Máscara / Borracha...</button>
                      </>
                    )}
                    {menu === "Selecionar" && (
                      <>
                        <button type="button" onClick={() => { setOpenMenu(null); selectPhotoCraftTool("move"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Mover / Selecionar Objeto (V)</button>
                        <button type="button" onClick={() => { setOpenMenu(null); selectPhotoCraftTool("select"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Seleção de Objeto (W)</button>
                        <button type="button" disabled={!selectedProduct?.image} onClick={() => { setOpenMenu(null); setRetouchAutoSelect(true); setRetouchModalOpen(true); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30 disabled:opacity-40">Selecionar Assunto (IA)</button>
                        <button type="button" onClick={() => { setOpenMenu(null); selectPhotoCraftTool("mask"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Selecionar Máscara p/ Recorte (B)</button>
                        <button type="button" onClick={() => { setOpenMenu(null); selectPhotoCraftTool("eraser"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Borracha (E)</button>
                        <button type="button" onClick={() => { setOpenMenu(null); selectPhotoCraftTool("hand"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Mão / Mover Tela (H)</button>
                      </>
                    )}
                    {menu === "Exibir" && (
                      <>
                        <button type="button" onClick={() => { setOpenMenu(null); setShowRulers(!showRulers); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">{showRulers ? "Ocultar Réguas (R)" : "Mostrar Réguas (R)"}</button>
                        <button type="button" onClick={() => { setOpenMenu(null); setShowGrid(!showGrid); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">{showGrid ? "Ocultar Grade (G)" : "Mostrar Grade (G)"}</button>
                        <button type="button" onClick={() => { setOpenMenu(null); setSnapToGuides(!snapToGuides); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">{snapToGuides ? "Desativar Snap (U)" : "Ativar Snap (U)"}</button>
                        <button type="button" onClick={() => { setOpenMenu(null); handleAutoFit(); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Ajustar à Tela (Ctrl+0)</button>
                      </>
                    )}
                    {menu === "Janela" && (
                      <>
                        <button type="button" onClick={() => { setOpenMenu(null); setLeftTab("layers"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Painel de Camadas</button>
                        <button type="button" onClick={() => { setOpenMenu(null); setLeftTab("pages"); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Painel de Páginas</button>
                        <button type="button" onClick={() => { setOpenMenu(null); setShowPreflightModal(true); }} className="w-full px-3 py-1.5 text-left hover:bg-blue-600/30">Verificação Pré-Voo (Preflight)</button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}

            <Badge variant="outline" className="text-[10px] font-mono ml-2 border-neutral-700 text-neutral-300">
              Página {activePage} de {totalPages} · {flyerProducts.length} itens
            </Badge>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={onBackToCampaign}
              className="h-6 px-2 text-[11px] font-semibold bg-neutral-900 border-neutral-700 text-neutral-200"
            >
              <ChevronLeft className="h-3.5 w-3.5 mr-0.5" />
              Voltar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isExportingPsd || pageProducts.length === 0}
              onClick={() => void handleExportPsd()}
              data-testid="btn-validade-export-psd"
              title="Exportar PSD com camadas editáveis"
              className="h-6 px-2 bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px]"
            >
              {isExportingPsd ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <FileCode2 className="h-3 w-3 mr-1" />}
              PSD
            </Button>
            <Button
              onClick={handleProceedClick}
              className="h-6 px-2.5 bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-[11px] shadow-md"
              data-testid="proceed-export-button"
            >
              Avançar para Exportação
              <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
            </Button>
          </div>
        </div>

        {/* Linha 2: Sub-barra de Opções PhotoCraft + Zoom + Guias */}
        <div className="px-3 py-1.5 bg-[#202024] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-0.5 border-r border-neutral-700 pr-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleUndo}
                disabled={history.length === 0}
                className="h-6 px-1.5 text-[11px] text-neutral-200 disabled:opacity-30"
                title="Desfazer (Ctrl+Z)"
                data-testid="undo-button"
              >
                <Undo2 className="h-3.5 w-3.5 mr-1" />
                Desfazer
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleRedo}
                disabled={future.length === 0}
                className="h-6 px-1.5 text-[11px] text-neutral-200 disabled:opacity-30"
                title="Refazer (Ctrl+Y)"
                data-testid="redo-button"
              >
                <Redo2 className="h-3.5 w-3.5 mr-1" />
                Refazer
              </Button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-neutral-400">Seleção automática:</span>
              <select
                value={autoSelectMode}
                onChange={(e) => setAutoSelectMode(e.target.value as "camada" | "grupo")}
                className="h-6 rounded bg-neutral-900 border border-neutral-700 px-1.5 text-[11px] text-neutral-200"
              >
                <option value="camada">Camada</option>
                <option value="grupo">Box / Grupo</option>
              </select>
            </div>

            <label className="hidden md:flex items-center gap-1.5 cursor-pointer text-neutral-300">
              <input
                type="checkbox"
                checked={showTransformControls}
                onChange={(e) => setShowTransformControls(e.target.checked)}
                className="accent-blue-500"
              />
              Mostrar controles
            </label>

            <div className="flex items-center gap-0.5 border-l border-neutral-700 pl-2">
              <Button
                variant={showRulers ? "secondary" : "ghost"}
                size="icon"
                className="h-6 w-6"
                onClick={() => setShowRulers(!showRulers)}
                title="Mostrar / Ocultar Réguas (R)"
              >
                <Ruler className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant={showGrid ? "secondary" : "ghost"}
                size="icon"
                className="h-6 w-6"
                onClick={() => setShowGrid(!showGrid)}
                title="Mostrar / Ocultar Grade (G)"
              >
                <Grid className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant={snapToGuides ? "secondary" : "ghost"}
                size="icon"
                className="h-6 w-6"
                onClick={() => setSnapToGuides(!snapToGuides)}
                title="Guias Inteligentes / Snap (U)"
              >
                <Magnet className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={() => setShowShortcutsModal(true)}
                title="Atalhos de Teclado (?)"
              >
                <Keyboard className="h-3.5 w-3.5" />
              </Button>
            </div>

            {studioTool === "select" && (
              <div className="flex items-center gap-2 border-l border-neutral-700 pl-2">
                <button
                  type="button"
                  disabled={!selectedProduct?.image}
                  onClick={() => {
                    setRetouchAutoSelect(true);
                    setRetouchModalOpen(true);
                  }}
                  data-testid="btn-validade-select-subject"
                  className="px-2.5 py-0.5 rounded-full border border-neutral-500 bg-neutral-900 hover:bg-blue-600/25 hover:border-blue-400 text-neutral-100 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Wand2 className="h-3 w-3 text-purple-300" />
                  Selecionar assunto
                </button>
              </div>
            )}

            {(studioTool === "mask" || studioTool === "eraser" || studioTool === "select") && (
              <button
                type="button"
                disabled={!selectedProduct?.image}
                onClick={() => {
                  setRetouchAutoSelect(false);
                  setRetouchModalOpen(true);
                }}
                className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <Paintbrush className="h-3 w-3" />
                {selectedProduct?.image ? "Abrir Máscara / Borracha na Foto" : "Selecione um produto com foto"}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1 border border-neutral-700 rounded bg-neutral-900 px-1.5 py-0.5">
              <span className="text-[10px] text-neutral-400">Painel:</span>
              <select
                value={currentGlobalStyle.panelTheme || "classic_white"}
                onChange={(e) => {
                  const nextTheme = e.target.value as
                    | "classic_white"
                    | "graphite_pop"
                    | "soft_gray"
                    | "dark_neon";
                  const nextCampaign: CampaignConfig = {
                    ...campaign,
                    globalStyle: {
                      ...(campaign.globalStyle || {}),
                      panelTheme: nextTheme,
                    },
                  };
                  recordChange(products, nextCampaign);
                }}
                title="Testar fundo do painel para destacar os produtos"
                className="h-5 bg-neutral-900 text-[10.5px] font-semibold text-amber-300 outline-none cursor-pointer"
              >
                <option value="classic_white">Branco Clássico</option>
                <option value="graphite_pop">Grafite Destaque</option>
                <option value="soft_gray">Cinza Suave</option>
                <option value="dark_neon">Dark Premium</option>
              </select>
            </div>
            <div className="flex items-center border border-neutral-700 rounded bg-neutral-900 p-0.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setZoom((z) => Math.max(0.15, Number((z - 0.05).toFixed(2))))}
                className="h-5 w-5 p-0 text-neutral-300"
                title="Diminuir zoom"
              >
                <ZoomOut className="h-3 w-3" />
              </Button>
              <span className="text-[11px] font-semibold px-1.5 font-mono text-neutral-200 select-none">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.05).toFixed(2))))}
                className="h-5 w-5 p-0 text-neutral-300"
                title="Aumentar zoom"
              >
                <ZoomIn className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleAutoFit}
                className="h-5 px-1.5 text-[10px] font-medium text-neutral-300"
                title="Ajustar à tela (Ctrl+0)"
              >
                Ajustar
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* 2. THREE-COLUMN WORKSPACE + PHOTOCRAFT TOOL RAIL */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Barra Lateral de Ferramentas PhotoCraft (44px) */}
        <div
          className="w-11 bg-[#1b1b1d] border-r border-neutral-800 py-2 flex flex-col items-center gap-1 shrink-0 z-20"
          data-testid="validade-photocraft-toolrail"
        >
          {[
            { id: "move" as const, title: "Mover / Selecionar (V)", icon: <Move className="h-4 w-4" /> },
            { id: "select" as const, title: "Seleção de Objeto / Assunto (W)", icon: <BoxSelect className="h-4 w-4" /> },
            { id: "mask" as const, title: "Selecionar Máscara p/ Recorte (B)", icon: <Paintbrush className="h-4 w-4" /> },
            { id: "eraser" as const, title: "Borracha (E)", icon: <Eraser className="h-4 w-4" /> },
            { id: "hand" as const, title: "Mão / Mover Tela (H)", icon: <Hand className="h-4 w-4" /> },
            { id: "zoom" as const, title: "Zoom (Z)", icon: <ZoomIn className="h-4 w-4" /> },
          ].map((tb) => (
            <button
              key={tb.id}
              type="button"
              title={tb.title}
              onClick={() => selectPhotoCraftTool(tb.id)}
              className={`h-8 w-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
                studioTool === tb.id
                  ? "bg-blue-600/25 text-blue-300 border border-blue-500/60"
                  : "text-neutral-400 hover:text-white hover:bg-neutral-800"
              }`}
            >
              {tb.icon}
            </button>
          ))}

          <div className="w-6 border-t border-neutral-800 my-1" />

          <button
            type="button"
            disabled={!selectedProduct?.image || isRetouchAiProcessing}
            title="Remover Fundo da Foto Selecionada (IA)"
            onClick={() => void runAiCutoutSelected()}
            className="h-8 w-8 rounded flex items-center justify-center text-amber-300 hover:bg-neutral-800 disabled:opacity-40 cursor-pointer"
          >
            {isRetouchAiProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          </button>

          <button
            type="button"
            title="Camadas"
            onClick={() => setLeftTab("layers")}
            className={`h-8 w-8 rounded flex items-center justify-center cursor-pointer ${
              leftTab === "layers"
                ? "bg-blue-600/25 text-blue-300 border border-blue-500/60"
                : "text-neutral-400 hover:text-white hover:bg-neutral-800"
            }`}
          >
            <Layers className="h-4 w-4" />
          </button>
        </div>
        {/* ================================================================= */}
        {/* LEFT COLUMN: PAGES MINIATURES & LAYERS PANEL */}
        {/* ================================================================= */}
        <aside
          data-testid="thumbnails-sidebar"
          className="w-56 lg:w-64 bg-card border-r border-border flex flex-col shrink-0 overflow-hidden z-20"
        >
          {/* Left tabs: Páginas vs Camadas */}
          <div className="p-2 border-b border-border bg-muted/30 grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setLeftTab("pages")}
              className={`py-1.5 text-xs rounded-md font-semibold transition-all flex items-center justify-center gap-1.5 ${
                leftTab === "pages"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              Páginas ({totalPages})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("layers")}
              className={`py-1.5 text-xs rounded-md font-semibold transition-all flex items-center justify-center gap-1.5 ${
                leftTab === "layers"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Camadas
            </button>
          </div>

          {leftTab === "pages" ? (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {Array.from({ length: totalPages }).map((_, pIdx) => {
                const pNumber = pIdx + 1;
                const isCurrent = pNumber === activePage;
                const startIdx = pIdx * perPage;
                const itemsThisPage = flyerProducts.slice(startIdx, startIdx + perPage);
                const customCount = itemsThisPage.filter(
                  (p) => p.customStyle && Object.keys(p.customStyle).length > 0
                ).length;

                return (
                  <button
                    key={`thumb-page-${pNumber}`}
                    type="button"
                    data-testid={`thumbnail-page-${pNumber}`}
                    onClick={() => setActivePage(pNumber)}
                    className={`w-full text-left rounded-lg p-2.5 border transition-all flex flex-col gap-1.5 ${
                      isCurrent
                        ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                        : "border-border hover:bg-muted/50 bg-card"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-bold ${
                          isCurrent ? "text-primary" : "text-foreground"
                        }`}
                      >
                        Página {pNumber}
                      </span>
                      <span className="text-[10px] font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                        {itemsThisPage.length} {itemsThisPage.length === 1 ? "item" : "itens"}
                      </span>
                    </div>

                    {/* Miniature 9:16 layout representation */}
                    <div className="w-full aspect-[9/16] max-h-36 bg-black rounded border border-border relative overflow-hidden flex items-center justify-center shadow-inner">
                      <img
                        src={
                          campaign.template916Image ||
                          "/templates/template-detona-precos-9-16.png"
                        }
                        alt={`Página ${pNumber}`}
                        className="w-full h-full object-cover opacity-80"
                      />
                      <div className="absolute inset-x-2 bottom-2 top-[35%] bg-neutral-200/90 rounded p-1 grid grid-cols-2 gap-0.5 pointer-events-none">
                        {itemsThisPage.map((p, itemIdx) => (
                          <div
                            key={p.id || itemIdx}
                            className="bg-white rounded border border-neutral-300 flex items-center justify-center p-0.5"
                          >
                            <div className="w-full h-1 bg-red-600 rounded-full" />
                          </div>
                        ))}
                      </div>
                    </div>

                    {customCount > 0 && (
                      <div className="flex items-center gap-1 text-[10px] text-primary font-semibold mt-0.5">
                        <Sparkles className="h-3 w-3" />
                        <span>{customCount} customizado(s)</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 overflow-hidden">
              <LayersPanel
                products={pageProducts}
                customStyles={Object.fromEntries(
                  pageProducts.map((p) => [p.id, p.customStyle || {}])
                )}
                selectedTarget={
                  selectedProductId
                    ? { productId: selectedProductId, element: selectedElement || "box" }
                    : null
                }
                selectedTargets={selectedTargets}
                onSelectTarget={handleSelectTarget}
                onToggleLock={handleToggleLock}
                onToggleVisibility={handleToggleVisibility}
                onReorderProduct={handleReorderProduct}
              />
            </div>
          )}
        </aside>

        {/* ================================================================= */}
        {/* CENTER COLUMN: INTERACTIVE CANVAS WITH RULERS & TRANSFORM BOX */}
        {/* ================================================================= */}
        <main
          data-testid="interactive-canvas"
          ref={mainRef}
          onWheel={handleWheel}
          onMouseDown={handleMouseDownCanvas}
          onMouseMove={handleMouseMoveCanvas}
          onMouseUp={handleMouseUpCanvas}
          className={`flex-1 min-w-0 bg-[#121212] flex flex-col relative overflow-hidden select-none ${
            isSpacePressed || activeTool === "hand"
              ? "cursor-grab"
              : activeTool === "zoom"
              ? "cursor-zoom-in"
              : ""
          } ${isPanning ? "cursor-grabbing" : ""}`}
        >
          {/* Top Legibility Warning Banner if font is below 24px */}
          {fontWarnings.length > 0 && (
            <div className="absolute top-8 left-12 right-12 z-30 bg-amber-500 text-black px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-between shadow-lg">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-black" />
                <span>Aviso de Legibilidade: {fontWarnings.join(" · ")}</span>
              </div>
            </div>
          )}

          {/* Rulers Overlay */}
          <CanvasRulers
            zoom={zoom}
            panX={panOffset.x}
            panY={panOffset.y}
            showRulers={showRulers}
            guides={guides}
            onAddGuide={(g) => setGuides((prev) => [...prev, g])}
          />

          {/* Canvas Wrapper */}
          <div
            ref={canvasContainerRef}
            className="flex-1 flex items-center justify-center relative overflow-hidden"
            style={{
              paddingLeft: showRulers ? "24px" : "0",
              paddingTop: showRulers ? "24px" : "0",
            }}
          >
            {/* 1080x1920 Page scaled with transform */}
            <div
              className="relative shrink-0 transition-[transform] duration-75"
              style={{
                width: `${Math.round(1080 * zoom)}px`,
                height: `${Math.round(1920 * zoom)}px`,
                transform: `translate(${panOffset.x}px, ${panOffset.y}px)`,
              }}
            >
              {/* Actual 1080x1920 canvas container */}
              <div
                style={{
                  width: "1080px",
                  height: "1920px",
                  transform: `scale(${zoom})`,
                  transformOrigin: "top left",
                  boxShadow: "0 25px 60px -15px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(255,255,255,0.08)",
                }}
                className="absolute top-0 left-0 bg-black overflow-hidden"
              >
                {/* 1. Underlying StoryPage916 */}
                <div
                  className="w-full h-full"
                  onContextMenu={(e) => {
                    const cardEl = (e.target as HTMLElement | null)?.closest("[data-product-id]");
                    const pid = cardEl?.getAttribute("data-product-id");
                    if (!pid) return;
                    e.preventDefault();
                    e.stopPropagation();
                    handleSelectTarget({ productId: pid, element: "box" }, false);
                    setContextMenu({ x: e.clientX, y: e.clientY, productId: pid });
                  }}
                >
                  <StoryPage916
                    pageNumber={activePage}
                    totalPages={totalPages}
                    products={pageProducts}
                    store={store}
                    campaign={campaign}
                    domId={`story-page-editor-${activePage}`}
                    selectedProductId={selectedProductId}
                    selectedProductIds={selectedTargets.map((t) => t.productId)}
                    selectedElement={selectedElement}
                    onSelectProduct={(id, multi) =>
                      handleSelectTarget({ productId: id, element: "box" }, multi)
                    }
                    onSelectElement={(id, el, multi) =>
                      handleSelectTarget({ productId: id, element: el }, multi)
                    }
                    isInteractive={true}
                  />
                </div>

                {/* 2. Grid overlay */}
                {showGrid && (
                  <div
                    className="absolute inset-0 pointer-events-none z-20"
                    style={{
                      backgroundImage: `linear-gradient(to right, rgba(0, 168, 255, 0.15) 1px, transparent 1px), linear-gradient(to bottom, rgba(0, 168, 255, 0.15) 1px, transparent 1px)`,
                      backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
                    }}
                  />
                )}

                {/* 3. Transform Bounding Box with 8 handles & Smart Guides */}
                {currentBoundingBox && (selectedProduct || selectedTargets.length > 1) && !currentCustom.isLocked && (
                  <TransformBoundingBox
                    box={currentBoundingBox}
                    zoom={zoom}
                    allowRotation={selectedTargets.length <= 1 && selectedElement === "image"}
                    snapGuides={smartGuides}
                    onTransform={handleTransformBox}
                    onTransformEnd={() => {
                      transformStartRef.current = null;
                      setSmartGuides([]);

                      // Auto-Frente + Sombra ao sobrepor outros cards na página
                      if (typeof document !== "undefined") {
                        const activeIds =
                          selectedTargets.length > 0
                            ? Array.from(new Set(selectedTargets.map((t) => t.productId)))
                            : selectedProductId
                            ? [selectedProductId]
                            : [];
                        const storyPageEl = document.getElementById(`story-page-editor-${activePage}`);
                        if (storyPageEl && activeIds.length > 0) {
                          const allCards = Array.from(
                            storyPageEl.querySelectorAll<HTMLElement>("[data-product-id]")
                          );
                          const activeSet = new Set(activeIds);
                          const activeRects = allCards
                            .filter((el) => activeSet.has(el.getAttribute("data-product-id") || ""))
                            .map((el) => el.getBoundingClientRect());
                          const otherCards = allCards.filter(
                            (el) => !activeSet.has(el.getAttribute("data-product-id") || "")
                          );
                          const hasOverlap = activeRects.some((ar) =>
                            otherCards.some((oc) => {
                              const or = oc.getBoundingClientRect();
                              return !(
                                ar.right <= or.left + 2 ||
                                ar.left >= or.right - 2 ||
                                ar.bottom <= or.top + 2 ||
                                ar.top >= or.bottom - 2
                              );
                            })
                          );
                          if (hasOverlap) {
                            const maxZ = Math.max(
                              0,
                              ...pageProducts.map((p) => p.customStyle?.zIndex ?? 0)
                            );
                            const updated = products.map((p) => {
                              if (!activeSet.has(p.id)) return p;
                              const curZ = p.customStyle?.zIndex ?? 0;
                              if (curZ > maxZ) return p;
                              return {
                                ...p,
                                customStyle: {
                                  ...(p.customStyle || {}),
                                  zIndex: Math.max(curZ, maxZ + 1),
                                  isCustomized: true,
                                },
                              };
                            });
                            recordChange(updated, campaign);
                          }
                        }
                      }
                    }}
                  />
                )}
              </div>
            </div>

            {/* Marquee selection rectangle */}
            {marqueeBox && (
              <div
                className="absolute pointer-events-none border border-primary bg-primary/20 z-40"
                style={{
                  left: `${marqueeBox.x}px`,
                  top: `${marqueeBox.y}px`,
                  width: `${marqueeBox.width}px`,
                  height: `${marqueeBox.height}px`,
                }}
              />
            )}
          </div>

          {/* Bottom Status Bar */}
          <footer className="h-7 bg-card border-t border-border px-4 flex items-center justify-between text-[11px] text-muted-foreground shrink-0 z-30">
            <div className="flex items-center gap-3">
              <span>
                Página <b className="text-foreground">{activePage}</b> de {totalPages}
              </span>
              <span>·</span>
              <span>
                Zoom: <b className="text-foreground">{Math.round(zoom * 100)}%</b>
              </span>
              {selectedTargets.length > 1 ? (
                <>
                  <span>·</span>
                  <span>
                    Selecionados:{" "}
                    <b className="text-blue-400">
                      {selectedTargets.length} itens
                    </b>{" "}
                    <span className="hidden md:inline">(arraste para mover juntos ou alinhe à direita)</span>
                  </span>
                </>
              ) : selectedProduct ? (
                <>
                  <span>·</span>
                  <span>
                    Selecionado:{" "}
                    <b className="text-foreground truncate max-w-xs inline-block align-bottom">
                      {selectedProduct.name} ({selectedElement || "box"})
                    </b>
                  </span>
                </>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden sm:inline">Pressione</span>
              <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[10px] font-bold text-foreground">
                ?
              </kbd>
              <span className="hidden sm:inline">para atalhos</span>
            </div>
          </footer>
        </main>

        {/* ================================================================= */}
        {/* RIGHT COLUMN: PROPERTIES PANEL (INSPECTOR) */}
        {/* ================================================================= */}
        <aside
          data-testid="properties-panel"
          className="w-80 lg:w-96 bg-card border-l border-border flex flex-col shrink-0 overflow-hidden z-20"
        >
          <PropertiesPanel
            selectedTarget={
              selectedProductId
                ? { productId: selectedProductId, element: selectedElement || "box" }
                : null
            }
            selectedTargets={selectedTargets}
            product={selectedProduct}
            customStyle={currentCustom}
            globalStyle={currentGlobalStyle}
            scope={scope}
            onChangeScope={setScope}
            onUpdateStyle={updateCustomStyle}
            onUpdateProductData={handleUpdateProductData}
            onResetStyle={handleResetProduct}
            onDuplicateProduct={handleDuplicateProduct}
            onDeleteProduct={handleDeleteProduct}
            onCopyProduct={handleCopyProduct}
            onArrangeLayer={handleArrangeLayer}
            onInvertSelection={handleInvertSelection}
            onAlignElements={(type) => {
              const uniqueMultiIds = Array.from(new Set(selectedTargets.map((t) => t.productId)));
              if (uniqueMultiIds.length > 1 && typeof document !== "undefined") {
                const storyPageEl = document.getElementById(`story-page-editor-${activePage}`);
                if (storyPageEl) {
                  const pageRect = storyPageEl.getBoundingClientRect();
                  const scaleX = pageRect.width > 0 ? 1080 / pageRect.width : 1;
                  const scaleY = pageRect.height > 0 ? 1920 / pageRect.height : 1;
                  const rects = uniqueMultiIds
                    .map((pid) => {
                      const el = document.getElementById(`product-card-${pid}`);
                      if (!el) return null;
                      const r = el.getBoundingClientRect();
                      return {
                        pid,
                        x: (r.left - pageRect.left) * scaleX,
                        y: (r.top - pageRect.top) * scaleY,
                        w: r.width * scaleX,
                        h: r.height * scaleY,
                      };
                    })
                    .filter((item): item is NonNullable<typeof item> => item !== null);

                  if (rects.length > 1) {
                    const minX = Math.min(...rects.map((r) => r.x));
                    const maxRight = Math.max(...rects.map((r) => r.x + r.w));
                    const centerX = (minX + maxRight) / 2;
                    const minY = Math.min(...rects.map((r) => r.y));
                    const maxBottom = Math.max(...rects.map((r) => r.y + r.h));
                    const centerY = (minY + maxBottom) / 2;

                    const deltaMap = new Map<string, { dx: number; dy: number }>();
                    for (const r of rects) {
                      let dx = 0;
                      let dy = 0;
                      if (type === "left") dx = minX - r.x;
                      if (type === "center") dx = centerX - (r.x + r.w / 2);
                      if (type === "right") dx = maxRight - (r.x + r.w);
                      if (type === "top") dy = minY - r.y;
                      if (type === "middle") dy = centerY - (r.y + r.h / 2);
                      if (type === "bottom") dy = maxBottom - (r.y + r.h);
                      deltaMap.set(r.pid, { dx: Math.round(dx), dy: Math.round(dy) });
                    }

                    const updated = products.map((p) => {
                      const d = deltaMap.get(p.id);
                      if (!d) return p;
                      return {
                        ...p,
                        customStyle: {
                          ...(p.customStyle || {}),
                          boxOffsetX: (p.customStyle?.boxOffsetX || 0) + d.dx,
                          boxOffsetY: (p.customStyle?.boxOffsetY || 0) + d.dy,
                          isCustomized: true,
                        },
                      };
                    });
                    recordChange(updated, campaign);
                    return;
                  }
                }
              }

              if (type === "left") updateCustomStyle({ nameAlign: "left" });
              if (type === "center") updateCustomStyle({ nameAlign: "center" });
              if (type === "right") updateCustomStyle({ nameAlign: "right" });
              if (type === "top") updateCustomStyle({ boxOffsetY: 0 });
              if (type === "middle") updateCustomStyle({ boxOffsetY: 0 });
              if (type === "bottom") updateCustomStyle({ boxOffsetY: 0 });
            }}
          />
        </aside>
      </div>

      {/* 3. PRE-FLIGHT CHECK MODAL BEFORE EXPORT */}
      <PreflightModal
        open={showPreflightModal}
        onOpenChange={setShowPreflightModal}
        issues={preflightIssues}
        onFixIssue={handleFixIssue}
        onProceedToExport={onProceedToExport}
      />

      {/* 4. KEYBOARD SHORTCUTS REFERENCE MODAL */}
      <ShortcutsHelpModal
        open={showShortcutsModal}
        onOpenChange={setShowShortcutsModal}
      />

      {/* 5. MODAL PHOTOCRAFT DE RECORTE / MÁSCARA / SELEÇÃO DE ASSUNTO */}
      {selectedProduct?.image && (
        <Dialog open={retouchModalOpen} onOpenChange={(o) => !o && setRetouchModalOpen(false)}>
          <DialogContent className="max-w-5xl bg-[#111113] border-neutral-800 text-neutral-100 p-3">
            <DialogHeader className="flex flex-row items-center justify-between pb-1 pr-8">
              <DialogTitle className="text-sm font-black flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-purple-400" />
                Editor PhotoCraft — {selectedProduct.name || selectedProduct.code}
              </DialogTitle>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (retouchEditedUrl) applyRetouchedImage(retouchEditedUrl);
                    setRetouchModalOpen(false);
                  }}
                  className="h-7 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <Check className="h-3.5 w-3.5 mr-1" /> Aplicar no Produto
                </Button>
              </div>
            </DialogHeader>
            <RecortePhotoCraftEditor
              originalSrc={selectedProduct.image}
              cutoutSrc={retouchEditedUrl || selectedProduct.image}
              isProcessing={isRetouchAiProcessing}
              bgMode={retouchBgMode}
              onChangeBgMode={setRetouchBgMode}
              onRunAiCutout={() => void runAiCutoutSelected()}
              onUpdateCutout={(url) => setRetouchEditedUrl(url)}
              initialTool={(retouchAutoSelect ? "select" : studioTool === "mask" || studioTool === "eraser" ? studioTool : "move") as PhotoCraftTool}
              autoSelectSubject={retouchAutoSelect}
              onDownloadPng={() => {
                const src = retouchEditedUrl || selectedProduct.image;
                if (!src) return;
                const a = document.createElement("a");
                a.href = src;
                a.download = `${selectedProduct.code || "produto"}_recorte.png`;
                a.click();
              }}
              onUploadMore={() => {}}
            />
          </DialogContent>
        </Dialog>
      )}

      {smartObjectStatus && (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[9998] bg-purple-950/95 border border-purple-400/60 text-purple-100 px-4 py-2 rounded-lg text-xs font-semibold shadow-2xl">
          {smartObjectStatus}
        </div>
      )}

      {contextMenu && (() => {
        const ctxProd = products.find((p) => p.id === contextMenu.productId);
        if (!ctxProd) return null;
        return (
          <ProductContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            title={ctxProd.name || ctxProd.code}
            hasImage={Boolean(ctxProd.image)}
            onClose={() => setContextMenu(null)}
            onArrangeLayer={handleArrangeLayer}
            onOpenInPhotoCraft={() => {
              if (!ctxProd.image) return;
              smartObjectCancelRef.current?.();
              void launchPhotoCraftSmartObject({
                image: ctxProd.image,
                name: ctxProd.code || ctxProd.name,
                onStatus: (msg) => {
                  setSmartObjectStatus(msg);
                  setTimeout(() => setSmartObjectStatus(null), 5000);
                },
                onNotInstalled: () => {
                  setSelectedProductId(ctxProd.id);
                  setRetouchModalOpen(true);
                },
                onUpdated: (newDataUrl) => {
                  const updated = products.map((p) =>
                    p.id === ctxProd.id ? { ...p, image: newDataUrl } : p
                  );
                  recordChange(updated, campaign);
                },
              }).then((cancel) => {
                smartObjectCancelRef.current = cancel;
              });
            }}
            onRemoveBg={() => {
              setSelectedProductId(ctxProd.id);
              void runAiCutoutSelected();
            }}
            onOpenRetouch={() => {
              setSelectedProductId(ctxProd.id);
              setRetouchModalOpen(true);
            }}
            onAutoHighlight={() => {
              setSelectedProductId(ctxProd.id);
              updateCustomStyle({ ...PHOTOCRAFT_AUTO_HIGHLIGHT });
            }}
            onDuplicate={() => handleDuplicateProduct(ctxProd.id)}
            onDelete={() => handleDeleteProduct(ctxProd.id)}
          />
        );
      })()}
    </div>
  );
};
