import { describe, expect, it } from "vitest";
import {
  buildSemanalFamilyFields,
  canAddToSemanalFamily,
  computeSemanalGroupLayout,
  detectSemanalBrandSuggestions,
  semanalGroupCodeLines,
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
});
