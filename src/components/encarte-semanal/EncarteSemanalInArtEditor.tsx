import React, { useState, useEffect, useRef } from "react";
import type { EncarteSemanalProduct, EncarteSemanalCellPosition } from "@/types/encarte-semanal";
import {
  searchProductSuggestions,
  lookupProductByCode,
  createSemanalProductFromSuggestion,
  buildPrincipalDescriptionFromGroup,
  cleanPrincipalDescription,
  fetchCescomProductOnline,
  searchCescomProductsOnline,
  syncFullCescomCatalog,
  importCescomCatalogFromText,
  saveItemsToPersistedCescomCatalog,
  getLastCescomSearchStatus,
  preloadMasterCatalog,
  getMasterCatalogCount,
  extractProductGramatura,
  extractSingleUnitVolumeLabel,
  type ProductSuggestion,
} from "@/lib/encarte-semanal-catalog";
import {
  findKnownPhotoForCode,
  findLocalOrCachedPhotoForCode,
  fetchLocalFolderHandlePhotoForCode,
  fetchSingleDrivePhotoForCode,
  syncSemanalPhotosFromLocalPalmEndpoint,
  resolveBestPhotoForCode,
  getSemanalPhotoSettings,
  copyProductCodeToClipboard,
  trimEmptyMarginsSafe,
  removePhotoBackgroundViaApi,
  removePhotoBackgroundWithRembg,
  removePhotoBackgroundWithLocalAi,
} from "@/lib/encarte-semanal-photos";
import { removeWhiteBackground } from "@/lib/colecoes-image-processor";
import { PHOTOCRAFT_AUTO_HIGHLIGHT, pickColorWithEyeDropper } from "@/lib/photocraft-styles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Search,
  Check,
  X,
  Trash2,
  ZoomIn,
  ZoomOut,
  Upload,
  Sparkles,
  Sliders,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Star,
  Copy,
  Layers,
  Move,
  FlipHorizontal,
  ArrowLeftRight,
  Tag,
  ChevronLeft,
  ChevronRight,
  ArrowUpToLine,
  ArrowDownToLine,
  ChevronUp,
  ChevronDown,
  Pipette,
  AlignLeft,
  AlignCenter,
  AlignRight,
  CornerDownLeft,
} from "lucide-react";
import {
  buildPrincipalDescriptionWithVolumes,
  findSemanalVariations,
  findBestPrincipalVariationOnline,
  getAllKnownProducts,
  getNormalizedVolumeAmount,
} from "@/lib/encarte-semanal-catalog";
import { SemanalGroupBoxPanel } from "./SemanalGroupBoxPanel";

export interface EncarteSemanalInArtEditorProps {
  cell: EncarteSemanalCellPosition;
  product: EncarteSemanalProduct | null;
  cellIndex: number; // 0 a 19
  totalSlots?: number;
  variant?: "sidebar" | "popover";
  allProducts?: EncarteSemanalProduct[];
  onSaveProduct: (updated: EncarteSemanalProduct, absorbProductIds?: string[]) => void;
  onPatchProductById?: (productId: string, patch: Partial<EncarteSemanalProduct>) => void;
  onClearProduct: () => void;
  onClose: () => void;
  onOpenAdvancedModal?: (product: EncarteSemanalProduct) => void;
  onSwapSlots?: (targetSlotIndex: number) => void;
  onArrangeLayer?: (action: "bringToFront" | "bringForward" | "sendBackward" | "sendToBack") => void;
  onSelectPrevSlot?: () => void;
  onSelectNextSlot?: () => void;
  defaultShadowOpacity?: number;
  onApplyShadowToAll?: (dropShadow: boolean, shadowOpacity?: number) => void;
  focusTrigger?: number;
}

export const EncarteSemanalInArtEditor: React.FC<EncarteSemanalInArtEditorProps> = ({
  cell,
  product,
  cellIndex,
  totalSlots = 20,
  variant = "popover",
  allProducts,
  onSaveProduct,
  onPatchProductById,
  onClearProduct,
  onClose,
  onOpenAdvancedModal,
  onSwapSlots,
  onArrangeLayer,
  onSelectPrevSlot,
  onSelectNextSlot,
  defaultShadowOpacity = 100,
  onApplyShadowToAll,
  focusTrigger,
}) => {
  // Se houver secondaryCode, compõe o texto inicial (ex: "14352 / 17585")
  const initialCode = product?.secondaryCode
    ? `${product.code} / ${product.secondaryCode}`
    : product?.code || "";

  const [codeQuery, setCodeQuery] = useState(initialCode);
  const [description, setDescription] = useState(product?.description || "");
  const [limit, setLimit] = useState(product?.limit || "");
  const [image, setImage] = useState(product?.image || "");
  const [secondaryImage, setSecondaryImage] = useState(product?.secondaryImage || "");
  const [duplicatePhoto, setDuplicatePhoto] = useState<boolean>(
    product ? Boolean(product.duplicatePhoto) : true
  );
  const [scale, setScale] = useState(product?.scale ?? 1.0);
  const [scale2, setScale2] = useState(product?.scale2 ?? (product?.scale ?? 1.0));
  const [limitFontSize, setLimitFontSize] = useState<number>(product?.limitFontSize || 9);
  const [limitWidthPercent, setLimitWidthPercent] = useState<number>(product?.limitWidthPercent || 75);
  const [flipHorizontal, setFlipHorizontal] = useState<boolean>(Boolean(product?.flipHorizontal));
  const [flipHorizontal2, setFlipHorizontal2] = useState<boolean>(Boolean(product?.flipHorizontal2));
  const [badge, setBadge] = useState<string>(product?.badge || "");
  const [badgeColor, setBadgeColor] = useState<"red" | "amber" | "green" | "purple" | "blue">(
    product?.badgeColor || "red"
  );
  const [swapTargetBox, setSwapTargetBox] = useState<number>(
    cellIndex === 0 ? 1 : 0
  );
  const [variations, setVariations] = useState<Array<{ code: string; description: string; image?: string }>>([]);
  const [suggestions, setSuggestions] = useState<ProductSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [descSuggestions, setDescSuggestions] = useState<ProductSuggestion[]>([]);
  const [showDescSuggestions, setShowDescSuggestions] = useState(false);
  const [isDescFocused, setIsDescFocused] = useState(false);
  const [secQuery, setSecQuery] = useState(product?.secondaryCode || "");
  const [secSuggestions, setSecSuggestions] = useState<ProductSuggestion[]>([]);
  const [showSecSuggestions, setShowSecSuggestions] = useState(false);
  const [isSearchingSecCescom, setIsSearchingSecCescom] = useState(false);
  const [isLoadingPhoto, setIsLoadingPhoto] = useState(false);
  const [isRemovingBgTarget, setIsRemovingBgTarget] = useState<"photo1" | "photo2" | null>(null);
  const [isSearchingCescom, setIsSearchingCescom] = useState(false);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const copyToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showCopyToastAndPickFile = (
    rawCode: string,
    inputRef: React.RefObject<HTMLInputElement | null>
  ) => {
    const cleanCode = rawCode.trim();
    if (cleanCode) {
      void copyProductCodeToClipboard(cleanCode);
      setCopyToast(
        `Código ${cleanCode} copiado! Na janela da pasta, aperte Ctrl+V e Enter para selecionar o PNG direto`
      );
      if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
      copyToastTimerRef.current = setTimeout(() => setCopyToast(null), 4500);
    }
    inputRef.current?.click();
  };

  const codeInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const secFileInputRef = useRef<HTMLInputElement>(null);
  const catalogFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void preloadMasterCatalog().then(() => {
      setCatalogVersion((v) => v + 1);
    });
  }, []);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isSyncingCatalog, setIsSyncingCatalog] = useState(false);
  const [catalogSyncMsg, setCatalogSyncMsg] = useState<string | null>(null);
  const [catalogVersion, setCatalogVersion] = useState(0);

  const handleSyncFullCescomCatalog = async () => {
    if (isSyncingCatalog) return;
    setIsSyncingCatalog(true);
    setCatalogSyncMsg("Lendo categorias do site Cescom...");
    try {
      const res = await syncFullCescomCatalog((p) => {
        setCatalogSyncMsg(p.message);
      });
      setCatalogSyncMsg(res.message);
      setCatalogVersion((v) => v + 1);
      if (codeQuery.trim()) {
        setSuggestions(searchProductSuggestions(codeQuery.trim(), 25));
      }
    } finally {
      setIsSyncingCatalog(false);
    }
  };

  const handleImportCatalogFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    let count = 0;
    if (/\.(xlsx|xls)$/i.test(file.name)) {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });
      const importedItems: ProductSuggestion[] = [];
      for (const sheetName of wb.SheetNames) {
        const sheet = wb.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
        for (const row of rows) {
          const keys = Object.keys(row);
          if (keys.length < 2) continue;
          const codeKey = keys.find((k) => /^cod/i.test(k)) || keys[0];
          const descKey = keys.find((k) => k !== codeKey && /prod|desc|nome/i.test(k)) || keys[1];
          const packKey = keys.find((k) => k !== codeKey && k !== descKey && /emb|unid|pack/i.test(k)) || keys[2];
          const code = String(row[codeKey] ?? "").replace(/\.0+$/, "").trim();
          const description = String(row[descKey] ?? "").replace(/\s+/g, " ").trim().toUpperCase();
          const packaging = packKey ? String(row[packKey] ?? "").replace(/\s+/g, " ").trim() : "";
          if (!code || !description) continue;
          importedItems.push({
            code,
            description,
            packaging: packaging || undefined,
            source: "planilha",
          });
        }
      }
      if (importedItems.length > 0) {
        count = saveItemsToPersistedCescomCatalog(importedItems);
      }
    } else {
      const text = await file.text();
      count = importCescomCatalogFromText(text);
    }
    setCatalogVersion((v) => v + 1);
    setCatalogSyncMsg(
      count > 0
        ? `Catálogo atualizado: ${count} produtos disponíveis para busca.`
        : "Nenhum produto reconhecido no arquivo (aceita Excel .xlsx/.xls, CSV, HTML Cescom ou JSON)."
    );
    if (codeQuery.trim()) {
      setSuggestions(searchProductSuggestions(codeQuery.trim(), 25));
    }
  };
  const activeSlotRef = useRef(cellIndex);
  activeSlotRef.current = cellIndex;
  const lastManualApplyRef = useRef<{ slot: number; ts: number } | null>(null);

  // Foco automático no input de código ao abrir ou trocar de box
  useEffect(() => {
    const nextCode = product?.isPrincipal
      ? ""
      : product?.secondaryCode
      ? `${product.code} / ${product.secondaryCode}`
      : product?.code || "";
    setCodeQuery(nextCode);
    setDescription(product?.description || "");
    setLimit(product?.limit || "");
    setImage(product?.image || "");
    setSecondaryImage(product?.secondaryImage || "");
    setDuplicatePhoto(product ? Boolean(product.duplicatePhoto) : true);
    setScale(product?.scale ?? 1.0);
    setScale2(product?.scale2 ?? (product?.scale ?? 1.0));
    setLimitFontSize(product?.limitFontSize || 9);
    setLimitWidthPercent(product?.limitWidthPercent || 75);
    setFlipHorizontal(Boolean(product?.flipHorizontal));
    setFlipHorizontal2(Boolean(product?.flipHorizontal2));
    setBadge(product?.badge || "");
    setBadgeColor(product?.badgeColor || "red");
    setSwapTargetBox(cellIndex === 0 ? 1 : 0);
    setShowSuggestions(false);
    setSecQuery(product?.secondaryCode || "");
    setShowSecSuggestions(false);
  }, [cellIndex, product?.id]);

  // Sincroniza descrição/foto se chegarem em segundo plano para o box atual
  useEffect(() => {
    if (!product) return;
    if (product.description && (!description || description.startsWith("PRODUTO ")) && !product.description.startsWith("PRODUTO ")) {
      setDescription(product.description);
    }
    if (product.image && !image) {
      setImage(product.image);
    }
  }, [product?.id, product?.description, product?.image]);

  // Garante foco imediato no campo de código sempre que abrir ou der duplo clique no box
  useEffect(() => {
    const focusCode = () => {
      codeInputRef.current?.focus();
      codeInputRef.current?.select();
    };
    focusCode();
    const rafId = requestAnimationFrame(focusCode);
    const timerId = setTimeout(focusCode, 40);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [cellIndex, product?.id, focusTrigger]);

  const mergeSuggestionsWithCescomGramatura = (
    localItems: ProductSuggestion[],
    onlineItems: ProductSuggestion[]
  ): ProductSuggestion[] => {
    const onlineByCode = new Map<string, ProductSuggestion>();
    for (const o of onlineItems) {
      onlineByCode.set(o.code.trim(), o);
    }
    const merged: ProductSuggestion[] = localItems.map((local) => {
      if (extractProductGramatura(local.description)) return local;
      const online = onlineByCode.get(local.code.trim());
      if (online) {
        const gram = extractProductGramatura(online.description);
        if (gram) {
          return { ...local, description: `${local.description} - ${gram}` };
        }
      }
      return local;
    });
    const seen = new Set(merged.map((r) => r.code.trim()));
    for (const item of onlineItems) {
      if (!seen.has(item.code.trim())) {
        seen.add(item.code.trim());
        merged.push(item);
      }
    }
    return merged;
  };

  const [fetchedPrimaryGramatura, setFetchedPrimaryGramatura] = useState<string | null>(null);
  const directPrimaryGramatura = extractProductGramatura(description || product?.description || "");
  const primaryGramatura = directPrimaryGramatura || fetchedPrimaryGramatura;

  useEffect(() => {
    let active = true;
    const targetCode = (product?.code || codeQuery.split(/[/,]+/)[0] || "").trim();
    if (directPrimaryGramatura || targetCode.length < 2 || !/^\d+$/.test(targetCode)) {
      setFetchedPrimaryGramatura(null);
      return;
    }
    const timer = setTimeout(() => {
      fetchCescomProductOnline(targetCode).then((online) => {
        if (!active || !online) return;
        const gram = extractProductGramatura(online.description);
        if (gram) setFetchedPrimaryGramatura(gram);
      });
    }, 320);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [directPrimaryGramatura, product?.code, codeQuery]);

  // Atualiza sugestões conforme digitação (busca local e consulta online no cescom.com.br)
  useEffect(() => {
    let active = true;
    const cleanTerm = codeQuery.split(/[/,]+/)[0]?.trim() || "";
    if (cleanTerm.length > 0) {
      const results = searchProductSuggestions(cleanTerm, 25);
      setSuggestions(results);
      setShowSuggestions(true);

      const isTextSearch = cleanTerm.length >= 2 && !/^\d+$/.test(cleanTerm);
      // Se houver sugestões locais sem foto (ou com URL externa do AgileCDN), busca em lote na pasta local Palm do PC
      const codesToResolveLocally = results
        .filter((r) => !r.image || r.image.includes("agilecdn.com.br") || r.image.includes("cescom.com.br"))
        .map((r) => r.code.trim())
        .filter(Boolean);

      if (codesToResolveLocally.length > 0 && !isTextSearch) {
        void syncSemanalPhotosFromLocalPalmEndpoint(codesToResolveLocally).then((batchMap) => {
          if (!active || batchMap.size === 0) return;
          setSuggestions((prev) =>
            prev.map((item) => {
              const localImg = batchMap.get(item.code.trim().toLowerCase());
              return localImg ? { ...item, image: localImg } : item;
            })
          );
        });
      }

      if (isTextSearch) {
        setIsSearchingCescom(true);
        const timer = setTimeout(async () => {
          try {
            if (!active) return;
            const onlineList = await searchCescomProductsOnline(cleanTerm, 20);
            if (!active) return;
            const merged = mergeSuggestionsWithCescomGramatura(results, onlineList).slice(0, 25);
            setSuggestions(merged);
            setShowSuggestions(true);

            const batchCodes = merged
              .filter((r) => !r.image || r.image.includes("agilecdn.com.br") || r.image.includes("cescom.com.br"))
              .map((r) => r.code.trim())
              .filter(Boolean);
            if (batchCodes.length > 0) {
              const batchMap = await syncSemanalPhotosFromLocalPalmEndpoint(batchCodes);
              if (!active || batchMap.size === 0) return;
              setSuggestions((prev) =>
                prev.map((item) => {
                  const localImg = batchMap.get(item.code.trim().toLowerCase());
                  return localImg ? { ...item, image: localImg } : item;
                })
              );
            }
          } finally {
            if (active) setIsSearchingCescom(false);
          }
        }, 200);
        return () => {
          active = false;
          clearTimeout(timer);
          setIsSearchingCescom(false);
        };
      }

      // Se for código de 3+ dígitos: aplica a foto da pasta local INSTANTANEAMENTE e busca só descrição/variação no site em 2º plano
      if (cleanTerm.length >= 3) {
        const hasMissingOrCescomImg =
          results.length === 0 ||
          results.some((r) => !r.image || r.image.includes("agilecdn.com.br") || r.image.includes("cescom.com.br"));
        const missingGramatura = results.some((r) => !extractProductGramatura(r.description));

        if (results.length === 0 || hasMissingOrCescomImg || missingGramatura) {
          const timer = setTimeout(async () => {
            if (!active) return;
            // 1. Puxa e exibe a foto da pasta local imediatamente (sem esperar o site)
            const localCached =
              findLocalOrCachedPhotoForCode(cleanTerm) ||
              (await fetchLocalFolderHandlePhotoForCode(cleanTerm));
            const localPalmMap =
              !localCached ? await syncSemanalPhotosFromLocalPalmEndpoint([cleanTerm]) : null;
            const instantPhoto =
              localCached || localPalmMap?.get(cleanTerm.toLowerCase()) || undefined;

            if (!active) return;

            if (instantPhoto) {
              if (results.length > 0) {
                setSuggestions(
                  results.map((r) =>
                    r.code.trim().toLowerCase() === cleanTerm.toLowerCase()
                      ? { ...r, image: instantPhoto }
                      : r
                  )
                );
              } else {
                // Já mostra o item com a foto local na hora enquanto busca só a descrição no site
                setSuggestions([
                  {
                    code: cleanTerm,
                    source: "custom" as const,
                    description: `PRODUTO ${cleanTerm}`,
                    image: instantPhoto,
                  },
                ]);
                setShowSuggestions(true);
              }
            }

            // 2. Em segundo plano, busca no site apenas a descrição/gramatura ou fallback se faltou foto
            if (results.length === 0 || missingGramatura || !instantPhoto) {
              setIsSearchingCescom(true);
              try {
                const withTimeout = <T,>(p: Promise<T>, ms = 3000): Promise<T | null> =>
                  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

                const [online, driveFallback] = await Promise.all([
                  results.length === 0 || missingGramatura
                    ? withTimeout(fetchCescomProductOnline(cleanTerm), 3000)
                    : Promise.resolve(null),
                  instantPhoto ? Promise.resolve(instantPhoto) : withTimeout(fetchSingleDrivePhotoForCode(cleanTerm), 3000),
                ]);

                if (!active) return;
                const priorityPhoto = instantPhoto || driveFallback;
                if (online && results.length === 0) {
                  setSuggestions([
                    {
                      ...online,
                      image: priorityPhoto || resolveBestPhotoForCode(cleanTerm, online.image),
                    },
                  ]);
                  setShowSuggestions(true);
                } else if (results.length > 0) {
                  let updated = online ? mergeSuggestionsWithCescomGramatura(results, [online]) : results;
                  if (priorityPhoto) {
                    updated = updated.map((r) =>
                      r.code.trim().toLowerCase() === cleanTerm.toLowerCase()
                        ? { ...r, image: priorityPhoto }
                        : r
                    );
                  }
                  setSuggestions(updated);
                }
              } finally {
                if (active) setIsSearchingCescom(false);
              }
            }
          }, 180);
          return () => {
            active = false;
            clearTimeout(timer);
          };
        }
      }
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }

    return () => {
      active = false;
    };
  }, [codeQuery]);

  // Busca sugestões para a 2ª Foto / Variação por código ou descrição (local + site Cescom)
  useEffect(() => {
    let active = true;
    const cleanTerm = secQuery.trim();
    if (cleanTerm.length < 2) {
      setSecSuggestions([]);
      setShowSecSuggestions(false);
      setIsSearchingSecCescom(false);
      return;
    }

    const sortByGramatura = (items: ProductSuggestion[]) => {
      if (!primaryGramatura) return items;
      return [...items].sort((a, b) => {
        const matchA = extractProductGramatura(a.description) === primaryGramatura ? 1 : 0;
        const matchB = extractProductGramatura(b.description) === primaryGramatura ? 1 : 0;
        return matchB - matchA;
      });
    };

    const localResults = sortByGramatura(searchProductSuggestions(cleanTerm, 20));
    setSecSuggestions(localResults);
    setShowSecSuggestions(true);

    setIsSearchingSecCescom(true);
    const timer = setTimeout(async () => {
      try {
        if (!active) return;
        const isCodeTerm = /^\d{2,}$/.test(cleanTerm);
        const [onlineResults, exactCodeRes] = await Promise.all([
          searchCescomProductsOnline(cleanTerm, 20),
          isCodeTerm ? fetchCescomProductOnline(cleanTerm) : Promise.resolve(null),
        ]);
        if (!active) return;
        const combinedOnline = exactCodeRes
          ? [exactCodeRes, ...onlineResults.filter((o) => o.code !== exactCodeRes.code)]
          : onlineResults;
        const merged = mergeSuggestionsWithCescomGramatura(localResults, combinedOnline);
        const finalSec = sortByGramatura(merged).slice(0, 20);
        setSecSuggestions(finalSec);
        if (finalSec.length > 0) setShowSecSuggestions(true);
      } finally {
        if (active) setIsSearchingSecCescom(false);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
      setIsSearchingSecCescom(false);
    };
  }, [secQuery, primaryGramatura]);

  // Busca sugestões automáticas ao digitar no campo Descrição no Box (catálogo local + site Cescom)
  useEffect(() => {
    if (!isDescFocused) return;
    let active = true;
    const cleanDesc = description.trim();
    if (cleanDesc.length < 3) {
      setDescSuggestions([]);
      setShowDescSuggestions(false);
      return;
    }

    const localResults = searchProductSuggestions(cleanDesc, 8);
    setDescSuggestions(localResults);
    if (localResults.length > 0) setShowDescSuggestions(true);

    const timer = setTimeout(async () => {
      if (!active) return;
      const onlineResults = await searchCescomProductsOnline(cleanDesc, 8);
      if (!active) return;
      const merged = mergeSuggestionsWithCescomGramatura(localResults, onlineResults).slice(0, 10);
      setDescSuggestions(merged);
      if (merged.length > 0) setShowDescSuggestions(true);

      const batchCodes = merged
        .filter((r) => !r.image || r.image.includes("agilecdn.com.br") || r.image.includes("cescom.com.br"))
        .map((r) => r.code.trim())
        .filter(Boolean);
      if (batchCodes.length > 0) {
        const batchMap = await syncSemanalPhotosFromLocalPalmEndpoint(batchCodes);
        if (!active || batchMap.size === 0) return;
        setDescSuggestions((prev) =>
          prev.map((item) => {
            const localImg = batchMap.get(item.code.trim().toLowerCase());
            return localImg ? { ...item, image: localImg } : item;
          })
        );
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [description, isDescFocused]);

  // Busca variações inteligentes para sugerir como Foto 2
  useEffect(() => {
    const descToUse = description || product?.description || "";
    if (!descToUse || descToUse.length < 3) {
      setVariations([]);
      return;
    }

    // Combina produtos da arte + catálogo completo (planilha, Winthor, Cescom, encarte principal)
    const knownProducts = getAllKnownProducts();
    const combinedCatalog = [
      ...(allProducts || []),
      ...knownProducts.map((p) => ({ code: p.code, description: p.description, image: p.image })),
    ];

    const vars = findSemanalVariations(descToUse, product?.code, combinedCatalog);
    // Filtra variações que já tenham a mesma foto que a Foto 1
    const filtered = vars.filter((v) => v.image && v.image !== image);
    setVariations(filtered);
  }, [description, product?.description, product?.code, image, allProducts]);

  // Aplica uma sugestão selecionada com predição de texto
  const handleSelectSuggestion = async (suggestion: ProductSuggestion) => {
    const targetSlot = cellIndex;
    const targetProduct = product;
    setCodeQuery(suggestion.code);
    setDescription(suggestion.description);
    setShowSuggestions(false);

    // Prioridade 1 absoluta: consulta \\10.248.22.8\Fotos_Palm em tempo real antes do cache antigo/Drive
    setIsLoadingPhoto(true);
    const localPalmMap = await syncSemanalPhotosFromLocalPalmEndpoint([suggestion.code]);
    let photo =
      localPalmMap.get(suggestion.code.trim().toLowerCase()) ||
      (await fetchLocalFolderHandlePhotoForCode(suggestion.code)) ||
      findLocalOrCachedPhotoForCode(suggestion.code);

    if (!photo) {
      photo = await fetchSingleDrivePhotoForCode(suggestion.code);
    }

    if (!photo) {
      const allowCescomFallback = getSemanalPhotoSettings().allowBackgroundCescomFallback;
      const isLocalDataUrl = Boolean(suggestion.image?.startsWith("data:image/"));
      if (allowCescomFallback || isLocalDataUrl) {
        photo = resolveBestPhotoForCode(suggestion.code, suggestion.image);
      }
      if (activeSlotRef.current === targetSlot && (!photo || photo.includes("agilecdn.com.br") || photo.includes("cescom.com.br"))) {
        setCopyToast(
          photo
            ? `Código ${suggestion.code}: foto não encontrada na Pasta/Drive — usando prévia do site.`
            : `Código ${suggestion.code}: foto não encontrada na Pasta Padrão/Drive.`
        );
        if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
        copyToastTimerRef.current = setTimeout(() => setCopyToast(null), 4000);
      }
    }

    const isCodeChanged = !targetProduct || suggestion.code.trim() !== (targetProduct.code || "").trim();
    const nextDuplicate = isCodeChanged ? true : duplicatePhoto;

    if (activeSlotRef.current === targetSlot) {
      setIsLoadingPhoto(false);
      if (photo) setImage(photo);
      else if (isCodeChanged) setImage("");
      if (nextDuplicate !== duplicatePhoto) setDuplicatePhoto(nextDuplicate);
      if (isCodeChanged) {
        setScale(1.0);
        setScale2(1.0);
        setSecondaryImage("");
      }
    }

    const updated = createSemanalProductFromSuggestion(
      photo ? suggestion : { ...suggestion, image: undefined },
      targetProduct
    );
    onSaveProduct({
      ...updated,
      pageSlotIndex: targetSlot,
      image: photo || (isCodeChanged ? undefined : targetProduct?.image),
      limit: limit.trim() || undefined,
      scale: isCodeChanged ? 1.0 : scale,
      scale2: isCodeChanged ? 1.0 : scale2,
      duplicatePhoto: nextDuplicate,
      secondaryImage: isCodeChanged ? undefined : (secondaryImage || undefined),
      offsetX: isCodeChanged ? 0 : (targetProduct?.offsetX ?? 0),
      offsetY: isCodeChanged ? 0 : (targetProduct?.offsetY ?? 0),
      offsetX2: isCodeChanged ? 0 : (targetProduct?.offsetX2 ?? 0),
      offsetY2: isCodeChanged ? 0 : (targetProduct?.offsetY2 ?? 0),
    });
  };

  // Aplica um produto escolhido no 2º campo (código ou descrição) como Foto 2 / Variação
  const handleSelectSecondarySuggestion = async (suggestion: ProductSuggestion) => {
    const targetSlot = cellIndex;
    const targetProduct = product;
    setSecQuery(suggestion.code);
    setShowSecSuggestions(false);
    setIsLoadingPhoto(true);

    // Prioridade 1 absoluta: consulta \\10.248.22.8\Fotos_Palm em tempo real antes do cache antigo/Drive
    const localPalmMap = await syncSemanalPhotosFromLocalPalmEndpoint([suggestion.code]);
    let photo =
      localPalmMap.get(suggestion.code.trim().toLowerCase()) ||
      (await fetchLocalFolderHandlePhotoForCode(suggestion.code)) ||
      findLocalOrCachedPhotoForCode(suggestion.code);

    if (!photo) {
      photo = await fetchSingleDrivePhotoForCode(suggestion.code);
    }

    if (!photo) {
      const allowCescomFallback = getSemanalPhotoSettings().allowBackgroundCescomFallback;
      const isLocalDataUrl = Boolean(suggestion.image?.startsWith("data:image/"));
      if (allowCescomFallback || isLocalDataUrl) {
        photo = resolveBestPhotoForCode(suggestion.code, suggestion.image);
      }
      if (activeSlotRef.current === targetSlot && (!photo || photo.includes("agilecdn.com.br") || photo.includes("cescom.com.br"))) {
        setCopyToast(
          photo
            ? `Variação ${suggestion.code}: foto não encontrada na Pasta/Drive — usando prévia do site.`
            : `Variação ${suggestion.code}: foto não encontrada na Pasta Padrão/Drive.`
        );
        if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
        copyToastTimerRef.current = setTimeout(() => setCopyToast(null), 4000);
      }
    }

    const trimmedPhoto = photo ? await trimEmptyMarginsSafe(photo) : "";
    if (activeSlotRef.current === targetSlot) {
      setIsLoadingPhoto(false);
    }
    if (!trimmedPhoto) return;

    if (activeSlotRef.current === targetSlot) {
      setSecondaryImage(trimmedPhoto);
      setDuplicatePhoto(false);
    }

    if (targetProduct) {
      let nextDesc = targetProduct.description;
      let nextScale1 = scale;
      let nextScale2 = scale;
      if (targetProduct.isPrincipal) {
        const origDesc1 = targetProduct.originalDescription || targetProduct.description || "";
        const vol1 = extractSingleUnitVolumeLabel(origDesc1);
        const vol2 = extractSingleUnitVolumeLabel(suggestion.description);
        const amt1 = getNormalizedVolumeAmount(origDesc1);
        const amt2 = getNormalizedVolumeAmount(suggestion.description);
        if (vol1 || vol2) {
          nextDesc = buildPrincipalDescriptionWithVolumes(origDesc1 || suggestion.description, [vol1, vol2]);
          if (activeSlotRef.current === targetSlot) setDescription(nextDesc);
        }
        if (amt1 > 0 && amt2 > 0 && amt1 !== amt2) {
          nextScale1 = amt1 < amt2 ? 0.84 : 1.18;
          nextScale2 = amt2 > amt1 ? 1.18 : 0.84;
          if (activeSlotRef.current === targetSlot) {
            setScale(nextScale1);
            setScale2(nextScale2);
          }
        }
      } else if (activeSlotRef.current === targetSlot) {
        setScale2(scale);
      }

      onSaveProduct({
        ...targetProduct,
        pageSlotIndex: targetSlot,
        description: nextDesc,
        secondaryCode: suggestion.code,
        secondaryImage: trimmedPhoto,
        duplicatePhoto: false,
        scale: nextScale1,
        scale2: nextScale2,
        offsetX2: 0,
        offsetY2: 0,
      });
    }
  };

  // Quando o usuário termina de digitar o código manualmente (Enter avança para o próximo box sem esperar rede)
  const handleApplyManualCode = async (advanceToNextSlot = false) => {
    const shouldAdvance = advanceToNextSlot === true;
    if (!codeQuery.trim()) return;
    lastManualApplyRef.current = { slot: cellIndex, ts: Date.now() };

    const trimmed = codeQuery.trim();
    const parts = trimmed.split(/[/,]+/).map((p) => p.trim()).filter(Boolean);

    let primaryCode = trimmed;
    let secCode = "";
    const isCodeChanged = trimmed !== (product?.code || "").trim();
    let photo1 = isCodeChanged ? "" : image;
    let photo2 = isCodeChanged ? "" : secondaryImage;
    let newDesc = isCodeChanged ? "" : description.trim();

    if (parts.length < 2) {
      const exactSuggestion =
        suggestions.find((s) => s.code.trim().toLowerCase() === trimmed.toLowerCase()) ||
        (!/^\d+$/.test(trimmed) && suggestions.length > 0 ? suggestions[0] : undefined);
      if (exactSuggestion) {
        primaryCode = exactSuggestion.code;
        if (!newDesc) newDesc = exactSuggestion.description;
        if (!photo1 && exactSuggestion.image) photo1 = exactSuggestion.image;
      }
    }

    if (parts.length >= 2) {
      primaryCode = parts[0] ?? trimmed;
      secCode = parts[1] ?? "";
      const lookedUp1 = lookupProductByCode(primaryCode);
      const lookedUp2 = lookupProductByCode(secCode);
      photo1 = photo1 || findLocalOrCachedPhotoForCode(primaryCode) || resolveBestPhotoForCode(primaryCode, lookedUp1.image) || "";
      photo2 = photo2 || findLocalOrCachedPhotoForCode(secCode) || resolveBestPhotoForCode(secCode, lookedUp2.image) || "";
      if (!newDesc) {
        const d1 = lookedUp1.description;
        const d2 = lookedUp2.description;
        newDesc = d1 && d2 && !d1.startsWith("PRODUTO ") && !d2.startsWith("PRODUTO ") ? `${d1} E ${d2}` : (d1 || d2);
      }
    } else {
      const lookedUp = lookupProductByCode(primaryCode);
      if (!photo1) {
        photo1 = findLocalOrCachedPhotoForCode(primaryCode) || resolveBestPhotoForCode(primaryCode, lookedUp.image) || "";
      }
      if (!newDesc || newDesc.startsWith("PRODUTO ")) {
        newDesc = lookedUp.description;
      }
    }

    const targetSlot = cellIndex;
    const updatedId = product?.id || `semanal-prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nextDuplicate = parts.length >= 2 ? false : (isCodeChanged || !product ? true : duplicatePhoto);
    const updated: EncarteSemanalProduct = {
      id: updatedId,
      pageSlotIndex: targetSlot,
      code: primaryCode,
      secondaryCode: secCode,
      description: newDesc,
      image: photo1,
      secondaryImage: photo2 || undefined,
      duplicatePhoto: nextDuplicate,
      limit: limit.trim() || undefined,
      limitFontSize,
      limitWidthPercent,
      flipHorizontal,
      flipHorizontal2,
      badge: badge.trim() || undefined,
      badgeColor,
      scale: isCodeChanged ? 1.0 : scale,
      scale2: isCodeChanged ? 1.0 : scale2,
      offsetX: isCodeChanged ? 0 : (product?.offsetX ?? 0),
      offsetY: isCodeChanged ? 0 : (product?.offsetY ?? 0),
      offsetX2: isCodeChanged ? 0 : (product?.offsetX2 ?? 0),
      offsetY2: isCodeChanged ? 0 : (product?.offsetY2 ?? 0),
      overlapY: product?.overlapY ?? 2,
      included: true,
      isPrincipal: isCodeChanged ? false : product?.isPrincipal,
      originalCode: isCodeChanged ? primaryCode : (product?.originalCode || primaryCode),
      originalDescription: isCodeChanged ? newDesc : (product?.originalDescription || newDesc),
      originalImage: isCodeChanged ? photo1 : (product?.originalImage || photo1),
      ...(!product ? PHOTOCRAFT_AUTO_HIGHLIGHT : {}),
    };

    setShowSuggestions(false);
    if (!shouldAdvance) {
      setCodeQuery(secCode ? `${primaryCode} / ${secCode}` : primaryCode);
      setDescription(newDesc);
      if (photo1) setImage(photo1);
      if (photo2) setSecondaryImage(photo2);
      if (nextDuplicate !== duplicatePhoto) setDuplicatePhoto(nextDuplicate);
      if (isCodeChanged) {
        setScale(1.0);
        setScale2(1.0);
        if (!photo2) setSecondaryImage("");
      }
    }

    onSaveProduct(updated);
    if (shouldAdvance && onSelectNextSlot) {
      onSelectNextSlot();
    }

    // Completa foto local/Drive e descrição Cescom em 2º plano sem travar a digitação contínua
    const needDesc1 = !newDesc || newDesc.startsWith("PRODUTO ");
    const needPhoto1 = !photo1;
    const needPhoto2 = Boolean(secCode && !photo2);
    if (needDesc1 || needPhoto1 || needPhoto2) {
      void (async () => {
        const patch: Partial<EncarteSemanalProduct> = {};
        if (parts.length >= 2) {
          const [online1, online2, p1, p2] = await Promise.all([
            needDesc1 ? fetchCescomProductOnline(primaryCode) : Promise.resolve(null),
            needDesc1 ? fetchCescomProductOnline(secCode) : Promise.resolve(null),
            needPhoto1
              ? fetchLocalFolderHandlePhotoForCode(primaryCode).then((f) => f || fetchSingleDrivePhotoForCode(primaryCode))
              : Promise.resolve(undefined),
            needPhoto2
              ? fetchLocalFolderHandlePhotoForCode(secCode).then((f) => f || fetchSingleDrivePhotoForCode(secCode))
              : Promise.resolve(undefined),
          ]);
          if (online1 && online2) patch.description = `${online1.description} E ${online2.description}`;
          else if (online1 || online2) patch.description = (online1 || online2)!.description;
          if (p1) patch.image = p1;
          if (p2) patch.secondaryImage = p2;
        } else {
          const [localFolderPhoto, palmMap, online] = await Promise.all([
            needPhoto1 ? fetchLocalFolderHandlePhotoForCode(primaryCode) : Promise.resolve(undefined),
            needPhoto1 ? syncSemanalPhotosFromLocalPalmEndpoint([primaryCode]) : Promise.resolve(new Map()),
            needDesc1 ? fetchCescomProductOnline(primaryCode) : Promise.resolve(null),
          ]);
          let resolvedImg = localFolderPhoto || palmMap.get(primaryCode.toLowerCase());
          if (!resolvedImg && needPhoto1) {
            resolvedImg =
              (await fetchSingleDrivePhotoForCode(primaryCode)) ||
              resolveBestPhotoForCode(primaryCode, online?.image);
          }
          if (resolvedImg) patch.image = resolvedImg;
          if (online?.description && needDesc1) {
            patch.description = online.description;
            patch.originalDescription = online.description;
          }
        }
        if (Object.keys(patch).length > 0) {
          if (onPatchProductById) {
            onPatchProductById(updatedId, patch);
          } else {
            onSaveProduct({ ...updated, ...patch });
          }
        }
      })();
    }
  };

  // Upload manual de imagem 1 (preserva 100% o PNG transparente original e remove apenas sobra vazia externa)
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetSlot = cellIndex;
    const targetProduct = product;
    const pendingCode = codeQuery.trim();

    setIsLoadingPhoto(true);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const rawDataUrl = ev.target?.result as string;
      const dataUrl = await trimEmptyMarginsSafe(rawDataUrl);
      if (activeSlotRef.current === targetSlot) {
        setImage(dataUrl);
        setIsLoadingPhoto(false);
      }

      if (targetProduct) {
        onSaveProduct({
          ...targetProduct,
          pageSlotIndex: targetSlot,
          image: dataUrl,
        });
      } else if (pendingCode && activeSlotRef.current === targetSlot) {
        void handleApplyManualCode(false);
      }
    };
    reader.readAsDataURL(file);
  };

  // Upload manual de imagem 2 / variação (preserva 100% o PNG transparente original e iguala proporção)
  const handleSecondaryImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetSlot = cellIndex;
    const targetProduct = product;

    setIsLoadingPhoto(true);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const rawDataUrl = ev.target?.result as string;
      const dataUrl = await trimEmptyMarginsSafe(rawDataUrl);
      if (activeSlotRef.current === targetSlot) {
        setSecondaryImage(dataUrl);
        setDuplicatePhoto(false);
        setScale2(scale);
        setIsLoadingPhoto(false);
      }

      if (targetProduct) {
        onSaveProduct({
          ...targetProduct,
          pageSlotIndex: targetSlot,
          secondaryImage: dataUrl,
          duplicatePhoto: false,
          scale2: scale,
          offsetX: 0,
          offsetY: 0,
          offsetX2: 0,
          offsetY2: 0,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // Ajuste rápido de zoom da foto 1 (+ / -)
  const handleAdjustScale = (delta: number) => {
    const newScale = Math.max(0.4, Math.min(4.0, Number((scale + delta).toFixed(2))));
    setScale(newScale);
    if (product) {
      onSaveProduct({
        ...product,
        scale: newScale,
      });
    }
  };

  // Ajuste rápido de zoom da foto 2 (+ / -)
  const handleAdjustScale2 = (delta: number) => {
    const newScale = Math.max(0.4, Math.min(4.0, Number((scale2 + delta).toFixed(2))));
    setScale2(newScale);
    if (product) {
      onSaveProduct({
        ...product,
        scale2: newScale,
      });
    }
  };

  // Centralizar / resetar posição da foto 1
  const handleResetPhoto1Pos = () => {
    if (product) {
      onSaveProduct({
        ...product,
        offsetX: 0,
        offsetY: 0,
      });
    }
  };

  // Centralizar / resetar posição da foto 2
  const handleResetPhoto2Pos = () => {
    if (product) {
      onSaveProduct({
        ...product,
        offsetX2: 0,
        offsetY2: 0,
      });
    }
  };

  // Alternar espelhamento horizontal Foto 1
  const handleToggleFlip1 = () => {
    const nextVal = !flipHorizontal;
    setFlipHorizontal(nextVal);
    if (product) {
      onSaveProduct({
        ...product,
        flipHorizontal: nextVal,
      });
    }
  };

  // Alternar espelhamento horizontal Foto 2
  const handleToggleFlip2 = () => {
    const nextVal = !flipHorizontal2;
    setFlipHorizontal2(nextVal);
    if (product) {
      onSaveProduct({
        ...product,
        flipHorizontal2: nextVal,
      });
    }
  };

  // Remove fundo usando IA local (@imgly/background-removal) ou API se disponível, com fallback para recorte branco
  const handleRemoveBackground = async (target: "photo1" | "photo2") => {
    const src = target === "photo1" ? image : secondaryImage;
    if (!src) return;
    const targetSlot = cellIndex;
    const targetProduct = product;
    setIsRemovingBgTarget(target);
    let finalDataUrl: string | null = null;
    try {
      // 1. Prioridade: danielgatis/rembg + BiRefNet local (sem limite e alta precisão)
      const rembgRes = await removePhotoBackgroundWithRembg(src, "isnet-general-use");
      if (rembgRes?.dataUrl) {
        finalDataUrl = rembgRes.dataUrl;
      } else {
        // 2. Fallback: API externa ou IA local no navegador (@imgly/background-removal)
        const res = await removePhotoBackgroundViaApi(src);
        if (res.ok && res.dataUrl) {
          finalDataUrl = await trimEmptyMarginsSafe(res.dataUrl);
        } else {
          finalDataUrl = await removePhotoBackgroundWithLocalAi(src);
        }
      }
      if (!finalDataUrl) {
        const localRes = await removeWhiteBackground(src);
        if (localRes && localRes.startsWith("data:image/png")) {
          finalDataUrl = await trimEmptyMarginsSafe(localRes);
        }
      }
    } catch {
      try {
        finalDataUrl = await removePhotoBackgroundWithLocalAi(src);
        if (!finalDataUrl) {
          const localRes = await removeWhiteBackground(src);
          if (localRes && localRes.startsWith("data:image/png")) {
            finalDataUrl = await trimEmptyMarginsSafe(localRes);
          }
        }
      } catch {
        /* ignore */
      }
    }
    if (activeSlotRef.current === targetSlot) {
      setIsRemovingBgTarget(null);
    }

    if (!finalDataUrl) {
      if (activeSlotRef.current === targetSlot) {
        setCopyToast("Não foi possível remover o fundo desta imagem.");
        if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
        copyToastTimerRef.current = setTimeout(() => setCopyToast(null), 5000);
      }
      return;
    }

    if (target === "photo1") {
      if (activeSlotRef.current === targetSlot) setImage(finalDataUrl);
      if (targetProduct) {
        onSaveProduct({ ...targetProduct, pageSlotIndex: targetSlot, image: finalDataUrl });
      }
    } else {
      if (activeSlotRef.current === targetSlot) {
        setSecondaryImage(finalDataUrl);
        setDuplicatePhoto(false);
      }
      if (targetProduct) {
        onSaveProduct({ ...targetProduct, pageSlotIndex: targetSlot, secondaryImage: finalDataUrl, duplicatePhoto: false });
      }
    }
    if (activeSlotRef.current === targetSlot) {
      setCopyToast("Fundo removido com sucesso!");
      if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
      copyToastTimerRef.current = setTimeout(() => setCopyToast(null), 3500);
    }
  };

  // Igualar tamanho da Foto 2 com a Foto 1
  const handleMatchScale2With1 = () => {
    setScale2(scale);
    if (product) {
      onSaveProduct({
        ...product,
        scale2: scale,
      });
    }
  };

  // Aplicar uma variação inteligente na Foto 2
  const handleSelectVariation = async (variation: { code: string; description: string; image?: string }) => {
    if (!variation.image) return;
    const targetSlot = cellIndex;
    const targetProduct = product;
    const trimmedImg = await trimEmptyMarginsSafe(variation.image);
    if (activeSlotRef.current === targetSlot) {
      setSecondaryImage(trimmedImg);
      setDuplicatePhoto(false);
      setScale2(scale);
    }
    if (targetProduct) {
      onSaveProduct({
        ...targetProduct,
        pageSlotIndex: targetSlot,
        secondaryImage: trimmedImg,
        secondaryCode: variation.code,
        duplicatePhoto: false,
        scale2: scale,
        offsetX: 0,
        offsetY: 0,
        offsetX2: 0,
        offsetY2: 0,
      });
    }
  };

  const isSidebar = variant === "sidebar";
  const isBottomRow = cell.rowIndex >= 3;
  const popoverTop = isBottomRow
    ? `${Math.max(10, cell.y - 340)}px`
    : `${cell.y + cell.height + 10}px`;

  return (
    <div
      ref={containerRef}
      className={
        isSidebar
          ? "w-full bg-[#141414] text-white rounded-xl border border-amber-500/40 shadow-xl p-3.5 space-y-3 select-auto"
          : "absolute z-50 bg-[#161616] text-white rounded-xl border border-amber-500/60 shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-3.5 space-y-3 w-[340px] max-h-[82vh] overflow-y-auto backdrop-blur-md animate-in fade-in zoom-in-95 duration-150 select-auto"
      }
      style={
        isSidebar
          ? undefined
          : {
              left: `${Math.max(10, Math.min(1080 - 350, cell.x - 30))}px`,
              top: popoverTop,
            }
      }
      onClick={(e) => e.stopPropagation()}
      data-testid="in-art-editor-popover"
    >
      {/* Cabeçalho do Inspetor Canva/Illustrator */}
      <div className="flex items-center justify-between border-b border-neutral-800 pb-2 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <span className="text-xs font-black tracking-wider text-amber-300 uppercase truncate">
            Editar Box {cellIndex + 1}
          </span>
          <span className="text-[10px] text-neutral-400 shrink-0">
            (L{cell.rowIndex + 1}, C{cell.colIndex + 1})
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onSelectPrevSlot && (
            <button
              type="button"
              onClick={onSelectPrevSlot}
              className="text-neutral-300 hover:text-white p-1 rounded bg-neutral-800/80 hover:bg-neutral-700 transition-colors cursor-pointer"
              title="Box anterior"
              aria-label="Box anterior"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          )}
          {onSelectNextSlot && (
            <button
              type="button"
              onClick={onSelectNextSlot}
              className="text-neutral-300 hover:text-white p-1 rounded bg-neutral-800/80 hover:bg-neutral-700 transition-colors cursor-pointer"
              title={`Próximo box (1 a ${totalSlots})`}
              aria-label="Próximo box"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1 rounded-md hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Fechar editor"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {product && (
        <SemanalGroupBoxPanel
          product={product}
          allProducts={allProducts}
          onSave={(updated, absorbIds) => {
            setDescription(updated.description || "");
            setCodeQuery(updated.code || "");
            onSaveProduct(updated, absorbIds);
          }}
        />
      )}

      {/* Botão de Classificação como Principal */}
      <div
        className={`p-2 rounded-lg border transition-all flex items-center justify-between gap-2 ${
          product?.isPrincipal
            ? "bg-amber-500/15 border-amber-500/50"
            : "bg-neutral-900 border-neutral-800"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Star
            className={`h-3.5 w-3.5 shrink-0 ${
              product?.isPrincipal ? "fill-amber-400 text-amber-400" : "text-neutral-400"
            }`}
          />
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-white block truncate">
              {product?.isPrincipal ? "⭐ Item Principal Ativo" : "Item Principal (Sem código)"}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (product?.isPrincipal) {
              const restoredCode = product.originalCode || "";
              const restoredDesc = product.originalDescription || description;
              setCodeQuery(restoredCode);
              setDescription(restoredDesc);
              onSaveProduct({
                ...product,
                pageSlotIndex: cellIndex,
                isPrincipal: false,
                code: restoredCode,
                description: restoredDesc,
              });
            } else {
              const targetSlot = cellIndex;
              const origCode = (product?.code || product?.originalCode || codeQuery).trim();
              const origDesc = (product?.originalDescription || description || product?.description || "").trim();
              const cleanDesc = buildPrincipalDescriptionFromGroup(description || origDesc, origCode);
              setCodeQuery("");
              setDescription(cleanDesc);

              const baseUpdated: EncarteSemanalProduct = {
                ...(product || {
                  id: `semanal-prod-${Date.now()}`,
                  image,
                  limit,
                  scale,
                  included: true,
                  ...PHOTOCRAFT_AUTO_HIGHLIGHT,
                }),
                pageSlotIndex: targetSlot,
                isPrincipal: true,
                originalCode: origCode,
                code: "",
                originalDescription: origDesc,
                description: cleanDesc,
              };
              onSaveProduct(baseUpdated);

              // Se ainda não houver uma 2ª foto distinta e a descrição for real (não placeholder "PRODUTO XXXX"), busca variação em 2º plano
              if (!secondaryImage && cleanDesc.length >= 3 && !/^PRODUTO(?:\s+\d+)?$/i.test(origDesc.trim())) {
                setIsSearchingSecCescom(true);
                try {
                  const bestVar = await findBestPrincipalVariationOnline(origDesc, origCode, allProducts || []);
                  if (bestVar) {
                    const varPhoto =
                      (await fetchLocalFolderHandlePhotoForCode(bestVar.code)) ||
                      findLocalOrCachedPhotoForCode(bestVar.code) ||
                      (await fetchSingleDrivePhotoForCode(bestVar.code)) ||
                      resolveBestPhotoForCode(bestVar.code, bestVar.image);

                    if (varPhoto) {
                      const trimmedVar = (await trimEmptyMarginsSafe(varPhoto)) || varPhoto;
                      const cleanedDescWithVol = bestVar.commonDescription
                        ? buildPrincipalDescriptionWithVolumes(bestVar.commonDescription, [
                            extractSingleUnitVolumeLabel(origDesc),
                          ])
                        : undefined;
                      if (activeSlotRef.current === targetSlot) {
                        setSecondaryImage(trimmedVar);
                        setDuplicatePhoto(false);
                        setSecQuery(bestVar.code);
                        if (cleanedDescWithVol) setDescription(cleanedDescWithVol);
                        setCopyToast(`⭐ Principal ativo! Variação ${bestVar.code} aplicada na Foto 2.`);
                        if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
                        copyToastTimerRef.current = setTimeout(() => setCopyToast(null), 4000);
                      }
                      const varPatch: Partial<EncarteSemanalProduct> = {
                        ...(cleanedDescWithVol ? { description: cleanedDescWithVol } : {}),
                        secondaryCode: bestVar.code,
                        secondaryImage: trimmedVar,
                        duplicatePhoto: false,
                        scale2: baseUpdated.scale,
                      };
                      if (onPatchProductById) {
                        onPatchProductById(baseUpdated.id, varPatch);
                      } else {
                        onSaveProduct({
                          ...baseUpdated,
                          pageSlotIndex: targetSlot,
                          ...varPatch,
                        });
                      }
                    }
                  }
                } finally {
                  if (activeSlotRef.current === targetSlot) {
                    setIsSearchingSecCescom(false);
                  }
                }
              }
            }
          }}
          className={`px-2 py-1 rounded text-[10px] font-black uppercase transition-all shrink-0 cursor-pointer ${
            product?.isPrincipal
              ? "bg-amber-400 hover:bg-amber-500 text-neutral-950 shadow-xs"
              : "bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-700"
          }`}
          data-testid="in-art-toggle-principal"
        >
          {product?.isPrincipal ? "Desmarcar" : "Tornar Principal"}
        </button>
      </div>

      {/* 1. CAMPO CÓDIGO COM PREDIÇÃO DE TEXTO (AUTOCOMPLETE / MULTI-CÓDIGO) */}
      <div className="space-y-1 relative">
        <Label htmlFor="inArtCode" className="text-[11px] font-bold text-neutral-300 flex items-center justify-between">
          <span>Código do Produto:</span>
          {isSearchingCescom ? (
            <span className="text-[10px] text-amber-300 font-bold flex items-center gap-1 animate-pulse">
              <Loader2 className="h-3 w-3 animate-spin" /> Buscando no cescom.com.br...
            </span>
          ) : (
            <span className="text-[10px] text-amber-400/90 font-mono">Puxa do site Cescom</span>
          )}
        </Label>
        <div className="relative">
          <Input
            id="inArtCode"
            name="semanal-code-search"
            autoComplete="off"
            ref={codeInputRef}
            value={codeQuery}
            onChange={(e) => {
              const val = e.target.value;
              setCodeQuery(val);
              setShowSuggestions(val.trim().length > 0);
            }}
            onFocus={() => {
              if (codeQuery.trim().length > 0) {
                setShowSuggestions(true);
              }
            }}
            onBlur={() => {
              const blurSlot = cellIndex;
              const blurCode = codeQuery.trim();
              const normCodes = (v: string) =>
                v.split(/[/,]+/).map((p) => p.trim()).filter(Boolean).join("/");
              const blurProductCode = normCodes(
                product?.secondaryCode
                  ? `${product?.code || ""} / ${product.secondaryCode}`
                  : product?.code || ""
              );
              const blurIsPrincipal = Boolean(product?.isPrincipal);
              setTimeout(() => {
                setShowSuggestions(false);
                // Só aplica se continuar no MESMO box e não tiver acabado de aplicar via Enter
                if (activeSlotRef.current !== blurSlot) return;
                if (
                  lastManualApplyRef.current &&
                  lastManualApplyRef.current.slot === blurSlot &&
                  Date.now() - lastManualApplyRef.current.ts < 500
                ) {
                  return;
                }
                if (blurIsPrincipal) return;
                const normBlur = normCodes(blurCode);
                const primaryOnly = normBlur.split("/")[0];
                if (
                  blurCode &&
                  normBlur !== blurProductCode &&
                  primaryOnly !== (product?.code || "").trim() &&
                  /^\d{2,}/.test(blurCode)
                ) {
                  void handleApplyManualCode(false);
                }
              }, 160);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleApplyManualCode(true);
              } else if (e.key === "Escape") {
                setShowSuggestions(false);
              }
            }}
            placeholder="Digite o código (ex: 19396 ou 14352 / 17585)..."
            className="h-8 bg-neutral-900 border-neutral-700 text-amber-300 font-mono font-bold text-xs pr-8 focus:border-amber-400"
            data-testid="in-art-input-code"
          />
          <Search className="h-3.5 w-3.5 text-neutral-500 absolute right-2.5 top-2.5 pointer-events-none" />
        </div>

        {/* Dropdown de Predição de Texto (sempre responde ao digitar) */}
        <input
          ref={catalogFileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv,.html,.htm,.json,.txt"
          className="hidden"
          onChange={handleImportCatalogFile}
        />
        {showSuggestions && codeQuery.trim().length > 0 && (
          <div
            className="absolute left-0 right-0 top-full mt-1 bg-[#1a1a1a] border border-amber-500/40 rounded-lg shadow-2xl z-50 max-h-64 overflow-y-auto divide-y divide-neutral-800"
            data-testid="in-art-suggestions-list"
          >
            <div className="px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wider text-amber-400/80 bg-black/60 flex items-center justify-between gap-1 sticky top-0 z-10">
              <span className="truncate">
                Sugestões ({suggestions.length}) • Catálogo: {getMasterCatalogCount() + getAllKnownProducts().length + catalogVersion * 0} itens
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleSyncFullCescomCatalog()}
                  disabled={isSyncingCatalog}
                  className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-500/40 cursor-pointer disabled:opacity-50"
                  title="Ler todas as categorias e produtos do site cescom.com.br"
                >
                  {isSyncingCatalog ? "Lendo..." : "Ler Site"}
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => catalogFileInputRef.current?.click()}
                  className="px-1.5 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 cursor-pointer"
                  title="Importar HTML salvo do site Cescom, JSON ou CSV"
                >
                  Importar
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setShowSuggestions(false)}
                  className="text-neutral-400 hover:text-white px-1 cursor-pointer"
                  title="Fechar sugestões"
                >
                  ×
                </button>
              </div>
            </div>
            {catalogSyncMsg && (
              <div className="px-2.5 py-1.5 text-[10px] text-amber-200 bg-amber-950/40">
                {catalogSyncMsg}
              </div>
            )}
            {suggestions.length === 0 ? (
              <div className="p-3 text-center space-y-2">
                {isSearchingCescom ? (
                  <div className="text-[11px] text-amber-300 flex items-center justify-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Buscando &quot;{codeQuery.trim()}&quot; no catálogo e site Cescom...
                  </div>
                ) : (
                  <>
                    <div className="text-[11px] text-neutral-300 font-medium">
                      Nenhum produto encontrado para &quot;{codeQuery.trim()}&quot;.
                    </div>
                    {getLastCescomSearchStatus().wafBlocked && (
                      <div className="text-[10px] text-amber-300/90">
                        O site Cescom pediu verificação anti-bot. Use <b>Importar</b> (salve a página de categoria/busca do site em HTML) ou carregue a planilha/Winthor 8230.
                      </div>
                    )}
                    <div className="flex items-center justify-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => void handleSyncFullCescomCatalog()}
                        className="px-2 py-1 rounded bg-amber-500 text-neutral-950 font-bold text-[10px] hover:bg-amber-400 cursor-pointer"
                      >
                        Ler Catálogo Completo Cescom
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => catalogFileInputRef.current?.click()}
                        className="px-2 py-1 rounded bg-neutral-800 text-neutral-200 font-semibold text-[10px] hover:bg-neutral-700 border border-neutral-700 cursor-pointer"
                      >
                        Importar HTML / CSV
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
            suggestions.map((item, idx) => (
              <button
                key={`${item.code}-${idx}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelectSuggestion(item)}
                className="w-full flex items-center gap-2 p-2 hover:bg-amber-500/15 text-left transition-colors cursor-pointer group"
              >
                {/* Thumbnail */}
                <div className="h-8 w-8 rounded bg-[#330409] border border-neutral-800 flex items-center justify-center shrink-0 overflow-hidden">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt=""
                      className="max-h-full max-w-full object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <ImageIcon className="h-4 w-4 text-neutral-600" />
                  )}
                </div>

                {/* Texto */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-black text-amber-300 text-xs">{item.code}</span>
                    {(item.packaging || extractProductGramatura(item.description)) && (
                      <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        {item.packaging || extractProductGramatura(item.description)}
                      </span>
                    )}
                    <span className="text-[9px] font-semibold px-1 rounded bg-neutral-800 text-neutral-400 uppercase">
                      {item.source === "winthor" || item.source === "planilha" ? "Winthor" : "Cescom"}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-200 truncate uppercase font-semibold group-hover:text-amber-200">
                    {item.description}
                  </div>
                </div>
              </button>
            ))
            )}
          </div>
        )}
      </div>

      {/* 1B. CAMPO 2ª FOTO / VARIAÇÃO (BUSCA POR CÓDIGO OU DESCRIÇÃO) */}
      <div className="space-y-1 relative">
        <Label htmlFor="inArtSecondaryCode" className="text-[11px] font-bold text-neutral-300 flex items-center justify-between gap-1">
          <span>2ª Foto / Variação (Código ou Descrição):</span>
          {isSearchingSecCescom ? (
            <span className="text-[10px] text-amber-300 font-bold flex items-center gap-1 animate-pulse">
              <Loader2 className="h-3 w-3 animate-spin" /> Buscando variação...
            </span>
          ) : primaryGramatura ? (
            <span className="text-[9.5px] font-black px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
              Foto 1: {primaryGramatura}
            </span>
          ) : (
            <span className="text-[10px] text-emerald-400/90 font-mono">Drive + Cescom</span>
          )}
        </Label>
        <div className="relative">
          <Input
            id="inArtSecondaryCode"
            name="semanal-sec-code-search"
            autoComplete="off"
            value={secQuery}
            onChange={(e) => {
              const val = e.target.value;
              setSecQuery(val);
              setShowSecSuggestions(val.trim().length >= 2);
            }}
            onFocus={() => {
              if (secQuery.trim().length >= 2) {
                setShowSecSuggestions(true);
              }
            }}
            onBlur={() => {
              setTimeout(() => setShowSecSuggestions(false), 150);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (secSuggestions.length > 0) {
                  void handleSelectSecondarySuggestion(secSuggestions[0]);
                } else if (secQuery.trim()) {
                  void handleSelectSecondarySuggestion(lookupProductByCode(secQuery.trim()));
                }
              } else if (e.key === "Escape") {
                setShowSecSuggestions(false);
              }
            }}
            placeholder="Digite descrição ou código da variação (ex: oreo morango)..."
            className="h-8 bg-neutral-900 border-neutral-700 text-emerald-300 font-semibold text-xs pr-8 focus:border-emerald-400"
            data-testid="in-art-input-secondary-code"
          />
          <Search className="h-3.5 w-3.5 text-neutral-500 absolute right-2.5 top-2.5 pointer-events-none" />
        </div>

        {showSecSuggestions && secSuggestions.length > 0 && (
          <div
            className="absolute left-0 right-0 top-full mt-1 bg-[#1a1a1a] border border-emerald-500/40 rounded-lg shadow-2xl z-50 max-h-56 overflow-y-auto divide-y divide-neutral-800"
            data-testid="in-art-secondary-suggestions-list"
          >
            <div className="px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-emerald-400/80 bg-black/40 flex items-center justify-between">
              <span>Variações para Foto 2 ({secSuggestions.length})</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowSecSuggestions(false)}
                className="text-neutral-400 hover:text-white px-1 cursor-pointer"
                title="Fechar sugestões"
              >
                ×
              </button>
            </div>
            {secSuggestions.map((item) => {
              const itemGram = extractProductGramatura(item.description);
              const isSameGram = Boolean(primaryGramatura && itemGram && itemGram === primaryGramatura);
              return (
              <button
                key={`sec-${item.code}-${item.description}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleSelectSecondarySuggestion(item)}
                className="w-full flex items-center gap-2 p-2 hover:bg-emerald-500/15 text-left transition-colors cursor-pointer group"
              >
                <div className="h-8 w-8 rounded bg-[#330409] border border-neutral-800 flex items-center justify-center shrink-0 overflow-hidden">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt=""
                      className="max-h-full max-w-full object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <ImageIcon className="h-4 w-4 text-neutral-600" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-black text-emerald-300 text-xs">{item.code}</span>
                    {itemGram && (
                      <span
                        className={`text-[9px] font-black px-1.5 py-0.2 rounded border ${
                          isSameGram
                            ? "bg-emerald-500/25 text-emerald-200 border-emerald-400/60"
                            : "bg-neutral-800 text-neutral-300 border-neutral-700"
                        }`}
                      >
                        {itemGram}{isSameGram ? " • MESMA" : ""}
                      </span>
                    )}
                    <span className="text-[9px] font-semibold px-1 rounded bg-neutral-800 text-neutral-400 uppercase">
                      {item.source === "winthor" ? "Winthor" : "Cescom"}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-200 truncate uppercase font-semibold group-hover:text-emerald-200">
                    {item.description}
                  </div>
                </div>
              </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. CAMPO DESCRIÇÃO (COM PREENCHIMENTO AUTOMÁTICO POR BUSCA) */}
      <div className="space-y-1 relative">
        <Label htmlFor="inArtDesc" className="text-[11px] font-bold text-neutral-300 flex items-center justify-between">
          <span>Descrição no Box (Enter quebra linha):</span>
          <span className="text-[10px] text-amber-400/80 font-mono">Busca automática</span>
        </Label>
        <div className="relative">
          <textarea
            id="inArtDesc"
            name="semanal-desc-search"
            autoComplete="off"
            rows={2}
            value={description}
            onChange={(e) => {
              const nextVal = e.target.value;
              setDescription(nextVal);
              if (nextVal.replace(/\s+/g, " ").trim().length >= 3 && !nextVal.includes("\n")) {
                setIsDescFocused(true);
              } else {
                setShowDescSuggestions(false);
              }
              if (product) {
                onSaveProduct({
                  ...product,
                  pageSlotIndex: cellIndex,
                  description: nextVal.toUpperCase(),
                });
              }
            }}
            onFocus={() => {
              if (!description.includes("\n")) {
                setIsDescFocused(true);
                if (descSuggestions.length > 0) setShowDescSuggestions(true);
              }
            }}
            onBlur={() => {
              setTimeout(() => {
                setIsDescFocused(false);
                setShowDescSuggestions(false);
              }, 150);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setShowDescSuggestions(false);
              }
            }}
            placeholder="Digite o nome ou use Enter para quebrar linha..."
            className="w-full min-h-[52px] rounded-md border bg-neutral-900 border-neutral-700 text-neutral-100 text-xs uppercase font-medium px-2.5 py-1.5 pr-8 focus:outline-none focus:border-amber-400 resize-y leading-snug"
            data-testid="in-art-input-desc"
          />
          <Search className="h-3.5 w-3.5 text-neutral-500 absolute right-2.5 top-2.5 pointer-events-none" />
        </div>

        {/* Barra de diagramação rápida do texto (Alinhamento, Quebra de linha, Fonte) */}
        {product && (
          <div className="flex items-center justify-between gap-1.5 pt-1 text-[10px]">
            <div className="flex items-center gap-0.5 bg-neutral-900 border border-neutral-800 rounded p-0.5">
              {(
                [
                  { id: "left", title: "Alinhar à esquerda", Icon: AlignLeft },
                  { id: "center", title: "Centralizar", Icon: AlignCenter },
                  { id: "right", title: "Alinhar à direita", Icon: AlignRight },
                ] as const
              ).map(({ id, title, Icon }) => {
                const active = (product.barTextAlign || "center") === id;
                return (
                  <button
                    key={id}
                    type="button"
                    title={title}
                    onClick={() =>
                      onSaveProduct({
                        ...product,
                        pageSlotIndex: cellIndex,
                        barTextAlign: id,
                      })
                    }
                    className={`p-1 rounded cursor-pointer transition-colors ${
                      active
                        ? "bg-amber-500 text-neutral-950"
                        : "text-neutral-400 hover:text-white hover:bg-neutral-800"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              title="Inserir quebra de linha"
              onClick={() => {
                const el = document.getElementById("inArtDesc") as HTMLTextAreaElement | null;
                let nextVal = description;
                if (el && typeof el.selectionStart === "number") {
                  const s = el.selectionStart;
                  const end = el.selectionEnd ?? s;
                  nextVal = `${description.slice(0, s)}\n${description.slice(end)}`;
                } else {
                  nextVal = description.includes("\n") ? description : `${description.trim()}\n`;
                }
                setDescription(nextVal);
                setShowDescSuggestions(false);
                onSaveProduct({
                  ...product,
                  pageSlotIndex: cellIndex,
                  description: nextVal.toUpperCase(),
                });
              }}
              className="px-1.5 py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 flex items-center gap-1 cursor-pointer"
            >
              <CornerDownLeft className="h-3 w-3 text-amber-400" />
              <span>Quebrar</span>
            </button>

            <div className="flex items-center gap-0.5 bg-neutral-900 border border-neutral-800 rounded px-1 py-0.5">
              <button
                type="button"
                title="Diminuir fonte da descrição"
                onClick={() => {
                  const cur = product.barFontSize ?? 13.5;
                  const next = Math.max(9.5, Number((cur - 0.5).toFixed(1)));
                  onSaveProduct({ ...product, pageSlotIndex: cellIndex, barFontSize: next });
                }}
                className="px-1 text-neutral-300 hover:text-white font-bold cursor-pointer"
              >
                A-
              </button>
              <button
                type="button"
                title="Restaurar tamanho automático da fonte"
                onClick={() =>
                  onSaveProduct({ ...product, pageSlotIndex: cellIndex, barFontSize: undefined })
                }
                className="px-1 font-mono text-amber-300 hover:underline cursor-pointer"
              >
                {product.barFontSize ?? 13.5}
              </button>
              <button
                type="button"
                title="Aumentar fonte da descrição"
                onClick={() => {
                  const cur = product.barFontSize ?? 13.5;
                  const next = Math.min(17, Number((cur + 0.5).toFixed(1)));
                  onSaveProduct({ ...product, pageSlotIndex: cellIndex, barFontSize: next });
                }}
                className="px-1 text-neutral-300 hover:text-white font-bold cursor-pointer"
              >
                A+
              </button>
            </div>
          </div>
        )}

        {showDescSuggestions && descSuggestions.length > 0 && (
          <div
            className="absolute left-0 right-0 top-full mt-1 bg-[#1a1a1a] border border-amber-500/40 rounded-lg shadow-2xl z-50 max-h-56 overflow-y-auto divide-y divide-neutral-800"
            data-testid="in-art-desc-suggestions-list"
          >
            <div className="px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-amber-400/70 bg-black/40 flex items-center justify-between">
              <span>Sugestões por Descrição ({descSuggestions.length})</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowDescSuggestions(false)}
                className="text-neutral-400 hover:text-white px-1 cursor-pointer"
                title="Fechar sugestões"
              >
                ×
              </button>
            </div>
            {descSuggestions.map((item, idx) => (
              <button
                key={`desc-${item.code}-${idx}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setIsDescFocused(false);
                  setShowDescSuggestions(false);
                  void handleSelectSuggestion(item);
                }}
                className="w-full flex items-center gap-2 p-2 hover:bg-amber-500/15 text-left transition-colors cursor-pointer group"
              >
                <div className="h-8 w-8 rounded bg-[#330409] border border-neutral-800 flex items-center justify-center shrink-0 overflow-hidden">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt=""
                      className="max-h-full max-w-full object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <ImageIcon className="h-4 w-4 text-neutral-600" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-black text-amber-300 text-xs">{item.code}</span>
                    <span className="text-[9px] font-semibold px-1 rounded bg-neutral-800 text-neutral-400 uppercase">
                      {item.source === "winthor" ? "Winthor" : "Cescom"}
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-200 truncate uppercase font-semibold group-hover:text-amber-200">
                    {item.description}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 3. CAMPO LIMITE (OPCIONAL) COM FONTE E BARRA AJUSTÁVEIS */}
      <div className="space-y-1.5">
        <Label htmlFor="inArtLimit" className="text-[11px] font-bold text-neutral-300 flex items-center justify-between">
          <span>Faixa de Limite (Opcional):</span>
          <span className="text-[10px] text-orange-400">Ex: 1000CX ou 10 UN</span>
        </Label>
        <Input
          id="inArtLimit"
          value={limit}
          onChange={(e) => {
            const val = e.target.value.toUpperCase();
            setLimit(val);
            if (product) {
              onSaveProduct({
                ...product,
                pageSlotIndex: cellIndex,
                limit: val.trim() ? val : undefined,
                limitFontSize,
                limitWidthPercent,
              });
            }
          }}
          placeholder="Ex: 1000CX"
          className="h-7 bg-neutral-900 border-neutral-700 text-orange-300 font-bold text-[11px] uppercase focus:border-orange-400"
          data-testid="in-art-input-limit"
        />

        {/* Ajustes Visuais de Tamanho da Fonte e Barra de Limite */}
        {limit.trim().length > 0 && (
          <div className="bg-black/50 border border-orange-500/30 p-2 rounded-md space-y-1.5 animate-in fade-in duration-100">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-bold text-neutral-300">Tamanho Fonte:</span>
              <div className="flex items-center gap-1">
                {[9, 11, 13, 15].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => {
                      setLimitFontSize(sz);
                      if (product) {
                        onSaveProduct({
                          ...product,
                          limitFontSize: sz,
                        });
                      }
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                      limitFontSize === sz
                        ? "bg-orange-500 text-white font-black"
                        : "bg-neutral-800 text-neutral-400 hover:text-white"
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px]">
              <span className="font-bold text-neutral-300">Largura Barra:</span>
              <div className="flex items-center gap-1">
                {[
                  { label: "75%", val: 75 },
                  { label: "90%", val: 90 },
                  { label: "100%", val: 100 },
                ].map((item) => (
                  <button
                    key={item.val}
                    type="button"
                    onClick={() => {
                      setLimitWidthPercent(item.val);
                      if (product) {
                        onSaveProduct({
                          ...product,
                          limitWidthPercent: item.val,
                        });
                      }
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                      limitWidthPercent === item.val
                        ? "bg-orange-500 text-white font-black"
                        : "bg-neutral-800 text-neutral-400 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. CONTROLES DE FOTOS E VARIAÇÕES (2 FOTOS NO BOX / FIGMA-CANVA) */}
      <div className="bg-neutral-900/80 border border-neutral-800 p-2.5 rounded-lg space-y-2">
        <div className="flex items-center justify-between text-[11px] text-neutral-400 font-semibold">
          <span>Fotos do Box (2 Unidades):</span>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-amber-300 text-[10px]">Zoom: {Math.round(scale * 100)}%</span>
          </div>
        </div>

        {copyToast && (
          <div
            role="status"
            data-testid="in-art-copy-toast"
            className="bg-emerald-950/90 border border-emerald-500/70 text-emerald-200 px-2.5 py-1.5 rounded text-[10px] font-semibold leading-snug"
          >
            {copyToast}
          </div>
        )}

        {/* Linha das Duas Fotos (Foto 1 + Foto 2/Variação com ajustes independentes) */}
        <div className="grid grid-cols-2 gap-2">
          {/* Card Foto 1 */}
          <div className="bg-black/40 border border-neutral-800 rounded-md p-1.5 flex flex-col items-center">
            <span className="text-[9px] font-bold uppercase text-neutral-400 mb-1">Foto 1 (Principal)</span>
            <div className="h-12 w-full bg-[#200408] rounded flex items-center justify-center overflow-hidden mb-1 relative border border-neutral-700">
              {image ? (
                <img src={image} alt="Foto 1" className="max-h-full max-w-full object-contain" />
              ) : (
                <ImageIcon className="h-4 w-4 text-neutral-500" />
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleImageUpload}
            />
            <div className="w-full flex gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="btn-trocar-foto-1"
                onClick={() => {
                  const primary = (codeQuery.split(/[/,]+/)[0] || product?.code || product?.originalCode || "").trim();
                  showCopyToastAndPickFile(primary, fileInputRef);
                }}
                disabled={isLoadingPhoto || isRemovingBgTarget === "photo1"}
                className="h-6 flex-1 px-1 bg-neutral-800 border-neutral-700 text-amber-300 hover:text-white text-[10px]"
                title="Trocar Foto 1 (PNG transparente)"
              >
                <Upload className="h-2.5 w-2.5 mr-1" />
                Trocar
              </Button>
              {image && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleRemoveBackground("photo1")}
                  disabled={isRemovingBgTarget !== null}
                  className="h-6 px-1.5 bg-purple-950/60 border-purple-500/40 text-purple-200 hover:bg-purple-900/70 text-[10px] cursor-pointer"
                  title="Remover fundo via remove.bg / PhotoRoom"
                  data-testid="btn-remove-bg-foto-1"
                >
                  {isRemovingBgTarget === "photo1" ? (
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  ) : (
                    "✂️"
                  )}
                </Button>
              )}
            </div>

            {/* Ajustes Rápidos Foto 1 */}
            <div className="w-full flex items-center justify-between mt-1 text-[9px] text-neutral-400 pt-1 border-t border-neutral-800/80">
              <span className="font-mono text-amber-300 font-bold">{Math.round(scale * 100)}%</span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => handleAdjustScale(-0.05)}
                  className="h-4.5 w-4.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded flex items-center justify-center font-bold text-[10px] cursor-pointer"
                  title="Diminuir tamanho Foto 1"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustScale(0.05)}
                  className="h-4.5 w-4.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded flex items-center justify-center font-bold text-[10px] cursor-pointer"
                  title="Aumentar tamanho Foto 1"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={handleResetPhoto1Pos}
                  className="h-4.5 px-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded text-[9px] cursor-pointer"
                  title="Centralizar posição da Foto 1"
                >
                  ↺
                </button>
                <button
                  type="button"
                  onClick={handleToggleFlip1}
                  className={`h-4.5 px-1 rounded text-[9px] cursor-pointer flex items-center justify-center ${
                    flipHorizontal
                      ? "bg-amber-400 text-neutral-950 font-bold"
                      : "bg-neutral-800 hover:bg-neutral-700 text-neutral-300"
                  }`}
                  title="Espelhar Foto 1 horizontalmente"
                >
                  <FlipHorizontal className="h-2.5 w-2.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Card Foto 2 (Variação / 2º Produto ajustável de forma independente) */}
          <div className="bg-black/40 border border-neutral-800 rounded-md p-1.5 flex flex-col items-center">
            <span className="text-[9px] font-bold uppercase text-neutral-400 mb-1">Foto 2 (Variação)</span>
            <div className="h-12 w-full bg-[#200408] rounded flex items-center justify-center overflow-hidden mb-1 relative border border-neutral-700">
              {secondaryImage ? (
                <img src={secondaryImage} alt="Foto 2" className="max-h-full max-w-full object-contain" />
              ) : duplicatePhoto && image ? (
                <div className="flex flex-col items-center justify-center opacity-60">
                  <img src={image} alt="Duplicata" className="max-h-8 max-w-full object-contain" />
                  <span className="text-[8px] text-amber-300 font-bold">Duplicata</span>
                </div>
              ) : (
                <span className="text-[8px] text-neutral-500 text-center px-1">Sem 2ª foto</span>
              )}
            </div>
            <input
              ref={secFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleSecondaryImageUpload}
            />
            <div className="w-full flex gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="btn-subir-foto-2"
                onClick={() => {
                  const parts = codeQuery.split(/[/,]+/).map((s) => s.trim()).filter(Boolean);
                  const secCode = (product?.secondaryCode || parts[1] || parts[0] || product?.code || product?.originalCode || "").trim();
                  showCopyToastAndPickFile(secCode, secFileInputRef);
                }}
                disabled={isLoadingPhoto}
                className="h-6 flex-1 px-1 bg-neutral-800 border-neutral-700 text-amber-300 hover:text-white text-[10px]"
                title="Subir Foto 2 de Variação ou Sabor diferente"
              >
                <Upload className="h-2.5 w-2.5 mr-0.5" />
                Subir
              </Button>
              {secondaryImage && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleRemoveBackground("photo2")}
                    disabled={isRemovingBgTarget !== null}
                    className="h-6 px-1.5 bg-purple-950/60 border-purple-500/40 text-purple-200 hover:bg-purple-900/70 text-[10px] cursor-pointer"
                    title="Remover fundo da Foto 2 via remove.bg / PhotoRoom"
                    data-testid="btn-remove-bg-foto-2"
                  >
                    {isRemovingBgTarget === "photo2" ? (
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    ) : (
                      "✂️"
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSecondaryImage("");
                      if (product) {
                        onSaveProduct({
                          ...product,
                          secondaryImage: undefined,
                        });
                      }
                    }}
                    className="h-6 w-6 p-0 text-red-400 hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
                    title="Remover Foto 2"
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </>
              )}
            </div>

            {/* Ajustes Rápidos Foto 2 (se houver 2ª foto ou duplicata) */}
            {(secondaryImage || duplicatePhoto) && (
              <div className="w-full flex items-center justify-between mt-1 text-[9px] text-neutral-400 pt-1 border-t border-neutral-800/80">
                <span className="font-mono text-amber-300 font-bold">{Math.round(scale2 * 100)}%</span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleAdjustScale2(-0.05)}
                    className="h-4.5 w-4.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded flex items-center justify-center font-bold text-[10px] cursor-pointer"
                    title="Diminuir tamanho Foto 2"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustScale2(0.05)}
                    className="h-4.5 w-4.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded flex items-center justify-center font-bold text-[10px] cursor-pointer"
                    title="Aumentar tamanho Foto 2"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={handleResetPhoto2Pos}
                    className="h-4.5 px-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded text-[9px] cursor-pointer"
                    title="Centralizar posição da Foto 2"
                  >
                    ↺
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleFlip2}
                    className={`h-4.5 px-1 rounded text-[9px] cursor-pointer flex items-center justify-center ${
                      flipHorizontal2
                        ? "bg-amber-400 text-neutral-950 font-bold"
                        : "bg-neutral-800 hover:bg-neutral-700 text-neutral-300"
                    }`}
                    title="Espelhar Foto 2 horizontalmente"
                  >
                    <FlipHorizontal className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleMatchScale2With1}
                    className="h-4.5 px-1 bg-neutral-800 hover:bg-neutral-700 text-amber-300 rounded text-[9px] font-bold cursor-pointer"
                    title="Igualar zoom com Foto 1"
                  >
                    =
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Estilos & Ajustes Rápidos PhotoCraft na Foto (recolhido por padrão para manter Propriedades limpo — Lei de Hick) */}
        {product && (
          <details className="bg-black/40 border border-neutral-800 rounded-md px-2 py-1.5">
            <summary className="text-[10px] font-bold text-neutral-300 flex items-center justify-between cursor-pointer select-none">
              <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-amber-400" />
                Estilos & Ajustes Avançados (Sombra, Cor, Brilho)
              </span>
              <span className="text-[9px] text-neutral-500">Expandir</span>
            </summary>
            <div className="space-y-1.5 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-neutral-300">
                Camada & Presets PhotoCraft
              </span>
              <div className="flex items-center gap-1">
                {onArrangeLayer && (
                  <div className="flex items-center gap-0.5 mr-1 border-r border-neutral-800 pr-1">
                    <button
                      type="button"
                      onClick={() => onArrangeLayer("bringToFront")}
                      title="Trazer para a frente"
                      className="p-0.5 rounded hover:bg-neutral-800 text-neutral-300 cursor-pointer"
                    >
                      <ArrowUpToLine className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onArrangeLayer("bringForward")}
                      title="Avançar uma camada"
                      className="p-0.5 rounded hover:bg-neutral-800 text-neutral-300 cursor-pointer"
                    >
                      <ChevronUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onArrangeLayer("sendBackward")}
                      title="Recuar uma camada"
                      className="p-0.5 rounded hover:bg-neutral-800 text-neutral-300 cursor-pointer"
                    >
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onArrangeLayer("sendToBack")}
                      title="Enviar para trás"
                      className="p-0.5 rounded hover:bg-neutral-800 text-neutral-300 cursor-pointer"
                    >
                      <ArrowDownToLine className="h-3 w-3" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onSaveProduct({
                      ...product,
                      photoDropShadow: false,
                      photoOuterGlow: false,
                      photoStrokeWidth: 0,
                      photoBrightness: 100,
                      photoContrast: 100,
                      photoSaturate: 100,
                    })
                  }
                  className="text-[9px] text-neutral-400 hover:text-white underline cursor-pointer"
                >
                  Resetar
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onSaveProduct({
                  ...product,
                  ...PHOTOCRAFT_AUTO_HIGHLIGHT,
                })
              }
              className="w-full py-1 px-2 rounded text-[10px] font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Sparkles className="h-3 w-3" />
              Auto-Destaque PhotoCraft (Sombra + Realce)
            </button>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onSaveProduct({
                    ...product,
                    photoDropShadow: !(product.photoDropShadow !== false),
                  })
                }
                className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer truncate ${
                  product.photoDropShadow !== false
                    ? "bg-blue-600/30 border-blue-400 text-blue-200"
                    : "bg-neutral-900 border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                }`}
              >
                {product.photoDropShadow !== false ? "Sombra: On" : "Sombra: Off"}
              </button>
              <button
                type="button"
                onClick={() =>
                  onSaveProduct({
                    ...product,
                    fanEffect: !product.fanEffect,
                  })
                }
                title="Inclinar e escalonar fotos duplas/grupos em Efeito Leque 3D"
                className={`py-1 px-1.5 rounded text-[10px] font-bold border cursor-pointer truncate ${
                  product.fanEffect
                    ? "bg-purple-600/30 border-purple-400 text-purple-200"
                    : "bg-neutral-900 border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                }`}
              >
                {product.fanEffect ? "✓ Leque 3D" : "Leque 3D"}
              </button>
              {onApplyShadowToAll && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyShadowToAll(
                      product.photoDropShadow !== false,
                      product.photoShadowOpacity ?? defaultShadowOpacity
                    )
                  }
                  className="py-1 px-1.5 rounded text-[10px] font-bold bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-neutral-600 cursor-pointer truncate"
                  title="Aplicar esta mesma configuração de sombra em todos os produtos"
                >
                  Em Todos
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1 pt-0.5">
              {(
                [
                  { id: undefined, label: "Padrão" },
                  { id: "classic", label: "Clássica" },
                  { id: "double_pill", label: "Pílula 2x" },
                  { id: "floating_tag", label: "Flutuante" },
                ] as const
              ).map((st) => {
                const active = product.barStyle === st.id;
                return (
                  <button
                    key={st.label}
                    type="button"
                    onClick={() => onSaveProduct({ ...product, barStyle: st.id })}
                    className={`py-0.5 px-1 rounded border text-[9px] font-bold cursor-pointer truncate ${
                      active
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-white"
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
            {product.photoDropShadow !== false && (
              <label className="flex flex-col gap-0.5 text-[9.5px] text-neutral-300 pt-0.5">
                <div className="flex justify-between">
                  <span>
                    Opacidade da Sombra
                    {product.photoShadowOpacity === undefined ? " (Auto)" : ""}
                  </span>
                  <span className="font-mono text-amber-300">
                    {product.photoShadowOpacity ?? defaultShadowOpacity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={product.photoShadowOpacity ?? defaultShadowOpacity}
                  onChange={(e) =>
                    onSaveProduct({
                      ...product,
                      photoShadowOpacity: Number(e.target.value),
                    })
                  }
                  className="w-full accent-amber-400 cursor-pointer h-1.5"
                />
              </label>
            )}
            <div className="grid grid-cols-3 gap-1.5 pt-0.5 text-[9px] text-neutral-400">
              <label className="flex flex-col gap-0.5">
                <span>Brilho ({product.photoBrightness ?? 100}%)</span>
                <input
                  type="range"
                  min={50}
                  max={150}
                  step={5}
                  value={product.photoBrightness ?? 100}
                  onChange={(e) =>
                    onSaveProduct({ ...product, photoBrightness: Number(e.target.value) })
                  }
                  className="accent-blue-500 h-1.5"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span>Contraste ({product.photoContrast ?? 100}%)</span>
                <input
                  type="range"
                  min={50}
                  max={150}
                  step={5}
                  value={product.photoContrast ?? 100}
                  onChange={(e) =>
                    onSaveProduct({ ...product, photoContrast: Number(e.target.value) })
                  }
                  className="accent-blue-500 h-1.5"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span>Saturação ({product.photoSaturate ?? 100}%)</span>
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={product.photoSaturate ?? 100}
                  onChange={(e) =>
                    onSaveProduct({ ...product, photoSaturate: Number(e.target.value) })
                  }
                  className="accent-blue-500 h-1.5"
                />
              </label>
            </div>

            {/* Cor da Barra de Descrição deste Box (padrão #F6E0A6 / #7A0D12) */}
            <div className="pt-1.5 mt-1 border-t border-neutral-800 space-y-1">
              <div className="flex items-center justify-between text-[9.5px]">
                <span className="font-semibold text-neutral-300">Barra de Descrição (Box)</span>
                {(product.barColor || product.barTextColor) && (
                  <button
                    type="button"
                    onClick={() =>
                      onSaveProduct({
                        ...product,
                        barColor: undefined,
                        barTextColor: undefined,
                      })
                    }
                    className="text-[9px] text-neutral-400 hover:text-white underline cursor-pointer"
                  >
                    Padrão
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    title="Barra Transparente"
                    onClick={() =>
                      onSaveProduct({
                        ...product,
                        barColor: "transparent",
                        barTextColor: product.barTextColor || "#FFFFFF",
                      })
                    }
                    className={`w-4 h-4 rounded-xs border cursor-pointer ${
                      product.barColor === "transparent"
                        ? "ring-1 ring-white border-white"
                        : "border-neutral-600"
                    }`}
                    style={{
                      backgroundImage:
                        "linear-gradient(45deg, #52525b 25%, transparent 25%), linear-gradient(-45deg, #52525b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #52525b 75%), linear-gradient(-45deg, transparent 75%, #52525b 75%)",
                      backgroundSize: "6px 6px",
                      backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0px",
                      backgroundColor: "#27272a",
                    }}
                  />
                  <button
                    type="button"
                    title="Padrão Atual (#F6E0A6)"
                    onClick={() =>
                      onSaveProduct({
                        ...product,
                        barColor: undefined,
                        barTextColor: undefined,
                      })
                    }
                    className={`w-4 h-4 rounded-xs border cursor-pointer ${
                      !product.barColor || product.barColor.toUpperCase() === "#F6E0A6"
                        ? "ring-1 ring-white border-white"
                        : "border-neutral-600"
                    }`}
                    style={{ backgroundColor: "#F6E0A6" }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void pickColorWithEyeDropper((hex) =>
                        onSaveProduct({ ...product, barColor: hex })
                      )
                    }
                    title="Conta-Gotas (puxar cor de qualquer lugar)"
                    className="h-4 px-1 rounded border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 flex items-center justify-center cursor-pointer"
                  >
                    <Pipette className="h-2.5 w-2.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1 text-[9px] text-neutral-400">
                  <span>Fundo</span>
                  <input
                    type="color"
                    value={product.barColor && product.barColor !== "transparent" ? product.barColor : "#F6E0A6"}
                    onChange={(e) => onSaveProduct({ ...product, barColor: e.target.value })}
                    title="Cor de fundo da barra"
                    className="h-4 w-5 rounded border border-neutral-700 bg-transparent cursor-pointer p-0"
                  />
                  <span>Texto</span>
                  <input
                    type="color"
                    value={product.barTextColor || "#7A0D12"}
                    onChange={(e) => onSaveProduct({ ...product, barTextColor: e.target.value })}
                    title="Cor do texto da barra"
                    className="h-4 w-5 rounded border border-neutral-700 bg-transparent cursor-pointer p-0"
                  />
                </div>
              </div>
            </div>
            </div>
          </details>
        )}

        {/* Sugestões de Variações Inteligentes para Foto 2 */}
        {variations.length > 0 && (
          <div className="bg-black/50 border border-amber-500/30 rounded-md p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-amber-400" />
                Variações da mesma linha para Foto 2:
              </span>
              <span className="text-[9px] text-neutral-400">{variations.length} encontrada(s)</span>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
              {variations.map((v) => (
                <button
                  key={v.code}
                  type="button"
                  onClick={() => handleSelectVariation(v)}
                  className="flex flex-col items-center p-1 bg-neutral-800/90 hover:bg-neutral-700 border border-neutral-700 hover:border-amber-400/80 rounded transition-all shrink-0 w-16 group cursor-pointer"
                  title={`Adicionar ${v.description} como Foto 2`}
                >
                  <div className="h-9 w-9 bg-neutral-900 rounded flex items-center justify-center overflow-hidden mb-0.5">
                    <img src={v.image} alt={v.description} className="max-h-full max-w-full object-contain" />
                  </div>
                  <span className="text-[7.5px] font-bold text-neutral-300 group-hover:text-amber-300 line-clamp-1 truncate w-full text-center">
                    {v.description}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Selo Promocional e Troca de Posição (colapsável para manter painel limpo) */}
        <details open={Boolean(badge)} className="bg-black/40 border border-neutral-800 rounded-lg px-2 py-1.5">
          <summary className="text-[10px] font-bold text-neutral-300 flex items-center justify-between cursor-pointer select-none">
            <span className="flex items-center gap-1">
              <Tag className="h-3 w-3 text-amber-400" />
              {badge ? `Selo: ${badge}` : "Selo Promocional e Trocar Box"}
            </span>
          </summary>
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-neutral-400">Selo no Box:</span>
              {badge && (
                <button
                  type="button"
                  onClick={() => {
                    setBadge("");
                    if (product) onSaveProduct({ ...product, badge: undefined });
                  }}
                  className="text-[9px] text-red-400 hover:underline cursor-pointer"
                >
                  Remover Selo
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {["LANÇAMENTO", "OFERTA", "DESTAQUE", "LEVE +", "NOVO"].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => {
                    const next = badge === b ? "" : b;
                    setBadge(next);
                    if (product) onSaveProduct({ ...product, badge: next || undefined, badgeColor });
                  }}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition-all cursor-pointer ${
                    badge === b
                      ? "bg-amber-400 text-neutral-950 border border-amber-300 shadow"
                      : "bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-700"
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
            {badge && (
              <div className="flex items-center gap-1.5 pt-1 border-t border-neutral-800">
                <span className="text-[9px] text-neutral-400">Cor do Selo:</span>
                {(["red", "amber", "green", "purple", "blue"] as const).map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => {
                      setBadgeColor(color);
                      if (product) onSaveProduct({ ...product, badgeColor: color });
                    }}
                    className={`h-4.5 w-4.5 rounded-full border transition-all cursor-pointer ${
                      color === "red"
                        ? "bg-red-600"
                        : color === "amber"
                        ? "bg-amber-500"
                        : color === "green"
                        ? "bg-emerald-600"
                        : color === "purple"
                        ? "bg-purple-600"
                        : "bg-blue-600"
                    } ${badgeColor === color ? "ring-2 ring-white scale-110" : "border-neutral-600 opacity-60"}`}
                  />
                ))}
              </div>
            )}

            {onSwapSlots && (
              <div className="bg-black/30 border border-neutral-800 px-2 py-1.5 rounded-lg flex items-center justify-between text-[10px]">
                <div className="flex items-center gap-1 text-neutral-400">
                  <ArrowLeftRight className="h-3 w-3 text-amber-400" />
                  <span>Trocar com:</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={swapTargetBox}
                    onChange={(e) => setSwapTargetBox(Number(e.target.value))}
                    className="bg-neutral-800 border border-neutral-700 text-amber-300 font-bold rounded px-1.5 py-0.5 text-[10px] cursor-pointer"
                  >
                    {Array.from({ length: totalSlots }, (_, i) => (
                      <option key={i} value={i} disabled={i === cellIndex}>
                        Box {i + 1}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onSwapSlots(swapTargetBox);
                      onClose();
                    }}
                    className="h-5 px-2 bg-neutral-800 border-neutral-700 text-amber-300 hover:text-white text-[9px] font-bold cursor-pointer"
                    title={`Trocar conteúdo do Box ${cellIndex + 1} com o Box ${swapTargetBox + 1}`}
                  >
                    Trocar
                  </Button>
                </div>
              </div>
            )}
          </div>
        </details>

        {/* Alternador de Duplicação */}
        <div className="flex items-center justify-between pt-1 border-t border-neutral-800 gap-1.5">
          {/* Toggle Duplicar Foto quando só tem 1 */}
          <button
            type="button"
            onClick={() => {
              const nextVal = !duplicatePhoto;
              setDuplicatePhoto(nextVal);
              if (nextVal) {
                setScale2(scale);
              }
              if (product) {
                onSaveProduct({
                  ...product,
                  duplicatePhoto: nextVal,
                  ...(nextVal
                    ? {
                        scale2: scale,
                        offsetX: 0,
                        offsetY: 0,
                        offsetX2: 0,
                        offsetY2: 0,
                      }
                    : {}),
                });
              }
            }}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold transition-all cursor-pointer ${
              duplicatePhoto
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "bg-neutral-800 text-neutral-400 border border-neutral-700"
            }`}
            title="Quando ativo, repete a mesma foto lado a lado se não houver 2ª foto cadastrada"
          >
            <Copy className="h-3 w-3" />
            <span>{duplicatePhoto ? "2 Unidades (Ativo)" : "1 Foto Única"}</span>
          </button>
        </div>
      </div>

      {/* 5. BARRA DE AÇÕES (CONCLUIR, MODAL AVANÇADO, LIMPAR) */}
      <div className="flex items-center justify-between pt-1 gap-2 border-t border-neutral-800">
        {product ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              onClearProduct();
              onClose();
            }}
            className="h-8 px-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs cursor-pointer"
            title="Limpar este box (remove produto)"
            data-testid="in-art-btn-clear"
          >
            <Trash2 className="h-3.5 w-3.5 mr-1" />
            Limpar
          </Button>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-1.5">
          {product && onOpenAdvancedModal && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onClose();
                onOpenAdvancedModal(product);
              }}
              className="h-8 px-2.5 bg-neutral-800 border-neutral-700 text-neutral-300 hover:text-white text-xs cursor-pointer"
              title="Ajustes avançados (recortar fundo, sobreposição)"
            >
              <Sliders className="h-3.5 w-3.5 mr-1 text-purple-400" />
              Avançado
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            onClick={() => {
              handleApplyManualCode();
              onClose();
            }}
            className="h-8 px-3 bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs cursor-pointer"
            data-testid="in-art-btn-done"
          >
            <Check className="h-3.5 w-3.5 mr-1" />
            Concluir
          </Button>
        </div>
      </div>
    </div>
  );
};
