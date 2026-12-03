export interface CategoryProductIdentity {
  code?: string;
  productUrl?: string;
  name: string;
}

export interface CategoryPaginationPlan {
  startUrl: URL;
  readAllPages: boolean;
}

/**
 * Links copied after scrolling may already contain the current page. The
 * validity list must still be imported from its first page.
 */
export function planCategoryPagination(rawUrl: string | URL): CategoryPaginationPlan {
  const startUrl = new URL(rawUrl.toString());
  const isCescomValidity =
    /(^|\.)cescom\.com\.br$/i.test(startUrl.hostname) &&
    /validade[-_]?proxima/i.test(startUrl.pathname);

  if (isCescomValidity) startUrl.searchParams.delete("page");

  return {
    startUrl,
    readAllPages: isCescomValidity || !startUrl.searchParams.has("page"),
  };
}

/** Fetch subsequent pages until the list ends or begins repeating. */
export async function collectRemainingCategoryProducts<T extends CategoryProductIdentity>(
  startUrl: URL,
  firstPageProducts: T[],
  fetchPage: (url: string) => Promise<{ ok: boolean; products: T[] }>,
  maxPages = 25,
): Promise<T[]> {
  const collected = [...firstPageProducts];
  const seenKeys = new Set(
    firstPageProducts
      .map((product) => (product.code || product.productUrl || product.name || "").trim().toLowerCase())
      .filter(Boolean),
  );

  for (let pageNumber = 2; pageNumber <= maxPages; pageNumber += 1) {
    const pageUrl = new URL(startUrl.toString());
    pageUrl.searchParams.set("page", String(pageNumber));
    const result = await fetchPage(pageUrl.toString());
    if (!result.ok || result.products.length === 0) break;

    const freshProducts = result.products.filter((product) => {
      const key = (product.code || product.productUrl || product.name || "").trim().toLowerCase();
      if (!key || seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    if (freshProducts.length === 0) break;
    collected.push(...freshProducts);
  }

  return collected;
}
