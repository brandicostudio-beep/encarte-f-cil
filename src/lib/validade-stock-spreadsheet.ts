import type { EncarteProduct } from "@/types/encarte";
import type { ValidadeLoteRaw } from "@/types/painel-validade";
import { normalizeProductCode } from "@/lib/painel-validade-analytics";
import { syncStockUnitWithSaleUnit } from "@/lib/parse-product";
import { extractStockQuantity } from "@/lib/stock-turnover-analytics";

export interface StockSpreadsheetMatch {
  productId: string;
  code: string;
  name: string;
  currentStock: string;
  newStock: string;
  newQuantity: number;
  sourceColumn: "QTEST_WINTHOR" | "QTDISP_WMS";
  lotesCount: number;
  validityFromSheet?: string;
}

export interface StockSpreadsheetCrossResult {
  matches: StockSpreadsheetMatch[];
  unmatchedProductCodes: string[];
  totalRowsInSheet: number;
  uniqueCodesInSheet: number;
}

/**
 * Resolve a unidade de estoque a ser exibida no card (ex: UND, DISP, PCT, CX, FD)
 * mantendo a unidade já configurada no produto, sem sobrescrevê-la.
 */
function resolveProductStockUnit(product: EncarteProduct): string {
  const unitCandidate = String(product.unit || "").trim().toUpperCase();
  if (unitCandidate && unitCandidate !== "UND") {
    return unitCandidate;
  }
  const stockStr = String(product.stock || "").trim().toUpperCase();
  const match = stockStr.match(/\b(UND|UNID|UN|DISP|PCT|PC|FD|CX|KIT|GF|LT|KG)\b/);
  if (match) {
    return match[1] === "UNID" || match[1] === "UN" ? "UND" : match[1];
  }
  return unitCandidate || "UND";
}

/**
 * Cruza os produtos do encarte de Validade com as linhas da planilha Winthor (Rotina 8230),
 * extraindo prioritariamente a coluna `QTEST_WINTHOR` de cada `CODPROD` correspondente.
 * Se houver múltiplos lotes do mesmo código na planilha, soma as quantidades disponíveis.
 */
export function buildValidadeStockMatches(
  products: EncarteProduct[],
  sheetRows: ValidadeLoteRaw[]
): StockSpreadsheetCrossResult {
  const byCode = new Map<
    string,
    {
      totalQty: number;
      sourceColumn: "QTEST_WINTHOR" | "QTDISP_WMS";
      lotesCount: number;
      dtval?: string;
    }
  >();

  for (const row of sheetRows) {
    const normCode = normalizeProductCode(row.codprod);
    if (!normCode) continue;

    const hasQtestWinthor =
      row.qtest_winthor !== undefined && row.qtest_winthor !== null && !Number.isNaN(row.qtest_winthor);
    const qty = hasQtestWinthor
      ? Math.max(0, Math.round(row.qtest_winthor!))
      : Math.max(0, Math.round(row.qtdisp_wms || 0));
    const sourceColumn: "QTEST_WINTHOR" | "QTDISP_WMS" = hasQtestWinthor
      ? "QTEST_WINTHOR"
      : "QTDISP_WMS";

    const existing = byCode.get(normCode);
    if (existing) {
      existing.totalQty += qty;
      existing.lotesCount += 1;
      if (sourceColumn === "QTEST_WINTHOR") {
        existing.sourceColumn = "QTEST_WINTHOR";
      }
      if (!existing.dtval && row.dtval) {
        existing.dtval = row.dtval;
      }
    } else {
      byCode.set(normCode, {
        totalQty: qty,
        sourceColumn,
        lotesCount: 1,
        dtval: row.dtval || undefined,
      });
    }
  }

  const matches: StockSpreadsheetMatch[] = [];
  const unmatchedProductCodes: string[] = [];

  for (const product of products) {
    const normProdCode = normalizeProductCode(product.code);
    if (!normProdCode) {
      unmatchedProductCodes.push(product.code);
      continue;
    }

    const found = byCode.get(normProdCode);
    if (!found) {
      unmatchedProductCodes.push(product.code);
      continue;
    }

    const unit = resolveProductStockUnit(product);
    const baseStock = `${found.totalQty} UND`;
    const formattedStock =
      unit && unit !== "UND" ? syncStockUnitWithSaleUnit(baseStock, unit) : baseStock;

    matches.push({
      productId: product.id,
      code: product.code,
      name: product.name,
      currentStock: product.stock || "",
      newStock: formattedStock,
      newQuantity: found.totalQty,
      sourceColumn: found.sourceColumn,
      lotesCount: found.lotesCount,
      validityFromSheet: found.dtval,
    });
  }

  return {
    matches,
    unmatchedProductCodes,
    totalRowsInSheet: sheetRows.length,
    uniqueCodesInSheet: byCode.size,
  };
}

/**
 * Aplica as atualizações de estoque (`QTEST_WINTHOR`) na lista de produtos do encarte,
 * preservando preço, foto, descrição, unidade e validade já configurados.
 */
export function applyValidadeStockMatches(
  products: EncarteProduct[],
  matches: StockSpreadsheetMatch[],
  nowIso: string = new Date().toISOString()
): { updatedProducts: EncarteProduct[]; updatedCount: number } {
  const byProductId = new Map(matches.map((m) => [m.productId, m]));
  let updatedCount = 0;

  const updatedProducts = products.map((product) => {
    const match = byProductId.get(product.id);
    if (!match) return product;

    updatedCount++;
    const prevInit =
      product.initialStockQuantity !== undefined
        ? product.initialStockQuantity
        : extractStockQuantity(product.stock);
    const history = product.stockHistory || [];

    return {
      ...product,
      stock: match.newStock,
      registeredAt: product.registeredAt || nowIso,
      initialStockQuantity: prevInit,
      currentStockQuantity: match.newQuantity,
      lastStockUpdate: nowIso,
      stockHistory: [
        ...history,
        {
          date: nowIso,
          quantity: match.newQuantity,
          source: "planilha" as const,
          obs: `${match.sourceColumn} (${match.lotesCount} lote${match.lotesCount > 1 ? "s" : ""})`,
        },
      ],
    };
  });

  return { updatedProducts, updatedCount };
}
