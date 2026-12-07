import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import type {
  EncarteSemanalProduct,
  EncarteSemanalGridConfig,
  EncarteSemanalConfig,
} from "@/types/encarte-semanal";
import {
  DEFAULT_ENCARTE_SEMANAL_CONFIG,
  DEFAULT_ENCARTE_SEMANAL_GRID,
} from "@/types/encarte-semanal";
import {
  loadEncarteSemanalTemplate,
  saveEncarteSemanalTemplate,
  loadEncarteSemanalGridConfig,
  saveEncarteSemanalGridConfig,
  loadEncarteSemanalFooterText,
  saveEncarteSemanalFooterText,
  loadEncarteSemanalProducts,
  saveEncarteSemanalProducts,
  loadStoredCatalog,
  saveStoredCatalog,
  loadFillMode,
  saveFillMode,
  listRecentSemanalFlyers,
  saveRecentSemanalFlyer,
  deleteRecentSemanalFlyer,
  saveSemanalAutoDraftIdb,
  loadSemanalAutoDraftIdb,
  clearSemanalAutoDraftIdb,
  type RecentSemanalFlyer,
} from "@/lib/encarte-semanal-storage";
import {
  calculateEncarteSemanalGridCells,
  getSemanalPageGridConfig,
  getSemanalPageStartOffset,
  paginateEncarteSemanalProducts,
  resolveSemanalPageSlotProducts,
} from "@/lib/encarte-semanal-layout";
import {
  registerLocalFolderPhotos,
  registerLocalFolderHandles,
  getLocalFolderStatus,
  autoResolvePhotosForSemanalProducts,
  processPhotoBankUpload,
  OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
  syncSemanalPhotosFromDriveFolder,
  syncSemanalPhotosFromLocalPalmEndpoint,
  removePhotoBackgroundViaApi,
  removePhotoBackgroundWithRembg,
  removePhotoBackgroundWithLocalAi,
  trimEmptyMarginsSafe,
  getSemanalPhotoSettings,
  type LocalFolderPhotoStatus,
} from "@/lib/encarte-semanal-photos";
import { removeWhiteBackground } from "@/lib/colecoes-image-processor";
import {
  isFileSystemAccessSupported,
  saveFolderHandle,
  getSavedFolderHandle,
  verifyFolderPermission,
  indexLocalFolder,
  crossLocalFolderWithCampaign,
  loadCampaignPhotosFromFolder,
} from "@/lib/local-folder-service";
import type { EncarteProduct } from "@/types/encarte";
import {
  exportEncarteSemanalPageAsPng,
  exportAllEncarteSemanalPagesAsZip,
} from "@/lib/encarte-semanal-export";
import {
  saveEncarteSemanalToComputer,
  openEncarteSemanalFromComputer,
  readEncarteSemanalFromFile,
  type EncarteSemanalProjectFile,
} from "@/lib/encarte-semanal-file-manager";
import { EncarteSemanalCell } from "./EncarteSemanalCell";
import { EncarteSemanalProductModal } from "./EncarteSemanalProductModal";
import { SemanalBrandBoxSuggestions } from "./SemanalBrandBoxSuggestions";
import { buildSemanalBrandFields } from "@/lib/encarte-semanal-groups";
import { EncarteSemanalGridConfigModal } from "./EncarteSemanalGridConfigModal";
import { EncarteSemanalSourceModal } from "./EncarteSemanalSourceModal";
import { EncarteSemanalInArtEditor } from "./EncarteSemanalInArtEditor";
import {
  SemanalPhotoCraftTopBar,
  SemanalPhotoCraftToolRail,
  SemanalPhotoCraftLayersPanel,
  SemanalPhotoCraftRetouchModal,
  type SemanalStudioTool,
  type SemanalViewFormat,
} from "./SemanalPhotoCraftStudio";
import { GlobalSettingsModal } from "@/components/encarte/GlobalSettingsModal";
import { cleanPrincipalDescription } from "@/lib/encarte-semanal-catalog";
import { NavigationDrawer } from "@/components/encarte/NavigationDrawer";
import { useNavigate } from "@tanstack/react-router";
import { clearClientSession } from "@/lib/auth-constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  FileSpreadsheet,
  Download,
  Sliders,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Edit2,
  Trash2,
  CheckCircle2,
  Loader2,
  HelpCircle,
  Calendar,
  Save,
  FolderOpen,
  HardDrive,
  Menu,
  LayoutGrid,
  CalendarClock,
  Layers,
  Star,
  MousePointerClick,
  Zap,
  Undo2,
  Redo2,
  CheckCheck,
  Plus,
  ArrowLeftRight,
  Tag,
  Cloud,
  Settings,
} from "lucide-react";

export const EncarteSemanalWorkspace: React.FC = () => {
  const navigate = useNavigate();
  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);

  // Configurações persistidas
  const [templateImage, setTemplateImage] = useState<string>(() => loadEncarteSemanalTemplate());
  const [gridConfig, setGridConfig] = useState<EncarteSemanalGridConfig>(() =>
    loadEncarteSemanalGridConfig()
  );
  const [footerText, setFooterText] = useState<string>(() => loadEncarteSemanalFooterText());
  const [products, setProducts] = useState<EncarteSemanalProduct[]>(() =>
    loadEncarteSemanalProducts()
  );
  const [storedCatalog, setStoredCatalog] = useState<EncarteSemanalProduct[]>(() => {
    const loaded = loadStoredCatalog();
    if (loaded.length > 0) return loaded;
    const initialProds = loadEncarteSemanalProducts();
    return initialProds.length > 0 ? initialProds : [];
  });
  const [fillMode, setFillMode] = useState<"auto" | "manual">(() => loadFillMode());

  // Alterna para o modo de preenchimento manual (deixa os 20 boxes da arte vazios, guardando a planilha em memória)
  const handleSwitchToManualMode = () => {
    if (products.length > 0 && storedCatalog.length === 0) {
      setStoredCatalog(products);
      saveStoredCatalog(products);
    }
    setFillMode("manual");
    saveFillMode("manual");
    setProducts([]);
    saveEncarteSemanalProducts([]);
    void clearSemanalAutoDraftIdb();
    setAutoSaveLabel(null);
    setSelectedSlotIndex(null);
    setExportMessage("✏️ Modo Manual ativado: tela limpa com boxes vazios. A planilha continua salva na memória! Clique em qualquer box para preencher.");
    setTimeout(() => setExportMessage(null), 5000);
  };

  // Alterna para o modo automático (preenche todos os 20 boxes da arte com os produtos da planilha)
  const handleSwitchToAutoMode = () => {
    setFillMode("auto");
    saveFillMode("auto");
    const catalogToUse = storedCatalog.length > 0 ? storedCatalog : products;
    if (catalogToUse.length > 0) {
      setProducts(catalogToUse);
      saveEncarteSemanalProducts(catalogToUse);
      setExportMessage(`⚡ Modo Automático ativado: todos os boxes foram preenchidos com os ${catalogToUse.length} produtos da planilha!`);
    } else {
      setExportMessage("Nenhuma planilha armazenada ainda. Carregue uma planilha para preencher automaticamente!");
    }
    setTimeout(() => setExportMessage(null), 4000);
  };

  // Estados de navegação e visualização
  const [activeTab, setActiveTab] = useState<"preview" | "tabela" | "pendencias">("preview");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [manualPagesCount, setManualPagesCount] = useState<number>(1);
  const [previewZoom, setPreviewZoom] = useState<number>(0.48);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number | null>(null);
  const [selectedSlotIndices, setSelectedSlotIndices] = useState<number[]>([]);
  const [draggedSlotIndex, setDraggedSlotIndex] = useState<number | null>(null);
  const [dragOverSlotIndex, setDragOverSlotIndex] = useState<number | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [inspectorFocusTick, setInspectorFocusTick] = useState<number>(0);
  const [studioTool, setStudioTool] = useState<SemanalStudioTool>("move");
  const [autoSelectMode, setAutoSelectMode] = useState<"camada" | "grupo">("camada");
  const [showTransformControls, setShowTransformControls] = useState<boolean>(true);
  const [viewFormat, setViewFormat] = useState<SemanalViewFormat>("editor");
  const [showLayersPanel, setShowLayersPanel] = useState<boolean>(true);
  const [configModalOpen, setConfigModalOpen] = useState<boolean>(false);
  const [retouchModalOpen, setRetouchModalOpen] = useState<boolean>(false);
  const [isRetouchAiProcessing, setIsRetouchAiProcessing] = useState<boolean>(false);
  const canvasViewportRef = useRef<HTMLDivElement>(null);

  const handleFitToScreen = useCallback(() => {
    const el = canvasViewportRef.current;
    if (!el || el.clientHeight <= 0 || el.clientWidth <= 0) {
      setPreviewZoom(0.48);
      return;
    }
    const fitW = (el.clientWidth - 24) / 1080;
    const fitH = (el.clientHeight - 24) / 1920;
    const next = Math.max(0.35, Math.min(1.0, Number(Math.min(fitW, fitH).toFixed(2))));
    setPreviewZoom(next);
  }, []);

  useEffect(() => {
    handleFitToScreen();
  }, [handleFitToScreen]);
  const [isEditingFooter, setIsEditingFooter] = useState<boolean>(false);
  const [localFolderStatus, setLocalFolderStatus] = useState<LocalFolderPhotoStatus>(() =>
    getLocalFolderStatus()
  );
  const [driveBarOpen, setDriveBarOpen] = useState<boolean>(false);
  const [driveUrlInput, setDriveUrlInput] = useState<string>(OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL);
  const [isSyncingDrive, setIsSyncingDrive] = useState<boolean>(false);
  const [savedFolderName, setSavedFolderName] = useState<string | null>(null);
  const savedFolderHandleRef = useRef<any>(null);
  const quickFolderInputRef = useRef<HTMLInputElement>(null);

  const connectFromDirectoryHandle = async (dirHandle: any, silent = false) => {
    const knownCodes = products.map((p) => p.code);
    const indexResult = await indexLocalFolder(dirHandle, { knownCodes });
    if (indexResult.files.length === 0) {
      if (!silent) {
        setExportMessage("Nenhuma imagem (.png, .jpg) encontrada na pasta selecionada.");
        setTimeout(() => setExportMessage(null), 4000);
      }
      return;
    }
    registerLocalFolderHandles(indexResult.files, indexResult.folderName || "Pasta Local");

    const tempEncarteProducts: EncarteProduct[] = products.map((p) => ({
      id: p.id,
      code: p.code,
      description: p.description,
      image: p.image || "",
      name: p.description,
      packaging: "",
      validity: "",
      price: "",
      badge: "nenhum",
      unit: "UN",
      included: true,
    }));
    const crossing = crossLocalFolderWithCampaign(indexResult.files, tempEncarteProducts);
    const { loadedPhotos } = await loadCampaignPhotosFromFolder(crossing, tempEncarteProducts);
    if (loadedPhotos.length > 0) {
      registerLocalFolderPhotos(loadedPhotos, indexResult.folderName || "Pasta Local");
    }
    setLocalFolderStatus(getLocalFolderStatus());

    const { updatedProducts, resolvedCount } = autoResolvePhotosForSemanalProducts(products);
    if (resolvedCount > 0) {
      pushHistoryState(updatedProducts);
      setProducts(updatedProducts);
      saveEncarteSemanalProducts(updatedProducts);
    }
    if (!silent) {
      setExportMessage(
        `📁 Pasta Conectada: ${indexResult.files.length} fotos encontradas${resolvedCount > 0 ? ` (${resolvedCount} aplicada(s))` : ""}.`
      );
      setTimeout(() => setExportMessage(null), 4500);
    }
  };

  // Restaura automaticamente a última pasta local conectada (ex: C:\Users\JOAO_VITOR\Desktop\fotos) ao abrir o app
  useEffect(() => {
    if (!isFileSystemAccessSupported()) return;
    getSavedFolderHandle().then(async (saved) => {
      if (saved && saved.handle) {
        savedFolderHandleRef.current = saved.handle;
        setSavedFolderName(saved.folderName);
        const perm = await verifyFolderPermission(saved.handle, false);
        if (perm === "granted") {
          void connectFromDirectoryHandle(saved.handle, true);
        }
      }
    });
  }, []);

  const handleSyncDriveFromToolbar = async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl || driveUrlInput || OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL).trim();
    const codes = products.map((p) => p.code).filter(Boolean);
    setIsSyncingDrive(true);
    try {
      if (codes.length === 0) {
        setExportMessage(
          "Pasta Palm Cescom configurada! Ao digitar qualquer código nos boxes, as fotos PNG serão buscadas automaticamente no Drive."
        );
        setTimeout(() => setExportMessage(null), 4500);
        return;
      }
      const res = await syncSemanalPhotosFromDriveFolder({ url: targetUrl, codes });
      if (!res.ok) {
        setExportMessage(`Aviso Google Drive: ${res.error || "verifique o conector no Lovable."}`);
        setTimeout(() => setExportMessage(null), 5000);
        return;
      }
      let applied = 0;
      const updated = products.map((p) => {
        const drivePhoto = p.code ? res.photoByCode.get(p.code.trim().toLowerCase()) : undefined;
        if (drivePhoto && drivePhoto !== p.image) {
          applied++;
          return { ...p, image: drivePhoto };
        }
        return p;
      });
      if (applied > 0) {
        pushHistoryState(updated);
        setProducts(updated);
        saveEncarteSemanalProducts(updated);
      }
      setExportMessage(
        `☁️ Drive sincronizado: ${res.downloadedCount} baixada(s), ${res.cachedHitsCount} em cache${applied > 0 ? `, ${applied} aplicada(s)` : ""}.`
      );
      setTimeout(() => setExportMessage(null), 4500);
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleQuickFolderConnect = async () => {
    if (!isFileSystemAccessSupported()) {
      quickFolderInputRef.current?.click();
      return;
    }
    try {
      // Se já houver pasta salva aguardando apenas confirmação de leitura, reconecta em 1 clique sem abrir o seletor
      if (savedFolderHandleRef.current && !localFolderStatus.connected) {
        const perm = await verifyFolderPermission(savedFolderHandleRef.current, true);
        if (perm === "granted") {
          await connectFromDirectoryHandle(savedFolderHandleRef.current, false);
          return;
        }
      }
      const dirHandle = await (window as any).showDirectoryPicker();
      if (!dirHandle) return;
      await saveFolderHandle(dirHandle);
      savedFolderHandleRef.current = dirHandle;
      setSavedFolderName(dirHandle.name || "Pasta Local");
      await connectFromDirectoryHandle(dirHandle, false);
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        quickFolderInputRef.current?.click();
      }
    }
  };

  const handleQuickFolderInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      const loadedPhotos = await processPhotoBankUpload(files);
      if (loadedPhotos.length === 0) {
        setExportMessage("Nenhuma imagem válida (.png, .jpg, .webp) encontrada na pasta.");
        setTimeout(() => setExportMessage(null), 4000);
        return;
      }
      registerLocalFolderPhotos(loadedPhotos, "Pasta Local");
      setLocalFolderStatus(getLocalFolderStatus());

      const { updatedProducts, resolvedCount } = autoResolvePhotosForSemanalProducts(products);
      if (resolvedCount > 0) {
        pushHistoryState(updatedProducts);
        setProducts(updatedProducts);
        saveEncarteSemanalProducts(updatedProducts);
      }
      setExportMessage(
        `📁 Pasta Conectada: ${loadedPhotos.length} fotos encontradas${resolvedCount > 0 ? ` (${resolvedCount} aplicada(s))` : ""}.`
      );
      setTimeout(() => setExportMessage(null), 4500);
    } finally {
      e.target.value = "";
    }
  };

  // Modais
  const [sourceModalOpen, setSourceModalOpen] = useState<boolean>(false);
  const [sourceModalInitialTab, setSourceModalInitialTab] = useState<"planilha" | "config">("planilha");
  const [globalSettingsOpen, setGlobalSettingsOpen] = useState<boolean>(false);
  const [isRemovingBulkBg, setIsRemovingBulkBg] = useState<boolean>(false);
  const [bulkBgProgress, setBulkBgProgress] = useState<{ done: number; total: number } | null>(null);
  const [autoSaveLabel, setAutoSaveLabel] = useState<string | null>(null);
  const hasHydratedIdbDraftRef = useRef<boolean>(false);

  // Remover fundos em massa de todas as imagens com fundo sólido / AgileCDN / JPG
  const handleBulkRemoveBackground = async () => {
    const needsRemoval = (src?: string) => {
      const s = (src || "").trim();
      if (!s) return false;
      return !s.startsWith("data:image/png");
    };

    const targetProducts = products.filter(
      (p) => needsRemoval(p.image) || needsRemoval(p.secondaryImage)
    );
    if (targetProducts.length === 0) {
      setExportMessage("✓ Todas as fotos já estão em PNG sem fundo!");
      setTimeout(() => setExportMessage(null), 3500);
      return;
    }

    setIsRemovingBulkBg(true);
    setBulkBgProgress({ done: 0, total: targetProducts.length });

    let rembgAvailable = true;
    let apiQuotaExhausted = false;
    const removeSingle = async (src: string): Promise<string> => {
      if (rembgAvailable) {
        const rembgRes = await removePhotoBackgroundWithRembg(src, "isnet-general-use");
        if (rembgRes?.dataUrl) return rembgRes.dataUrl;
        rembgAvailable = false;
      }
      if (!apiQuotaExhausted) {
        try {
          const apiRes = await removePhotoBackgroundViaApi(src);
          if (apiRes.ok && apiRes.dataUrl) {
            return await trimEmptyMarginsSafe(apiRes.dataUrl);
          }
          if (apiRes.error && (apiRes.error.includes("402") || apiRes.error.includes("exhausted"))) {
            apiQuotaExhausted = true;
          }
        } catch {
          apiQuotaExhausted = true;
        }
      }
      try {
        const aiLocal = await removePhotoBackgroundWithLocalAi(src);
        if (aiLocal) return aiLocal;
      } catch {
        /* fallback simples abaixo */
      }
      try {
        const localRes = await removeWhiteBackground(src);
        if (localRes) return await trimEmptyMarginsSafe(localRes);
      } catch {
        /* keep original */
      }
      return src;
    };

    try {
      const updatedMap = new Map<string, EncarteSemanalProduct>();
      let done = 0;
      const BATCH_SIZE = 3;

      for (let i = 0; i < targetProducts.length; i += BATCH_SIZE) {
        const batch = targetProducts.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (prod) => {
            const nextImage = needsRemoval(prod.image)
              ? await removeSingle(prod.image!)
              : prod.image;
            const nextSec = needsRemoval(prod.secondaryImage)
              ? await removeSingle(prod.secondaryImage!)
              : prod.secondaryImage;
            updatedMap.set(prod.id, {
              ...prod,
              image: nextImage,
              secondaryImage: nextSec,
            });
            done++;
            setBulkBgProgress({ done, total: targetProducts.length });
          })
        );
      }

      const nextList = products.map((p) => updatedMap.get(p.id) || p);
      setProducts(nextList);
      saveEncarteSemanalProducts(nextList);
      pushHistoryState(nextList);
      const nextCatalog = storedCatalog.map((p) => updatedMap.get(p.id) || p);
      setStoredCatalog(nextCatalog);
      saveStoredCatalog(nextCatalog);

      setExportMessage(`✓ Fundo removido em massa de ${done} produto(s)!`);
      setTimeout(() => setExportMessage(null), 5000);
    } finally {
      setIsRemovingBulkBg(false);
      setBulkBgProgress(null);
    }
  };
  const [gridModalOpen, setGridModalOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<EncarteSemanalProduct | null>(null);
  const [productModalOpen, setProductModalOpen] = useState<boolean>(false);
  const [qualityModalOpen, setQualityModalOpen] = useState<boolean>(false);

  // Histórico de Desfazer / Refazer (Ctrl + Z / Ctrl + Y)
  const [history, setHistory] = useState<EncarteSemanalProduct[][]>(() => [loadEncarteSemanalProducts()]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const isUndoRedoActionRef = useRef<boolean>(false);

  const pushHistoryState = (newProducts: EncarteSemanalProduct[]) => {
    if (isUndoRedoActionRef.current) return;
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      const next = [...sliced, newProducts];
      if (next.length > 25) next.shift();
      return next;
    });
    setHistoryIndex((prev) => Math.min(prev + 1, 24));
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      isUndoRedoActionRef.current = true;
      const targetState = history[historyIndex - 1];
      setHistoryIndex(historyIndex - 1);
      setProducts(targetState);
      saveEncarteSemanalProducts(targetState);
      setExportMessage("↶ Desfazer aplicado");
      setTimeout(() => {
        isUndoRedoActionRef.current = false;
        setExportMessage(null);
      }, 1500);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      isUndoRedoActionRef.current = true;
      const targetState = history[historyIndex + 1];
      setHistoryIndex(historyIndex + 1);
      setProducts(targetState);
      saveEncarteSemanalProducts(targetState);
      setExportMessage("↷ Refazer aplicado");
      setTimeout(() => {
        isUndoRedoActionRef.current = false;
        setExportMessage(null);
      }, 1500);
    }
  };

  // Ao voltar do Estúdio de Recorte (/recorte), aplica os recortes sem depender do limite de 5MB do localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      __RECORTE_APPLIED__?: Map<string, { primary?: string; secondary?: string }>;
    };
    const applied = win.__RECORTE_APPLIED__;
    if (!applied || applied.size === 0) return;
    delete win.__RECORTE_APPLIED__;

    const mergeCutouts = (list: EncarteSemanalProduct[]) =>
      list.map((p) => {
        const hit = applied.get(p.id);
        if (!hit) return p;
        return {
          ...p,
          image: hit.primary || p.image,
          secondaryImage: hit.secondary || p.secondaryImage,
        };
      });

    setProducts((prev) => {
      const updated = mergeCutouts(prev);
      saveEncarteSemanalProducts(updated);
      return updated;
    });
    setStoredCatalog((prev) => {
      const updated = mergeCutouts(prev);
      saveStoredCatalog(updated);
      return updated;
    });
    setExportMessage(`✂️ ${applied.size} recorte(s) aplicado(s) ao encarte!`);
    setTimeout(() => setExportMessage(null), 4000);
  }, []);

  // Restaura automaticamente o rascunho completo do IndexedDB ao abrir (protege contra limite de 5MB do localStorage)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    void loadSemanalAutoDraftIdb().then((draft) => {
      if (!active) return;
      hasHydratedIdbDraftRef.current = true;
      if (!draft) return;

      const hasMoreOrRicherProducts =
        (draft.products?.length || 0) > 0 &&
        (products.length === 0 ||
          draft.products.some((dp) => {
            const cur = products.find((p) => p.id === dp.id);
            return Boolean(dp.image && (!cur || !cur.image));
          }));

      if (hasMoreOrRicherProducts) {
        setProducts(draft.products);
        setHistory([draft.products]);
        setHistoryIndex(0);
      }
      if ((draft.storedCatalog?.length || 0) > 0 && storedCatalog.length === 0) {
        setStoredCatalog(draft.storedCatalog);
      }
      if (draft.footerText && draft.footerText !== footerText && !footerText) {
        setFooterText(draft.footerText);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-save contínuo após cada alteração de box, foto, descrição, rodapé ou grade
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (products.length === 0 && storedCatalog.length === 0) return;

    const timer = setTimeout(() => {
      saveEncarteSemanalProducts(products);
      void saveSemanalAutoDraftIdb({
        products,
        storedCatalog,
        footerText,
        templateImage,
        gridConfig,
      }).then((ok) => {
        if (!ok) return;
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, "0");
        const mm = String(now.getMinutes()).padStart(2, "0");
        setAutoSaveLabel(`Salvo automaticamente às ${hh}:${mm}`);
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [products, storedCatalog, footerText, templateImage, gridConfig]);

  // Ao abrir no servidor local, substitui automaticamente fotos antigas com fundo branco (agilecdn) pelos PNGs locais da pasta Palm
  useEffect(() => {
    if (typeof window === "undefined") return;
    const allCurrent = [...products, ...storedCatalog];
    const codesToUpgrade = Array.from(
      new Set(
        allCurrent.flatMap((p) => {
          const list: string[] = [];
          const primary = (p.code || p.originalCode || "").trim();
          if (primary && (!p.image || p.image.includes("agilecdn.com.br"))) list.push(primary);
          const sec = (p.secondaryCode || "").trim();
          if (sec && (!p.secondaryImage || p.secondaryImage.includes("agilecdn.com.br"))) list.push(sec);
          return list;
        })
      )
    );
    if (codesToUpgrade.length === 0) return;

    void syncSemanalPhotosFromLocalPalmEndpoint(codesToUpgrade).then((localMap) => {
      if (localMap.size === 0) return;
      const upgradeList = (list: EncarteSemanalProduct[]) =>
        list.map((p) => {
          const primary = (p.code || p.originalCode || "").trim().toLowerCase();
          const sec = (p.secondaryCode || "").trim().toLowerCase();
          const lp = primary ? localMap.get(primary) : undefined;
          const ls = sec ? localMap.get(sec) : undefined;
          if (!lp && !ls) return p;
          return {
            ...p,
            image: lp || p.image,
            secondaryImage: ls || p.secondaryImage,
            duplicatePhoto: ls ? false : p.duplicatePhoto,
          };
        });

      setProducts((prev) => {
        const updated = upgradeList(prev);
        saveEncarteSemanalProducts(updated);
        return updated;
      });
      setStoredCatalog((prev) => {
        const updated = upgradeList(prev);
        saveStoredCatalog(updated);
        return updated;
      });
    });
  }, []);

  // Estados de Salvamento na Pasta do Computador (File System Access)
  const [currentFileName, setCurrentFileName] = useState<string | null>(null);
  const [fileHandle, setFileHandle] = useState<any>(null);
  const [isSavingFile, setIsSavingFile] = useState<boolean>(false);
  const [recentFlyers, setRecentFlyers] = useState<RecentSemanalFlyer[]>([]);
  const [recentMenuOpen, setRecentMenuOpen] = useState<boolean>(false);

  useEffect(() => {
    listRecentSemanalFlyers().then(setRecentFlyers);
  }, []);

  const handleNewEncarte = () => {
    if (
      products.length > 0 &&
      !window.confirm("Deseja iniciar um Novo Encarte em branco? Os produtos atuais da tela serão limpos.")
    ) {
      return;
    }
    setProducts([]);
    saveEncarteSemanalProducts([]);
    void clearSemanalAutoDraftIdb();
    setAutoSaveLabel(null);
    setHistory([[]]);
    setHistoryIndex(0);
    setFileHandle(null);
    setCurrentFileName(null);
    setSelectedSlotIndex(null);
    setInspectorOpen(false);
    setManualPagesCount(1);
    setCurrentPage(1);
    setActiveTab("preview");
    setExportMessage("✨ Novo encarte em branco pronto para edição.");
    setTimeout(() => setExportMessage(null), 3500);
  };

  const bgFileInputRef = useRef<HTMLInputElement>(null);
  const openProjectFileInputRef = useRef<HTMLInputElement>(null);

  // Aplica os dados de um projeto carregado do computador
  const applyLoadedProject = (project: EncarteSemanalProjectFile, handle?: any) => {
    if (project.products && Array.isArray(project.products)) {
      setProducts(project.products);
      saveEncarteSemanalProducts(project.products);
    }
    if (project.templateImage) {
      setTemplateImage(project.templateImage);
      saveEncarteSemanalTemplate(project.templateImage);
    }
    if (project.gridConfig) {
      setGridConfig(project.gridConfig);
      saveEncarteSemanalGridConfig(project.gridConfig);
    }
    if (typeof project.footerText === "string") {
      setFooterText(project.footerText);
      saveEncarteSemanalFooterText(project.footerText);
    }
    if (handle) {
      setFileHandle(handle);
      setCurrentFileName(handle.name || project.name);
    } else {
      setCurrentFileName(project.name);
    }
    setCurrentPage(1);
    setActiveTab("preview");
    setRecentMenuOpen(false);
    void saveRecentSemanalFlyer({
      name: handle?.name || project.name || "Encarte Semanal",
      products: project.products || [],
      templateImage: project.templateImage || templateImage,
      footerText: typeof project.footerText === "string" ? project.footerText : footerText,
      gridConfig: project.gridConfig || gridConfig,
    }).then(setRecentFlyers);
    setExportMessage(`✓ Encarte aberto: ${handle?.name || project.name}`);
    setTimeout(() => setExportMessage(null), 4000);
  };

  const handleOpenRecentFlyer = (recent: RecentSemanalFlyer) => {
    applyLoadedProject({
      version: 1,
      format: "encarte-semanal",
      id: recent.id,
      createdAt: recent.savedAt,
      updatedAt: recent.savedAt,
      name: recent.name,
      products: recent.products,
      templateImage: recent.templateImage,
      footerText: recent.footerText,
      gridConfig: recent.gridConfig,
    });
  };

  // Salvar na pasta do computador (grava diretamente no mesmo arquivo se já tiver handle)
  const handleSaveToComputer = async (forceSaveAs = false) => {
    if (products.length === 0) {
      alert("Nenhum produto para salvar. Carregue produtos ou adicione dados antes de salvar.");
      return;
    }

    setIsSavingFile(true);
    try {
      const result = await saveEncarteSemanalToComputer(products, {
        name: currentFileName || "Encarte Semanal - Ofertas da Semana",
        templateImage,
        footerText,
        gridConfig,
        existingFileHandle: forceSaveAs ? null : fileHandle,
        suggestedFilename: currentFileName || undefined,
      });

      if (result.ok) {
        if (result.fileHandle) {
          setFileHandle(result.fileHandle);
        }
        if (result.filename) {
          setCurrentFileName(result.filename);
        }
        void saveRecentSemanalFlyer({
          name: result.filename || currentFileName || "Encarte Semanal - Ofertas da Semana",
          products,
          templateImage,
          footerText,
          gridConfig,
        }).then(setRecentFlyers);
        setExportMessage(`✓ Encarte salvo com sucesso na pasta do computador (${result.filename})`);
        setTimeout(() => setExportMessage(null), 4000);
      } else if (result.error && !result.error.includes("cancelado")) {
        alert(result.error);
      }
    } catch (err: any) {
      alert(`Erro ao salvar no computador: ${err?.message || err}`);
    } finally {
      setIsSavingFile(false);
    }
  };

  // Abrir encarte salvo previamente na pasta do computador
  const handleOpenFromComputer = async () => {
    const isIframe = typeof window !== "undefined" && window.self !== window.top;
    if (isIframe) {
      openProjectFileInputRef.current?.click();
      return;
    }

    try {
      const result = await openEncarteSemanalFromComputer();
      if (result.ok && result.project) {
        applyLoadedProject(result.project, result.fileHandle);
      } else if (!result.ok) {
        if (
          result.error &&
          (result.error.includes("não suporta") ||
            result.error.includes("sub frame") ||
            result.error.includes("Cross origin"))
        ) {
          openProjectFileInputRef.current?.click();
        } else if (result.error && !result.error.includes("cancelad")) {
          alert(result.error);
        }
      }
    } catch {
      openProjectFileInputRef.current?.click();
    }
  };

  // Fallback de abertura via input tradicional
  const handleFallbackFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const result = await readEncarteSemanalFromFile(file);
    if (result.ok && result.project) {
      applyLoadedProject(result.project);
    } else {
      alert(result.error || "Não foi possível carregar o arquivo.");
    }
    // Limpa valor para permitir reabertura do mesmo arquivo
    e.target.value = "";
  };

  // Salvar alterações de produtos no localStorage
  useEffect(() => {
    saveEncarteSemanalProducts(products);
  }, [products]);

  // Salvar alterações do texto do rodapé
  const handleFooterTextChange = (text: string) => {
    setFooterText(text);
    saveEncarteSemanalFooterText(text);
  };

  // Trocar modelo de fundo (NÃO apaga a planilha/produtos carregados!)
  const handleTemplateUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setTemplateImage(dataUrl);
      saveEncarteSemanalTemplate(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleResetTemplate = () => {
    const defaultTemplate = DEFAULT_ENCARTE_SEMANAL_CONFIG.templateImage;
    setTemplateImage(defaultTemplate);
    saveEncarteSemanalTemplate(defaultTemplate);
  };

  // Layout e paginação:
  // Separa produtos válidos (com foto) das pendências (sem foto)
  const pagination = useMemo(() => {
    return paginateEncarteSemanalProducts(products, gridConfig.itemsPerPage || 20);
  }, [products, gridConfig.itemsPerPage]);

  const { pages, pendingProducts, totalPages } = pagination;
  const maxProductPage = products.reduce((max, p) => Math.max(max, p.pageIndex || 1), 1);
  const effectiveTotalPages = Math.max(1, totalPages, manualPagesCount, maxProductPage);
  const currentProducts = pages[currentPage - 1] || [];

  const currentPageGridConfig = useMemo(() => {
    return getSemanalPageGridConfig(gridConfig, currentPage);
  }, [gridConfig, currentPage]);

  // Coordenadas calculadas das células da grade para a página atual
  const gridCells = useMemo(() => {
    return calculateEncarteSemanalGridCells(currentPageGridConfig);
  }, [currentPageGridConfig]);

  // Obtém o produto atribuído ao box em uma página específica, mantendo cada página 100% isolada e sem duplicar slots
  const getProductAtSlotForPage = (pageNum: number, slotIdx: number): EncarteSemanalProduct | null => {
    const pGrid = getSemanalPageGridConfig(gridConfig, pageNum);
    const totalSlots = pGrid.itemsPerPage || 20;
    const pageItems = pages[pageNum - 1] || [];
    const resolved = resolveSemanalPageSlotProducts(products, gridConfig, pageNum, pageItems, totalSlots);
    return resolved[slotIdx] ?? null;
  };

  // Obtém o produto atribuído ao box (slot 0..N-1) na tela atual
  const getProductAtSlot = (slotIdx: number): EncarteSemanalProduct | null => {
    return getProductAtSlotForPage(currentPage, slotIdx);
  };

  const compactPageSlots = (
    list: EncarteSemanalProduct[],
    cfg: EncarteSemanalGridConfig,
    onlyPage?: number
  ): EncarteSemanalProduct[] => {
    const pagesToCompact = new Set<number>();
    if (onlyPage !== undefined) {
      pagesToCompact.add(onlyPage);
    } else {
      for (const p of list) {
        if (p.pageIndex) pagesToCompact.add(p.pageIndex);
      }
    }

    const updatedById = new Map<string, EncarteSemanalProduct>();
    for (const pNum of pagesToCompact) {
      const startOffset = getSemanalPageStartOffset(cfg, pNum);
      const pageItems = list
        .filter((p) => p.included !== false && (p.pageIndex || 1) === pNum)
        .sort((a, b) => (a.pageSlotIndex ?? a.slotIndex ?? 0) - (b.pageSlotIndex ?? b.slotIndex ?? 0));
      pageItems.forEach((p, idx) => {
        updatedById.set(p.id, {
          ...p,
          pageIndex: pNum,
          pageSlotIndex: idx,
          slotIndex: startOffset + idx,
        });
      });
    }
    return list.map((p) => updatedById.get(p.id) ?? p);
  };

  // Salva ou atualiza um produto digitado diretamente dentro da arte (Figma/Canva)
  const handleSaveSlotProduct = (
    slotIdx: number,
    updated: EncarteSemanalProduct,
    absorbProductIds?: string[]
  ) => {
    const targetGlobalIndex = getSemanalPageStartOffset(gridConfig, currentPage) + slotIdx;
    const existingAtSlot = getProductAtSlot(slotIdx);
    const productWithSlot: EncarteSemanalProduct = {
      ...updated,
      pageIndex: currentPage,
      pageSlotIndex: slotIdx,
      slotIndex: targetGlobalIndex,
    };

    const copy = [...products];
    const existingIdx = copy.findIndex(
      (p) =>
        (p.pageIndex === currentPage && p.pageSlotIndex === slotIdx) ||
        (existingAtSlot && p.id === existingAtSlot.id) ||
        p.id === updated.id
    );

    if (existingIdx >= 0) {
      copy[existingIdx] = productWithSlot;
    } else {
      copy.push(productWithSlot);
    }

    const absorbSet = new Set((absorbProductIds || []).filter((id) => id && id !== productWithSlot.id));
    const deduped = copy.filter(
      (p, idx) =>
        !absorbSet.has(p.id) &&
        (idx === existingIdx ||
          (existingIdx < 0 && idx === copy.length - 1) ||
          !(
            (p.pageIndex === currentPage && p.pageSlotIndex === slotIdx) ||
            p.id === productWithSlot.id
          ))
    );

    const finalProducts = absorbSet.size > 0 ? compactPageSlots(deduped, gridConfig) : deduped;

    setProducts(finalProducts);
    saveEncarteSemanalProducts(finalProducts);
    pushHistoryState(finalProducts);
  };

  const handlePatchProductById = (productId: string, patch: Partial<EncarteSemanalProduct>) => {
    setProducts((prev) => {
      let changed = false;
      const next = prev.map((p) => {
        if (p.id !== productId) return p;
        changed = true;
        return { ...p, ...patch };
      });
      if (!changed) return prev;
      saveEncarteSemanalProducts(next);
      return next;
    });
  };

  // Junta produtos da mesma marca em um Box da Marca (máx. 4 itens), no lugar do primeiro selecionado
  const handleCreateBrandBox = (brand: string, productIds: string[]) => {
    const chosen = products.filter((p) => productIds.includes(p.id)).slice(0, 4);
    const first = chosen[0];
    if (!first) return;
    const removeIds = new Set(productIds);
    const fields = buildSemanalBrandFields(
      brand,
      chosen.map((p) => ({ code: p.code, description: p.originalDescription || p.description, image: p.image }))
    );
    const box: EncarteSemanalProduct = {
      ...first,
      ...fields,
      id: `semanal-marca-${Date.now()}`,
      secondaryCode: undefined,
      secondaryImage: undefined,
      additionalProducts: undefined,
      photoTransforms: chosen.map(() => ({ x: 0, y: 0, scale: 1 })),
    };
    const nextRaw = products.flatMap((p) => (p.id === first.id ? [box] : removeIds.has(p.id) ? [] : [p]));
    const next = compactPageSlots(nextRaw, gridConfig);
    setProducts(next);
    saveEncarteSemanalProducts(next);
    pushHistoryState(next);
  };

  // Limpa o produto do box selecionado (volta a ser slot vazio)
  const handleClearSlotProduct = (slotIdx: number) => {
    const currentProd = getProductAtSlot(slotIdx);

    const filtered = products.filter((p) => {
      if (currentProd && p.id === currentProd.id) return false;
      if (p.pageIndex === currentPage && p.pageSlotIndex === slotIdx) return false;
      return true;
    });

    setProducts(filtered);
    saveEncarteSemanalProducts(filtered);
    pushHistoryState(filtered);
    setSelectedSlotIndex(null);
  };

  // Troca rápida de posição entre dois boxes (Swap) na página atual
  const handleSwapSlots = (fromSlotIdx: number, toSlotIdx: number) => {
    if (fromSlotIdx === toSlotIdx) return;
    const pageOffset = getSemanalPageStartOffset(gridConfig, currentPage);
    const globalFrom = pageOffset + fromSlotIdx;
    const globalTo = pageOffset + toSlotIdx;

    const prodFrom = getProductAtSlot(fromSlotIdx);
    const prodTo = getProductAtSlot(toSlotIdx);

    if (!prodFrom && !prodTo) return;

    const copy = [...products];
    const idxA = prodFrom ? copy.findIndex((p) => p.id === prodFrom.id) : -1;
    const idxB = prodTo ? copy.findIndex((p) => p.id === prodTo.id) : -1;

    if (idxA >= 0 && idxB >= 0) {
      const temp = copy[idxA];
      copy[idxA] = { ...copy[idxB], pageIndex: currentPage, pageSlotIndex: fromSlotIdx, slotIndex: globalFrom };
      copy[idxB] = { ...temp, pageIndex: currentPage, pageSlotIndex: toSlotIdx, slotIndex: globalTo };
    } else if (idxA >= 0 && idxB < 0) {
      copy[idxA] = { ...copy[idxA], pageIndex: currentPage, pageSlotIndex: toSlotIdx, slotIndex: globalTo };
    } else if (idxA < 0 && idxB >= 0) {
      copy[idxB] = { ...copy[idxB], pageIndex: currentPage, pageSlotIndex: fromSlotIdx, slotIndex: globalFrom };
    }

    setProducts(copy);
    saveEncarteSemanalProducts(copy);
    pushHistoryState(copy);

    setExportMessage(`↔️ Box ${fromSlotIdx + 1} e Box ${toSlotIdx + 1} invertidos com sucesso!`);
    setTimeout(() => setExportMessage(null), 3000);
  };

  // Atalhos internos estilo PhotoCraft (Ctrl+Z/Y/A/D/+/−/0, V/W/B/E/Z, Shift/Ctrl/Alt, Delete, Setas)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      const isInput = activeTag === "input" || activeTag === "textarea" || activeTag === "select" || (document.activeElement as HTMLElement | null)?.isContentEditable;
      if (isInput) return;

      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (mod && (key === "y" || (key === "z" && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === "a") {
        e.preventDefault();
        const filled = gridCells.map((_, i) => i).filter((i) => Boolean(getProductAtSlot(i)));
        setSelectedSlotIndices(filled);
        if (filled.length > 0) setSelectedSlotIndex(filled[0]);
        return;
      }
      if ((mod && key === "d") || e.key === "Escape") {
        setSelectedSlotIndex(null);
        setSelectedSlotIndices([]);
        setInspectorOpen(false);
        return;
      }
      if (mod && (key === "=" || key === "+")) {
        e.preventDefault();
        setPreviewZoom((z) => Math.min(1.2, Number((z + 0.08).toFixed(2))));
        return;
      }
      if (mod && key === "-") {
        e.preventDefault();
        setPreviewZoom((z) => Math.max(0.25, Number((z - 0.08).toFixed(2))));
        return;
      }
      if (mod && key === "0") {
        e.preventDefault();
        handleFitToScreen();
        return;
      }

      // Troca silenciosa de ferramentas estilo PhotoCraft (sem poluir a tela)
      if (!mod && !e.altKey) {
        if (key === "v") { setStudioTool("move"); return; }
        if (key === "w") { setStudioTool("select"); return; }
        if (key === "b") {
          setStudioTool("mask");
          if (selectedSlotIndex !== null && getProductAtSlot(selectedSlotIndex)?.image) setRetouchModalOpen(true);
          return;
        }
        if (key === "e") {
          setStudioTool("eraser");
          if (selectedSlotIndex !== null && getProductAtSlot(selectedSlotIndex)?.image) setRetouchModalOpen(true);
          return;
        }
        if (key === "z") { setStudioTool("zoom"); return; }
        if (e.key === "F7") {
          e.preventDefault();
          setShowLayersPanel((v) => !v);
          return;
        }
      }

      const activeTargets = selectedSlotIndices.length > 0
        ? selectedSlotIndices
        : selectedSlotIndex !== null
        ? [selectedSlotIndex]
        : [];

      if ((e.key === "Delete" || e.key === "Backspace") && activeTargets.length > 0) {
        e.preventDefault();
        const idsToRemove = new Set(
          activeTargets.map((idx) => getProductAtSlot(idx)?.id).filter(Boolean) as string[]
        );
        if (idsToRemove.size > 0) {
          const filtered = products.filter((p) => !idsToRemove.has(p.id));
          setProducts(filtered);
          saveEncarteSemanalProducts(filtered);
          pushHistoryState(filtered);
          setSelectedSlotIndex(null);
          setSelectedSlotIndices([]);
          setInspectorOpen(false);
        }
        return;
      }

      if (activeTargets.length > 0 && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const targetIds = new Set(
          activeTargets.map((idx) => getProductAtSlot(idx)?.id).filter(Boolean) as string[]
        );
        if (targetIds.size > 0) {
          const next = products.map((p) =>
            targetIds.has(p.id)
              ? { ...p, offsetX: (p.offsetX || 0) + dx, offsetY: (p.offsetY || 0) + dy }
              : p
          );
          setProducts(next);
          saveEncarteSemanalProducts(next);
          pushHistoryState(next);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedSlotIndex, selectedSlotIndices, historyIndex, history, products, gridCells, handleFitToScreen]);

  // Edição de um produto
  const handleEditProduct = (product: EncarteSemanalProduct) => {
    setEditingProduct(product);
    setProductModalOpen(true);
  };

  const handleSaveProduct = (updated: EncarteSemanalProduct) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
  };

  const handleDeleteProduct = (productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
  };

  const handleTogglePrincipal = (productId: string) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== productId) return p;
        if (p.isPrincipal) {
          return {
            ...p,
            isPrincipal: false,
            code: p.originalCode || "",
            description: p.originalDescription || p.description,
          };
        }
        return {
          ...p,
          isPrincipal: true,
          originalCode: p.originalCode || p.code,
          code: "",
          originalDescription: p.originalDescription || p.description,
          description: cleanPrincipalDescription(p.description),
        };
      })
    );
  };

  const handleMoveProduct = (fromIndex: number, direction: "up" | "down") => {
    const toIndex = direction === "up" ? fromIndex - 1 : fromIndex + 1;
    if (toIndex < 0 || toIndex >= products.length) return;

    setProducts((prev) => {
      const copy = [...prev];
      const item = copy[fromIndex];
      copy[fromIndex] = copy[toIndex];
      copy[toIndex] = item;
      return copy;
    });
  };

  // Carregar dados de exemplo caso esteja vazio
  const handleLoadSample = () => {
    const sampleProducts: EncarteSemanalProduct[] = [
      { id: "1", code: "19396", description: "AMEIXA EM CALDA LATA PREDILECTA" },
      { id: "2", code: "5522", description: "GOIABADA BLOCO PREDILECTA" },
      { id: "3", code: "25573", description: "MOLHO MADEIRA STAND UP PREDILECTA" },
      { id: "4", code: "10314", description: "AZEITONA 100G C/ CAROÇO VALE FÉRTIL" },
      { id: "5", code: "24657", description: "BEBIDA DE AMENDOAS ALMOND BREEZE" },
      { id: "6", code: "2664", description: "COCO RALADO ADOÇADO MENINA 50G", limit: "1000CX" },
      { id: "7", code: "3182", description: "REFRESCO TORNADO" },
      { id: "8", code: "25710", description: "MAIONESE CASEIRA PET LIZA" },
      { id: "9", code: "3246", description: "PÊSSEGO EM CALDA GB" },
      { id: "10", code: "19124", description: "BATATA PALHA EXTRA FINA YOKI" },
      { id: "11", code: "21061", description: "MOLHO TOMATE TRAD. SACHÊ POMAROLA" },
      { id: "12", code: "400", description: "FERMENTO EM PÓ LEVE 12 E PAGUE 11 ROYAL" },
      { id: "13", code: "5279", description: "AÇÚCAR CONFEITEIRO GLAÇÚCAR" },
      { id: "14", code: "2201", description: "BEBIDA LÁCTEA 15GR PROFORCE ZERO LACTOSE" },
      { id: "15", code: "1165", description: "CUSCUZ, AMIDO DE MILHO E ÓLEO SINHÁ" },
      { id: "16", code: "13678", description: "LEITE DE COCO TP DUCOCO 1L" },
      { id: "17", code: "4201", description: "BEBIDA LÁCTEA IBITURUNA" },
      { id: "18", code: "5794", description: "LASANHA DIRETO AO FORNO PETYBON" },
      { id: "19", code: "14352", description: "LASANHA DIRETO AO FORNO E FERMENTO DONA BENTA" },
      { id: "20", code: "8501", description: "SUCO TP NECTAR 200ML E REFRESCO MARATÁ" },
    ];
    setProducts(sampleProducts);
  };

  // Exportação PNG da página atual
  const handleExportCurrentPng = async () => {
    // Coleta produtos visíveis nesta página (mantendo exatamente os slots 0 a 19 e produtos principais)
    const slotProducts = gridCells.map((_, idx) => getProductAtSlot(idx));
    const hasAnyProduct = slotProducts.some((p) =>
      Boolean(p && (p.code?.trim() || p.description?.trim() || p.isPrincipal))
    );

    if (!hasAnyProduct) {
      alert("Nenhum produto cadastrado nesta página para exportar.");
      return;
    }

    setIsExporting(true);
    setExportMessage("Gerando PNG em alta resolução (1080x1920)...");
    try {
      const config: EncarteSemanalConfig = {
        name: "Encarte Semanal - Ofertas da Semana",
        templateImage,
        footerText,
        gridConfig: currentPageGridConfig,
        exportScale: 2,
      };

      await exportEncarteSemanalPageAsPng(slotProducts, config, currentPage);
      setExportMessage("✓ Imagem PNG baixada com sucesso!");
      setTimeout(() => setExportMessage(null), 3500);
    } catch (err: any) {
      alert(`Erro ao exportar PNG: ${err?.message || err}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleClearAllSlots = () => {
    if (products.length === 0) return;
    const confirmClear = window.confirm(
      "Deseja limpar todos os produtos da grade para começar com boxes vazios?"
    );
    if (!confirmClear) return;
    setProducts([]);
    saveEncarteSemanalProducts([]);
    void clearSemanalAutoDraftIdb();
    setAutoSaveLabel(null);
    setSelectedSlotIndex(null);
  };

  // Exportação ZIP de todas as páginas (respeitando produtos e quantidade de boxes individuais de cada página)
  const handleExportAllZip = async () => {
    const perPageLists: EncarteSemanalProduct[][] = [];
    for (let p = 1; p <= effectiveTotalPages; p++) {
      const pGrid = getSemanalPageGridConfig(gridConfig, p);
      const count = pGrid.itemsPerPage || 20;
      const pageSlots: EncarteSemanalProduct[] = [];
      for (let s = 0; s < count; s++) {
        const prod = getProductAtSlotForPage(p, s);
        if (prod) pageSlots[s] = prod;
      }
      if (pageSlots.some(Boolean)) {
        perPageLists.push(pageSlots);
      }
    }

    if (perPageLists.length === 0) {
      alert("Nenhum produto válido para exportar.");
      return;
    }

    setIsExporting(true);
    try {
      const config: EncarteSemanalConfig = {
        name: "Encarte Semanal - Ofertas da Semana",
        templateImage,
        footerText,
        gridConfig,
        exportScale: 2,
      };

      await exportAllEncarteSemanalPagesAsZip(
        perPageLists,
        config,
        (current, total) => {
          setExportMessage(`Renderizando página ${current} de ${total}...`);
        }
      );
      setExportMessage("✓ Arquivo ZIP baixado com sucesso!");
      setTimeout(() => setExportMessage(null), 3500);
    } catch (err: any) {
      alert(`Erro ao gerar ZIP: ${err?.message || err}`);
    } finally {
      setIsExporting(false);
    }
  };

  // Handlers de navegação com duplo fallback (TanStack Router + window.location)
  const handleBackToHome = () => {
    if (typeof window !== "undefined") {
      try {
        navigate({ to: "/" as never });
      } catch {
        window.location.href = "/";
      }
    }
  };

  const handleNavigateValidade = () => {
    if (typeof window !== "undefined") {
      try {
        navigate({ to: "/painel-validade" as never });
      } catch {
        window.location.href = "/painel-validade";
      }
    }
  };

  const handleNavigateColecoes = () => {
    if (typeof window !== "undefined") {
      try {
        navigate({ to: "/colecoes" as never });
      } catch {
        window.location.href = "/colecoes";
      }
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#0d0d0d] text-white">
      {/* 1. BARRA SUPERIOR FIXA: NAVEGAÇÃO GLOBAL & SAÍDA DO SISTEMA */}
      <header className="border-b border-neutral-800 bg-[#121212] px-3 sm:px-5 py-1.5 sticky top-0 z-50 shadow-xl">
        <div className="max-w-[1920px] mx-auto flex flex-wrap items-center justify-between gap-2">
          {/* Lado Esquerdo: BOTÃO VOLTAR DESTACADO & MENU GAVETA */}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleBackToHome}
              className="bg-gradient-to-r from-[#5B0E1E] to-[#8C142B] hover:from-[#751227] hover:to-[#A31833] text-white font-bold text-xs h-9 px-3.5 border border-red-500/50 shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
              title="Voltar para a tela inicial / Gerador de Encartes Principal"
              data-testid="btn-back-to-encartes"
            >
              <ChevronLeft className="h-4 w-4 text-red-200" />
              <span>← Voltar ao Menu Principal</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setNavDrawerOpen(true)}
              className="h-9 px-3 bg-neutral-900 border-neutral-700 text-neutral-300 hover:text-white hover:bg-neutral-800 text-xs"
              title="Abrir Menu Completo do Sistema"
              data-testid="btn-semanal-menu-drawer"
            >
              <Menu className="h-4 w-4 mr-1.5" />
              <span>Menu</span>
            </Button>
          </div>

          {/* Centro: SELETOR DE MÓDULOS (Segmented Control Estilo Apple - Sempre Visível) */}
          <nav className="flex items-center bg-black/70 border border-neutral-800 p-0.5 rounded-xl shadow-inner text-xs">
            <button
              type="button"
              onClick={handleBackToHome}
              className="px-3 py-1.5 rounded-lg font-semibold text-neutral-400 hover:text-white hover:bg-neutral-800/60 transition-all flex items-center gap-1.5 cursor-pointer"
              title="Ir para o Encarte de Validade"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-red-400" />
              <span>Validade</span>
            </button>

            <span
              className="px-3 py-1.5 rounded-lg font-black bg-gradient-to-r from-amber-600 to-amber-500 text-neutral-950 shadow-md flex items-center gap-1.5 cursor-default"
              title="Você está no Encarte Semanal permanente"
            >
              <Sparkles className="w-3.5 h-3.5 text-neutral-950" />
              <span>Semanal</span>
            </span>

            <button
              type="button"
              onClick={handleNavigateValidade}
              className="px-3 py-1.5 rounded-lg font-semibold text-neutral-400 hover:text-blue-300 hover:bg-neutral-800/60 transition-all flex items-center gap-1.5 cursor-pointer"
              title="Ir para o Painel de Acompanhamento (Rotina 8230)"
            >
              <CalendarClock className="w-3.5 h-3.5 text-blue-400" />
              <span>Acompanhamento</span>
            </button>
          </nav>

          {/* Lado Direito: Logo Cescom Trimmed */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-2.5 py-1 rounded-lg">
              <img
                src="/logo-cescom-trimmed.png"
                alt="Cescom Distribuidor"
                className="h-4 w-auto object-contain"
              />
              <span className="text-[11px] font-bold text-neutral-300">
                Cescom
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* 2. BARRA SUPERIOR ENXUTA: ARQUIVO, ABAS E EXPORTAÇÃO */}
      <div className="bg-[#181818] border-b border-neutral-800 px-3 sm:px-5 py-1.5">
        <div className="max-w-[1920px] mx-auto flex flex-wrap items-center justify-between gap-2">
          {/* Inputs ocultos globais (sempre montados) */}
          <input
            ref={bgFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleTemplateUpload}
          />
          <input
            ref={openProjectFileInputRef}
            type="file"
            accept=".json,.encarte"
            className="hidden"
            onChange={handleFallbackFileInputChange}
          />
          <input
            ref={quickFolderInputRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is a non-standard browser attribute
            webkitdirectory=""
            directory=""
            className="hidden"
            onChange={handleQuickFolderInputChange}
          />

          {/* Identidade do Encarte Semanal & Indicador de Arquivo */}
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center text-neutral-950 font-black text-xs shadow-md shrink-0">
              ES
            </div>
            <div>
              <h2 className="text-xs font-black tracking-wide text-white uppercase flex items-center gap-1.5 leading-tight">
                Encarte Semanal
                <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.2 rounded">
                  1080×1920
                </span>
              </h2>
              {currentFileName ? (
                <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-mono">
                  <HardDrive className="h-3 w-3" />
                  <span className="truncate max-w-[200px]">{currentFileName}</span>
                  {autoSaveLabel && (
                    <span className="text-[10px] text-neutral-400 font-sans ml-1">• {autoSaveLabel}</span>
                  )}
                </div>
              ) : (
                <p className="text-[10px] text-neutral-400">
                  {autoSaveLabel || "Clique em qualquer box para editar"}
                </p>
              )}
            </div>
          </div>

          {/* Abas Centrais: Visualizar / Lista / Pendências */}
          <div className="flex items-center gap-1 bg-black/60 p-0.5 rounded-lg border border-neutral-800">
            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                activeTab === "preview"
                  ? "bg-neutral-800 text-amber-300 shadow-xs"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Visualizar Encarte ({totalPages})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("tabela")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                activeTab === "tabela"
                  ? "bg-neutral-800 text-amber-300 shadow-xs"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              <Edit2 className="h-3.5 w-3.5" />
              Lista de Produtos ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("pendencias")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                activeTab === "pendencias"
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
              Pendências / Sem Foto ({pendingProducts.length})
            </button>
          </div>

          {/* Ações Principais: Abrir, Salvar, Desfazer/Refazer, Gerar Banner, Exportar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-0.5 bg-neutral-900 border border-neutral-800 p-0.5 rounded-lg">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleOpenFromComputer}
                className="text-neutral-300 hover:text-white text-xs h-7 px-2"
                title="Abrir encarte salvo previamente na pasta do computador"
                data-testid="btn-open-from-pc"
              >
                <FolderOpen className="h-3.5 w-3.5 mr-1 text-blue-400" />
                Abrir
              </Button>

              <div className="relative">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setRecentMenuOpen((v) => !v)}
                  className={`text-xs h-7 px-2 ${
                    recentMenuOpen ? "bg-neutral-800 text-amber-300" : "text-neutral-300 hover:text-white"
                  }`}
                  title="Abrir encartes recentes salvos"
                  data-testid="btn-open-recent"
                >
                  <CalendarClock className="h-3.5 w-3.5 mr-1 text-amber-400" />
                  Recentes{recentFlyers.length > 0 ? ` (${recentFlyers.length})` : ""}
                </Button>
                {recentMenuOpen && (
                  <div className="absolute right-0 top-full mt-1 w-72 bg-[#161616] border border-neutral-700 rounded-xl shadow-2xl z-50 p-2 space-y-1">
                    <div className="flex items-center justify-between px-2 py-1 border-b border-neutral-800 text-[10px] font-bold uppercase text-amber-300">
                      <span>Encartes Recentes</span>
                      <button
                        type="button"
                        onClick={() => setRecentMenuOpen(false)}
                        className="text-neutral-400 hover:text-white cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                    {recentFlyers.length === 0 ? (
                      <div className="text-[11px] text-neutral-400 px-2 py-3 text-center">
                        Nenhum encarte recente salvo ainda.
                      </div>
                    ) : (
                      <div className="max-h-64 overflow-y-auto divide-y divide-neutral-800/80">
                        {recentFlyers.map((recent) => (
                          <div
                            key={recent.id}
                            className="flex items-center justify-between gap-2 p-2 hover:bg-neutral-800/70 rounded-lg"
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenRecentFlyer(recent)}
                              className="flex-1 text-left min-w-0 cursor-pointer"
                            >
                              <div className="text-xs font-bold text-white truncate">{recent.name}</div>
                              <div className="text-[10px] text-neutral-400">
                                {recent.productCount} produto(s) •{" "}
                                {new Date(recent.savedAt).toLocaleString("pt-BR", {
                                  day: "2-digit",
                                  month: "2-digit",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteRecentSemanalFlyer(recent.id).then(setRecentFlyers)}
                              className="text-neutral-500 hover:text-red-400 p-1 cursor-pointer"
                              title="Remover dos recentes"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => handleSaveToComputer(false)}
                disabled={isSavingFile || products.length === 0}
                className="text-emerald-400 hover:text-emerald-300 text-xs h-7 px-2 font-bold"
                title="Salvar alterações no arquivo atual"
                data-testid="btn-save-to-pc"
              >
                {isSavingFile ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5 mr-1" />
                )}
                Salvar
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => handleSaveToComputer(true)}
                disabled={isSavingFile || products.length === 0}
                className="text-emerald-300 hover:text-white text-xs h-7 px-2"
                title="Salvar como um novo arquivo no computador"
                data-testid="btn-save-as-pc"
              >
                Salvar como
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleNewEncarte}
                className="text-neutral-300 hover:text-red-300 text-xs h-7 px-2"
                title="Iniciar um novo encarte em branco"
                data-testid="btn-top-new"
              >
                Novo
              </Button>
            </div>

            {/* Desfazer / Refazer */}
            <div className="flex items-center gap-0.5 bg-neutral-900 border border-neutral-800 p-0.5 rounded-lg">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleUndo}
                disabled={historyIndex <= 0}
                className="text-neutral-300 hover:text-white disabled:opacity-30 text-xs h-7 px-1.5"
                title="Desfazer (Ctrl + Z)"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleRedo}
                disabled={historyIndex >= history.length - 1}
                className="text-neutral-300 hover:text-white disabled:opacity-30 text-xs h-7 px-1.5"
                title="Refazer (Ctrl + Y)"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (typeof window !== "undefined") {
                  const sourceList = products.length > 0 ? products : storedCatalog;
                  (window as unknown as Record<string, unknown>)['__RECORTE_HANDOFF__'] = sourceList;
                }
                void navigate({ to: "/recorte" });
              }}
              className="bg-neutral-900 border-neutral-700 text-purple-300 hover:bg-neutral-800 hover:text-white text-xs h-8 px-2.5 font-semibold"
              title="Abrir Estúdio de Recorte IA (BiRefNet + rembg)"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1.5" />
              Estúdio Recorte
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void navigate({ to: "/banners", search: { page: currentPage } })}
              className="bg-neutral-900 border-neutral-700 text-amber-300 hover:bg-neutral-800 hover:text-white text-xs h-8 px-2.5 font-semibold"
              title="Abrir estúdio de Banners & Story com os produtos desta tela"
            >
              <ImageIcon className="h-3.5 w-3.5 mr-1.5" />
              Gerar Banner ({currentPage})
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleExportCurrentPng}
              disabled={isExporting || (currentProducts.length === 0 && products.length === 0)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-8 shadow-md"
              data-testid="btn-export-png"
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5 mr-1.5" />
              )}
              Exportar PNG
            </Button>

            {totalPages > 1 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleExportAllZip}
                disabled={isExporting}
                className="bg-neutral-900 border-neutral-700 text-white hover:bg-neutral-800 text-xs h-8 px-2.5"
              >
                ZIP ({totalPages})
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setGlobalSettingsOpen(true)}
              className="bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white h-8 w-8 p-0"
              title="Configurações Globais (Página, Grade e Banco de Fotos)"
              data-testid="btn-global-settings"
            >
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Notificação de Exportação */}
        {exportMessage && (
          <div className="max-w-[1920px] mx-auto mt-2 p-2 bg-neutral-900/90 border border-emerald-500/40 rounded-lg text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>{exportMessage}</span>
          </div>
        )}

        {driveBarOpen && (
          <div className="max-w-[1920px] mx-auto mt-2 p-2.5 bg-blue-950/70 border border-blue-800/80 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-blue-200 flex items-center gap-1.5">
                <Cloud className="h-3.5 w-3.5 text-blue-400" />
                Pasta Google Drive (FOTOS PALM CESCOM):
              </span>
              <Input
                type="url"
                value={driveUrlInput}
                onChange={(e) => setDriveUrlInput(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="h-7 w-72 sm:w-96 text-[11px] bg-neutral-950 border-blue-800 text-neutral-100 font-mono"
                aria-label="Link da pasta do Google Drive"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setDriveUrlInput(OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL);
                  void handleSyncDriveFromToolbar(OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL);
                }}
                disabled={isSyncingDrive}
                className="h-7 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3"
              >
                {isSyncingDrive ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                ) : (
                  <Cloud className="h-3.5 w-3.5 mr-1" />
                )}
                Usar Pasta Palm Cescom do Drive
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleSyncDriveFromToolbar()}
                disabled={isSyncingDrive}
                className="h-7 bg-neutral-900 border-blue-700 text-blue-200 hover:text-white text-xs px-3"
              >
                Sincronizar Link
              </Button>
            </div>
          </div>
        )}
      </div>


      {/* 3. CONTEÚDO PRINCIPAL */}
      <main className="flex-1 max-w-[1920px] w-full mx-auto px-2 sm:px-4 py-2 space-y-2">
        {/* 3.1 ABA DE PRÉ-VISUALIZAÇÃO DO ENCARTE */}
        {activeTab === "preview" && (
          <div className="bg-[#141414] border border-neutral-800 rounded-xl p-2 sm:p-3 space-y-2 shadow-md">
            {/* Banner Orientador caso não haja produtos carregados */}
            {products.length === 0 && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white flex items-center gap-2">
                      Edição Direta na Arte (Estilo Canva/Figma) Habilitada
                      <span className="bg-amber-400 text-neutral-950 text-[10px] px-1.5 py-0.2 rounded-full font-black">
                        Clique em qualquer box
                      </span>
                    </h4>
                    <p className="text-[11px] text-neutral-400">
                      Clique em qualquer um dos 20 boxes abaixo na arte para digitar o código com predição de texto e puxar a foto automaticamente. Você também pode carregar uma planilha ou testar com o exemplo.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setSourceModalOpen(true)}
                    className="bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs h-8"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" />
                    Carregar Planilha & Fotos
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleLoadSample}
                    className="bg-neutral-900 border-neutral-700 text-neutral-300 hover:text-white text-xs h-8"
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1.5 text-purple-400" />
                    Exemplo (20 Itens)
                  </Button>
                </div>
              </div>
            )}

            {/* Controles de Navegação e Zoom */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-neutral-900 border border-neutral-800 p-2.5 rounded-xl text-xs">
              {/* Navegação entre páginas */}
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-8 bg-neutral-800 border-neutral-700 text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="font-bold text-white px-2">
                  Tela {currentPage} de {effectiveTotalPages} (
                  {gridCells.filter((_, idx) => Boolean(getProductAtSlot(idx))).length} produtos)
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={currentPage >= effectiveTotalPages}
                  onClick={() => setCurrentPage((p) => Math.min(effectiveTotalPages, p + 1))}
                  className="h-8 bg-neutral-800 border-neutral-700 text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const nextPage = effectiveTotalPages + 1;
                    setManualPagesCount(nextPage);
                    setCurrentPage(nextPage);
                    setSelectedSlotIndex(null);
                    setInspectorOpen(false);
                  }}
                  className="h-8 bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25 hover:text-amber-200 font-bold text-xs px-2.5 cursor-pointer"
                  title="Criar uma nova página (ex: Página 2) para montar outro encarte na mesma campanha"
                  data-testid="btn-add-page"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Página {effectiveTotalPages + 1}
                </Button>
                <div className="flex items-center gap-1.5 bg-neutral-950/70 border border-neutral-800 rounded-md px-2 h-8">
                  <span className="text-[11px] text-neutral-400 font-semibold whitespace-nowrap">
                    Boxes Pág. {currentPage}:
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    value={currentPageGridConfig.itemsPerPage}
                    onChange={(e) => {
                      const count = Math.max(1, Math.min(36, parseInt(e.target.value) || 1));
                      const updated: EncarteSemanalGridConfig = {
                        ...gridConfig,
                        perPageItems: {
                          ...(gridConfig.perPageItems || {}),
                          [currentPage]: count,
                        },
                      };
                      setGridConfig(updated);
                      saveEncarteSemanalGridConfig(updated);

                      // Se existirem produtos além de `count` enquanto há buracos vazios na página, compacta os slots para não esconder produtos
                      const hasOutOfRange = products.some(
                        (p) =>
                          p.included !== false &&
                          (p.pageIndex || 1) === currentPage &&
                          (p.pageSlotIndex ?? 0) >= count
                      );
                      if (hasOutOfRange) {
                        const compacted = compactPageSlots(products, updated, currentPage);
                        setProducts(compacted);
                        saveEncarteSemanalProducts(compacted);
                        pushHistoryState(compacted);
                      }
                    }}
                    className="w-11 bg-neutral-900 border border-neutral-700 rounded px-1.5 py-0.5 text-center text-amber-300 font-bold text-xs focus:outline-none focus:border-amber-400"
                    title="Quantidade de boxes apenas nesta página"
                    data-testid="input-page-box-count"
                  />
                </div>
              </div>

              {/* Informação do Modelo Atual */}
              <div className="text-[11px] text-neutral-400 hidden sm:block">
                1080×1920 • {currentProducts.length} produto(s) nesta tela
              </div>

              {/* Controles de Zoom estilo Illustrator / Canva */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPreviewZoom((z) => Math.max(0.25, Number((z - 0.08).toFixed(2))))}
                  className="h-7 px-2 text-neutral-300 hover:text-white"
                  title="Reduzir zoom (Ctrl + Scroll)"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </Button>
                <span className="font-mono text-neutral-300 w-11 text-center text-xs font-bold">
                  {Math.round(previewZoom * 100)}%
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPreviewZoom((z) => Math.min(1.2, Number((z + 0.08).toFixed(2))))}
                  className="h-7 px-2 text-neutral-300 hover:text-white"
                  title="Aumentar zoom (Ctrl + Scroll)"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </Button>
                <button
                  type="button"
                  onClick={handleFitToScreen}
                  className="px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
                  title="Ajustar zoom à altura da tela"
                >
                  Ajustar
                </button>
                {[
                  { label: "55%", val: 0.55 },
                  { label: "75%", val: 0.75 },
                  { label: "100%", val: 1.0 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setPreviewZoom(preset.val)}
                    className={`px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                      Math.abs(previewZoom - preset.val) < 0.03
                        ? "bg-amber-500 text-neutral-950"
                        : "bg-neutral-800 text-neutral-300 hover:bg-neutral-700"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <SemanalPhotoCraftTopBar
              activeTool={studioTool}
              autoSelectMode={autoSelectMode}
              onChangeAutoSelectMode={setAutoSelectMode}
              showTransformControls={showTransformControls}
              onToggleTransformControls={setShowTransformControls}
              viewFormat={viewFormat}
              onChangeViewFormat={setViewFormat}
              showLayersPanel={showLayersPanel}
              onToggleLayersPanel={() => setShowLayersPanel((v) => !v)}
              selectedProduct={selectedSlotIndex !== null ? getProductAtSlot(selectedSlotIndex) : null}
              canUndo={historyIndex > 0}
              canRedo={historyIndex < history.length - 1}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onOpenFile={() => void handleOpenFromComputer()}
              onSaveFile={() => void handleSaveToComputer(false)}
              onExportPng={() => void handleExportCurrentPng()}
              onCenterPhotoH={() => {
                if (selectedSlotIndex === null) return;
                const p = getProductAtSlot(selectedSlotIndex);
                if (p) handleSaveSlotProduct(selectedSlotIndex, { ...p, offsetX: 0 });
              }}
              onCenterPhotoV={() => {
                if (selectedSlotIndex === null) return;
                const p = getProductAtSlot(selectedSlotIndex);
                if (p) handleSaveSlotProduct(selectedSlotIndex, { ...p, offsetY: 0 });
              }}
              onResetPhotoTransform={() => {
                if (selectedSlotIndex === null) return;
                const p = getProductAtSlot(selectedSlotIndex);
                if (p) handleSaveSlotProduct(selectedSlotIndex, { ...p, offsetX: 0, offsetY: 0, scale: 1 });
              }}
              onOpenRetouchSelected={() => {
                if (selectedSlotIndex === null) return;
                const p = getProductAtSlot(selectedSlotIndex);
                if (p?.image) setRetouchModalOpen(true);
              }}
              onRunBgRemovalSelected={() => {
                if (selectedSlotIndex === null) return;
                const p = getProductAtSlot(selectedSlotIndex);
                if (!p?.image) return;
                void (async () => {
                  setIsRetouchAiProcessing(true);
                  try {
                    const nextImg = await removePhotoBgSmart(p.image!);
                    if (nextImg) handleSaveSlotProduct(selectedSlotIndex, { ...p, image: nextImg });
                  } finally {
                    setIsRetouchAiProcessing(false);
                  }
                })();
              }}
              onTogglePrincipalSelected={() => {
                if (selectedSlotIndex === null) return;
                const p = getProductAtSlot(selectedSlotIndex);
                if (p) handleTogglePrincipal(p.id);
              }}
              onSelectAllTool={(t) => {
                setStudioTool(t);
                if ((t === "mask" || t === "eraser") && selectedSlotIndex !== null && getProductAtSlot(selectedSlotIndex)?.image) {
                  setRetouchModalOpen(true);
                } else if (t === "zoom") {
                  setPreviewZoom((z) => (Math.abs(z - 1) < 0.05 ? 0.55 : 1));
                }
              }}
              onChangeZoomPreset={(z) => {
                if (z === "fit") handleFitToScreen();
                else setPreviewZoom(z);
              }}
              onOpenEncarteConfig={() => setConfigModalOpen(true)}
            />

            {/* Layout Estúdio Profissional estilo PhotoCraft (ToolRail 44px + Canvas Central + Dock Direito Empilhado) */}
            <div className="flex flex-col lg:flex-row gap-2.5 items-stretch">
              <SemanalPhotoCraftToolRail
                activeTool={studioTool}
                onSelectTool={(t) => {
                  setStudioTool(t);
                  if ((t === "mask" || t === "eraser") && selectedSlotIndex !== null && getProductAtSlot(selectedSlotIndex)?.image) {
                    setRetouchModalOpen(true);
                  } else if (t === "zoom") {
                    setPreviewZoom((z) => (Math.abs(z - 1) < 0.05 ? 0.55 : 1));
                  }
                }}
                onRunAiCutout={() => void handleBulkRemoveBackground()}
                onToggleLayers={() => setShowLayersPanel((v) => !v)}
                showLayersPanel={showLayersPanel}
              />

              {/* Área do Canvas 1080x1920 com Aba de Documento estilo PhotoCraft, Zoom suave e Ctrl+Scroll */}
              <div className="flex-1 min-w-0 w-full flex flex-col rounded-lg border border-neutral-800 bg-[#141416] overflow-hidden h-[calc(100vh-195px)] min-h-[580px]">
                <div className="bg-[#1b1b1e] border-b border-neutral-800 px-3 py-1 flex items-center justify-between text-[11px] shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-t bg-[#26262a] border-t-2 border-blue-500 text-neutral-100 font-semibold">
                      Encarte Semanal · Pág. {currentPage} @ {Math.round(previewZoom * 100)}% (RGB/8)
                    </span>
                  </div>
                  <span className="text-[10px] text-neutral-400">
                    {viewFormat === "arte-final" ? "Modo Arte Final" : "Modo Editor"}
                  </span>
                </div>
                <div
                  ref={canvasViewportRef}
                  className="flex-1 min-w-0 w-full flex justify-center overflow-auto p-2 sm:p-4 bg-[#121214]"
                  onWheel={(e) => {
                    if (e.ctrlKey || e.metaKey) {
                      e.preventDefault();
                      const delta = e.deltaY < 0 ? 0.06 : -0.06;
                      setPreviewZoom((z) => Math.max(0.25, Math.min(1.2, Number((z + delta).toFixed(2)))));
                    }
                  }}
              >
                <div
                  style={{
                    transform: `scale(${previewZoom})`,
                    transformOrigin: "top center",
                    marginBottom: `${1920 * (previewZoom - 1)}px`,
                    width: "1080px",
                    height: "1920px",
                  }}
                  className="relative shadow-2xl rounded-lg overflow-hidden border border-neutral-800 shrink-0 bg-[#0a0204]"
                >
                  {/* Imagem de Fundo (Modelo da Arte) */}
                  <img
                    src={templateImage}
                    alt="Modelo Encarte Semanal"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                  />

                  {/* Células dos Produtos da Grade (20 boxes interativos sem popover tapando a arte) */}
                  {gridCells.map((cell, idx) => {
                    const product = getProductAtSlot(idx);
                    const isSelected = selectedSlotIndex === idx || selectedSlotIndices.includes(idx);
                    const isDragTarget = dragOverSlotIndex === idx && draggedSlotIndex !== null && draggedSlotIndex !== idx;

                    return (
                      <div
                        key={product?.id || `slot-${currentPage}-${idx}`}
                        style={{ zIndex: isSelected || isDragTarget ? 40 : 10 }}
                        className="group/slot relative"
                        onClickCapture={(e) => {
                          if (e.ctrlKey || e.metaKey) {
                            e.stopPropagation();
                            setSelectedSlotIndices((prev) =>
                              prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                            );
                            setSelectedSlotIndex(idx);
                          } else if (e.shiftKey && selectedSlotIndex !== null) {
                            e.stopPropagation();
                            const min = Math.min(selectedSlotIndex, idx);
                            const max = Math.max(selectedSlotIndex, idx);
                            setSelectedSlotIndices(Array.from({ length: max - min + 1 }, (_, k) => min + k));
                            setSelectedSlotIndex(idx);
                          }
                        }}
                        onDragOver={(e) => {
                          if (draggedSlotIndex === null || draggedSlotIndex === idx) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = e.altKey ? "copy" : "move";
                          if (dragOverSlotIndex !== idx) setDragOverSlotIndex(idx);
                        }}
                        onDragLeave={() => {
                          if (dragOverSlotIndex === idx) setDragOverSlotIndex(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggedSlotIndex !== null && draggedSlotIndex !== idx) {
                            if (e.altKey) {
                              const sourceProd = getProductAtSlot(draggedSlotIndex);
                              if (sourceProd) {
                                handleSaveSlotProduct(idx, {
                                  ...sourceProd,
                                  id: `semanal-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                });
                              }
                            } else {
                              handleSwapSlots(draggedSlotIndex, idx);
                            }
                            setSelectedSlotIndex(idx);
                            setSelectedSlotIndices([idx]);
                          }
                          setDraggedSlotIndex(null);
                          setDragOverSlotIndex(null);
                        }}
                      >
                        {product && (
                          <div
                            draggable
                            onDragStart={(e) => {
                              setDraggedSlotIndex(idx);
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", String(idx));
                            }}
                            onDragEnd={() => {
                              setDraggedSlotIndex(null);
                              setDragOverSlotIndex(null);
                            }}
                            style={{
                              position: "absolute",
                              left: `${cell.x + 8}px`,
                              top: `${cell.y + 8}px`,
                              zIndex: 55,
                            }}
                            title="Arrastar para trocar este produto de box"
                            className="opacity-0 group-hover/slot:opacity-100 transition-opacity bg-neutral-950/85 hover:bg-amber-400 text-amber-300 hover:text-neutral-950 border border-amber-400/60 rounded px-1.5 py-0.5 text-[10px] font-black cursor-grab active:cursor-grabbing select-none shadow-md"
                          >
                            ⋮⋮ Mover
                          </div>
                        )}
                        {isDragTarget && (
                          <div
                            style={{
                              position: "absolute",
                              left: `${cell.x}px`,
                              top: `${cell.y}px`,
                              width: `${cell.width}px`,
                              height: `${cell.height}px`,
                              zIndex: 50,
                            }}
                            className="pointer-events-none rounded-lg border-2 border-dashed border-amber-400 bg-amber-400/15"
                          />
                        )}
                        <EncarteSemanalCell
                          product={product}
                          cell={cell}
                          gridConfig={currentPageGridConfig}
                          interactive={true}
                          isSelected={isSelected}
                          previewZoom={previewZoom}
                          onUpdateProduct={(updated) => handleSaveSlotProduct(idx, updated)}
                          onClickSlot={() => {
                            setSelectedSlotIndex(idx);
                            setSelectedSlotIndices([idx]);
                            if (!product) {
                              setInspectorOpen(true);
                              setInspectorFocusTick((t) => t + 1);
                            }
                          }}
                          onDoubleClickSlot={() => {
                            setSelectedSlotIndex(idx);
                            setInspectorOpen(true);
                            setInspectorFocusTick((t) => t + 1);
                          }}
                          onEdit={() => {
                            setSelectedSlotIndex(idx);
                            setInspectorOpen(true);
                            setInspectorFocusTick((t) => t + 1);
                          }}
                        />
                      </div>
                    );
                  })}

                {/* RODAPÉ EDITÁVEL NA ARTE: Cobre as guias ("TEXTO EDITÁVEL") e permite edição direta estilo Canva/Figma */}
                <div
                  className={`absolute bottom-0 left-0 right-0 flex items-center justify-center px-6 transition-all group ${
                    isEditingFooter
                      ? "ring-2 ring-amber-400 bg-black/95 z-40"
                      : "hover:ring-1 hover:ring-amber-400/80 cursor-pointer bg-[#0a0204] z-20"
                  }`}
                  style={{
                    height: "65px",
                  }}
                  onClick={() => setIsEditingFooter(true)}
                  title="Clique para editar as datas da oferta no rodapé"
                >
                  {isEditingFooter ? (
                    <div
                      className="w-full flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        autoFocus
                        value={footerText}
                        onChange={(e) => handleFooterTextChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Escape") {
                            setIsEditingFooter(false);
                          }
                        }}
                        onBlur={() => setIsEditingFooter(false)}
                        placeholder="Ex: OFERTA VÁLIDA DO DIA 16/11 AO DIA 21/11 OU ENQUANTO DURAREM OS ESTOQUES."
                        className="w-full bg-neutral-900 border border-amber-400 rounded px-3 py-1.5 text-center text-white font-black text-[12px] uppercase tracking-wide focus:outline-none focus:ring-1 focus:ring-amber-300"
                        data-testid="input-semanal-footer-canvas"
                      />
                      <button
                        type="button"
                        onClick={() => setIsEditingFooter(false)}
                        className="bg-amber-500 hover:bg-amber-600 text-neutral-950 font-black text-[10px] px-2.5 py-1 rounded shadow-sm shrink-0 uppercase cursor-pointer"
                      >
                        OK
                      </button>
                    </div>
                  ) : (
                    <div className="relative w-full flex items-center justify-center">
                      <div
                        className="text-center text-white font-black text-[16px] leading-tight tracking-wide drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] whitespace-pre-line uppercase select-none group-hover:text-amber-200 transition-colors"
                        data-testid="semanal-rendered-footer"
                      >
                        {footerText ||
                          "OFERTA VÁLIDA DO DIA 16/11 AO DIA 21/11 OU ENQUANTO DURAREM OS ESTOQUES PROMOCIONAIS."}
                      </div>
                      {/* Badge flutuante de edição em hover */}
                      <span className="absolute -top-7 bg-neutral-900 text-amber-300 border border-amber-500/40 text-[10px] font-bold px-2 py-0.5 rounded shadow opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none flex items-center gap-1">
                        <Edit2 className="h-3 w-3" />
                        Clique para editar o rodapé
                      </span>
                    </div>
                  )}
                </div>
              </div>
              </div>
              </div>

              {/* DOCK DIREITO ESTILO PHOTOCRAFT: Somente Edição (Propriedades + Camadas) */}
              <aside className="w-full lg:w-[360px] shrink-0 flex flex-col gap-2.5 lg:h-[calc(100vh-195px)] lg:min-h-[580px] overflow-y-auto">
                <div className="bg-[#1b1b1e] border border-neutral-800 rounded-lg overflow-hidden shrink-0">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-neutral-800 bg-[#17171a] text-[11px] font-bold">
                    <span className="text-white">
                      Propriedades {selectedSlotIndex !== null ? `· Box ${selectedSlotIndex + 1}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfigModalOpen(true)}
                      className="text-[10.5px] text-amber-300 hover:text-amber-200 font-semibold cursor-pointer"
                    >
                      Planilha & Config.
                    </button>
                  </div>

                  {inspectorOpen && selectedSlotIndex !== null && gridCells[selectedSlotIndex] ? (
                    <div className="max-h-[520px] overflow-y-auto">
                      <EncarteSemanalInArtEditor
                        cell={gridCells[selectedSlotIndex]}
                        product={getProductAtSlot(selectedSlotIndex)}
                        cellIndex={selectedSlotIndex}
                        totalSlots={gridCells.length}
                        variant="sidebar"
                        allProducts={products}
                        focusTrigger={inspectorFocusTick}
                        onSwapSlots={(targetSlotIdx) => handleSwapSlots(selectedSlotIndex, targetSlotIdx)}
                        onSaveProduct={(updated, absorbIds) =>
                          handleSaveSlotProduct(
                            updated.pageSlotIndex ?? selectedSlotIndex,
                            updated,
                            absorbIds
                          )
                        }
                        onPatchProductById={handlePatchProductById}
                        onClearProduct={() => {
                          handleClearSlotProduct(selectedSlotIndex);
                          setInspectorOpen(false);
                        }}
                        onClose={() => setInspectorOpen(false)}
                        onSelectPrevSlot={() =>
                          setSelectedSlotIndex((prev) =>
                            prev === null ? 0 : (prev - 1 + gridCells.length) % gridCells.length
                          )
                        }
                        onSelectNextSlot={() =>
                          setSelectedSlotIndex((prev) =>
                            prev === null ? 0 : (prev + 1) % gridCells.length
                          )
                        }
                        onOpenAdvancedModal={(p) => {
                          setEditingProduct(p);
                          setProductModalOpen(true);
                        }}
                      />
                    </div>
                  ) : (
                    <div className="p-3 space-y-2.5 text-xs text-neutral-400">
                      <p className="text-center py-1">
                        Clique em qualquer box na arte ou nas <strong>Camadas</strong> abaixo para editar.
                      </p>
                      <SemanalBrandBoxSuggestions products={products} onCreate={handleCreateBrandBox} />
                    </div>
                  )}
                </div>

                {showLayersPanel && (
                  <SemanalPhotoCraftLayersPanel
                    totalSlots={gridCells.length}
                    getProductAtSlot={getProductAtSlot}
                    selectedSlotIndex={selectedSlotIndex}
                    onSelectSlot={(idx) => {
                      setSelectedSlotIndex(idx);
                      setInspectorOpen(true);
                    }}
                    onOpenRetouchSlot={(idx) => {
                      setSelectedSlotIndex(idx);
                      setRetouchModalOpen(true);
                    }}
                    onClose={() => setShowLayersPanel(false)}
                  />
                )}
              </aside>
            </div>

            <Dialog open={configModalOpen} onOpenChange={setConfigModalOpen}>
              <DialogContent className="max-w-md bg-[#161618] border-neutral-800 text-neutral-100">
                <DialogHeader>
                  <DialogTitle className="text-sm font-black text-white">
                    Planilha & Configurações do Encarte
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-3 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setConfigModalOpen(false);
                      setSourceModalInitialTab("planilha");
                      setSourceModalOpen(true);
                    }}
                    className="w-full justify-center bg-gradient-to-r from-amber-500 via-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-neutral-950 font-black text-xs h-9 shadow-md"
                    data-testid="btn-open-source-modal"
                  >
                    <FileSpreadsheet className="h-4 w-4 mr-2 shrink-0" />
                    Carregar Planilha
                  </Button>

                  <div className="bg-neutral-900 border border-neutral-800 p-0.5 rounded-lg grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={handleSwitchToAutoMode}
                      className={`flex items-center justify-center gap-1.5 h-7 rounded-md text-xs font-bold transition-all cursor-pointer ${
                        fillMode === "auto"
                          ? "bg-amber-500 text-neutral-950 shadow-xs"
                          : "text-neutral-400 hover:text-white"
                      }`}
                      data-testid="btn-mode-auto"
                    >
                      <Zap className="h-3.5 w-3.5 shrink-0" /> Auto
                    </button>
                    <button
                      type="button"
                      onClick={handleSwitchToManualMode}
                      className={`flex items-center justify-center gap-1.5 h-7 rounded-md text-xs font-bold transition-all cursor-pointer ${
                        fillMode === "manual"
                          ? "bg-amber-500 text-neutral-950 shadow-xs"
                          : "text-neutral-400 hover:text-white"
                      }`}
                      data-testid="btn-mode-manual"
                    >
                      <Edit2 className="h-3.5 w-3.5 shrink-0" /> Manual
                    </button>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-neutral-800">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => bgFileInputRef.current?.click()}
                      className="w-full justify-start bg-neutral-900/80 border border-neutral-800 text-neutral-200 hover:text-white text-xs h-8 px-2.5"
                    >
                      <ImageIcon className="h-4 w-4 mr-2 text-purple-400 shrink-0" />
                      Trocar Fundo (KV)
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleBulkRemoveBackground()}
                      disabled={isRemovingBulkBg || products.length === 0}
                      className="w-full justify-start bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 hover:text-white text-xs h-8 px-2.5 font-semibold"
                      data-testid="btn-bulk-remove-bg"
                    >
                      {isRemovingBulkBg ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin shrink-0" />
                      ) : (
                        <Sparkles className="h-4 w-4 mr-2 text-amber-400 shrink-0" />
                      )}
                      {isRemovingBulkBg && bulkBgProgress
                        ? `Removendo (${bulkBgProgress.done}/${bulkBgProgress.total})...`
                        : "Remover Fundos em Massa"}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setConfigModalOpen(false);
                        setQualityModalOpen(true);
                      }}
                      className="w-full justify-between bg-emerald-950/30 border border-emerald-800/50 text-emerald-200 hover:bg-emerald-950/60 hover:text-white text-xs h-8 px-2.5 font-semibold"
                    >
                      <span className="flex items-center">
                        <CheckCheck className="h-4 w-4 mr-2 text-emerald-400 shrink-0" />
                        Checklist de Qualidade
                      </span>
                      {pendingProducts.length > 0 && (
                        <span className="text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 px-1.5 py-0.2 rounded-full">
                          {pendingProducts.length}
                        </span>
                      )}
                    </Button>

                    <div className="rounded-lg bg-neutral-900/70 border border-neutral-800 p-2 space-y-1.5">
                      <Label
                        htmlFor="footerOffer"
                        className="text-[11px] font-semibold text-neutral-300 flex items-center gap-1.5"
                      >
                        <Calendar className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        Data no Rodapé
                      </Label>
                      <Input
                        id="footerOffer"
                        value={footerText}
                        onChange={(e) => handleFooterTextChange(e.target.value)}
                        placeholder="Ex: OFERTAS VÁLIDAS DE 01 A 07/12/2026"
                        className="h-8 bg-neutral-950 border-neutral-700 text-amber-300 font-semibold text-[11px] uppercase"
                        data-testid="input-semanal-footer"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-neutral-800">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (
                          typeof window !== "undefined" &&
                          !window.confirm(
                            "Deseja limpar todos os boxes da arte atual para começar um novo encarte?"
                          )
                        ) {
                          return;
                        }
                        handleNewEncarte();
                        setConfigModalOpen(false);
                      }}
                      className="w-full justify-start text-neutral-400 hover:text-red-300 hover:bg-red-500/10 border border-neutral-800/80 text-xs h-8 px-2.5"
                      data-testid="btn-new-encarte"
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-2 text-neutral-400 shrink-0" />
                      Limpar Arte / Novo
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            <SemanalPhotoCraftRetouchModal
              open={retouchModalOpen}
              product={selectedSlotIndex !== null ? getProductAtSlot(selectedSlotIndex) : null}
              onClose={() => setRetouchModalOpen(false)}
              isProcessing={isRetouchAiProcessing}
              onRunAiCutout={async () => {
                if (selectedSlotIndex === null) return;
                const p = getProductAtSlot(selectedSlotIndex);
                if (!p?.image) return;
                setIsRetouchAiProcessing(true);
                try {
                  const nextImg = await removePhotoBgSmart(p.originalImage || p.image);
                  if (nextImg) handleSaveSlotProduct(selectedSlotIndex, { ...p, image: nextImg });
                } finally {
                  setIsRetouchAiProcessing(false);
                }
              }}
              onApplyEditedPhoto={(newImageDataUrl) => {
                if (selectedSlotIndex === null) return;
                const p = getProductAtSlot(selectedSlotIndex);
                if (p) handleSaveSlotProduct(selectedSlotIndex, { ...p, image: newImageDataUrl });
              }}
            />
          </div>
        )}

        {/* 3.2 ABA DE TABELA DE PRODUTOS */}
        {activeTab === "tabela" && (
          <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-4 space-y-3 shadow-md">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Produtos Cadastrados ({products.length})
              </h3>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setSourceModalOpen(true)}
                  className="bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs h-7"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 mr-1" />
                  Importar Planilha
                </Button>
                <span className="text-xs text-neutral-400 hidden sm:inline">
                  Clique em editar para ajustar fotos, códigos e descrições.
                </span>
              </div>
            </div>

            {products.length === 0 ? (
              <div className="p-12 text-center bg-neutral-950/60 rounded-xl border border-neutral-800 space-y-3">
                <FileSpreadsheet className="h-10 w-10 text-neutral-500 mx-auto" />
                <p className="text-sm font-bold text-white">Nenhum produto cadastrado na lista</p>
                <p className="text-xs text-neutral-400 max-w-md mx-auto">
                  Carregue uma planilha semanal (.xlsx ou .csv) contendo as colunas de código e descrição para preencher a lista.
                </p>
                <div className="flex justify-center gap-2 pt-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setSourceModalOpen(true)}
                    className="bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs"
                  >
                    Carregar Planilha & Fotos
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleLoadSample}
                    className="bg-neutral-900 border-neutral-700 text-neutral-300 hover:text-white text-xs"
                  >
                    Carregar Exemplo (20 Itens)
                  </Button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto border border-neutral-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-900 text-neutral-300 font-bold border-b border-neutral-800">
                    <tr>
                      <th className="py-2.5 px-3 w-12 text-center">Ordem</th>
                      <th className="py-2.5 px-3 w-16">Foto</th>
                      <th className="py-2.5 px-3 w-28">Código</th>
                      <th className="py-2.5 px-3">Descrição do Produto</th>
                      <th className="py-2.5 px-3 w-32">Status da Foto</th>
                      <th className="py-2.5 px-3 w-24 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800 bg-neutral-950/60">
                    {products.map((p, index) => (
                      <tr key={p.id} className="hover:bg-neutral-900/60 transition-colors">
                        {/* Botões de Ordem */}
                        <td className="py-2 px-2 text-center">
                          <div className="flex flex-col items-center justify-center gap-0.5">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => handleMoveProduct(index, "up")}
                              className="h-4 w-5 flex items-center justify-center rounded text-neutral-400 hover:text-white disabled:opacity-20"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              disabled={index === products.length - 1}
                              onClick={() => handleMoveProduct(index, "down")}
                              className="h-4 w-5 flex items-center justify-center rounded text-neutral-400 hover:text-white disabled:opacity-20"
                            >
                              ▼
                            </button>
                          </div>
                        </td>

                        {/* Foto */}
                        <td className="py-2 px-3">
                          <div className="h-10 w-10 rounded bg-[#330409] border border-neutral-800 flex items-center justify-center overflow-hidden">
                            {p.image ? (
                              <img
                                src={p.image}
                                alt={p.description}
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-[9px] text-amber-400 font-bold">Sem</span>
                            )}
                          </div>
                        </td>

                        {/* Código */}
                        <td className="py-2 px-3">
                          {p.isPrincipal ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 text-[9px] font-black text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/40">
                                ⭐ PRINCIPAL
                              </span>
                              <span className="block text-[9px] text-neutral-500">
                                (Sem código na arte)
                              </span>
                            </div>
                          ) : (
                            <span className="font-mono font-bold text-amber-400">
                              {p.code || "—"}
                            </span>
                          )}
                        </td>

                        {/* Descrição */}
                        <td className="py-2 px-3 font-semibold text-neutral-200 uppercase">
                          {p.description}
                        </td>

                        {/* Status */}
                        <td className="py-2 px-3">
                          {p.image ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Vinculada
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-semibold">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Pendente
                            </span>
                          )}
                        </td>

                        {/* Ações */}
                        <td className="py-2 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleTogglePrincipal(p.id)}
                              className={`h-7 w-7 p-0 ${
                                p.isPrincipal
                                  ? "text-amber-400 hover:text-amber-300 bg-amber-500/20"
                                  : "text-neutral-400 hover:text-amber-400"
                              }`}
                              title={
                                p.isPrincipal
                                  ? "Desmarcar Principal (restaurar código e variação)"
                                  : "Classificar como Principal (remover código e simplificar descrição)"
                              }
                              data-testid={`btn-workspace-toggle-principal-${p.id}`}
                            >
                              <Star className={`h-3.5 w-3.5 ${p.isPrincipal ? "fill-amber-400" : ""}`} />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEditProduct(p)}
                              className="h-7 w-7 p-0 text-neutral-300 hover:text-amber-400"
                              title="Editar produto"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteProduct(p.id)}
                              className="h-7 w-7 p-0 text-red-400 hover:text-red-300"
                              title="Excluir"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 3.3 ABA DE PENDÊNCIAS / SEM FOTO */}
        {activeTab === "pendencias" && (
          <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-4 space-y-3 shadow-md">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                  Produtos Sem Foto ({pendingProducts.length})
                </h3>
                <p className="text-xs text-neutral-400">
                  Estes produtos não geram cards vazios no encarte exportado até que uma foto seja vinculada.
                </p>
              </div>
            </div>

            {pendingProducts.length === 0 ? (
              <div className="p-8 text-center bg-neutral-950/60 rounded-xl border border-neutral-800 space-y-2">
                <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
                <p className="text-sm font-bold text-white">Nenhuma pendência encontrada!</p>
                <p className="text-xs text-neutral-400">
                  Todos os produtos da planilha possuem foto ou a lista está vazia.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-neutral-800 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-900 text-neutral-300 font-bold border-b border-neutral-800">
                    <tr>
                      <th className="py-2.5 px-3 w-28">Código</th>
                      <th className="py-2.5 px-3">Descrição</th>
                      <th className="py-2.5 px-3 w-36 text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800 bg-neutral-950/60">
                    {pendingProducts.map((p) => (
                      <tr key={p.id} className="hover:bg-neutral-900/60 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">
                          {p.code}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-neutral-200 uppercase">
                          {p.description}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleEditProduct(p)}
                            className="bg-neutral-800 border-neutral-700 text-amber-300 hover:bg-neutral-700 text-xs h-7"
                          >
                            <ImageIcon className="h-3.5 w-3.5 mr-1" />
                            Vincular Foto
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* 4. MODAIS */}
      <NavigationDrawer
        open={navDrawerOpen}
        onOpenChange={setNavDrawerOpen}
        onOpenHowItWorks={() => {}}
        onOpenStoreSettings={() => {}}
        onOpenStockTurnover={() => {}}
        onOpenResetModal={() => {}}
        onOpenWelcomeHub={() => navigate({ to: "/" as never })}
        onNavigateToValidade={() => navigate({ to: "/painel-validade" as never })}
        onNavigateToEncarteSemanal={() => setNavDrawerOpen(false)}
        onNavigateToColecoes={() => navigate({ to: "/colecoes" as never })}
        onLogout={() => {
          clearClientSession();
          navigate({ to: "/acesso" as never });
        }}
      />
      <GlobalSettingsModal
        open={globalSettingsOpen}
        onOpenChange={setGlobalSettingsOpen}
        onOpenGridConfig={() => setGridModalOpen(true)}
        onConnectOptionalFolder={handleQuickFolderConnect}
        localFolderStatus={localFolderStatus}
        onSyncDrivePhotos={() => void handleSyncDriveFromToolbar()}
        isSyncingDrive={isSyncingDrive}
      />

      <EncarteSemanalSourceModal
        open={sourceModalOpen}
        onOpenChange={setSourceModalOpen}
        initialTab={sourceModalInitialTab}
        existingProducts={storedCatalog.length > 0 ? storedCatalog : products}
        onApply={(newProducts, mode = "auto") => {
          setStoredCatalog(newProducts);
          saveStoredCatalog(newProducts);
          saveFillMode(mode);
          setFillMode(mode);

          if (mode === "auto") {
            setProducts(newProducts);
            saveEncarteSemanalProducts(newProducts);
            setExportMessage(`⚡ ${newProducts.length} produto(s) aplicados automaticamente aos boxes do encarte!`);
          } else {
            setProducts([]);
            saveEncarteSemanalProducts([]);
            setExportMessage(`✏️ Planilha com ${newProducts.length} produto(s) e fotos armazenada com sucesso! Os 20 boxes da arte estão vazios para você preencher um por um.`);
          }
          setCurrentPage(1);
          setActiveTab("preview");
          setTimeout(() => setExportMessage(null), 5000);

          // Sincroniza em segundo plano com a pasta oficial do Drive (FOTOS PALM CESCOM) para substituir eventuais URLs com fundo branco
          const photoCfg = getSemanalPhotoSettings();
          if (photoCfg.allowBackgroundDriveFallback) {
            const codesToSync = Array.from(
              new Set(
                newProducts.flatMap((p) => {
                  const list: string[] = [];
                  const primary = (p.code || p.originalCode || "").trim();
                  if (primary && (!p.image || p.image.includes("agilecdn.com.br"))) list.push(primary);
                  const sec = (p.secondaryCode || "").trim();
                  if (sec && (!p.secondaryImage || p.secondaryImage.includes("agilecdn.com.br"))) list.push(sec);
                  return list;
                })
              )
            );
            if (codesToSync.length > 0) {
              void (async () => {
                const applyPhotoMap = (list: EncarteSemanalProduct[], map: Map<string, string>) =>
                  list.map((p) => {
                    const primary = (p.code || p.originalCode || "").trim().toLowerCase();
                    const sec = (p.secondaryCode || "").trim().toLowerCase();
                    const photo1 = primary ? map.get(primary) : undefined;
                    const photo2 = sec ? map.get(sec) : undefined;
                    if (!photo1 && !photo2) return p;
                    return {
                      ...p,
                      image: photo1 || p.image,
                      secondaryImage: photo2 || p.secondaryImage,
                      duplicatePhoto: photo2 ? false : p.duplicatePhoto,
                    };
                  });

                const localMap = await syncSemanalPhotosFromLocalPalmEndpoint(codesToSync);
                if (localMap.size > 0) {
                  setStoredCatalog((prev) => {
                    const updated = applyPhotoMap(prev, localMap);
                    saveStoredCatalog(updated);
                    return updated;
                  });
                  if (mode === "auto") {
                    setProducts((prev) => {
                      const updated = applyPhotoMap(prev, localMap);
                      saveEncarteSemanalProducts(updated);
                      return updated;
                    });
                  }
                }

                const remaining = codesToSync.filter((c) => !localMap.has(c.toLowerCase()));
                if (remaining.length === 0) return;

                const driveRes = await syncSemanalPhotosFromDriveFolder({
                  url: photoCfg.driveFolderUrl || driveUrlInput || OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
                  codes: remaining,
                });
                if (!driveRes.ok || driveRes.photoByCode.size === 0) return;
                setStoredCatalog((prev) => {
                  const updated = applyPhotoMap(prev, driveRes.photoByCode);
                  saveStoredCatalog(updated);
                  return updated;
                });
                if (mode === "auto") {
                  setProducts((prev) => {
                    const updated = applyPhotoMap(prev, driveRes.photoByCode);
                    saveEncarteSemanalProducts(updated);
                    return updated;
                  });
                }
              })().catch(() => {
                /* fallback silencioso */
              });
            }
          }
        }}
      />

      <EncarteSemanalGridConfigModal
        open={gridModalOpen}
        onOpenChange={setGridModalOpen}
        gridConfig={gridConfig}
        currentPage={currentPage}
        onSave={(updated) => setGridConfig(updated)}
      />

      <EncarteSemanalProductModal
        open={productModalOpen}
        onOpenChange={setProductModalOpen}
        product={editingProduct}
        onSave={handleSaveProduct}
      />

      {/* Modal de Checagem de Qualidade Pré-Exportação */}
      {qualityModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-[#181818] border border-neutral-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
                  <CheckCheck className="h-4 w-4 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Checklist de Qualidade Pré-Impressão</h3>
                  <p className="text-[11px] text-neutral-400">Verificação automática da Página {currentPage} (Ofertas da Semana)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQualityModalOpen(false)}
                className="text-neutral-400 hover:text-white p-1 rounded-md"
              >
                ✕
              </button>
            </div>

            {/* Métricas da Página Atual */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-neutral-400">Preenchimento da Tela</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-black text-amber-300">
                    {currentProducts.filter(Boolean).length}/20
                  </span>
                  <span className="text-[10px] text-neutral-400">boxes ocupados</span>
                </div>
                <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden mt-1">
                  <div
                    className="bg-amber-400 h-full rounded-full transition-all"
                    style={{
                      width: `${(currentProducts.filter(Boolean).length / 20) * 100}%`,
                    }}
                  />
                </div>
              </div>

              <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-neutral-400">Fotos no Padrão</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-black text-emerald-400">
                    {currentProducts.filter((p) => p && p.image).length}
                  </span>
                  <span className="text-[10px] text-neutral-400">com foto PNG ativa</span>
                </div>
                <div className="text-[10px] text-neutral-400">
                  {currentProducts.filter((p) => p && (p.secondaryImage || p.duplicatePhoto)).length} com 2 fotos/variação
                </div>
              </div>

              <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-neutral-400">Selos & Limites</span>
                <div className="text-[11px] font-bold text-neutral-300 flex items-center justify-between">
                  <span>Faixa de Limite:</span>
                  <span className="text-amber-400">{currentProducts.filter((p) => p?.limit).length} produtos</span>
                </div>
                <div className="text-[11px] font-bold text-neutral-300 flex items-center justify-between">
                  <span>Selos Promocionais:</span>
                  <span className="text-purple-400">{currentProducts.filter((p) => p?.badge).length} produtos</span>
                </div>
              </div>

              <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-neutral-400">Resolução de Saída</span>
                <div className="text-sm font-bold text-white">1080 × 1920 px</div>
                <div className="text-[10px] text-neutral-400">Padrão Instagram / WhatsApp 9:16</div>
              </div>
            </div>

            {/* Alertas e Recomendações */}
            <div className="space-y-1.5 text-xs">
              {currentProducts.filter(Boolean).length < 20 && (
                <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-300 text-[11px] flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    Atenção: Há {20 - currentProducts.filter(Boolean).length} box(es) vazio(s) na Tela {currentPage}. As guias vazias do modelo não serão cobertas.
                  </span>
                </div>
              )}
              {currentProducts.filter((p) => p && !p.image).length > 0 && (
                <div className="p-2 bg-red-500/10 border border-red-500/30 rounded-lg text-red-300 text-[11px] flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
                  <span>
                    Aviso: {currentProducts.filter((p) => p && !p.image).length} produto(s) estão sem foto cadastrada.
                  </span>
                </div>
              )}
              {currentProducts.filter(Boolean).length === 20 && currentProducts.every((p) => p && p.image) && (
                <div className="p-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-300 text-[11px] flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    Tudo pronto! Todos os 20 boxes estão preenchidos com foto e descrições perfeitamente alinhadas.
                  </span>
                </div>
              )}
            </div>

            {/* Ações */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-800">
              <Button
                type="button"
                variant="outline"
                onClick={() => setQualityModalOpen(false)}
                className="bg-neutral-800 border-neutral-700 text-neutral-300 hover:text-white text-xs"
              >
                Voltar à Edição
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setQualityModalOpen(false);
                  handleExportCurrentPng();
                }}
                disabled={isExporting || (currentProducts.length === 0 && products.length === 0)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Exportar PNG (Tela {currentPage})
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
