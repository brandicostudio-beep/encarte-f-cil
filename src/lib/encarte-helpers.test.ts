import { describe, it, expect } from "vitest";
import { mergeValiditySiteRefresh } from "./encarte-helpers";
import type { EncarteProduct } from "@/types/encarte";

function makeProduct(overrides: Partial<EncarteProduct>): EncarteProduct {
  return {
    id: overrides.id || "id-1",
    code: overrides.code || "100",
    name: overrides.name || "PRODUTO TESTE",
    packaging: overrides.packaging || "1X500 ML",
    validity: overrides.validity || "25/12/2026",
    price: overrides.price ?? "0,00",
    unit: overrides.unit || "UND",
    unitConfirmed: overrides.unitConfirmed,
    stock: overrides.stock ?? "",
    badge: overrides.badge || "nenhum",
    image: overrides.image ?? "",
    included: overrides.included ?? true,
    ...overrides,
  };
}

describe("mergeValiditySiteRefresh", () => {
  it("preserva preço, estoque, unidade e marcação de produtos que continuam no site, remove os que saíram e adiciona apenas os novos", () => {
    const existing: EncarteProduct[] = [
      makeProduct({
        id: "old-1",
        code: "19444",
        name: "LIMPA VIDRO VEJA",
        validity: "28/12/2026",
        price: "6,99",
        stock: "48 UND",
        unit: "CX",
        unitConfirmed: true,
        badge: "oferta",
        included: true,
        image: "data:image/png;base64,fotoExistente",
      }),
      makeProduct({
        id: "old-2",
        code: "13330",
        name: "CAFE 3 CORACOES",
        validity: "30/12/2026",
        price: "14,50",
        stock: "10 CX",
        unit: "CX",
      }),
    ];

    // Na atualização de quinta-feira mais tarde:
    // - 19444 continua (veio do site com price "0,00" e stock "")
    // - 13330 saiu (esgotou/venceu)
    // - 26534 entrou como novo produto
    const incoming: EncarteProduct[] = [
      makeProduct({
        id: "new-1",
        code: "19444",
        name: "LIMPA VIDRO VEJA",
        validity: "29/12/2026",
        price: "0,00",
        stock: "",
        unit: "UND",
        image: "",
      }),
      makeProduct({
        id: "new-2",
        code: "26534",
        name: "GELATINA LIMAO ROYAL",
        validity: "05/01/2027",
        price: "0,00",
        stock: "",
        unit: "UND",
      }),
    ];

    const result = mergeValiditySiteRefresh(existing, incoming);

    expect(result.keptCount).toBe(1);
    expect(result.addedCount).toBe(1);
    expect(result.removedCount).toBe(1);
    expect(result.addedCodes).toEqual(["26534"]);
    expect(result.merged).toHaveLength(2);

    const kept = result.merged.find((p) => p.code === "19444")!;
    expect(kept.id).toBe("old-1");
    expect(kept.price).toBe("6,99");
    expect(kept.stock).toBe("48 UND");
    expect(kept.unit).toBe("CX");
    expect(kept.unitConfirmed).toBe(true);
    expect(kept.badge).toBe("oferta");
    expect(kept.image).toBe("data:image/png;base64,fotoExistente");
    expect(kept.validity).toBe("29/12/2026");

    const added = result.merged.find((p) => p.code === "26534")!;
    expect(added.id).toBe("new-2");
    expect(added.price).toBe("0,00");
    expect(added.stock).toBe("");
  });

  it("retorna todos os produtos novos quando a lista existente está vazia", () => {
    const incoming = [makeProduct({ id: "a", code: "1001" })];
    const result = mergeValiditySiteRefresh([], incoming);

    expect(result.keptCount).toBe(0);
    expect(result.addedCount).toBe(1);
    expect(result.removedCount).toBe(0);
    expect(result.merged).toEqual(incoming);
  });
});
