import React, { useMemo, useState } from "react";
import type { EncarteSemanalProduct } from "@/types/encarte-semanal";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tag } from "lucide-react";
import { SEMANAL_BRAND_MAX_ITEMS, detectSemanalBrandSuggestions } from "@/lib/encarte-semanal-groups";

interface Props {
  products: EncarteSemanalProduct[];
  onCreate: (brand: string, productIds: string[]) => void;
}

/** Sugere um Box da Marca quando o encarte tem mais de 4 itens do mesmo fornecedor. */
export const SemanalBrandBoxSuggestions: React.FC<Props> = ({ products, onCreate }) => {
  const suggestions = useMemo(() => detectSemanalBrandSuggestions(products), [products]);
  const [openBrand, setOpenBrand] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const current = suggestions.find((s) => s.brand === openBrand);

  if (!suggestions.length) return null;

  return (
    <div className="pt-3 border-t border-neutral-800/80 space-y-1.5" data-testid="semanal-brand-suggestions">
      <p className="text-[11px] font-bold text-neutral-300 flex items-center gap-1.5">
        <Tag className="h-3.5 w-3.5 text-amber-400" /> Box da Marca sugerido
      </p>
      {suggestions.map((s) => (
        <button
          key={s.brand}
          type="button"
          onClick={() => {
            setOpenBrand(s.brand);
            setSelected(new Set(s.products.slice(0, SEMANAL_BRAND_MAX_ITEMS).map((p) => p.id)));
          }}
          className="w-full text-left px-2.5 py-1.5 rounded-md border border-amber-400/40 bg-amber-400/10 text-amber-200 text-[11px] font-bold hover:bg-amber-400/20"
        >
          {s.brand} · {s.products.length} itens → criar box
        </button>
      ))}

      <Dialog open={Boolean(current)} onOpenChange={(o) => !o && setOpenBrand(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Box da Marca {current?.brand}</DialogTitle>
            <DialogDescription>
              Escolha até {SEMANAL_BRAND_MAX_ITEMS} produtos que vão juntos em um box com "PRODUTOS SELECIONADOS {current?.brand}" (sem códigos). Os outros boxes desses produtos ficam livres.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-72 overflow-y-auto space-y-1">
            {current?.products.map((p) => {
              const isChecked = selected.has(p.id);
              const atLimit = !isChecked && selected.size >= SEMANAL_BRAND_MAX_ITEMS;
              return (
                <li key={p.id}>
                  <label className={`flex items-center gap-2 text-sm py-1 ${atLimit ? "opacity-50 cursor-not-allowed" : ""}`}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={atLimit}
                      onChange={(e) =>
                        setSelected((prev) => {
                          const n = new Set(prev);
                          if (e.target.checked && n.size < SEMANAL_BRAND_MAX_ITEMS) n.add(p.id);
                          else n.delete(p.id);
                          return n;
                        })
                      }
                    />
                    {p.image && <img src={p.image} alt="" className="h-8 w-8 object-contain" />}
                    <span className="min-w-0 truncate">{p.code} · {p.description}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpenBrand(null)}>Cancelar</Button>
            <Button
              disabled={selected.size < 2}
              onClick={() => {
                if (!current) return;
                onCreate(current.brand, current.products.filter((p) => selected.has(p.id)).map((p) => p.id));
                setOpenBrand(null);
              }}
            >
              Criar box com {selected.size} produtos
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
