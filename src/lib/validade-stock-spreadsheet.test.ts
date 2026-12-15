import { describe, it, expect } from "vitest";
import { parseWinthorCsv } from "./painel-validade-parser";
import {
  buildValidadeStockMatches,
  applyValidadeStockMatches,
} from "./validade-stock-spreadsheet";
import type { EncarteProduct } from "@/types/encarte";

const SAMPLE_CSV = `CODPROD;DESCRICAO;EMBALAGEM;DTVAL;DIASAVENCER;PRAZOVAL;%TOLERANCIA;QTRESERV;QTDISP_WMS;QTEST_WINTHOR;QTVENDMES;QTVENDMES1;QTVENDMES2;QTVENDMES3;PREÇO_VENDA;PREÇO_TOTAL;STATUS;:DATAINICIAL;:DATAFINAL;CODCOMPRADOR;NOME
26465;BISC.FAZENDINHA LEITE MALTADO;1X123 GR;17/12/2026;2;240;50;0;80;80;71;240;169;0;1,4;112,02;NORMAL;15/12/2026;05/02/2027;21338;MARIANA DIPRE
15108;BARRA FRUTAS NUTRY DISPLAY BAN/CHOCOL.;24X20 GR;25/12/2026;10;360;50;6;16;10;2;5;4;11;29,9;478,4;NORMAL;15/12/2026;05/02/2027;21338;MARIANA DIPRE
25038;PIRULITO FLORESTAL PEG.DO BANZE BRILHA;1X30 UNID;05/01/2027;21;730;50;2;51;49;9;4;2;1;12,46;635,46;NORMAL;15/12/2026;05/02/2027;18031;LUDMYLLA RUY PUTTIM
26198;BOMBOM YAMO COOKIES;18X15 GR;31/12/2026;16;240;80;6;5;0;33;8;13;1;28,99;144,95;NORMAL;15/12/2026;05/02/2027;21338;MARIANA DIPRE`;

function makeProduct(overrides: Partial<EncarteProduct>): EncarteProduct {
  return {
    id: overrides.id || "p1",
    code: overrides.code || "26465",
    name: overrides.name || "PRODUTO TESTE",
    price: overrides.price || "1,45",
    stock: overrides.stock || "100 UND",
    validity: overrides.validity || "17/12/2026",
    unit: overrides.unit || "UND",
    included: true,
    ...overrides,
  } as EncarteProduct;
}

describe("validade-stock-spreadsheet (Atualização de QTEST_WINTHOR por planilha)", () => {
  it("prioriza QTEST_WINTHOR sobre QTDISP_WMS e preserva unidade e preço do encarte", () => {
    const parsed = parseWinthorCsv(SAMPLE_CSV, "teste.csv");
    expect(parsed.lotesValidos).toHaveLength(4);

    const products: EncarteProduct[] = [
      makeProduct({
        id: "p-15108",
        code: "15108",
        name: "BARRA FRUTAS NUTRY",
        price: "25,00",
        stock: "20 DISP",
        unit: "DISP",
      }),
      makeProduct({
        id: "p-25038",
        code: "25038",
        name: "PIRULITO PEGADAS",
        price: "12,90",
        stock: "52 DISP",
        unit: "DISP",
      }),
      makeProduct({
        id: "p-26198",
        code: "26198",
        name: "BOMBOM YAMO",
        price: "22,00",
        stock: "5 UND",
        unit: "UND",
      }),
      makeProduct({
        id: "p-99999",
        code: "99999",
        name: "PRODUTO FORA DA PLANILHA",
        price: "9,99",
        stock: "12 UND",
        unit: "UND",
      }),
    ];

    const cross = buildValidadeStockMatches(products, parsed.lotesValidos);
    expect(cross.matches).toHaveLength(3);
    expect(cross.unmatchedProductCodes).toEqual(["99999"]);

    // 15108: QTDISP_WMS=16, QTEST_WINTHOR=10 -> deve usar 10 e manter DISP
    const m15108 = cross.matches.find((m) => m.code === "15108");
    expect(m15108?.newQuantity).toBe(10);
    expect(m15108?.newStock).toBe("10 DISP");
    expect(m15108?.sourceColumn).toBe("QTEST_WINTHOR");

    // 25038: QTDISP_WMS=51, QTEST_WINTHOR=49 -> deve usar 49 e manter DISP
    const m25038 = cross.matches.find((m) => m.code === "25038");
    expect(m25038?.newQuantity).toBe(49);
    expect(m25038?.newStock).toBe("49 DISP");

    // 26198: QTDISP_WMS=5, QTEST_WINTHOR=0 -> deve atualizar para 0 UND
    const m26198 = cross.matches.find((m) => m.code === "26198");
    expect(m26198?.newQuantity).toBe(0);
    expect(m26198?.newStock).toBe("0 UND");

    const { updatedProducts, updatedCount } = applyValidadeStockMatches(
      products,
      cross.matches,
      "2026-12-15T08:20:00.000Z"
    );
    expect(updatedCount).toBe(3);

    // Preço e unidade preservados
    const p15108 = updatedProducts.find((p) => p.code === "15108")!;
    expect(p15108.price).toBe("25,00");
    expect(p15108.stock).toBe("10 DISP");
    expect(p15108.currentStockQuantity).toBe(10);
    expect(p15108.stockHistory?.at(-1)?.source).toBe("planilha");

    // Produto não encontrado permanece intacto
    const p99999 = updatedProducts.find((p) => p.code === "99999")!;
    expect(p99999.stock).toBe("12 UND");
  });
});
