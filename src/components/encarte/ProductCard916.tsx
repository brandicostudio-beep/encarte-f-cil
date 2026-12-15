import React, { useEffect, useState } from "react";
import type {
  EncarteProduct,
  StoreConfig,
  ProductsPerPageOption,
  ProductCustomStyle,
  CampaignGlobalStyle,
} from "@/types/encarte";
import { isDateExpired, formatStandardHeaderPackaging } from "@/lib/encarte-helpers";
import { BADGE_LABELS } from "@/types/encarte";
import { deriveSaleUnit, syncStockUnitWithSaleUnit } from "@/lib/parse-product";
import { lookupMasterPackaging } from "@/lib/cescom-master-catalog";
import { Sparkles } from "lucide-react";
import { buildPhotoCraftFilter } from "@/lib/photocraft-styles";
import { correctPortugueseSpelling } from "@/lib/pt-br-spellcheck";
import { trimEmptyMarginsSafe } from "@/lib/encarte-semanal-photos";
import type { TargetElementType } from "@/types/editor";

interface ProductCard916Props {
  product: EncarteProduct;
  index: number;
  store: StoreConfig;
  layoutMode?: "grid" | "hero";
  perPage?: ProductsPerPageOption;
  customStyle?: ProductCustomStyle;
  pageStyle?: CampaignGlobalStyle;
  globalStyle?: CampaignGlobalStyle;
  isSelected?: boolean;
  selectedElement?: TargetElementType | null;
  onSelect?: (e?: React.MouseEvent) => void;
  onSelectElement?: (element: TargetElementType, e?: React.MouseEvent) => void;
  isInteractive?: boolean;
}

/**
 * Card de produto do encarte no formato Story 9:16 (1080 × 1920 px).
 * Estrutura e diagramação:
 * 1. Código e embalagem no topo (mínimo de 28 px, negrito, caixa alta, centralizado)
 * 2. Espaço de 12 a 16 px até o nome do produto
 * 3. Nome do produto (30 a 34 px, negrito, caixa alta, centralizado, max 2 linhas, altura padronizada)
 * 4. Fio fino separador (1.5 px, cinza médio)
 * 5. Corpo do card em duas colunas com alturas alinhadas:
 *    - Esquerda: Foto do produto em área fixa quadrada (~165×165 px), sem corte (object-fit: contain, 85%),
 *      fundo branco puro, sem sombras, filtros, bordas ou caixa cinza.
 *    - Direita: Pílula de preço no topo + barras pretas de validade e estoque (todas alinhadas pela mesma borda esquerda).
 */
export const ProductCard916: React.FC<ProductCard916Props> = ({
  product,
  layoutMode = "grid",
  perPage = 8,
  customStyle,
  pageStyle,
  globalStyle,
  isSelected = false,
  selectedElement = null,
  onSelect,
  onSelectElement,
  isInteractive = false,
  index = 0,
}) => {
  const isExpired = isDateExpired(product?.validity || "");
  const [trimmedImage, setTrimmedImage] = useState<string>("");

  useEffect(() => {
    let active = true;
    const rawSrc = (product?.image || "").trim();
    if (!rawSrc) {
      setTrimmedImage("");
      return;
    }
    void trimEmptyMarginsSafe(rawSrc).then((res) => {
      if (active && res) setTrimmedImage(res);
    });
    return () => {
      active = false;
    };
  }, [product?.image]);

  const effectiveImage = trimmedImage || product?.image || "";

  // Customizações aplicadas em cascata: Produto > Página > Campanha > Padrão
  const cs = customStyle || product?.customStyle || {};
  const ps = pageStyle || {};
  const gs = globalStyle || {};

  // Cores efetivas
  const effectivePillBg = cs.pillBg || cs.pillBgColor || ps.pillBgColor || gs.pillBgColor || "#E30613";
  const effectivePillText = cs.pillText || cs.pillTextColor || ps.pillTextColor || gs.pillTextColor || "#FFE600";
  const effectiveValidityBg = cs.validityBgColor || ps.validityBgColor || gs.validityBgColor || (isExpired ? "#b91c1c" : "#000000");
  const effectiveValidityText = cs.validityTextColor || ps.validityTextColor || gs.validityTextColor || "#FFFFFF";
  const effectiveStockBg = cs.stockBgColor || ps.stockBgColor || gs.stockBgColor || "#000000";
  const effectiveStockText = cs.stockTextColor || ps.stockTextColor || gs.stockTextColor || "#FFFFFF";
  const effectiveBoxBorder = cs.borderColor || cs.boxBorderColor || ps.boxBorderColor || gs.boxBorderColor || "#D9D9D9";
  const effectiveBoxBg = cs.boxBg || cs.boxBgColor || ps.boxBgColor || gs.boxBgColor || "#FFFFFF";
  const effectiveNameColor = cs.textColor || cs.nameColor || ps.nameColor || gs.nameColor || "#000000";
  const effectiveHeaderColor = cs.headerColor || ps.headerColor || gs.headerColor || "#000000";
  const effectiveFontFamily = cs.fontFamily || ps.fontFamily || gs.fontFamily || "Inter, system-ui, sans-serif";

  const getSubElementActiveClasses = (el: TargetElementType) => {
    if (!isInteractive || !isSelected || selectedElement !== el) return "";
    return "ring-2 ring-blue-500 rounded-xs";
  };

  const handleSubElementClick = (element: TargetElementType, e: React.MouseEvent) => {
    if (!isInteractive) return;
    e.stopPropagation();
    onSelectElement?.(element, e);
  };

  const handleBoxClick = (e: React.MouseEvent) => {
    if (e.shiftKey) {
      e.stopPropagation();
      onSelect?.(e);
      return;
    }
    if (isSelected && onSelectElement && !selectedElement) {
      onSelectElement("name", e);
    } else {
      onSelect?.(e);
    }
  };

  // Visibilidade
  const showCode = cs.showCode ?? ps.showCode ?? gs.showCode ?? true;
  const showName = cs.showName ?? ps.showName ?? gs.showName ?? true;
  const showValidity = cs.showValidity ?? ps.showValidity ?? gs.showValidity ?? true;
  const showStock = cs.showStock ?? ps.showStock ?? gs.showStock ?? true;
  const showBadge = cs.showBadge ?? ps.showBadge ?? gs.showBadge ?? true;

  // Alinhamento e Pesos
  const nameAlign = cs.nameAlign || ps.nameAlign || gs.nameAlign || "center";
  const nameWeight = cs.nameFontWeight || ps.nameFontWeight || gs.nameFontWeight || "bold";
  const headerAlign = cs.headerAlign || ps.headerAlign || gs.headerAlign || "center";
  const headerWeight = cs.headerFontWeight || ps.headerFontWeight || gs.headerFontWeight || "bold";
  const priceWeight = cs.priceFontWeight || ps.priceFontWeight || gs.priceFontWeight || "bold";

  // Mapeamento de pesos numéricos para garantir bold (700) e não black (900)
  const getWeightNumber = (w: string) => {
    if (w === "normal") return 400;
    if (w === "semibold") return 600;
    return 700;
  };

  const getAlignClass = (a: string) => {
    if (a === "left") return "text-left justify-start";
    if (a === "right") return "text-right justify-end";
    return "text-center justify-center";
  };

  // 1. Linha de Código e Embalagem padronizada ("CÓDIGO - TIPO GRAMATURA")
  const codeText = product?.code ? String(product.code).trim() : "";
  const rawPack = product?.packaging ? String(product.packaging).trim() : "";
  const fallbackPack = !rawPack && codeText ? lookupMasterPackaging(codeText.split("-")[0].trim()) : "";
  const effectiveRawPack = rawPack || fallbackPack;
  const unitLabel = deriveSaleUnit(effectiveRawPack, product?.unit, product?.name, product?.unitConfirmed).unit;
  const packagingText = formatStandardHeaderPackaging(effectiveRawPack, unitLabel);

  let headerLine = "";
  if (codeText && packagingText) {
    headerLine = `${codeText} - ${packagingText}`;
  } else if (codeText) {
    headerLine = codeText;
  } else if (packagingText) {
    headerLine = packagingText;
  }

  // Calibragem tipográfica e dimensional com base no número de produtos por página
  const isCompact = perPage === 10 || perPage === 12;

  // Tamanho calibrado do cabeçalho (compacto em 10/12 por página para não cortar o card)
  let defaultHeaderFontSize = isCompact ? 19 : 24;
  if (!isCompact && headerLine.length < 18) {
    defaultHeaderFontSize = 26;
  }
  const effectiveHeaderFontSize = cs.headerFontSize || ps.headerFontSize || gs.headerFontSize || defaultHeaderFontSize;

  // 2. Nome do Produto (24 a 34 px, sem reticências)
  const nameText = correctPortugueseSpelling((product?.name || "").trim().toUpperCase());
  let defaultNameFontSize = isCompact ? 27 : 34;
  if (nameText.length > 50) {
    defaultNameFontSize = isCompact ? 24 : 30;
  } else if (nameText.length > 34) {
    defaultNameFontSize = isCompact ? 25 : 29;
  } else if (nameText.length > 26) {
    defaultNameFontSize = isCompact ? 26 : 31;
  }
  const effectiveNameFontSize = cs.nameFontSize || ps.nameFontSize || gs.nameFontSize || defaultNameFontSize;

  // 3. Preço formatado (valor com vírgula e 2 casas decimais, suportando separadores de milhar)
  const rawPrice = product?.price ? String(product.price).trim() : "";
  let formattedPrice = "";
  if (rawPrice) {
    if (rawPrice.includes(",")) {
      const lastCommaIdx = rawPrice.lastIndexOf(",");
      const intPart = rawPrice.slice(0, lastCommaIdx);
      const decPart = rawPrice.slice(lastCommaIdx + 1).padEnd(2, "0").slice(0, 2);
      formattedPrice = `${intPart},${decPart}`;
    } else if (rawPrice.includes(".")) {
      const lastDotIdx = rawPrice.lastIndexOf(".");
      const decPart = rawPrice.slice(lastDotIdx + 1);
      if (decPart.length <= 2) {
        const intPart = rawPrice.slice(0, lastDotIdx);
        formattedPrice = `${intPart},${decPart.padEnd(2, "0")}`;
      } else {
        formattedPrice = `${rawPrice},00`;
      }
    } else {
      formattedPrice = `${rawPrice},00`;
    }
  }

  // ITEM 1: Redução de 10% a 15% no tamanho do preço, deixando mais leve, sem ocupar a pílula inteira
  // Peso padrão: bold (700) ao invés de extra-bold/black (900)
  // R$ e UND proporcionais e equilibrados, nunca cortando valores como R$ 1.249,90
  let defaultPriceFontSize = isCompact ? 46 : 54;
  let rsFontSize = isCompact ? 22 : 25;
  let unitFontSize = isCompact ? 16 : 18;

  if (formattedPrice.length >= 8) {
    defaultPriceFontSize = isCompact ? 38 : 43;
    rsFontSize = isCompact ? 20 : 23;
    unitFontSize = isCompact ? 15 : 17;
  } else if (formattedPrice.length >= 6) {
    defaultPriceFontSize = isCompact ? 41 : 48;
    rsFontSize = isCompact ? 21 : 24;
    unitFontSize = isCompact ? 16 : 18;
  }

  // 4. Ajuste tipográfico da pílula para unidades longas (ex: DISP)
  if (unitLabel.length >= 4) {
    defaultPriceFontSize = Math.max(28, defaultPriceFontSize - 3);
  }

  const effectivePriceFontSize = cs.priceFontSize || ps.priceFontSize || gs.priceFontSize || defaultPriceFontSize;

  // 4. Validade e Estoque: se vazio, a faixa some e o espaço é redistribuído
  const validityText =
    product?.validity &&
    product.validity !== "undefined" &&
    product.validity !== "null" &&
    product.validity.trim() !== ""
      ? product.validity.trim()
      : null;

  let stockText: string | null = null;
  if (
    product?.stock &&
    product.stock !== "undefined" &&
    product.stock !== "null" &&
    product.stock.trim() !== ""
  ) {
    let rawStock = product.stock.trim().toUpperCase();
    if (unitLabel && unitLabel !== "UND" && /\bUND\b/i.test(rawStock)) {
      rawStock = syncStockUnitWithSaleUnit(rawStock, unitLabel).toUpperCase();
    }
    stockText = rawStock.startsWith("ESTOQUE") ? rawStock : `ESTOQUE: ${rawStock}`;
  }

  // Controle de escala da foto do produto (sempre contido para nunca cortar o card)
  const userScale =
    typeof product.imageScale === "number" && !isNaN(product.imageScale) && product.imageScale > 0
      ? product.imageScale
      : 1.0;
  const customImageScale = cs.imageScale ?? cs.photoScale ?? 1.0;
  const safePhotoScale = Math.min(2.5, Math.max(0.4, Number((userScale * customImageScale).toFixed(2))));

  const photoOffsetX = cs.photoOffsetX ?? cs.imageOffsetX ?? 0;
  const photoOffsetY = cs.photoOffsetY ?? cs.imageOffsetY ?? 0;
  const boxOffsetX = cs.boxOffsetX || 0;
  const boxOffsetY = cs.boxOffsetY || 0;
  const boxScale = cs.boxScale ?? 1;
  const boxTransform =
    boxOffsetX || boxOffsetY || boxScale !== 1
      ? `${boxOffsetX || boxOffsetY ? `translate(${boxOffsetX}px, ${boxOffsetY}px)` : ""}${
          boxScale !== 1 ? ` scale(${boxScale})` : ""
        }`.trim()
      : undefined;
  const photoFilter = buildPhotoCraftFilter({
    brightness: cs.photoBrightness,
    contrast: cs.photoContrast,
    saturate: cs.photoSaturate,
    dropShadow: cs.photoDropShadow,
    outerGlow: cs.photoOuterGlow,
    outerGlowColor: cs.photoOuterGlowColor,
    strokeWidth: cs.photoStrokeWidth,
    strokeColor: cs.photoStrokeColor,
  });
  const cardZIndex = cs.zIndex !== undefined ? cs.zIndex + (isSelected ? 20 : 0) : undefined;

  const isCustomized = Boolean(cs.isCustomized || Object.keys(cs).length > 0);

  // Dimensões dinâmicas fixas e idênticas para todos os boxes (tamanho máximo dentro do limite do box sem esticar nem cortar)
  const photoBoxSizePx = isCompact ? 132 : 165;
  const nameBoxHeight = isCompact
    ? "min-h-[32px]"
    : nameText.length <= 24
    ? "min-h-[32px]"
    : "min-h-[44px]";
  const pricePillHeight = isCompact ? "h-[48px]" : "h-[60px]";

  // =========================================================================
  // MODO HERO: 1 Produto sozinho na última página (centralizado e ampliado)
  // =========================================================================
  if (layoutMode === "hero") {
    return (
      <div
        id={`product-card-${product.id || index}`}
        data-product-id={product.id}
        data-testid={`product-box-${product.id || index}`}
        data-element-type="box"
        onClick={handleBoxClick}
        className={`relative w-full max-w-[840px] h-[950px] mx-auto rounded-[8px] border border-[#D9D9D9] p-8 flex flex-col justify-between text-neutral-900 select-none shadow-none transition-all ${
          isSelected ? "ring-4 ring-blue-500 shadow-lg ring-offset-2 z-20" : ""
        } ${isInteractive ? "cursor-pointer hover:ring-2 hover:ring-blue-300" : ""}`}
        style={{
          boxSizing: "border-box",
          backgroundColor: effectiveBoxBg,
          borderColor: effectiveBoxBorder,
          borderWidth: cs.borderWidth !== undefined ? `${cs.borderWidth}px` : "1px",
          borderStyle: cs.borderWidth === 0 ? "none" : "solid",
          borderRadius: cs.boxRadius !== undefined ? `${cs.boxRadius}px` : "8px",
          fontFamily: effectiveFontFamily,
          transform: boxTransform,
          transformOrigin: boxScale !== 1 ? "center center" : undefined,
          zIndex: cardZIndex,
        }}
      >
        {/* Indicador de Personalizado */}
        {isCustomized && isInteractive && (
          <div
            className="absolute top-2 right-2 z-30 bg-purple-600 text-white rounded-full p-1 shadow-xs flex items-center justify-center"
            title="Produto com personalização visual aplicada"
          >
            <Sparkles className="h-4 w-4" />
          </div>
        )}

        {/* Selo Promocional se houver */}
        {showBadge && product.badge && product.badge !== "nenhum" && (
          <div className="absolute top-4 left-4 z-20 bg-gradient-to-r from-[#FFD400] to-[#FACC15] text-black font-bold text-xl px-5 py-1.5 rounded-lg border-2 border-black tracking-wider uppercase transform -rotate-2">
            ★ {BADGE_LABELS[product.badge]} ★
          </div>
        )}

        {/* Topo: Código e Embalagem + Fio fino separador + Nome */}
        <div className="w-full shrink-0">
          {showCode && headerLine && (
            <div
              style={{
                fontSize: `${effectiveHeaderFontSize * 1.3}px`,
                fontWeight: getWeightNumber(headerWeight),
                color: effectiveHeaderColor,
              }}
              className={`font-sans font-black text-black uppercase tracking-wide leading-tight flex items-center ${getAlignClass(headerAlign)}`}
            >
              {headerLine}
            </div>
          )}

          {/* Fio fino separador do cabeçalho */}
          <div className="w-full my-3 flex items-center justify-center">
            <div className="w-full h-[1.5px]" style={{ backgroundColor: effectiveBoxBorder }} />
          </div>

          {showName && (
            <h2
              style={{
                fontSize: `${effectiveNameFontSize * 1.5}px`,
                fontWeight: getWeightNumber(nameWeight),
                color: effectiveNameColor,
                lineHeight: 1.1,
              }}
              className={`font-sans uppercase tracking-tight max-w-[800px] mx-auto min-h-[110px] flex items-center ${getAlignClass(nameAlign)}`}
            >
              {nameText}
            </h2>
          )}
        </div>

        {/* Corpo: Duas Colunas (Foto à Esquerda e Preço/Validade/Estoque à Direita) */}
        <div className="w-full flex-1 flex items-center justify-between gap-8 pt-2">
          {/* Foto à Esquerda em área quadrada fixa ampliada (tamanho máximo sem cortar nem sobrepor texto) */}
          <div
            data-element-type="image"
            onClick={(e) => handleSubElementClick("image", e)}
            style={{ zIndex: cs.photoZIndex }}
            className={`w-[400px] min-w-[400px] max-w-[400px] h-[400px] bg-transparent flex items-center justify-center p-1 shrink-0 ${
              (cs.photoFit || cs.imageFit || "contain") === "cover" ? "overflow-hidden" : "overflow-visible"
            } relative ${getSubElementActiveClasses("image")}`}
          >
            {effectiveImage ? (
              <img
                src={effectiveImage}
                alt={product.name}
                style={{
                  transform:
                    safePhotoScale !== 1 || photoOffsetX !== 0 || photoOffsetY !== 0 || cs.photoRotation
                      ? `scale(${safePhotoScale}) translate(${photoOffsetX}px, ${photoOffsetY}px)${cs.photoRotation ? ` rotate(${cs.photoRotation}deg)` : ""}`
                      : undefined,
                  transformOrigin: "center center",
                  opacity: cs.photoOpacity ?? 1,
                  filter: photoFilter,
                  mixBlendMode: effectiveBoxBg.toUpperCase() === "#FFFFFF" ? "multiply" : undefined,
                  objectFit: (cs.photoFit as any) || (cs.imageFit as any) || "contain",
                  width: "100%",
                  height: "100%",
                  maxWidth: "100%",
                  maxHeight: "100%",
                }}
                className="w-full h-full max-w-full max-h-full object-contain block select-none pointer-events-none"
                crossOrigin="anonymous"
                loading="eager"
              />
            ) : (
              <div className="w-[85%] h-[85%] flex items-center justify-center bg-white text-[#9ca3af] font-bold text-3xl uppercase tracking-widest select-none">
                SEM FOTO
              </div>
            )}
          </div>

          {/* Coluna da Direita: Preço, Validade e Estoque */}
          <div className="flex-1 min-w-0 flex flex-col justify-center space-y-5">
            {/* Faixa de Preço */}
            {rawPrice ? (
              <div
                style={{ backgroundColor: effectivePillBg }}
                className="w-full h-[140px] bg-[#E30613] rounded-full px-8 flex items-center justify-between shadow-xs"
              >
                <div className="flex items-baseline">
                  <span
                    style={{ fontSize: "40px", fontWeight: getWeightNumber(priceWeight), color: effectivePillText }}
                    className="mr-2 leading-none font-bold"
                  >
                    R$
                  </span>
                  <span
                    style={{
                      fontSize: "76px",
                      fontWeight: getWeightNumber(priceWeight),
                      color: effectivePillText,
                    }}
                    className="font-display leading-none tracking-tight font-bold text-7xl"
                  >
                    {formattedPrice}
                  </span>
                </div>
                <span
                  style={{ fontSize: "32px", fontWeight: 700 }}
                  className="text-white uppercase leading-none pl-2 font-bold"
                >
                  {unitLabel}
                </span>
              </div>
            ) : (
              <div className="w-full h-[100px] bg-neutral-200 text-neutral-600 font-bold text-2xl rounded-2xl flex items-center justify-center">
                Preço a conferir
              </div>
            )}

            {/* Faixa de Validade */}
            {showValidity && validityText && (
              <div
                style={{ backgroundColor: effectiveValidityBg, color: effectiveValidityText }}
                className={`w-full h-[56px] px-6 rounded-xs flex items-center justify-center font-bold text-[30px] tracking-wider uppercase text-center ${
                  isExpired ? "animate-pulse" : ""
                }`}
              >
                VALIDADE: {validityText}
              </div>
            )}

            {/* Faixa de Estoque */}
            {showStock && stockText && (
              <div
                style={{ backgroundColor: effectiveStockBg, color: effectiveStockText }}
                className="w-full h-[56px] px-6 rounded-xs flex items-center justify-center font-bold text-[30px] tracking-wider uppercase text-center"
              >
                {stockText}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MODO GRADE PADRÃO (8 produtos 2×4 ou 10 produtos 2×5)
  // =========================================================================
  return (
    <div
      id={`product-card-${product.id || index}`}
      data-product-id={product.id}
      data-testid={`product-box-${product.id || index}`}
      data-element-type="box"
      onClick={handleBoxClick}
      className={`relative w-full h-full overflow-hidden rounded-[8px] border border-[#D9D9D9] p-[12px] flex flex-col justify-between select-none shadow-none transition-all ${
        isSelected ? "ring-4 ring-blue-500 shadow-lg ring-offset-2 z-20" : ""
      } ${isInteractive ? "cursor-pointer hover:ring-2 hover:ring-blue-300" : ""}`}
      style={{
        boxSizing: "border-box",
        backgroundColor: effectiveBoxBg,
        borderColor: cs.borderColor || "#E5E7EB",
        borderWidth: cs.borderWidth !== undefined ? `${cs.borderWidth}px` : "1px",
        borderStyle: cs.borderWidth === 0 ? "none" : "solid",
        borderRadius: cs.boxRadius !== undefined ? `${cs.boxRadius}px` : "10px",
        boxShadow: isSelected ? undefined : "none",
        fontFamily: effectiveFontFamily,
        transform: boxTransform,
        transformOrigin: boxScale !== 1 ? "center center" : undefined,
        zIndex: cardZIndex,
      }}
    >
      {/* Indicador de Personalizado */}
      {isCustomized && isInteractive && (
        <div
          className="absolute top-1.5 right-1.5 z-30 bg-purple-600 text-white rounded-full p-0.5 shadow-xs flex items-center justify-center"
          title="Produto com personalização visual aplicada"
        >
          <Sparkles className="h-3 w-3" />
        </div>
      )}

      {/* Selo Promocional se houver */}
      {showBadge && product.badge && product.badge !== "nenhum" && (
        <div data-element-type="badge" className="absolute top-1 left-1 z-10 bg-gradient-to-r from-[#FFD400] to-[#FACC15] text-black font-bold text-[11px] px-2 py-0.5 rounded shadow-2xs border border-black/20 uppercase tracking-wider transform -rotate-2">
          ★ {BADGE_LABELS[product.badge]}
        </div>
      )}

      {/* 1. CABEÇALHO DO PRODUTO: Código e Embalagem em tarja leve */}
      <div
        data-element-type="header"
        onClick={(e) => handleSubElementClick("header", e)}
        className={`w-full shrink-0 relative z-10 ${getSubElementActiveClasses("header")}`}
      >
        {showCode && headerLine ? (
          <div
            style={{
              fontSize: `${Math.max(11, effectiveHeaderFontSize - 3)}px`,
              fontWeight: getWeightNumber(headerWeight),
              color: effectiveHeaderColor,
            }}
            className={`font-sans font-bold uppercase tracking-wide leading-tight truncate px-2 py-0.5 rounded-[6px] bg-[#F3F4F6] border border-[#E5E7EB] flex items-center ${getAlignClass(headerAlign)}`}
            title={headerLine}
          >
            {headerLine}
          </div>
        ) : (
          <div className="h-[26px]" />
        )}
      </div>

      {/* Fio fino separador entre cabeçalho e nome */}
      <div className="w-full my-0.5 flex items-center justify-center shrink-0">
        <div className="w-full h-[1px]" style={{ backgroundColor: effectiveBoxBorder }} />
      </div>

      {/* 2. NOME DO PRODUTO */}
      <div
        data-element-type="name"
        onClick={(e) => handleSubElementClick("name", e)}
        className={`w-full ${nameBoxHeight} flex items-center px-0.5 pt-1 shrink-0 relative z-10 ${getAlignClass(nameAlign)} ${getSubElementActiveClasses("name")}`}
      >
        {showName && (
          <h3
            style={{
              fontSize: `${effectiveNameFontSize}px`,
              lineHeight: 1.1,
              fontWeight: getWeightNumber(nameWeight),
              color: effectiveNameColor,
              letterSpacing: cs.letterSpacing === "tighter" ? "-0.05em" : cs.letterSpacing === "wide" ? "0.05em" : undefined,
              textTransform: cs.textTransform || "uppercase",
            }}
            className={`font-sans uppercase tracking-tight overflow-hidden w-full ${
              nameAlign === "left" ? "text-left" : nameAlign === "right" ? "text-right" : "text-center"
            }`}
            title={nameText}
          >
            {nameText}
          </h3>
        )}
      </div>

      {/* 3. CORPO DO CARD: Duas Colunas com Alturas Alinhadas */}
      <div className="w-full flex-1 flex items-center justify-between gap-2.5 min-h-0 pt-0.5">
        {/* Coluna Esquerda: Área para foto do produto (limitada à altura disponível do card para não cortar no topo) */}
        <div
          data-element-type="image"
          onClick={(e) => handleSubElementClick("image", e)}
          style={{
            width: `${photoBoxSizePx}px`,
            minWidth: `${photoBoxSizePx}px`,
            maxWidth: `${photoBoxSizePx}px`,
            height: "100%",
            maxHeight: `${photoBoxSizePx}px`,
            zIndex: cs.photoZIndex,
          }}
          className={`bg-transparent flex items-center justify-center p-0.5 shrink-0 ${
            (cs.photoFit || cs.imageFit || "contain") === "cover" ? "overflow-hidden" : "overflow-visible"
          } relative ${getSubElementActiveClasses("image")}`}
        >
          {effectiveImage ? (
            <img
              src={effectiveImage}
              alt={product.name}
              style={{
                transform:
                  safePhotoScale !== 1 || photoOffsetX !== 0 || photoOffsetY !== 0 || cs.photoRotation
                    ? `scale(${safePhotoScale}) translate(${photoOffsetX}px, ${photoOffsetY}px)${cs.photoRotation ? ` rotate(${cs.photoRotation}deg)` : ""}`
                    : undefined,
                transformOrigin: "center center",
                opacity: cs.photoOpacity ?? 1,
                filter: photoFilter,
                mixBlendMode: effectiveBoxBg.toUpperCase() === "#FFFFFF" ? "multiply" : undefined,
                objectFit: (cs.photoFit as any) || (cs.imageFit as any) || "contain",
                width: "100%",
                height: "100%",
                maxWidth: "100%",
                maxHeight: "100%",
              }}
              className="w-full h-full max-w-full max-h-full object-contain block select-none pointer-events-none"
              crossOrigin="anonymous"
              loading="eager"
            />
          ) : (
            <div className="w-[85%] h-[85%] flex items-center justify-center bg-white text-[#9ca3af] font-bold text-[18px] uppercase tracking-wider select-none">
              SEM FOTO
            </div>
          )}
        </div>

        {/* Coluna Direita: Preço, Validade e Estoque */}
        <div className="flex-1 min-w-0 flex flex-col justify-center space-y-2 relative z-10">
          {/* Faixa de Preço (Pílula com hierarquia R$ / Inteiro / Centavos) */}
          {rawPrice ? (
            <div
              data-element-type="price"
              onClick={(e) => handleSubElementClick("price", e)}
              title={`R$ ${formattedPrice} ${unitLabel}`}
              style={{
                backgroundColor: effectivePillBg,
                borderRadius: cs.pillRadius !== undefined ? `${cs.pillRadius}px` : undefined,
                paddingLeft: cs.pillPadding !== undefined ? `${cs.pillPadding}px` : undefined,
                paddingRight: cs.pillPadding !== undefined ? `${cs.pillPadding}px` : undefined,
                boxShadow: "0 4px 10px rgba(227, 6, 19, 0.26)",
              }}
              className={`w-fit max-w-full min-w-[72%] mx-auto ${pricePillHeight} bg-[#E30613] rounded-full px-5 flex items-center justify-center gap-3 ${getSubElementActiveClasses("price")}`}
            >
              <div className="flex items-start min-w-0">
                <span
                  style={{
                    fontSize: `${cs.priceCurrencySize || rsFontSize}px`,
                    fontWeight: getWeightNumber(cs.priceCurrencyFontWeight || priceWeight),
                    color: cs.pillTextColor ? effectivePillText : "#FFFFFF",
                  }}
                  className="mr-1.5 mt-1 leading-none shrink-0 font-bold"
                >
                  R$
                </span>
                {(() => {
                  const commaIdx = formattedPrice.indexOf(",");
                  if (commaIdx > 0) {
                    const intPart = formattedPrice.slice(0, commaIdx);
                    const decPart = formattedPrice.slice(commaIdx);
                    return (
                      <span
                        style={{
                          fontSize: `${effectivePriceFontSize}px`,
                          fontWeight: getWeightNumber(priceWeight),
                          color: cs.pillTextColor ? effectivePillText : "#FFF000",
                          textShadow: "0 2px 0 rgba(0, 0, 0, 0.45), 0 4px 10px rgba(0, 0, 0, 0.35)",
                        }}
                        className="font-display leading-none tracking-wide whitespace-nowrap font-bold flex items-start"
                      >
                        <span>{intPart}</span>
                        <span className="text-[0.64em] leading-none mt-[0.1em] ml-1 font-extrabold">
                          {decPart}
                        </span>
                      </span>
                    );
                  }
                  return (
                    <span
                      style={{
                        fontSize: `${effectivePriceFontSize}px`,
                        fontWeight: getWeightNumber(priceWeight),
                        color: cs.pillTextColor ? effectivePillText : "#FFE600",
                        textShadow: "0 2px 4px rgba(0, 0, 0, 0.35)",
                      }}
                      className="font-display leading-none tracking-normal whitespace-nowrap font-bold"
                    >
                      {formattedPrice}
                    </span>
                  );
                })()}
              </div>
              <span
                style={{
                  fontSize: `${cs.priceUnitSize || unitFontSize}px`,
                  fontWeight: getWeightNumber(cs.priceUnitFontWeight || "bold"),
                  color: cs.pillTextColor ? effectivePillText : "#FFFFFF",
                }}
                className="text-white uppercase leading-none pl-1 shrink-0 font-bold"
              >
                {unitLabel}
              </span>
            </div>
          ) : (
            <div className={`w-full ${pricePillHeight} bg-neutral-100 text-neutral-500 font-bold text-sm rounded-full flex items-center justify-center border border-dashed border-neutral-300`}>
              Preço a conferir
            </div>
          )}

          {/* Faixa de Validade (destaque diferenciado do estoque) */}
          {showValidity && validityText && (
            <div
              data-element-type="validity"
              onClick={(e) => handleSubElementClick("validity", e)}
              style={{
                backgroundColor:
                  cs.validityBgColor || ps.validityBgColor || gs.validityBgColor || "#7A0D12",
                color:
                  cs.validityTextColor || ps.validityTextColor || gs.validityTextColor || "#FFF5DB",
                height: cs.validityHeight ? `${cs.validityHeight}px` : undefined,
                borderRadius: cs.validityBorderRadius !== undefined ? `${cs.validityBorderRadius}px` : undefined,
                fontWeight: cs.validityFontWeight ? getWeightNumber(cs.validityFontWeight) : 700,
              }}
              className={`w-fit min-w-[72%] max-w-full mx-auto h-[22px] min-h-[22px] px-3.5 rounded-[6px] flex items-center justify-center text-center font-bold ${
                isCompact ? "text-[12.5px]" : "text-[13.5px]"
              } leading-tight tracking-wide uppercase whitespace-nowrap ${
                isExpired ? "animate-pulse" : ""
              } ${getSubElementActiveClasses("validity")}`}
              title={`Validade: ${validityText}`}
            >
              VALIDADE: {validityText}
            </div>
          )}

          {/* Faixa de Estoque (visual secundário equilibrado) */}
          {showStock && stockText && (
            <div
              data-element-type="stock"
              onClick={(e) => handleSubElementClick("stock", e)}
              style={{
                backgroundColor:
                  cs.stockBgColor || ps.stockBgColor || gs.stockBgColor || "#1E293B",
                color:
                  cs.stockTextColor || ps.stockTextColor || gs.stockTextColor || "#F8FAFC",
                border:
                  cs.stockBgColor || ps.stockBgColor || gs.stockBgColor
                    ? undefined
                    : "none",
                height: cs.stockHeight ? `${cs.stockHeight}px` : undefined,
                borderRadius: cs.stockBorderRadius !== undefined ? `${cs.stockBorderRadius}px` : undefined,
                fontWeight: cs.stockFontWeight ? getWeightNumber(cs.stockFontWeight) : 700,
              }}
              className={`w-fit min-w-[72%] max-w-full mx-auto h-[21px] min-h-[21px] px-3.5 rounded-[6px] flex items-center justify-center text-center font-bold ${
                isCompact ? "text-[12px]" : "text-[12.5px]"
              } leading-tight tracking-wide uppercase whitespace-nowrap ${getSubElementActiveClasses("stock")}`}
              title={stockText}
            >
              {stockText}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
