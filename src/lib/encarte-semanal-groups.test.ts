import { describe, expect, it } from "vitest";
import {
  SEMANAL_BRAND_MAX_ITEMS,
  buildSemanalBrandFields,
  buildSemanalFamilyFields,
  canAddToSemanalFamily,
  computeSemanalGroupLayout,
  detectSemanalBrandSuggestions,
  findMatchingBrandProducts,
  semanalGroupCodeLines,
  semanalGroupCodes,
} from "./encarte-semanal-groups";
import type { EncarteSemanalProduct } from "@/types/encarte-semanal";

const qboa = [
  { code: "3", description: "AGUA SANITARIA Q BOA 5L" },
  { code: "1", description: "AGUA SANITARIA Q BOA 500ML" },
  { code: "2", description: "AGUA SANITARIA Q BOA 1L" },
];

describe("Box Família", () => {
  it("ordena do menor para o maior e mostra os tamanhos", () => {
    const f = buildSemanalFamilyFields(qboa);
    expect(f.groupItems?.map((i) => i.code)).toEqual(["1", "2", "3"]);
    expect(f.sizesLabel).toBe("500ml | 1L | 5L");
    expect(f.description).not.toMatch(/\d/);
  });
  it("aceita no máximo 3 produtos", () => {
    expect(canAddToSemanalFamily(qboa, { code: "9", description: "AGUA SANITARIA Q BOA 2L" }).ok).toBe(false);
  });
  it("bloqueia marca diferente", () => {
    expect(canAddToSemanalFamily([qboa[0]], { code: "8", description: "AGUA SANITARIA YPE 1L" }).ok).toBe(false);
    expect(canAddToSemanalFamily([qboa[0]], qboa[1]).ok).toBe(true);
  });
  it("fotos alinhadas pela base e maior tamanho mais alto", () => {
    const r = computeSemanalGroupLayout({ kind: "familia", boxWidth: 250, photoAreaHeight: 200, barY: 200, aspects: [0.5, 0.5, 0.5], amounts: [500, 1000, 5000] });
    const bottoms = r.map((x) => Math.round(x.y + x.height));
    expect(new Set(bottoms).size).toBe(1);
    expect(r[0].height).toBeLessThan(r[2].height);
  });
  it("mostra todos os 3 códigos", () => {
    expect(semanalGroupCodeLines(["1", "2", "3"]).lines).toEqual(["1", "2", "3"]);
  });
});

describe("Box da Marca", () => {
  const mk = (i: number, d: string): EncarteSemanalProduct => ({ id: String(i), code: String(i), description: d });
  it("sugere com mais de 4 itens do mesmo fornecedor", () => {
    const four = [1, 2, 3, 4].map((i) => mk(i, `DETERGENTE YPE ${i}`));
    expect(detectSemanalBrandSuggestions(four)).toHaveLength(0);
    const five = [...four, mk(5, "AMACIANTE YPE 2L")];
    expect(detectSemanalBrandSuggestions(five)[0]?.brand).toBe("YPE");
  });

  it("limita a 4 itens, oculta códigos e usa descrição PRODUTOS SELECIONADOS + marca", () => {
    const six = [1, 2, 3, 4, 5, 6].map((i) => ({ code: String(i), description: `DETERGENTE YPE ${i}` }));
    const fields = buildSemanalBrandFields("ype", six);
    expect(fields.groupItems).toHaveLength(SEMANAL_BRAND_MAX_ITEMS);
    expect(fields.description).toBe("PRODUTOS SELECIONADOS YPE");
    expect(fields.brandName).toBe("YPE");
    expect(semanalGroupCodes({ id: "b1", ...fields } as EncarteSemanalProduct)).toEqual([]);
  });

  it("encontra todos os itens da mesma marca no encarte para agrupar", () => {
    const list = [
      mk(1, "DETERGENTE YPE 500ML"),
      mk(2, "SABAO OMO 1KG"),
      mk(3, "AMACIANTE YPE 2L"),
      mk(4, "AGUA SANITARIA YPE 1L"),
    ];
    const matches = findMatchingBrandProducts("YPE", list, "1");
    expect(matches.map((m) => m.id)).toEqual(["3", "4"]);
  });

  it("faz pré-disposição proporcional à volumetria no Box da Marca (2L > 1L > 500ml)", () => {
    const rects = computeSemanalGroupLayout({
      kind: "marca",
      boxWidth: 250,
      photoAreaHeight: 180,
      barY: 180,
      aspects: [0.45, 0.72, 0.45, 0.42],
      amounts: [1000, 2000, 1000, 500],
    });
    expect(rects).toHaveLength(4);
    expect(rects[1].height).toBeGreaterThan(rects[0].height);
    expect(rects[0].height).toBeGreaterThan(rects[3].height);
    expect(rects[0].x).toBeLessThan(rects[1].x);
    expect(rects[1].x).toBeLessThan(rects[2].x);
    expect(rects[2].x).toBeLessThan(rects[3].x);
  });
});
