import { describe, expect, it, vi } from "vitest";
import { collectRemainingCategoryProducts, planCategoryPagination } from "./category-pagination";

const validityUrl = "https://www.cescom.com.br/c/1818172067743909/validade-proxima";

describe("importação completa da listagem de validade", () => {
  it("recomeça na primeira página quando o link copiado ao rolar contém page=3", () => {
    const plan = planCategoryPagination(`${validityUrl}?page=3`);

    expect(plan.startUrl.toString()).toBe(validityUrl);
    expect(plan.readAllPages).toBe(true);
  });

  it("reúne as páginas seguintes sem duplicar itens e para quando a página se repete", async () => {
    const fetchPage = vi.fn(async (url: string) => {
      const page = new URL(url).searchParams.get("page");
      if (page === "2") {
        return {
          ok: true,
          products: [
            { code: "200", name: "PRODUTO DA PÁGINA 2" },
            { code: "100", name: "ITEM REPETIDO" },
          ],
        };
      }
      return { ok: true, products: [{ code: "200", name: "PÁGINA FINAL REPETIDA" }] };
    });

    const products = await collectRemainingCategoryProducts(
      new URL(validityUrl),
      [{ code: "100", name: "PRODUTO DA PÁGINA 1" }],
      fetchPage,
    );

    expect(products.map((product) => product.code)).toEqual(["100", "200"]);
    expect(fetchPage.mock.calls.map(([url]) => new URL(url).searchParams.get("page"))).toEqual(["2", "3"]);
  });

  it("mantém o comportamento de página única fora da listagem de validade", () => {
    const plan = planCategoryPagination("https://loja.exemplo.com/categoria?page=4");

    expect(plan.startUrl.searchParams.get("page")).toBe("4");
    expect(plan.readAllPages).toBe(false);
  });
});
