import React, { useMemo, useState } from "react";
import type { EncarteSemanalProduct, SemanalGroupItem } from "@/types/encarte-semanal";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Layers, Plus, Tag, X } from "lucide-react";
import { getAllKnownProducts, lookupProductByCode } from "@/lib/encarte-semanal-catalog";
import { resolveBestPhotoForCode } from "@/lib/encarte-semanal-photos";
import {
  SEMANAL_FAMILY_MAX_ITEMS,
  buildSemanalBrandFields,
  buildSemanalFamilyFields,
  canAddToSemanalFamily,
  extractSemanalBrand,
  findSemanalFamilySizes,
  formatSemanalSizeLabel,
} from "@/lib/encarte-semanal-groups";

interface Props {
  product: EncarteSemanalProduct;
  allProducts?: EncarteSemanalProduct[];
  onSave: (updated: EncarteSemanalProduct) => void;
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
  const [error, setError] = useState<string | null>(null);
  const kind = product.boxKind;
  const items = product.groupItems || [];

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

  const toItem = (code: string, description?: string, image?: string): SemanalGroupItem => {
    const found = lookupProductByCode(code);
    return {
      code: code.trim(),
      description: description || found.description,
      image: resolveBestPhotoForCode(code, image || found.image) || image || found.image,
    };
  };

  const selfItem = (): SemanalGroupItem => ({ code: product.code, description: product.originalDescription || product.description, image: product.image });

  const applyItems = (nextKind: "familia" | "marca", next: SemanalGroupItem[]) => {
    const fields =
      nextKind === "familia"
        ? buildSemanalFamilyFields(next)
        : buildSemanalBrandFields(product.brandName || extractSemanalBrand(next[0]?.description || "") || "MARCA", next);
    const transforms = fields.groupItems!.map((it) => {
      const prevIdx = items.findIndex((p) => p.code === it.code);
      return product.photoTransforms?.[prevIdx] ?? { x: 0, y: 0, scale: 1 };
    });
    onSave({ ...product, ...fields, photoTransforms: transforms, secondaryCode: undefined, additionalProducts: undefined });
  };

  const setKind = (next: "normal" | "familia" | "marca") => {
    setError(null);
    if (next === "normal") {
      const first = items[0];
      onSave({ ...product, ...NORMAL_RESET, code: first?.code || product.code, description: first?.description || product.description, image: first?.image || product.image });
      return;
    }
    const base = items.length ? items : product.code ? [selfItem()] : [];
    applyItems(next, next === "familia" ? base.slice(0, SEMANAL_FAMILY_MAX_ITEMS) : base);
  };

  const addItem = (item: SemanalGroupItem) => {
    if (!kind) return;
    if (kind === "familia") {
      const check = canAddToSemanalFamily(items, item);
      if (!check.ok) return setError(check.reason);
    } else if (items.some((i) => i.code === item.code)) {
      return setError("Esse código já está no box.");
    }
    setError(null);
    applyItems(kind, [...items, item]);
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
            <label className="block space-y-1">
              <span className="text-[10px] font-bold text-neutral-400 flex items-center gap-1"><Tag className="h-3 w-3" /> Nome da marca no box</span>
              <Input
                value={product.brandName || ""}
                onChange={(e) => onSave({ ...product, brandName: e.target.value.toUpperCase(), description: e.target.value.toUpperCase() })}
                className="h-8 text-xs"
              />
            </label>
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

          {(kind === "marca" || items.length < SEMANAL_FAMILY_MAX_ITEMS) && (
            <form
              className="flex gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (!codeInput.trim()) return;
                addItem(toItem(codeInput));
                setCodeInput("");
              }}
            >
              <Input value={codeInput} onChange={(e) => setCodeInput(e.target.value)} placeholder="Digite um código" className="h-8 text-xs" />
              <button type="submit" className="px-2 rounded-md bg-amber-400 text-neutral-950 text-[11px] font-black flex items-center gap-1 shrink-0">
                <Plus className="h-3.5 w-3.5" /> Adicionar
              </button>
            </form>
          )}

          {suggestions.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-bold text-neutral-400">Outros tamanhos da mesma marca:</p>
              <div className="flex flex-wrap gap-1">
                {suggestions.map((s) => (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => addItem(toItem(s.code, s.description, s.image))}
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
