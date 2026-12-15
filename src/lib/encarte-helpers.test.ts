import { describe, it, expect, beforeEach } from "vitest";
import {
  mergeValiditySiteRefresh,
  saveProductsLastValues,
  applySavedLastValuesFallback,
  loadSavedLastValuesMap,
  formatStandardHeaderPackaging,
  VALIDADE_LAST_VALUES_STORAGE_KEY,
} from "./encarte-helpers";
import { parsePackaging, deriveSaleUnit, syncStockUnitWithSaleUnit } from "./parse-product";
import {
  lookupMasterPackaging,
  lookupMasterSaleUnit,
  normalizeWinthorSaleUnit,
  preloadMasterCatalog,
} from "./cescom-master-catalog";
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

  it("salva o último preço, estoque e unidade por código e restaura automaticamente na semana seguinte até ser alterado", () => {
    localStorage.removeItem(VALIDADE_LAST_VALUES_STORAGE_KEY);

    const editedWeek1: EncarteProduct[] = [
      makeProduct({
        id: "w1-1",
        code: "19444",
        price: "7,49",
        stock: "36 CX",
        unit: "CX",
        unitConfirmed: true,
        badge: "oferta",
        lastPriceUpdate: "2026-12-10T14:18:00.000Z",
      }),
    ];

    saveProductsLastValues(editedWeek1);

    // Simula semana seguinte: lista foi recarregada do site do zero (sem preço/estoque)
    const incomingWeek2: EncarteProduct[] = [
      makeProduct({
        id: "w2-1",
        code: "19444",
        price: "0,00",
        stock: "",
        unit: "UND",
        unitConfirmed: false,
      }),
      makeProduct({
        id: "w2-2",
        code: "99999",
        price: "0,00",
        stock: "",
        unit: "UND",
      }),
    ];

    const restored = applySavedLastValuesFallback(incomingWeek2);
    expect(restored.restoredCount).toBe(1);
    expect(restored.products[0].price).toBe("7,49");
    expect(restored.products[0].stock).toBe("36 CX");
    expect(restored.products[0].unit).toBe("CX");
    expect(restored.products[0].unitConfirmed).toBe(true);
    expect(restored.products[0].badge).toBe("oferta");
    expect(restored.products[0].lastPriceUpdate).toBe("2026-12-10T14:18:00.000Z");
    expect(restored.products[1].price).toBe("0,00");

    // Quando o usuário altera o preço novamente, o cofre atualiza para o novo valor
    saveProductsLastValues([
      { ...restored.products[0], price: "6,99", lastPriceUpdate: "2026-12-17T09:00:00.000Z" },
    ]);
    const mapAfter = loadSavedLastValuesMap();
    expect(mapAfter["19444"]?.price).toBe("6,99");
  });

  it("reconhece '(PACOTE 1) 1X900 GR' como PCT e '(DISPLAY 1) 1X30 UNID' como DISP", () => {
    const parsedPacote = parsePackaging("(PACOTE 1) 1X900 GR");
    expect(parsedPacote).not.toBeNull();
    expect(parsedPacote?.tipo).toBe("PACOTE");
    expect(parsedPacote?.label).toBe("PACOTE 1X900 GR");
    expect(deriveSaleUnit(parsedPacote?.label, undefined, "MARIOLA CRISTALIZADA FARDIN").unit).toBe("PCT");

    const parsedDisplay = parsePackaging("(DISPLAY 1) 1X30 UNID");
    expect(parsedDisplay).not.toBeNull();
    expect(parsedDisplay?.tipo).toBe("DISPLAY");
    expect(parsedDisplay?.label).toBe("DISPLAY 1X30 UNID");
    expect(deriveSaleUnit(parsedDisplay?.label, undefined, "PIRULITO CORACAO").unit).toBe("DISP");

    const parsedFardo = parsePackaging("(FARDO 1) 20X500 GR");
    expect(parsedFardo).not.toBeNull();
    expect(parsedFardo?.tipo).toBe("FARDO");
    expect(parsedFardo?.label).toBe("FARDO 20X500 GR");
    expect(deriveSaleUnit(parsedFardo?.label, undefined, "AMENDOIM BRANCO PACHA").unit).toBe("FD");
  });

  it("garante gramatura no catálogo mestre e sincronização de unidade no estoque para nunca exibir só o código ou UND residual", async () => {
    await preloadMasterCatalog();
    const codes = ["25810", "25037", "26534", "26535", "19912", "8828", "21310", "25723", "9801"];
    for (const code of codes) {
      expect(lookupMasterPackaging(code).trim().length).toBeGreaterThan(0);
    }

    expect(syncStockUnitWithSaleUnit("52 UND", "DISP")).toBe("52 DISP");
    expect(syncStockUnitWithSaleUnit("6 UND", "PCT")).toBe("6 PCT");
    expect(syncStockUnitWithSaleUnit("4 UND", "FD")).toBe("4 FD");
    expect(syncStockUnitWithSaleUnit("10 UND", "CX")).toBe("10 CX");

    expect(formatStandardHeaderPackaging("1X900 GR", "PCT")).toBe("PACOTE 1X900 GR");
    expect(formatStandardHeaderPackaging("1X30 UNID", "DISP")).toBe("DISPLAY 1X30 UNID");
    expect(formatStandardHeaderPackaging("20X500 GR", "FD")).toBe("FARDO 20X500 GR");
    expect(formatStandardHeaderPackaging("1X25 GR", "UND")).toBe("UNIDADE 1X25 GR");
    expect(formatStandardHeaderPackaging("10X5X180 GR", "CX")).toBe("CAIXA 10X5X180 GR");
  });

  it("lê UNIDADE_VENDA diretamente do catálogo mestre atualizado sem depender do site", async () => {
    await preloadMasterCatalog();

    expect(lookupMasterSaleUnit("25037")).toBe("DISP");
    expect(lookupMasterSaleUnit("25810")).toBe("PCT");
    expect(lookupMasterSaleUnit("26380")).toBe("UND");
    expect(lookupMasterSaleUnit("306")).toBe("EMB");
    expect(lookupMasterSaleUnit("1442")).toBe("BLD");

    expect(normalizeWinthorSaleUnit("UN")).toBe("UND");
    expect(normalizeWinthorSaleUnit("DP")).toBe("DISP");
    expect(normalizeWinthorSaleUnit("PC")).toBe("PCT");
    expect(normalizeWinthorSaleUnit("FD")).toBe("FD");
    expect(normalizeWinthorSaleUnit("CX")).toBe("CX");
    expect(normalizeWinthorSaleUnit("EB")).toBe("EMB");
    expect(normalizeWinthorSaleUnit("BD")).toBe("BLD");
    expect(normalizeWinthorSaleUnit("DZ")).toBe("DZ");
  });
});
