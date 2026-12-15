import React from "react";
import type { EncarteProduct, StoreConfig, CampaignConfig, ProductsPerPageOption } from "@/types/encarte";
import type { TargetElementType } from "@/types/editor";
import { DEFAULT_TEMPLATE_9_16_AREA } from "@/types/encarte";
import { ProductCard916 } from "./ProductCard916";
import { AlertCircle } from "lucide-react";

interface StoryPage916Props {
  pageNumber: number;
  totalPages: number;
  products: EncarteProduct[];
  store: StoreConfig;
  campaign: CampaignConfig;
  domId?: string;
  selectedProductId?: string | null;
  selectedProductIds?: string[];
  selectedElement?: TargetElementType | null;
  onSelectProduct?: (productId: string, multiSelect?: boolean) => void;
  onSelectElement?: (productId: string, element: TargetElementType, multiSelect?: boolean) => void;
  isInteractive?: boolean;
}

/**
 * Verifica se os produtos da página cabem na grade de 10 produtos (2×5)
 * respeitando os tamanhos mínimos estritos:
 * - Nome: mínimo 30 px, máximo 2 linhas
 * - Código/Embalagem: mínimo 26 px
 * - Preço: mínimo 60 px
 * - Validade/Estoque: mínimo 22 px
 *
 * Se algum produto tiver texto muito longo para 2 linhas no tamanho mínimo,
 * recomenda a redução para 8 produtos (2×4).
 */
export function checkPageTextFit(products: EncarteProduct[]): { fitsTen: boolean; reason?: string } {
  for (const p of products) {
    const name = (p.name || "").trim();
    // Em box de 476 px de largura com padding de 12 px (largura útil ~452 px):
    // A 30 px font, 2 linhas comportam até ~50 caracteres.
    // Acima disso, demandaria 3 linhas ou fonte menor que 30 px.
    if (name.length > 50) {
      return {
        fitsTen: false,
        reason: `Produto "${name.slice(0, 24)}..." possui nome longo (${name.length} caracteres). Layout ajustado para 8 produtos (2×4) para manter a fonte mínima de 30 px sem cortes.`,
      };
    }
  }
  return { fitsTen: true };
}

/**
 * Encarte em formato Story 9:16 (1080 × 1920 px) utilizando o template PNG como fundo integral.
 * Área branca dos produtos: x 46 a 1057 e y 661 a 1862 (1012 × 1202 px).
 * Grade fixa padrão: 2 colunas × 5 linhas = 10 produtos por página (cards de ~500 × 236 px).
 */
export const StoryPage916: React.FC<StoryPage916Props> = ({
  pageNumber,
  totalPages,
  products = [],
  store,
  campaign,
  domId,
  selectedProductId,
  selectedProductIds,
  selectedElement,
  onSelectProduct,
  onSelectElement,
  isInteractive = false,
}) => {
  const isCardSelected = (id?: string) =>
    Boolean(id && (selectedProductId === id || selectedProductIds?.includes(id)));
  const isLastPage = pageNumber === totalPages;
  const count = products.length;

  const pageStyle = campaign?.pageStyles?.[pageNumber];
  const globalStyle = campaign?.globalStyle;
  const showFooter = globalStyle?.showFooter !== false;

  const area = campaign?.template916Area || DEFAULT_TEMPLATE_9_16_AREA;
  const canvasWidth = area?.canvasWidth || 1080;
  const canvasHeight = area?.canvasHeight || 1920;

  const safeX = typeof area?.x === "number" ? area.x : DEFAULT_TEMPLATE_9_16_AREA.x;
  const safeY = typeof area?.y === "number" ? area.y : DEFAULT_TEMPLATE_9_16_AREA.y;
  const safeW = typeof area?.width === "number" ? area.width : DEFAULT_TEMPLATE_9_16_AREA.width;
  const safeH = typeof area?.height === "number" ? area.height : DEFAULT_TEMPLATE_9_16_AREA.height;

  // Coordenadas percentuais exatas para o canvas
  const leftPct = (safeX / canvasWidth) * 100;
  const topPct = (safeY / canvasHeight) * 100;
  const widthPct = (safeW / canvasWidth) * 100;
  const heightPct = (safeH / canvasHeight) * 100;

  // Configuração de produtos por página
  const configuredPerPage = campaign?.productsPerPage || 10;

  // Verificação de cabimento: se 10 não couberem com tamanhos mínimos, reduz para 8
  const fitCheck = checkPageTextFit(products);
  const autoAdjustedToEight = configuredPerPage === 10 && !fitCheck.fitsTen;
  const effectivePerPage: ProductsPerPageOption = autoAdjustedToEight ? 8 : configuredPerPage;

  // Grade e espaçamentos matematicamente calculados para a área de 1012 × 1202 px
  const isThreeCols = effectivePerPage === 12 || effectivePerPage === 9;
  const numCols = isThreeCols ? 3 : 2;
  // Quando houver 3 a 6 produtos em 2 colunas, amplia os cards usando a grade de 6 por página
  const displayPerPage: ProductsPerPageOption =
    numCols === 2 && count >= 3 && count <= 6 && effectivePerPage > 6
      ? 6
      : effectivePerPage;

  const gridStyles = {
    10: {
      gapX: "20px",
      gapY: "18px",
      cardWidthStyle: "calc((100% - 20px) / 2)",
      rowHeightStyle: "calc((100% - 72px) / 5)",
    },
    8: {
      gapX: "22px",
      gapY: "20px",
      cardWidthStyle: "calc((100% - 22px) / 2)",
      rowHeightStyle: "calc((100% - 60px) / 4)",
    },
    6: {
      gapX: "24px",
      gapY: "22px",
      cardWidthStyle: "calc((100% - 24px) / 2)",
      rowHeightStyle: "calc((100% - 44px) / 3)",
    },
    9: {
      gapX: "18px",
      gapY: "18px",
      cardWidthStyle: "calc((100% - 36px) / 3)",
      rowHeightStyle: "calc((100% - 36px) / 3)",
    },
    12: {
      gapX: "16px",
      gapY: "16px",
      cardWidthStyle: "calc((100% - 32px) / 3)",
      rowHeightStyle: "calc((100% - 48px) / 4)",
    },
  }[displayPerPage] || {
    gapX: "20px",
    gapY: "18px",
    cardWidthStyle: "calc((100% - 20px) / 2)",
    rowHeightStyle: "calc((100% - 72px) / 5)",
  };

  // Particiona a lista de produtos em linhas
  const rows: EncarteProduct[][] = [];
  for (let i = 0; i < count; i += numCols) {
    rows.push(products.slice(i, i + numCols));
  }

  return (
    <div
      id={domId}
      data-testid="story-916-page"
      className="relative overflow-hidden select-none bg-black"
      style={{
        width: "1080px",
        height: "1920px",
        boxSizing: "border-box",
      }}
    >
      {/* 1. FUNDO: Template PNG/JPG completo, mantido integralmente */}
      <img
        src={
          campaign.template916Image ||
          "/templates/template-detona-precos-9-16.png"
        }
        alt="Template Encarte 9:16"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
        crossOrigin="anonymous"
      />

      {/* 2. ÁREA DOS PRODUTOS (Suporta temas de fundo para destacar os cards) */}
      {(() => {
        const panelTheme = globalStyle?.panelTheme || "graphite_pop";
        const panelBgStyle: React.CSSProperties =
          panelTheme === "graphite_pop"
            ? {
                background: "radial-gradient(circle at 50% 25%, #27272A 0%, #141418 70%, #09090B 100%)",
                border: "2px solid rgba(250, 204, 21, 0.45)",
              }
            : panelTheme === "soft_gray"
            ? {
                backgroundColor: "#EAECEF",
                border: "2px solid rgba(255, 255, 255, 0.85)",
              }
            : panelTheme === "dark_neon"
            ? {
                background: "radial-gradient(circle at 50% 45%, #241115 0%, #111114 75%, #070709 100%)",
                border: "2px solid rgba(227, 6, 19, 0.55)",
              }
            : {
                backgroundColor: "#FFFFFF",
                border: "2px solid rgba(255, 255, 255, 0.92)",
              };
        return (
      <div
        data-testid="product-white-area"
        className="absolute rounded-[36px] overflow-hidden flex flex-col justify-center z-10 bg-[#F2F2F2] p-[24px]"
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
          boxSizing: "border-box",
          boxShadow: "0 18px 45px rgba(0, 0, 0, 0.55)",
          ...panelBgStyle,
        }}
      >
        {/* Aviso discreto caso tenha sido ajustado automaticamente para 8 produtos para manter tamanhos mínimos */}
        {autoAdjustedToEight && (
          <div className="absolute top-2 left-4 right-4 z-20 bg-amber-100 border border-amber-300 text-amber-900 px-3 py-1 rounded text-xs font-bold flex items-center gap-1.5 shadow-xs">
            <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span>Layout ajustado para 8 produtos (2×4) para manter os textos grandes e legíveis sem cortes.</span>
          </div>
        )}

        {/* CASO A: Sobra de 1 único produto na última página (Centralizado e ampliado) */}
        {isLastPage && count === 1 ? (
          <div className="w-full h-full flex items-center justify-center p-2">
            <ProductCard916
              product={products[0]}
              index={0}
              store={store}
              layoutMode="hero"
              perPage={effectivePerPage}
              isSelected={isCardSelected(products[0]?.id)}
              selectedElement={selectedProductId === products[0]?.id ? selectedElement : null}
              onSelect={(e) => onSelectProduct?.(products[0]?.id, Boolean(e?.shiftKey))}
              onSelectElement={(el, e) => onSelectElement?.(products[0]?.id, el, Boolean(e?.shiftKey))}
              isInteractive={isInteractive}
              customStyle={products[0]?.customStyle}
              pageStyle={pageStyle}
              globalStyle={globalStyle}
            />
          </div>
        ) : isLastPage && count === 2 ? (
          /* CASO B: Sobra de 2 produtos na última página (Centralizados lado a lado no meio da página) */
          <div className="w-full h-full flex items-center justify-center">
            <div
              data-testid="incomplete-row-centered"
              style={{
                width: "100%",
                height: effectivePerPage === 10 ? "260px" : gridStyles.rowHeightStyle,
                display: "flex",
                justifyContent: "center",
                gap: gridStyles.gapX,
              }}
            >
              {products.map((prod, colIdx) => (
                <div
                  key={prod.id || `${pageNumber}-${colIdx}`}
                  style={{ width: gridStyles.cardWidthStyle }}
                  className="h-full min-h-0 overflow-hidden flex items-center justify-center"
                >
                  <ProductCard916
                    product={prod}
                    index={colIdx}
                    store={store}
                    perPage={effectivePerPage}
                    isSelected={isCardSelected(prod.id)}
                    selectedElement={selectedProductId === prod.id ? selectedElement : null}
                    onSelect={(e) => onSelectProduct?.(prod.id, Boolean(e?.shiftKey))}
                    onSelectElement={(el, e) => onSelectElement?.(prod.id, el, Boolean(e?.shiftKey))}
                    isInteractive={isInteractive}
                    customStyle={prod.customStyle}
                    pageStyle={pageStyle}
                    globalStyle={globalStyle}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* CASO C: Grade completa ou com linhas finais centralizadas (ex: 3 produtos na última página) */
          <div
            data-testid="product-grid-container"
            className="w-full h-full flex flex-col justify-center"
            style={{ rowGap: gridStyles.gapY }}
          >
            {rows.map((row, rowIdx) => {
              const isFullRow = row.length === numCols;

              if (isFullRow) {
                return (
                  <div
                    key={`row-${rowIdx}`}
                    data-testid={`grid-row-${rowIdx}`}
                    style={{
                      height: gridStyles.rowHeightStyle,
                      display: "grid",
                      gridTemplateColumns: numCols === 3 ? "repeat(3, 1fr)" : "repeat(2, 1fr)",
                      columnGap: gridStyles.gapX,
                    }}
                    className="w-full shrink-0 items-center"
                  >
                    {row.map((prod, colIdx) => (
                      <div
                        key={prod.id || `${pageNumber}-${rowIdx * numCols + colIdx}`}
                        className="w-full h-full min-h-0 overflow-hidden flex items-center justify-center"
                      >
                        <ProductCard916
                          product={prod}
                          index={rowIdx * numCols + colIdx}
                          store={store}
                          perPage={displayPerPage}
                          isSelected={isCardSelected(prod.id)}
                          selectedElement={selectedProductId === prod.id ? selectedElement : null}
                          onSelect={(e) => onSelectProduct?.(prod.id, Boolean(e?.shiftKey))}
                          onSelectElement={(el, e) => onSelectElement?.(prod.id, el, Boolean(e?.shiftKey))}
                          isInteractive={isInteractive}
                          customStyle={prod.customStyle}
                          pageStyle={pageStyle}
                          globalStyle={globalStyle}
                        />
                      </div>
                    ))}
                  </div>
                );
              }

              // Linha incompleta: Rigorosamente centralizada na horizontal com a mesma largura e altura dos cards
              return (
                <div
                  key={`row-${rowIdx}`}
                  data-testid="incomplete-row-centered"
                  style={{
                    height: gridStyles.rowHeightStyle,
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: gridStyles.gapX,
                  }}
                  className="w-full shrink-0"
                >
                  {row.map((prod, colIdx) => (
                    <div
                      key={prod.id || `${pageNumber}-${rowIdx * numCols + colIdx}`}
                      style={{ width: gridStyles.cardWidthStyle }}
                      className="h-full flex items-center justify-center"
                    >
                      <ProductCard916
                        product={prod}
                        index={rowIdx * numCols + colIdx}
                        store={store}
                        perPage={effectivePerPage}
                        isSelected={isCardSelected(prod.id)}
                        selectedElement={selectedProductId === prod.id ? selectedElement : null}
                        onSelect={(e) => onSelectProduct?.(prod.id, Boolean(e?.shiftKey))}
                        onSelectElement={(el, e) => onSelectElement?.(prod.id, el, Boolean(e?.shiftKey))}
                        isInteractive={isInteractive}
                        customStyle={prod.customStyle}
                        pageStyle={pageStyle}
                        globalStyle={globalStyle}
                      />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
        );
      })()}

      {/* 3. ÁREA INFERIOR: Telefone, contato, nome da loja e endereço não são exibidos */}
      {showFooter && (
        <footer
          data-testid="story-footer"
          className="absolute left-0 right-0 bottom-0 h-[58px] z-20 flex items-center justify-center px-10 text-white select-none pointer-events-none"
          style={{
            boxSizing: "border-box",
          }}
        >
          {store?.legalNotice ? (
            <div className="flex-1 min-w-0 text-center">
              <p className="font-sans text-[15px] font-semibold text-neutral-200 tracking-wide truncate uppercase">
                {store.legalNotice}
              </p>
            </div>
          ) : null}
        </footer>
      )}
    </div>
  );
};
