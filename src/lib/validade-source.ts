export const VALIDADE_CATEGORY_URL =
  "https://www.cescom.com.br/c/1818172067743909/validade-proxima";

export type ValidadeWorkflowStep =
  | "precos"
  | "campanha"
  | "edicao_final"
  | "exportar";

export function restoreValidadeWorkflowStep(
  savedStep: string | null,
): ValidadeWorkflowStep {
  if (
    savedStep === "campanha" ||
    savedStep === "edicao_final" ||
    savedStep === "exportar"
  ) {
    return savedStep;
  }
  return "precos";
}
