/**
 * Exportador em Alta Resolução (PNG / ZIP) para o Encarte Semanal.
 * Renderiza em Canvas 2D nativo (1080x1920) com precisão pixel-perfect.
 * Garante que os textos de guia da arte ("FOTO", "COD / DESCRIÇÃO" e "TEXTO EDITÁVEL")
 * fiquem 100% cobertos e nunca apareçam no resultado final.
 */

import type {
  EncarteSemanalConfig,
  EncarteSemanalProduct,
  EncarteSemanalCellPosition,
} from "@/types/encarte-semanal";
import {
  calculateEncarteSemanalGridCells,
  calculateEncarteSemanalBackdropRect,
  getSemanalPageGridConfig,
  resolveSemanalCellPhotos,
} from "./encarte-semanal-layout";
import { computeSemanalTwoPhotoLayout } from "./encarte-semanal-editing";
import { trimEmptyMarginsSafe } from "./encarte-semanal-photos";
import { buildPhotoCraftFilter } from "./photocraft-styles";
import { correctPortugueseSpelling } from "./pt-br-spellcheck";
import { computeSemanalGroupLayout, semanalGroupCodeLines, semanalGroupCodes, semanalSizeAmount } from "./encarte-semanal-groups";
import { removeWhiteBackground } from "./colecoes-image-processor";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => {
      // Se falhar o carregamento, rejeita suavemente
      reject(new Error(`Falha ao carregar imagem: ${src.slice(0, 50)}...`));
    };
    img.src = src;
  });
}

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): { lines: string[]; overflowed: boolean } {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = "";
  let overflowed = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const width = ctx.measureText(testLine).width;

    if (width <= maxWidth || !currentLine) {
      currentLine = testLine;
    } else if (lines.length < maxLines - 1) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      overflowed = true;
      break;
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine);
  }

  if (overflowed && lines.length > 0) {
    const lastIdx = lines.length - 1;
    let last = lines[lastIdx];
    while (last.length > 3 && ctx.measureText(`${last}...`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lastIdx] = `${last}...`;
  }

  return { lines, overflowed };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Renderiza uma página de até 20 produtos sobre o modelo de arte em 1080x1920.
 */
export async function renderEncarteSemanalPageToCanvas(
  products: (EncarteSemanalProduct | null | undefined)[],
  config: EncarteSemanalConfig,
  targetCanvas?: HTMLCanvasElement,
  options?: { skipBackground?: boolean; skipFooter?: boolean; onlySlotIndex?: number }
): Promise<HTMLCanvasElement> {
  const { gridConfig, templateImage, footerText } = config;
  const canvasWidth = gridConfig.canvasWidth || 1080;
  const canvasHeight = gridConfig.canvasHeight || 1920;
  const exportScale = Math.max(1, config.exportScale || 2);

  // Garante que as fontes web (Inter) estejam carregadas antes de medir e desenhar textos
  if (typeof document !== "undefined" && (document as any).fonts?.ready) {
    try {
      await (document as any).fonts.ready;
    } catch {
      /* ignore */
    }
  }

  const canvas = targetCanvas || document.createElement("canvas");
  canvas.width = canvasWidth * exportScale;
  canvas.height = canvasHeight * exportScale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Contexto 2D do Canvas não disponível.");

  ctx.save();
  ctx.scale(exportScale, exportScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 1. FUNDO: Desenhar o modelo de arte
  if (!options?.skipBackground) {
    let templateLoaded = false;
    if (templateImage) {
      try {
        const bgImg = await loadImage(templateImage);
        ctx.drawImage(bgImg, 0, 0, canvasWidth, canvasHeight);
        templateLoaded = true;
      } catch {
        templateLoaded = false;
      }
    }

    if (!templateLoaded) {
      // Fallback elegante caso a imagem falhe: gradiente bordô Cescom
      const grad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
      grad.addColorStop(0, "#200408");
      grad.addColorStop(0.3, "#3d060e");
      grad.addColorStop(1, "#180205");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }
  }

  // 2. CALCULAR CÉLULAS DA GRADE
  const cells = calculateEncarteSemanalGridCells(gridConfig);

  // 2b. RETÂNGULO DE FUNDO PERSONALIZADO (Camada ajustável por cor e quantidade de boxes)
  const activeCount = products.filter((p) => p && !p.isHidden).length;
  const backdropRect = calculateEncarteSemanalBackdropRect(gridConfig, cells, activeCount);
  if (backdropRect && backdropRect.opacity > 0 && !options?.skipBackground) {
    if (backdropRect.opacity >= 0.99) {
      ctx.save();
      ctx.fillStyle = "#0a0204";
      roundRect(
        ctx,
        Math.max(0, gridConfig.xStart - 12),
        Math.max(0, gridConfig.yStart - 12),
        gridConfig.xEnd - gridConfig.xStart + 24,
        gridConfig.yEnd - gridConfig.yStart + 24,
        backdropRect.radius
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = backdropRect.opacity;
    ctx.fillStyle = backdropRect.color;
    roundRect(
      ctx,
      backdropRect.x,
      backdropRect.y,
      backdropRect.width,
      backdropRect.height,
      backdropRect.radius
    );
    ctx.fill();
    ctx.restore();
  }

  // 3. RENDERIZAR CADA CÉLULA (FUNDO OPCIONAL + FOTO + BARRA COM COD E DESCRIÇÃO)
  const descFontFamily =
    gridConfig.barFontFamily ||
    "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

  const orderedIndices = Array.from({ length: cells.length }, (_, idx) => idx).sort((a, b) => {
    const za = products[a]?.zIndex ?? 10;
    const zb = products[b]?.zIndex ?? 10;
    return za !== zb ? za - zb : a - b;
  });

  for (const i of orderedIndices) {
    if (options?.onlySlotIndex !== undefined && options.onlySlotIndex !== i) continue;
    const cell = cells[i];
    if (gridConfig.boxBgColor) {
      ctx.save();
      ctx.fillStyle = gridConfig.boxBgColor;
      roundRect(ctx, cell.x + 2, cell.y + 2, cell.width - 4, cell.height - 4, 8);
      ctx.fill();
      ctx.restore();
    }

    const product = products[i];
    if (!product || product.isHidden) continue;

    const insetX = 8;
    const barW = cell.width - insetX * 2;
    const barX = cell.x + insetX;
    const barY = cell.barY;
    const barH = cell.barHeight || 54;

    // A. DESENHAR FOTO(S) (mantendo 100% da proporção original e sem deformar embalagens)
    const { photo1, photo2, hasTwoPhotos } = resolveSemanalCellPhotos(product);
    const photoFilter = buildPhotoCraftFilter({
      brightness: product.photoBrightness,
      contrast: product.photoContrast,
      saturate: product.photoSaturate,
      dropShadow: product.photoDropShadow,
      outerGlow: product.photoOuterGlow,
      outerGlowColor: product.photoOuterGlowColor,
      strokeWidth: product.photoStrokeWidth,
      strokeColor: product.photoStrokeColor,
    });

    // Base sombreada suave na parte inferior do produto (quando Sombra / Auto-Destaque está ativo)
    if (product.photoDropShadow && (photo1 || isGroupBox)) {
      const shadowW = (hasTwoPhotos || isGroupBox ? 0.82 : 0.68) * cell.width;
      const shadowH = 22;
      const cx = cell.x + cell.width / 2;
      const cy = barY - 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(shadowW / 2, shadowH / 2);
      const rad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      rad.addColorStop(0, "rgba(0, 0, 0, 0.68)");
      rad.addColorStop(0.48, "rgba(0, 0, 0, 0.34)");
      rad.addColorStop(0.78, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const scale = (product.scale || 1.0) > 10 ? (product.scale || 100) / 100 : product.scale || 1.0;
    const overlapY = product.overlapY ?? 2;
    const offsetX = product.offsetX || 0;
    const offsetY = product.offsetY || 0;

    // Área útil da foto com folga de 16px no topo para respiração ampla entre linhas de boxes
    const availableW = barW;
    const availableH = cell.photoAreaHeight - 16;

    const isGroupBox = Boolean(product.boxKind && product.groupItems?.length);
    if (isGroupBox) {
      const items = product.groupItems || [];
      const imgs = await Promise.all(items.map((it) => (it.image ? loadImage(it.image).catch(() => null) : Promise.resolve(null))));
      const rects = computeSemanalGroupLayout({
        kind: product.boxKind || "familia",
        boxX: cell.x,
        boxWidth: cell.width,
        photoAreaHeight: cell.photoAreaHeight,
        barY,
        aspects: imgs.map((im) => (im ? (im.naturalWidth || im.width) / (im.naturalHeight || im.height) : 0.6)),
        amounts: items.map((it) => semanalSizeAmount(it.description)),
        scale: product.scale,
        transforms: items.map((_, k) => product.photoTransforms?.[k]),
      });
      imgs.forEach((im, k) => {
        const r = rects[k];
        if (!im || !r) return;
        ctx.save();
        if (photoFilter) ctx.filter = photoFilter;
        ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.drawImage(im, r.x, r.y, r.width, r.height);
        ctx.restore();
      });
    } else if (hasTwoPhotos && photo1 && photo2) {
      try {
        const [trimmed1, trimmed2] = await Promise.all([
          trimEmptyMarginsSafe(photo1),
          photo2 === photo1 ? trimEmptyMarginsSafe(photo1) : trimEmptyMarginsSafe(photo2),
        ]);
        const [img1, img2] = await Promise.all([
          loadImage(trimmed1 || photo1),
          loadImage(trimmed2 || photo2),
        ]);

        const aspect1 = (img1.naturalWidth || img1.width) / (img1.naturalHeight || img1.height);
        const aspect2 = (img2.naturalWidth || img2.width) / (img2.naturalHeight || img2.height);

        const scale2 = product.scale2
          ? (product.scale2 > 10 ? product.scale2 / 100 : product.scale2)
          : scale;
        const offsetX2 = product.offsetX2 ?? 0;
        const offsetY2 = product.offsetY2 ?? 0;

        const twoLayout = computeSemanalTwoPhotoLayout({
          boxX: cell.x,
          boxWidth: cell.width,
          photoAreaHeight: cell.photoAreaHeight,
          barY,
          aspect1,
          aspect2,
          scale1: scale,
          scale2,
          overlapY,
          offsetX1: offsetX,
          offsetY1: offsetY,
          offsetX2,
          offsetY2,
        });

        const { x: x1, y: y1, width: drawW1, height: drawH1 } = twoLayout.photo1;
        const { x: x2, y: y2, width: drawW2, height: drawH2 } = twoLayout.photo2;

        // Foto 1 (Esquerda / Trás)
        ctx.save();
        if (photoFilter) ctx.filter = photoFilter;
        ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        if (product.flipHorizontal) {
          ctx.translate(x1 + drawW1, y1);
          ctx.scale(-1, 1);
          ctx.drawImage(img1, 0, 0, drawW1, drawH1);
        } else {
          ctx.drawImage(img1, x1, y1, drawW1, drawH1);
        }
        ctx.restore();

        // Foto 2 (Direita / Frente)
        ctx.save();
        if (photoFilter) ctx.filter = photoFilter;
        ctx.shadowColor = "rgba(0, 0, 0, 0.50)";
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 5;
        if (product.flipHorizontal2) {
          ctx.translate(x2 + drawW2, y2);
          ctx.scale(-1, 1);
          ctx.drawImage(img2, 0, 0, drawW2, drawH2);
        } else {
          ctx.drawImage(img2, x2, y2, drawW2, drawH2);
        }
        ctx.restore();
      } catch (err) {
        console.warn(`Aviso ao desenhar fotos do produto ${product.code}:`, err);
      }
    } else if (photo1) {
      try {
        const trimmed1 = await trimEmptyMarginsSafe(photo1);
        const photoImg = await loadImage(trimmed1 || photo1);

        const aspect = (photoImg.naturalWidth || photoImg.width) / (photoImg.naturalHeight || photoImg.height);
        const maxW = availableW * 0.88 * scale;
        const maxH = availableH * scale;

        let drawW = maxW;
        let drawH = drawW / aspect;
        if (drawH > maxH) {
          drawH = maxH;
          drawW = drawH * aspect;
        }

        const drawX = cell.x + (cell.width - drawW) / 2 + offsetX;
        const drawY = cell.y + (cell.photoAreaHeight - drawH) / 2 + offsetY;

        ctx.save();
        if (photoFilter) ctx.filter = photoFilter;
        ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 5;
        if (product.flipHorizontal) {
          ctx.translate(drawX + drawW, drawY);
          ctx.scale(-1, 1);
          ctx.drawImage(photoImg, 0, 0, drawW, drawH);
        } else {
          ctx.drawImage(photoImg, drawX, drawY, drawW, drawH);
        }
        ctx.restore();
      } catch (err) {
        console.warn(`Aviso ao desenhar foto do produto ${product.code}:`, err);
      }
    }

    // B. DESENHAR BARRA INFERIOR AMARELA/DOURADA
    const barFillColor = product.barColor || gridConfig.barColor || "#F6E0A6";
    const isBarTransparent = barFillColor === "transparent";
    const barInkColor =
      product.barTextColor ||
      gridConfig.barTextColor ||
      (isBarTransparent ? "#FFFFFF" : "#7A0D12");

    // Cobre perfeitamente as guias "COD / DESCRIÇÃO" do modelo (ou fica transparente se escolhido)
    ctx.save();
    if (!isBarTransparent) {
      ctx.fillStyle = barFillColor;
      roundRect(ctx, barX, barY, barW, barH, 7);
      ctx.fill();
    }

    // Faixa laranja de Limite com tamanho de fonte e largura configuráveis (ex: "LIMITE: 1000CX")
    if (product.limit) {
      const fontSize = product.limitFontSize || 9;
      const widthPct = (product.limitWidthPercent || 75) / 100;
      const limitW = barW * widthPct;
      const limitH = Math.max(14, fontSize + 5);
      const limitX = barX + (barW - limitW) / 2;
      const limitY = barY - limitH + 1;

      ctx.fillStyle = "#E65100";
      roundRect(ctx, limitX, limitY, limitW, limitH, 3);
      ctx.fill();

      ctx.font = `900 ${fontSize}px 'Inter', sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`LIMITE: ${product.limit.toUpperCase()}`, limitX + limitW / 2, limitY + limitH / 2);
    }

    // Textos da barra: COD (à esquerda) e DESCRIÇÃO (ao centro/direita)
    // Produtos classificados como Principal ficam SEM CÓDIGO na barra
    const groupCodeInfo = semanalGroupCodeLines(isGroupBox ? semanalGroupCodes(product) : []);
    const isPrincipal = Boolean(product.isPrincipal || (!product.code && !product.secondaryCode));
    const displayCode = isGroupBox
      ? groupCodeInfo.lines.join(" ")
      : isPrincipal
      ? ""
      : product.secondaryCode
      ? `${product.code || ""} / ${product.secondaryCode}`.trim()
      : (product.code ? product.code.trim() : "");
    const desc = product.description ? correctPortugueseSpelling(product.description.trim().toUpperCase()) : "";

    let textStartX = barX + 8;
    let availableDescWidth = barW - 16;

    if (displayCode) {
      const codeLines = isGroupBox
        ? groupCodeInfo.lines
        : product.code?.trim() && product.secondaryCode?.trim()
          ? [product.code.trim(), product.secondaryCode.trim()]
          : [displayCode];
      const codeFontSize = isGroupBox
        ? groupCodeInfo.fontSize
        : codeLines.length > 1 ? 13 : displayCode.length > 6 ? 13 : 15;
      ctx.font = `900 ${codeFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      const maxCodeWidth = Math.max(...codeLines.map((c) => ctx.measureText(c).width));
      const codeBoxW = Math.min(maxCodeWidth + 12, barW * 0.42);

      ctx.fillStyle = barInkColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (codeLines.length > 2) {
        const step = codeFontSize + 1;
        codeLines.forEach((line, k) => {
          ctx.fillText(line, barX + codeBoxW / 2, barY + barH / 2 + (k - (codeLines.length - 1) / 2) * step);
        });
      } else if (codeLines.length > 1) {
        ctx.fillText(codeLines[0], barX + codeBoxW / 2, barY + barH / 2 - 7.5);
        ctx.fillText(codeLines[1], barX + codeBoxW / 2, barY + barH / 2 + 7.5);
      } else {
        ctx.fillText(codeLines[0], barX + codeBoxW / 2, barY + barH / 2);
      }

      // Linha divisória vertical suave
      ctx.strokeStyle = "rgba(122, 13, 18, 0.3)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(barX + codeBoxW, barY + 6);
      ctx.lineTo(barX + codeBoxW, barY + barH - 6);
      ctx.stroke();

      textStartX = barX + codeBoxW + 6;
      availableDescWidth = barW - codeBoxW - 12;
    }

    // Descrição do Produto (ajusta fonte automaticamente de 13.5px até 10.5px para nunca cortar palavras)
    const familySizes = isGroupBox && product.boxKind === "familia" ? (product.sizesLabel || "").trim() : "";
    if (desc && familySizes) {
      ctx.fillStyle = barInkColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const cx = textStartX + availableDescWidth / 2;
      let size = 13;
      ctx.font = `800 ${size}px ${descFontFamily}`;
      while (size > 9 && ctx.measureText(desc).width > availableDescWidth) {
        size -= 0.5;
        ctx.font = `800 ${size}px ${descFontFamily}`;
      }
      ctx.fillText(desc, cx, barY + barH / 2 - 8, availableDescWidth);
      ctx.font = `800 11px ${descFontFamily}`;
      ctx.fillText(familySizes, cx, barY + barH / 2 + 9, availableDescWidth);
    } else if (desc) {
      const descAlign = product.barTextAlign || "center";
      ctx.fillStyle = barInkColor;
      ctx.textAlign = descAlign;
      ctx.textBaseline = "middle";

      const hasManualBreaks = desc.includes("\n");
      const maxLines = hasManualBreaks ? 3 : 2;
      const buildWrappedLines = (fontSizePx: number) => {
        ctx.font = `800 ${fontSizePx}px ${descFontFamily}`;
        if (!hasManualBreaks) {
          return wrapText(ctx, desc, availableDescWidth, 2);
        }
        const paragraphs = desc.split(/\r?\n/);
        const allLines: string[] = [];
        let overflowed = false;
        for (const para of paragraphs) {
          const cleanPara = para.trim();
          if (!cleanPara) continue;
          const res = wrapText(ctx, cleanPara, availableDescWidth, maxLines);
          allLines.push(...res.lines);
          if (res.overflowed) overflowed = true;
        }
        if (allLines.length > maxLines) {
          overflowed = true;
          allLines.length = maxLines;
        }
        return { lines: allLines, overflowed };
      };

      let chosenFontSize = product.barFontSize || 13.5;
      let wrapped = buildWrappedLines(chosenFontSize);
      if (!product.barFontSize) {
        for (const candidateSize of [13.5, 12.5, 11.5, 10.5, 9.5]) {
          wrapped = buildWrappedLines(candidateSize);
          chosenFontSize = candidateSize;
          if (!wrapped.overflowed) break;
        }
      }

      ctx.font = `800 ${chosenFontSize}px ${descFontFamily}`;
      const descAnchorX =
        descAlign === "left"
          ? textStartX + 4
          : descAlign === "right"
          ? textStartX + availableDescWidth - 4
          : textStartX + availableDescWidth / 2;
      const lineStep = Math.max(12, chosenFontSize + 2.5);
      const lineCount = wrapped.lines.length;
      wrapped.lines.forEach((line, idxLine) => {
        const yPos = barY + barH / 2 + (idxLine - (lineCount - 1) / 2) * lineStep;
        ctx.fillText(line, descAnchorX, yPos, availableDescWidth);
      });
    }
    ctx.restore();

    // D. DESENHAR SELO PROMOCIONAL (BADGE DE VAREJO)
    if (product.badge && product.badge.trim()) {
      ctx.save();
      const badgeText = product.badge.trim().toUpperCase();
      ctx.font = "900 10px 'Inter', Arial, sans-serif";
      const textMetrics = ctx.measureText(badgeText);
      const badgeW = Math.min(barW - 16, textMetrics.width + 20);
      const badgeH = 20;
      const badgeX = barX + 6;
      const badgeY = cell.y + 6;

      let bgBadge = "#DC2626"; // red padrão
      let textBadgeColor = "#FFFFFF";
      if (product.badgeColor === "amber") {
        bgBadge = "#F59E0B";
        textBadgeColor = "#000000";
      } else if (product.badgeColor === "green") {
        bgBadge = "#16A34A";
      } else if (product.badgeColor === "purple") {
        bgBadge = "#9333EA";
      } else if (product.badgeColor === "blue") {
        bgBadge = "#2563EB";
      }

      ctx.fillStyle = bgBadge;
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 4);
      ctx.fill();

      ctx.fillStyle = textBadgeColor;
      ctx.shadowColor = "transparent";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "900 9.5px 'Inter', Arial, sans-serif";
      ctx.fillText(`★ ${badgeText}`, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);
      ctx.restore();
    }
  }

  // 4. RODAPÉ DA OFERTA (COBRINDO A SETA E "TEXTO EDITÁVEL")
  // Faixa escura limpa na base da arte (y: 1855 a 1920)
  if (!options?.skipFooter) {
    ctx.save();
    ctx.fillStyle = "#0a0204";
    ctx.fillRect(0, 1855, canvasWidth, 65);

    if (footerText && footerText.trim()) {
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const cleanFooter = footerText.trim().toUpperCase();
      const rawLines = cleanFooter.includes("\n")
        ? cleanFooter.split("\n").map((l) => l.trim()).filter(Boolean)
        : cleanFooter.length > 62 && cleanFooter.includes("OU ENQUANTO")
        ? [
            cleanFooter.split("OU ENQUANTO")[0].trim(),
            `OU ENQUANTO ${cleanFooter.split("OU ENQUANTO")[1].trim()}`,
          ]
        : [cleanFooter];

      ctx.font = "900 16px 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
      if (rawLines.length >= 2) {
        ctx.fillText(rawLines[0], canvasWidth / 2, 1876, canvasWidth - 48);
        ctx.fillText(rawLines.slice(1).join(" "), canvasWidth / 2, 1898, canvasWidth - 48);
      } else {
        ctx.fillText(rawLines[0], canvasWidth / 2, 1887, canvasWidth - 48);
      }
    }
    ctx.restore();
  }
  ctx.restore();

  return canvas;
}

/**
 * Converte o Canvas em Blob PNG de alta resolução.
 */
export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Falha ao converter canvas para blob PNG."));
    }, "image/png");
  });
}

/**
 * Dispara o download de um arquivo Blob no navegador.
 */
export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}

/**
 * Exporta uma página única como PNG.
 */
export async function exportEncarteSemanalPageAsPng(
  products: (EncarteSemanalProduct | null | undefined)[],
  config: EncarteSemanalConfig,
  pageNumber = 1
): Promise<void> {
  const canvas = await renderEncarteSemanalPageToCanvas(products, config);
  const blob = await canvasToBlob(canvas);
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "_");
  const filename = `encarte_semanal_${dateStr}_pag_${pageNumber}.png`;
  triggerFileDownload(blob, filename);
}

/**
 * Exporta todas as páginas do encarte em um arquivo ZIP.
 */
export async function exportAllEncarteSemanalPagesAsZip(
  pages: EncarteSemanalProduct[][],
  config: EncarteSemanalConfig,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "_");

  for (let i = 0; i < pages.length; i++) {
    const pageNum = i + 1;
    onProgress?.(pageNum, pages.length);
    const pageProducts = pages[i];
    const pageConfig: EncarteSemanalConfig = {
      ...config,
      gridConfig: getSemanalPageGridConfig(config.gridConfig, pageNum),
    };
    const canvas = await renderEncarteSemanalPageToCanvas(pageProducts, pageConfig);
    const blob = await canvasToBlob(canvas);
    const filename = `encarte_semanal_${dateStr}_pag_${pageNum}.png`;
    zip.file(filename, blob);
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  triggerFileDownload(zipBlob, `encarte_semanal_${dateStr}.zip`);
}

/**
 * Exporta uma página como arquivo PSD (Adobe Photoshop) com grupos por Box,
 * fotos individuais, barras e camadas de texto editáveis.
 */
export async function exportEncarteSemanalPageAsPsd(
  products: (EncarteSemanalProduct | null | undefined)[],
  config: EncarteSemanalConfig,
  pageNumber = 1
): Promise<void> {
  const [{ writePsd }, { buildGroupedPsdDocument }] = await Promise.all([
    import("ag-psd"),
    import("./encarte-semanal-psd"),
  ]);
  const psdConfig: EncarteSemanalConfig = {
    ...config,
    exportScale: 1,
  };

  const compositeCanvas = await renderEncarteSemanalPageToCanvas(products, psdConfig);
  const psdDoc = await buildGroupedPsdDocument(products, psdConfig, compositeCanvas);

  const buffer = writePsd(psdDoc);
  const blob = new Blob([buffer], { type: "application/octet-stream" });
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "_");
  triggerFileDownload(blob, `encarte_semanal_${dateStr}_pag_${pageNumber}.psd`);
}
