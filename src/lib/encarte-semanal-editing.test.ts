import { describe, it, expect } from "vitest";
import { parseSemanalCodes, semanalCodes, semanalPhotos, semanalPhotoBounds, changeSemanalHistory, undoSemanalHistory, redoSemanalHistory } from "./encarte-semanal-editing";
import { findSemanalVariations, getNormalizedVolumeAmount, cleanPrincipalDescription } from "./encarte-semanal-catalog";

describe("Edição isolada do Semanal", () => {
  it("aceita um código", () => expect(parseSemanalCodes("14352")).toEqual(["14352"]));
  it("aceita mais de dois códigos e suas fotos", () => {
    const product = { id: "1", code: "14352", secondaryCode: "17585", description: "BISCOITO\n80G", image: "foto1", secondaryImage: "foto2", additionalProducts: [{ code: "19396", image: "foto3" }] };
    expect(semanalCodes(product)).toEqual(["14352", "17585", "19396"]);
    expect(semanalPhotos(product)).toEqual(["foto1", "foto2", "foto3"]);
  });
  it("move e sobrepõe fotos sem alterar o box", () => {
    const product = { id: "1", code: "1", description: "", photoTransforms: [{ x: 100, y: -20, scale: 2 }] };
    const bounds = semanalPhotoBounds(product, 0, 2, 250, 220, 1);
    const original = semanalPhotoBounds({ ...product, photoTransforms: [] }, 0, 2, 250, 220, 1);
    expect(bounds.width).toBe(original.width * 2);
    expect(bounds.x + bounds.width / 2).toBe(original.x + original.width / 2 + 100);
    expect(bounds.y + bounds.height).toBe(original.y + original.height - 20);
  });
  it("desfaz e refaz com a descrição multiline preservada", () => {
    const state = changeSemanalHistory({ past: [], present: [{ description: "ANTES" }], future: [] }, [{ description: "BISCOITO\n80G" }]);
    const undone = undoSemanalHistory(state);
    expect(undone.present[0]?.description).toBe("ANTES");
    expect(redoSemanalHistory(undone).present[0]?.description).toBe("BISCOITO\n80G");
  });

  it("prioriza variações da mesma volumetria em itens principais (ex: 1L busca fragrâncias 1L/1000ML e ignora 500ML)", () => {
    const catalog = [
      { code: "101", description: "LIMPADOR PERFUMADO CASA LAVANDA 500ML" },
      { code: "102", description: "LIMPADOR PERFUMADO CASA FLORES 500ML" },
      { code: "103", description: "LIMPADOR PERFUMADO CASA TALCO 500ML" },
      { code: "104", description: "LIMPADOR PERFUMADO CASA LIMAO 500ML" },
      { code: "105", description: "LIMPADOR PERFUMADO CASA EUCALIPTO 500ML" },
      { code: "106", description: "LIMPADOR PERFUMADO CASA CITRUS 500ML" },
      { code: "107", description: "LIMPADOR PERFUMADO CASA BAMBU 500ML" },
      { code: "108", description: "LIMPADOR PERFUMADO CASA ROSAS 500ML" },
      { code: "201", description: "LIMPADOR PERFUMADO CASA LAVANDA 1L" },
      { code: "202", description: "LIMPADOR PERFUMADO CASA FLORES 1000ML" },
    ];
    expect(getNormalizedVolumeAmount("LIMPADOR PERFUMADO CASA 1L")).toBe(1000);
    expect(getNormalizedVolumeAmount("LIMPADOR PERFUMADO CASA FLORES 1000ML")).toBe(1000);

    const vars = findSemanalVariations("LIMPADOR PERFUMADO CASA LAVANDA 1L", "201", catalog);
    expect(vars.map((v) => v.code)).toEqual(["202"]);
  });

  it("nunca mistura categorias diferentes como Sabonete com Amaciante ao buscar variação Principal", () => {
    const catalog = [
      { code: "25644", description: "AMACIANTE YPE CARINHO 2L" },
      { code: "25645", description: "AMACIANTE MOMENTO DE CARINHO LEVE 2L" },
      { code: "19226", description: "SABONETE FLOR DE YPE ROSA 85G" },
      { code: "19227", description: "SABONETE FLOR DE YPE JASMIM 85G" },
    ];
    const vars = findSemanalVariations("SABONETE FLOR DE YPE ROSA 85G", "19226", catalog);
    expect(vars.map((v) => v.code)).toEqual(["19227"]);
    expect(cleanPrincipalDescription("SABONETE FLOR DE YPE ROSA 85G")).toBe("SABONETE YPE");
  });
});