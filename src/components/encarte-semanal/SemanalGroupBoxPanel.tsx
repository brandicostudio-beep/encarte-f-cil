import React, { useEffect, useMemo, useState } from "react";
import type { EncarteSemanalProduct, SemanalGroupItem } from "@/types/encarte-semanal";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { ArrowRightLeft, Layers, Loader2, Plus, Sparkles, Tag, X } from "lucide-react";
import {
  fetchCescomProductOnline,
  getAllKnownProducts,
  lookupProductByCode,
  searchCescomProductsOnline,
  searchProductSuggestions,
  type ProductSuggestion,
} from "@/lib/encarte-semanal-catalog";
import {
  fetchLocalFolderHandlePhotoForCode,
  fetchSingleDrivePhotoForCode,
  findLocalOrCachedPhotoForCode,
  removePhotoBackgroundWithRembg,
  resolveBestPhotoForCode,
  syncSemanalPhotosFromLocalPalmEndpoint,
  trimEmptyMarginsSafe,
} from "@/lib/encarte-semanal-photos";
import { removeWhiteBackground } from "@/lib/colecoes-image-processor";
import {
  SEMANAL_BRAND_MAX_ITEMS,
  SEMANAL_FAMILY_MAX_ITEMS,
  buildSemanalBrandFields,
  buildSemanalFamilyFields,
  canAddToSemanalFamily,
  extractSemanalBrand,
  findMatchingBrandProducts,
  findSemanalFamilySizes,
  formatSemanalBrandDescription,
  formatSemanalSizeLabel,
} from "@/lib/encarte-semanal-groups";

interface Props {
  product: EncarteSemanalProduct;
  allProducts?: EncarteSemanalProduct[];
  onSave: (updated: EncarteSemanalProduct, absorbProductIds?: string[]) => void;
}

const NORMAL_RESET: Partial<EncarteSemanalProduct> = {
  boxKind: undefined,
  groupItems: undefined,
  sizesLabel: undefined,
  brandName: undefined,
  photoTransforms: undefined,
};

/** Painel do Box Família / Box da Marca no editor do Encarte Semanal. */
export const SemanalGroupBoxPanel: React.FC<Props> = ({ product, allProducts, onSave }) => {
  const [codeInput, setCodeInput] = useState("");
  const [searchSuggestions, setSearchSuggestions] = useState<ProductSuggestion[]>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [moveTargetId, setMoveTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const kind = product.boxKind;
  const items = product.groupItems || [];
  const maxItems = kind === "familia" ? SEMANAL_FAMILY_MAX_ITEMS : SEMANAL_BRAND_MAX_ITEMS;

  const catalog = useMemo(() => {
    const fromFlyer = (allProducts || []).flatMap((p) =>
      p.groupItems?.length ? p.groupItems : [{ code: p.code, description: p.description, image: p.image }]
    );
    return [...fromFlyer, ...getAllKnownProducts()].filter((p) => p.code);
  }, [allProducts]);

  const suggestions = useMemo(() => {
    if (kind !== "familia" || !items[0] || items.length >= SEMANAL_FAMILY_MAX_ITEMS) return [];
    const used = new Set(items.map((i) => i.code));
    return findSemanalFamilySizes(items[0], catalog).filter((s) => !used.has(s.code));
  }, [kind, items, catalog]);

  const existingCodes = useMemo(() => new Set(items.map((i) => i.code.trim())), [items]);

  const movableFlyerProducts = useMemo(() => {
    if (kind !== "marca" || !allProducts?.length) return [];
    return allProducts.filter(
      (p) =>
        p.id !== product.id &&
        !p.boxKind &&
        p.included !== false &&
        !existingCodes.has((p.code || "").trim())
    );
  }, [kind, allProducts, product.id, existingCodes]);

  const matchingBrandProducts = useMemo(() => {
    if (kind !== "marca" || !allProducts?.length) return [];
    const brand = product.brandName || extractSemanalBrand(items[0]?.description || product.description || "");
    if (!brand) return [];
    return findMatchingBrandProducts(brand, allProducts, product.id).filter(
      (p) => !existingCodes.has((p.code || "").trim())
    );
  }, [kind, allProducts, product.brandName, product.description, product.id, items, existingCodes]);

  useEffect(() => {
    let active = true;
    const term = codeInput.trim();
    if (term.length < 2) {
      setSearchSuggestions([]);
      setShowSearchDropdown(false);
      return;
    }
    const local = searchProductSuggestions(term, 8).filter((s) => !existingCodes.has(s.code.trim()));
    setSearchSuggestions(local);
    setShowSearchDropdown(local.length > 0);

    if (term.length >= 3 && !/^\d+$/.test(term)) {
      const timer = setTimeout(async () => {
        const online = await searchCescomProductsOnline(term, 8);
        if (!active) return;
        const seen = new Set(local.map((l) => l.code.trim()));
        const merged = [
          ...local,
          ...online.filter((o) => !seen.has(o.code.trim()) && !existingCodes.has(o.code.trim())),
        ].slice(0, 10);
        setSearchSuggestions(merged);
        setShowSearchDropdown(merged.length > 0);
      }, 220);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
    return () => {
      active = false;
    };
  }, [codeInput, existingCodes]);

  const resolveTransparentGroupPhoto = async (code: string, fallbackImage?: string): Promise<string | undefined> => {
    const clean = code.trim();
    let photo =
      findLocalOrCachedPhotoForCode(clean) ||
      (await fetchLocalFolderHandlePhotoForCode(clean)) ||
      (await syncSemanalPhotosFromLocalPalmEndpoint([clean])).get(clean.toLowerCase()) ||
      (await fetchSingleDrivePhotoForCode(clean));

    if (!photo) {
      photo = resolveBestPhotoForCode(clean, fallbackImage) || fallbackImage;
    }
    if (!photo) return undefined;

    const mayHaveWhiteBg =
      photo.includes("agilecdn.com.br") ||
      photo.includes("cescom.com.br") ||
      photo.startsWith("data:image/jpeg") ||
      photo.startsWith("data:image/jpg");

    if (mayHaveWhiteBg) {
      try {
        const rembgRes = await removePhotoBackgroundWithRembg(photo, "isnet-general-use");
        if (rembgRes?.dataUrl) return rembgRes.dataUrl;
      } catch {
        /* fallback */
      }
      try {
        const localRes = await removeWhiteBackground(photo);
        if (localRes && localRes.startsWith("data:image/png")) {
          return await trimEmptyMarginsSafe(localRes);
        }
      } catch {
        /* fallback */
      }
    }
    return photo;
  };

  const resolveAndAddItem = async (
    rawCodeOrName: string,
    knownDesc?: string,
    knownImg?: string,
    absorbId?: string
  ) => {
    if (!kind) return;
    const trimmed = rawCodeOrName.trim();
    if (!trimmed) return;

    setIsAddingItem(true);
    try {
      let targetCode = trimmed;
      let targetDesc = knownDesc;
      let targetImg = knownImg;

      if (!/^\d+$/.test(trimmed) && !knownDesc) {
        const match = searchSuggestions[0] || searchProductSuggestions(trimmed, 1)[0];
        if (match) {
          targetCode = match.code;
          targetDesc = match.description;
          targetImg = match.image;
        }
      }

      const found = lookupProductByCode(targetCode);
      if (!targetDesc || targetDesc.startsWith("PRODUTO ")) {
        if (found.description && !found.description.startsWith("PRODUTO ")) {
          targetDesc = found.description;
        } else {
          const online = await fetchCescomProductOnline(targetCode);
          targetDesc = online?.description || found.description;
          if (!targetImg && online?.image) targetImg = online.image;
        }
      }

      const photo = await resolveTransparentGroupPhoto(targetCode, targetImg || found.image);
      addItem({ code: targetCode.trim(), description: targetDesc || targetCode, image: photo }, absorbId);
      setCodeInput("");
      setShowSearchDropdown(false);
    } finally {
      setIsAddingItem(false);
    }
  };

  const selfItem = (): SemanalGroupItem => ({ code: product.code, description: product.originalDescription || product.description, image: product.image });

  const applyItems = (nextKind: "familia" | "marca", next: SemanalGroupItem[], absorbIds?: string[]) => {
    const fields =
      nextKind === "familia"
        ? buildSemanalFamilyFields(next)
        : buildSemanalBrandFields(product.brandName || extractSemanalBrand(next[0]?.description || "") || "MARCA", next);
    const transforms = fields.groupItems!.map((it) => {
      const prevIdx = items.findIndex((p) => p.code === it.code);
      return product.photoTransforms?.[prevIdx] ?? { x: 0, y: 0, scale: 1 };
    });
    onSave(
      { ...product, ...fields, photoTransforms: transforms, secondaryCode: undefined, additionalProducts: undefined },
      absorbIds
    );
  };

  const setKind = (next: "normal" | "familia" | "marca") => {
    setError(null);
    if (next === "normal") {
      const first = items[0];
      onSave({ ...product, ...NORMAL_RESET, code: first?.code || product.code, description: first?.description || product.description, image: first?.image || product.image });
      return;
    }
    const base = items.length ? items : product.code ? [selfItem()] : [];
    const maxForNext = next === "familia" ? SEMANAL_FAMILY_MAX_ITEMS : SEMANAL_BRAND_MAX_ITEMS;
    applyItems(next, base.slice(0, maxForNext));
  };

  const addItem = (item: SemanalGroupItem, absorbId?: string) => {
    if (!kind) return;
    if (kind === "familia") {
      const check = canAddToSemanalFamily(items, item);
      if (!check.ok) return setError(check.reason);
    } else {
      if (items.length >= SEMANAL_BRAND_MAX_ITEMS) {
        return setError(`O Box da Marca aceita no máximo ${SEMANAL_BRAND_MAX_ITEMS} produtos.`);
      }
      if (items.some((i) => i.code === item.code)) {
        return setError("Esse código já está no box.");
      }
    }
    setError(null);
    applyItems(kind, [...items, item], absorbId ? [absorbId] : undefined);
  };

  const handleMoveFlyerProduct = () => {
    if (kind !== "marca" || !moveTargetId) return;
    const target = movableFlyerProducts.find((p) => p.id === moveTargetId);
    if (!target) return;
    addItem(
      {
        code: target.code,
        description: target.originalDescription || target.description,
        image: resolveBestPhotoForCode(target.code, target.image) || target.image,
      },
      target.id
    );
    setMoveTargetId("");
  };

  const handleAutoGroupBrand = () => {
    if (kind !== "marca") return;
    const remainingSlots = SEMANAL_BRAND_MAX_ITEMS - items.length;
    if (remainingSlots <= 0) {
      return setError(`O Box da Marca já atingiu o limite de ${SEMANAL_BRAND_MAX_ITEMS} produtos.`);
    }
    const toAbsorb = matchingBrandProducts.slice(0, remainingSlots);
    if (!toAbsorb.length) {
      return setError("Nenhum outro item dessa marca encontrado no encarte.");
    }
    setError(null);
    const nextItems: SemanalGroupItem[] = [
      ...items,
      ...toAbsorb.map((p) => ({
        code: p.code,
        description: p.originalDescription || p.description,
        image: resolveBestPhotoForCode(p.code, p.image) || p.image,
      })),
    ];
    applyItems("marca", nextItems, matchingBrandProducts.map((p) => p.id));
  };

  const removeItem = (code: string) => {
    if (!kind) return;
    const next = items.filter((i) => i.code !== code);
    if (!next.length) return setKind("normal");
    applyItems(kind, next);
  };

  const setItemScale = (index: number, scale: number) => {
    const next = items.map((_, i) => product.photoTransforms?.[i] ?? { x: 0, y: 0, scale: 1 });
    next[index] = { ...next[index], scale };
    onSave({ ...product, photoTransforms: next });
  };

  const btn = (active: boolean) =>
    `flex-1 px-2 py-1.5 rounded-md text-[10.5px] font-black border transition-colors ${
      active ? "bg-amber-400 text-neutral-950 border-amber-300" : "bg-neutral-900 text-neutral-300 border-neutral-700 hover:border-amber-400/60"
    }`;

  return (
    <div className="p-2 rounded-lg border border-neutral-800 bg-neutral-950/60 space-y-2" data-testid="semanal-group-panel">
      <div className="flex items-center gap-1.5 text-[11px] font-bold text-neutral-300">
        <Layers className="h-3.5 w-3.5 text-amber-400" /> Tipo de box
      </div>
      <div className="flex gap-1">
        <button type="button" className={btn(!kind)} onClick={() => setKind("normal")}>Normal</button>
        <button type="button" className={btn(kind === "familia")} onClick={() => setKind("familia")} title="Mesma marca e mesmo produto em tamanhos diferentes (até 3)">Família</button>
        <button type="button" className={btn(kind === "marca")} onClick={() => setKind("marca")} title="Vários produtos da mesma marca em um box">Marca</button>
      </div>

      {kind && (
        <>
          {kind === "marca" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block flex-1 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 flex items-center gap-1"><Tag className="h-3 w-3" /> Nome da marca no box</span>
                  <Input
                    value={product.brandName || ""}
                    onChange={(e) => {
                      const nextBrand = e.target.value.toUpperCase();
                      onSave({
                        ...product,
                        brandName: nextBrand,
                        description: formatSemanalBrandDescription(nextBrand),
                      });
                    }}
                    className="h-8 text-xs"
                  />
                </label>
                <span className="text-[10px] font-bold text-amber-300 pt-4 shrink-0">
                  {items.length}/{SEMANAL_BRAND_MAX_ITEMS} itens
                </span>
              </div>

              {items.length < SEMANAL_BRAND_MAX_ITEMS && (
                <button
                  type="button"
                  onClick={handleAutoGroupBrand}
                  disabled={!matchingBrandProducts.length}
                  data-testid="btn-auto-group-brand"
                  className="w-full px-2.5 py-1.5 rounded-md bg-amber-400/15 border border-amber-400/50 text-amber-300 text-[11px] font-black flex items-center justify-center gap-1.5 hover:bg-amber-400/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Agrupar itens da marca ({matchingBrandProducts.length})
                </button>
              )}
            </div>
          )}
          {kind === "familia" && product.sizesLabel && (
            <p className="text-[10px] text-neutral-400">Tamanhos: <span className="text-amber-300 font-bold">{product.sizesLabel}</span></p>
          )}

          <ul className="space-y-1.5">
            {items.map((it, i) => (
              <li key={it.code} className="flex items-center gap-2 bg-neutral-900 rounded-md p-1.5">
                {it.image ? (
                  <img src={it.image} alt="" className="h-9 w-9 object-contain shrink-0 bg-neutral-800 rounded" />
                ) : (
                  <div className="h-9 w-9 shrink-0 bg-neutral-800 rounded" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[10px] font-bold text-neutral-200 truncate">{it.code} · {formatSemanalSizeLabel(it.description) || it.description}</p>
                  <Slider
                    value={[Math.round((product.photoTransforms?.[i]?.scale ?? 1) * 100)]}
                    min={40}
                    max={180}
                    step={1}
                    onValueChange={([v]) => setItemScale(i, v / 100)}
                    aria-label={`Tamanho da foto ${it.code}`}
                  />
                </div>
                <button type="button" onClick={() => removeItem(it.code)} className="shrink-0 p-1 text-neutral-400 hover:text-red-400" aria-label={`Remover ${it.code}`}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>

          {items.length < maxItems && (
            <div className="relative">
              <form
                className="flex gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!codeInput.trim() || isAddingItem) return;
                  void resolveAndAddItem(codeInput);
                }}
              >
                <Input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  onFocus={() => searchSuggestions.length > 0 && setShowSearchDropdown(true)}
                  onBlur={() => setTimeout(() => setShowSearchDropdown(false), 150)}
                  placeholder="Código ou nome do produto..."
                  className="h-8 text-xs"
                  data-testid="input-group-add-search"
                />
                <button
                  type="submit"
                  disabled={isAddingItem}
                  className="px-2 rounded-md bg-amber-400 text-neutral-950 text-[11px] font-black flex items-center gap-1 shrink-0 disabled:opacity-60"
                >
                  {isAddingItem ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Adicionar
                </button>
              </form>

              {showSearchDropdown && searchSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-[#181818] border border-amber-500/40 rounded-md shadow-2xl z-50 max-h-44 overflow-y-auto divide-y divide-neutral-800">
                  {searchSuggestions.map((s) => (
                    <button
                      key={`${s.code}-${s.description}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void resolveAndAddItem(s.code, s.description, s.image)}
                      className="w-full flex items-center gap-2 p-1.5 text-left hover:bg-amber-400/15 transition-colors"
                    >
                      {s.image ? (
                        <img src={s.image} alt="" className="h-7 w-7 object-contain rounded bg-neutral-900 shrink-0" />
                      ) : (
                        <div className="h-7 w-7 rounded bg-neutral-900 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-mono font-bold text-amber-300">{s.code}</div>
                        <div className="text-[10.5px] text-neutral-200 truncate">{s.description}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {kind === "marca" && items.length < SEMANAL_BRAND_MAX_ITEMS && movableFlyerProducts.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-neutral-800/80">
              <span className="text-[10px] font-bold text-neutral-400 flex items-center gap-1">
                <ArrowRightLeft className="h-3 w-3" /> Mover item do encarte para este box
              </span>
              <div className="flex gap-1">
                <select
                  value={moveTargetId}
                  onChange={(e) => setMoveTargetId(e.target.value)}
                  data-testid="select-move-to-brand"
                  className="h-8 flex-1 min-w-0 rounded-md border border-neutral-700 bg-neutral-900 px-2 text-[11px] text-neutral-200"
                >
                  <option value="">Selecione um item...</option>
                  {movableFlyerProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code ? `${p.code} · ` : ""}{p.description}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleMoveFlyerProduct}
                  disabled={!moveTargetId}
                  data-testid="btn-move-to-brand"
                  className="px-2.5 rounded-md bg-neutral-800 border border-neutral-700 text-neutral-200 text-[11px] font-bold hover:border-amber-400/60 disabled:opacity-40 shrink-0"
                >
                  Mover
                </button>
              </div>
            </div>
          )}

          {suggestions.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-bold text-neutral-400">Outros tamanhos da mesma marca:</p>
              <div className="flex flex-wrap gap-1">
                {suggestions.map((s) => (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => void resolveAndAddItem(s.code, s.description, s.image)}
                    className="px-2 py-1 rounded border border-amber-400/50 text-amber-300 text-[10px] font-bold hover:bg-amber-400/15"
                    title={s.description}
                  >
                    + {formatSemanalSizeLabel(s.description) || s.code} ({s.code})
                  </button>
                ))}
              </div>
            </div>
          )}
          {error && <p className="text-[10.5px] font-bold text-red-400" role="alert">{error}</p>}
        </>
      )}
    </div>
  );
};
