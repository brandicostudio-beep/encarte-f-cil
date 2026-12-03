import { describe, expect, it } from "vitest";
import {
  VALIDADE_CATEGORY_URL,
  restoreValidadeWorkflowStep,
} from "./validade-source";

describe("entrada direta do encarte de validade", () => {
  it("usa sempre a listagem completa de Validade Próxima", () => {
    expect(VALIDADE_CATEGORY_URL).toBe(
      "https://www.cescom.com.br/c/1818172067743909/validade-proxima",
    );
  });

  it("abre em preços quando não existe etapa salva", () => {
    expect(restoreValidadeWorkflowStep(null)).toBe("precos");
  });

  it("converte as antigas etapas de origem e dados para preços", () => {
    expect(restoreValidadeWorkflowStep("origem")).toBe("precos");
    expect(restoreValidadeWorkflowStep("dados")).toBe("precos");
  });

  it("preserva uma etapa válida durante a recarga", () => {
    expect(restoreValidadeWorkflowStep("exportar")).toBe("exportar");
  });
});
