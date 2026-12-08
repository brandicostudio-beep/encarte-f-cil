import type { Layer } from "ag-psd";
import type { EncarteSemanalConfig, EncarteSemanalProduct } from "@/types/encarte-semanal";
import {
  calculateEncarteSemanalGridCells,
  calculateEncarteSemanalBackdropRect,
  resolveSemanalCellPhotos,
} from "./encarte-semanal-layout";
import { computeSemanalTwoPhotoLayout } from "./encarte-semanal-editing";
import {
  computeSemanalGroupLayout,
  semanalGroupCodeLines,
  semanalGroupCodes,
  semanalSizeAmount,
} from "./encarte-semanal-groups";

function loadPsdImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    if (/^https?:\/\//i.test(src.trim())) {
      img.src = `/api/proxy-image?url=${encodeURIComponent(src.trim())}`;
    } else {
      img.src = src;
    }
  });
}

function roundRectPath(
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

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 255, g: 255, b: 255 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

/**
 * Gera uma máscara vetorial (LayerVectorMask) de retângulo arredondado em coordenadas de pixel,
 * permitindo que PhotoCraft e Photoshop editem a cor de preenchimento diretamente como camada de forma.
 */
function makeRoundedRectVectorMask(
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): NonNullable<Layer["vectorMask"]> {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const k = r * 0.5522847498;
  const x0 = x;
  const x1 = x + w;
  const y0 = y;
  const y1 = y + h;

  const knots =
    r > 0
      ? [
          { linked: false, points: [x0 + r - k, y0, x0 + r, y0, x0 + r, y0] },
          { linked: false, points: [x1 - r, y0, x1 - r, y0, x1 - r + k, y0] },
          { linked: false, points: [x1, y0 + r - k, x1, y0 + r, x1, y0 + r] },
          { linked: false, points: [x1, y1 - r, x1, y1 - r, x1, y1 - r + k] },
          { linked: false, points: [x1 - r + k, y1, x1 - r, y1, x1 - r, y1] },
          { linked: false, points: [x0 + r, y1, x0 + r, y1, x0 + r - k, y1] },
          { linked: false, points: [x0, y1 - r + k, x0, y1 - r, x0, y1 - r] },
          { linked: false, points: [x0, y0 + r, x0, y0 + r, x0, y0 + r - k] },
        ]
      : [
          { linked: false, points: [x0, y0, x0, y0, x0, y0] },
          { linked: false, points: [x1, y0, x1, y0, x1, y0] },
          { linked: false, points: [x1, y1, x1, y1, x1, y1] },
          { linked: false, points: [x0, y1, x0, y1, x0, y1] },
        ];

  return {
    paths: [
      {
        open: false,
        operation: "combine",
        fillRule: "non-zero",
        knots,
      },
    ],
  };
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): { lines: string[]; overflowed: boolean } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { lines: [], overflowed: false };
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        lines.push(word);
        currentLine = "";
      }
      if (lines.length === maxLines) break;
    }
  }
  if (currentLine && lines.length < maxLines) lines.push(currentLine);

  const usedWords = lines.join(" ").split(/\s+/).filter(Boolean).length;
  const overflowed =
    usedWords < words.length ||
    lines.some((l) => ctx.measureText(l).width > maxWidth + 2);
  return { lines, overflowed };
}

function makeTextLayer(
  name: string,
  text: string,
  opts: {
    x: number;
    y: number;
    fontSize: number;
    colorHex: string;
    fontName?: string;
    justification?: "left" | "center" | "right";
  }
): Layer {
  const lines = text.split("\n");
  const lineHeight = Math.round(opts.fontSize * 1.18);
  const just = opts.justification || "center";

  // Mede e pré-renderiza o texto em canvas próprio (igual ao PhotoCraft) para abrir visível no Photoshop
  const probe = document.createElement("canvas");
  const pCtx = probe.getContext("2d");
  const cssFont = `800 ${opts.fontSize}px 'Inter', Arial, sans-serif`;
  let maxW = opts.fontSize * 4;
  if (pCtx) {
    pCtx.font = cssFont;
    maxW = Math.max(20, ...lines.map((l) => Math.ceil(pCtx.measureText(l).width)));
  }

  const totalH = Math.max(opts.fontSize + 8, lines.length * lineHeight + 8);
  const padX = 12;
  const padY = 6;
  const cw = maxW + padX * 2;
  const ch = totalH + padY * 2;

  const textCanvas = document.createElement("canvas");
  textCanvas.width = cw;
  textCanvas.height = ch;
  const tCtx = textCanvas.getContext("2d");

  const leftEdge =
    just === "center"
      ? Math.round(opts.x - cw / 2)
      : just === "right"
      ? Math.round(opts.x - cw + padX)
      : Math.round(opts.x - padX);
  const topEdge = Math.round(opts.y - opts.fontSize - padY);

  if (tCtx) {
    tCtx.font = cssFont;
    tCtx.fillStyle = opts.colorHex;
    tCtx.textBaseline = "alphabetic";
    tCtx.textAlign = just;
    const drawX = just === "center" ? cw / 2 : just === "right" ? cw - padX : padX;
    lines.forEach((line, idx) => {
      tCtx.fillText(line, drawX, opts.fontSize + padY + idx * lineHeight);
    });
  }

  const boundLeft = just === "center" ? -maxW / 2 : just === "right" ? -maxW : 0;
  const boundRight = just === "center" ? maxW / 2 : just === "right" ? 0 : maxW;
  const boundTop = -opts.fontSize;
  const boundBottom = (lines.length - 1) * lineHeight + Math.round(opts.fontSize * 0.25);

  return {
    name,
    left: leftEdge,
    top: topEdge,
    canvas: textCanvas,
    text: {
      text,
      transform: [1, 0, 0, 1, Math.round(opts.x), Math.round(opts.y)],
      gridding: "none",
      antiAlias: "smooth",
      orientation: "horizontal",
      warp: {
        style: "none",
        value: 0,
        perspective: 0,
        perspectiveOther: 0,
        rotate: "horizontal",
      },
      bounds: {
        top: { value: boundTop, units: "Points" },
        left: { value: boundLeft, units: "Points" },
        right: { value: boundRight, units: "Points" },
        bottom: { value: boundBottom, units: "Points" },
      },
      boundingBox: {
        top: { value: boundTop, units: "Points" },
        left: { value: boundLeft, units: "Points" },
        right: { value: boundRight, units: "Points" },
        bottom: { value: boundBottom, units: "Points" },
      },
      useFractionalGlyphWidths: true,
      shapeType: "point",
      pointBase: [0, 0],
      paragraphStyle: {
        justification: just,
        autoLeading: 1.2,
        leadingType: 0,
      },
      style: {
        font: { name: opts.fontName || "Arial-BoldMT" },
        fontSize: opts.fontSize,
        fauxBold: false,
        fauxItalic: false,
        autoLeading: true,
        leading: 0,
        horizontalScale: 1,
        verticalScale: 1,
        tracking: 0,
        autoKerning: true,
        kerning: 0,
        baselineShift: 0,
        fontCaps: 0,
        fontBaseline: 0,
        underline: false,
        strikethrough: false,
        ligatures: true,
        dLigatures: false,
        baselineDirection: 1,
        fillColor: hexToRgb(opts.colorHex),
        fillFlag: true,
      },
    },
  };
}

function makeTightPhotoLayer(
  name: string,
  img: HTMLImageElement,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  flipHorizontal = false
): Layer {
  const cw = Math.max(4, Math.ceil(drawW));
  const ch = Math.max(4, Math.ceil(drawH));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    if (flipHorizontal) {
      ctx.translate(drawW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, drawW, drawH);
    } else {
      ctx.drawImage(img, 0, 0, drawW, drawH);
    }
  }
  return {
    name,
    left: Math.round(drawX),
    top: Math.round(drawY),
    canvas,
    effects: {
      dropShadow: [
        {
          enabled: true,
          blendMode: "multiply",
          color: { r: 0, g: 0, b: 0 },
          opacity: 0.45,
          angle: 90,
          distance: { value: 5, units: "Pixels" },
          size: { value: 11, units: "Pixels" },
          choke: { value: 0, units: "Pixels" },
        },
      ],
    },
  };
}

/**
 * Constrói a árvore de camadas agrupadas e editáveis (Grupos por Box + Texto Editável + Fotos individuais)
 * no padrão PhotoCraft / Adobe Photoshop.
 */
export async function buildGroupedPsdDocument(
  products: (EncarteSemanalProduct | null | undefined)[],
  config: EncarteSemanalConfig,
  compositeCanvas: HTMLCanvasElement
): Promise<{ width: number; height: number; canvas: HTMLCanvasElement; children: Layer[] }> {
  const { gridConfig, templateImage, footerText } = config;
  const width = gridConfig.canvasWidth || 1080;
  const height = gridConfig.canvasHeight || 1920;

  // 1. Grupo FUNDO
  const bgCanvas = document.createElement("canvas");
  bgCanvas.width = width;
  bgCanvas.height = height;
  const bgCtx = bgCanvas.getContext("2d");
  if (bgCtx) {
    let loaded = false;
    if (templateImage) {
      try {
        const bgImg = await loadPsdImage(templateImage);
        bgCtx.drawImage(bgImg, 0, 0, width, height);
        loaded = true;
      } catch {
        loaded = false;
      }
    }
    if (!loaded) {
      const grad = bgCtx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, "#200408");
      grad.addColorStop(0.3, "#3d060e");
      grad.addColorStop(1, "#180205");
      bgCtx.fillStyle = grad;
      bgCtx.fillRect(0, 0, width, height);
    }
  }

  const rootChildren: Layer[] = [
    {
      name: "FUNDO",
      opened: true,
      children: [{ name: "Arte de Fundo (KV)", left: 0, top: 0, canvas: bgCanvas }],
    },
  ];

  // Canvas auxiliar para medição de texto
  const measureCanvas = document.createElement("canvas");
  const mCtx = measureCanvas.getContext("2d");

  // 2. Um Grupo por Box preenchido (Fotos separadas + Barra + Textos Editáveis + Selo)
  const cells = calculateEncarteSemanalGridCells(gridConfig);

  // Camada editável do Retângulo de Fundo (se ativada no editor)
  const activeCount = products.filter((p) => p && !p.isHidden).length;
  const backdropRect = calculateEncarteSemanalBackdropRect(gridConfig, cells, activeCount);
  if (backdropRect) {
    const bdCanvas = document.createElement("canvas");
    bdCanvas.width = Math.max(4, backdropRect.width);
    bdCanvas.height = Math.max(4, backdropRect.height);
    const bdCtx = bdCanvas.getContext("2d");
    if (bdCtx) {
      bdCtx.fillStyle = backdropRect.color;
      roundRectPath(bdCtx, 0, 0, backdropRect.width, backdropRect.height, backdropRect.radius);
      bdCtx.fill();
    }
    rootChildren[0].children?.push({
      name: "Retângulo Fundo Boxes",
      left: backdropRect.x,
      top: backdropRect.y,
      opacity: backdropRect.opacity,
      vectorFill: { type: "color", color: hexToRgb(backdropRect.color) },
      vectorMask: makeRoundedRectVectorMask(
        backdropRect.x,
        backdropRect.y,
        backdropRect.width,
        backdropRect.height,
        backdropRect.radius
      ),
      canvas: bdCanvas,
    });
  }
  const descFontFamily =
    gridConfig.barFontFamily ||
    "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

  for (let i = 0; i < cells.length; i++) {
    const product = products[i];
    if (
      !product ||
      (!product.code?.trim() &&
        !product.description?.trim() &&
        !product.image &&
        !product.isPrincipal)
    ) {
      continue;
    }

    const cell = cells[i];
    const boxChildren: Layer[] = [];
    const insetX = 8;
    const barW = cell.width - insetX * 2;
    const barX = cell.x + insetX;
    const barY = cell.barY;
    const barH = cell.barHeight || 54;

    // 2A. Fundo opcional do Box
    if (gridConfig.boxBgColor) {
      const boxBg = document.createElement("canvas");
      boxBg.width = Math.max(4, Math.round(cell.width));
      boxBg.height = Math.max(4, Math.round(cell.height));
      const bCtx = boxBg.getContext("2d");
      if (bCtx) {
        bCtx.fillStyle = gridConfig.boxBgColor;
        roundRectPath(bCtx, 2, 2, cell.width - 4, cell.height - 4, 8);
        bCtx.fill();
      }
      boxChildren.push({
        name: "Fundo do Box",
        left: Math.round(cell.x),
        top: Math.round(cell.y),
        canvas: boxBg,
      });
    }

    // 2B. Camada(s) individual(is) da(s) Foto(s)
    const { photo1, photo2, hasTwoPhotos } = resolveSemanalCellPhotos(product);
    const scale =
      (product.scale || 1.0) > 10 ? (product.scale || 100) / 100 : product.scale || 1.0;
    const overlapY = product.overlapY ?? 2;
    const offsetX = product.offsetX || 0;
    const offsetY = product.offsetY || 0;
    const isGroupBox = Boolean(product.boxKind && product.groupItems?.length);

    if (isGroupBox) {
      const items = product.groupItems || [];
      const imgs = await Promise.all(
        items.map((it) => (it.image ? loadPsdImage(it.image).catch(() => null) : Promise.resolve(null)))
      );
      const rects = computeSemanalGroupLayout({
        kind: product.boxKind || "familia",
        boxX: cell.x,
        boxWidth: cell.width,
        photoAreaHeight: cell.photoAreaHeight,
        barY,
        aspects: imgs.map((im) =>
          im ? (im.naturalWidth || im.width) / (im.naturalHeight || im.height) : 0.6
        ),
        amounts: items.map((it) => semanalSizeAmount(it.description)),
        scale: product.scale,
        transforms: items.map((_, k) => product.photoTransforms?.[k]),
      });
      imgs.forEach((im, k) => {
        const r = rects[k];
        if (!im || !r) return;
        const itemLabel = items[k]?.code || `${k + 1}`;
        boxChildren.push(
          makeTightPhotoLayer(
            `Foto ${k + 1} (${itemLabel})`,
            im,
            r.x,
            r.y,
            r.width,
            r.height,
            false
          )
        );
      });
    } else if (hasTwoPhotos && photo1 && photo2) {
      try {
        const [img1, img2] = await Promise.all([loadPsdImage(photo1), loadPsdImage(photo2)]);
        const aspect1 = (img1.naturalWidth || img1.width) / (img1.naturalHeight || img1.height);
        const aspect2 = (img2.naturalWidth || img2.width) / (img2.naturalHeight || img2.height);
        const scale2 = product.scale2
          ? product.scale2 > 10
            ? product.scale2 / 100
            : product.scale2
          : scale;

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
          offsetX2: product.offsetX2 ?? 0,
          offsetY2: product.offsetY2 ?? 0,
        });

        boxChildren.push(
          makeTightPhotoLayer(
            `Foto 1 (${product.code || product.originalCode || "Esq"})`,
            img1,
            twoLayout.photo1.x,
            twoLayout.photo1.y,
            twoLayout.photo1.width,
            twoLayout.photo1.height,
            Boolean(product.flipHorizontal)
          )
        );
        boxChildren.push(
          makeTightPhotoLayer(
            `Foto 2 (${product.secondaryCode || product.code || "Dir"})`,
            img2,
            twoLayout.photo2.x,
            twoLayout.photo2.y,
            twoLayout.photo2.width,
            twoLayout.photo2.height,
            Boolean(product.flipHorizontal2)
          )
        );
      } catch {
        /* ignore failed photo */
      }
    } else if (photo1) {
      try {
        const photoImg = await loadPsdImage(photo1);
        const aspect =
          (photoImg.naturalWidth || photoImg.width) / (photoImg.naturalHeight || photoImg.height);
        const availableW = barW;
        const availableH = cell.photoAreaHeight - 16;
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
        boxChildren.push(
          makeTightPhotoLayer(
            `Foto (${product.code || product.originalCode || "Produto"})`,
            photoImg,
            drawX,
            drawY,
            drawW,
            drawH,
            Boolean(product.flipHorizontal)
          )
        );
      } catch {
        /* ignore failed photo */
      }
    }

    // 2C. Barra de Descrição (Forma rasterizada + linha divisória)
    const groupCodeInfo = semanalGroupCodeLines(isGroupBox ? semanalGroupCodes(product) : []);
    const isPrincipal = Boolean(product.isPrincipal || (!product.code && !product.secondaryCode));
    const displayCode = isGroupBox
      ? groupCodeInfo.lines.join(" ")
      : isPrincipal
      ? ""
      : product.secondaryCode
      ? `${product.code || ""} / ${product.secondaryCode}`.trim()
      : product.code
      ? product.code.trim()
      : "";

    const barCanvas = document.createElement("canvas");
    barCanvas.width = Math.max(4, Math.round(barW));
    barCanvas.height = Math.max(4, Math.round(barH));
    const barCtx = barCanvas.getContext("2d");
    let textStartX = barX + 8;
    let availableDescWidth = barW - 16;
    let codeBoxW = 0;
    let codeLines: string[] = [];
    let codeFontSize = 15;

    const barColorHex = product.barColor || gridConfig.barColor || "#F6E0A6";
    const isBarTransparent = barColorHex === "transparent";
    const barTextColor =
      product.barTextColor ||
      gridConfig.barTextColor ||
      (isBarTransparent ? "#FFFFFF" : "#7A0D12");

    if (barCtx && !isBarTransparent) {
      barCtx.fillStyle = barColorHex;
      roundRectPath(barCtx, 0, 0, barW, barH, 7);
      barCtx.fill();

      if (displayCode) {
        codeLines = isGroupBox
          ? groupCodeInfo.lines
          : product.code?.trim() && product.secondaryCode?.trim()
          ? [product.code.trim(), product.secondaryCode.trim()]
          : [displayCode];
        codeFontSize = isGroupBox
          ? groupCodeInfo.fontSize
          : codeLines.length > 1 || displayCode.length > 6
          ? 13
          : 15;
        barCtx.font = `900 ${codeFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        const maxCodeWidth = Math.max(...codeLines.map((c) => barCtx.measureText(c).width));
        codeBoxW = Math.min(maxCodeWidth + 12, barW * 0.42);

        barCtx.strokeStyle = "rgba(122, 13, 18, 0.3)";
        barCtx.lineWidth = 1.2;
        barCtx.beginPath();
        barCtx.moveTo(codeBoxW, 6);
        barCtx.lineTo(codeBoxW, barH - 6);
        barCtx.stroke();

        textStartX = barX + codeBoxW + 6;
        availableDescWidth = barW - codeBoxW - 12;
      }
    }

    boxChildren.push({
      name: "Barra de Descrição (Fundo)",
      left: Math.round(barX),
      top: Math.round(barY),
      hidden: isBarTransparent,
      opacity: isBarTransparent ? 0 : 1,
      vectorFill: {
        type: "color",
        color: hexToRgb(isBarTransparent ? "#F6E0A6" : barColorHex),
      },
      vectorMask: makeRoundedRectVectorMask(barX, barY, barW, barH, 7),
      canvas: barCanvas,
    });

    // 2D. Texto Editável: Código
    if (displayCode && codeLines.length > 0) {
      const codeText = codeLines.join("\n");
      const firstLineCenterY =
        codeLines.length > 1
          ? barY + barH / 2 - ((codeLines.length - 1) * (codeFontSize + 1)) / 2
          : barY + barH / 2;
      boxChildren.push(
        makeTextLayer("Código (Texto)", codeText, {
          x: barX + codeBoxW / 2,
          y: firstLineCenterY + codeFontSize * 0.35,
          fontSize: codeFontSize,
          colorHex: barTextColor,
          fontName: "CourierNewPS-BoldMT",
          justification: "center",
        })
      );
    }

    // 2E. Texto Editável: Descrição
    const desc = product.description ? product.description.trim().toUpperCase() : "";
    const familySizes =
      isGroupBox && product.boxKind === "familia" ? (product.sizesLabel || "").trim() : "";

    if (desc && mCtx) {
      let chosenFontSize = 13.5;
      let linesToDraw = [desc];
      if (familySizes) {
        chosenFontSize = 12;
        linesToDraw = [desc, familySizes];
      } else {
        for (const candidateSize of [13.5, 12.5, 11.5, 10.5, 9.5]) {
          mCtx.font = `800 ${candidateSize}px ${descFontFamily}`;
          const wrapped = wrapLines(mCtx, desc, availableDescWidth, 2);
          chosenFontSize = candidateSize;
          linesToDraw = wrapped.lines.length > 0 ? wrapped.lines : [desc];
          if (!wrapped.overflowed) break;
        }
      }

      const descCenterX = textStartX + availableDescWidth / 2;
      const lineOffset = chosenFontSize >= 13 ? 8.5 : 7.5;
      const firstLineY =
        linesToDraw.length > 1 ? barY + barH / 2 - lineOffset : barY + barH / 2;

      boxChildren.push(
        makeTextLayer("Descrição (Texto)", linesToDraw.join("\n"), {
          x: descCenterX,
          y: firstLineY + chosenFontSize * 0.35,
          fontSize: chosenFontSize,
          colorHex: barTextColor,
          fontName: "Arial-BoldMT",
          justification: "center",
        })
      );
    }

    // 2F. Faixa Limite (Fundo + Texto Editável)
    if (product.limit) {
      const fontSize = product.limitFontSize || 9;
      const widthPct = (product.limitWidthPercent || 75) / 100;
      const limitW = Math.round(barW * widthPct);
      const limitH = Math.round(Math.max(14, fontSize + 5));
      const limitX = Math.round(barX + (barW - limitW) / 2);
      const limitY = Math.round(barY - limitH + 1);

      const limCanvas = document.createElement("canvas");
      limCanvas.width = Math.max(4, limitW);
      limCanvas.height = Math.max(4, limitH);
      const lCtx = limCanvas.getContext("2d");
      if (lCtx) {
        lCtx.fillStyle = "#E65100";
        roundRectPath(lCtx, 0, 0, limitW, limitH, 3);
        lCtx.fill();
      }
      boxChildren.push({
        name: "Faixa Limite (Fundo)",
        left: limitX,
        top: limitY,
        canvas: limCanvas,
      });
      boxChildren.push(
        makeTextLayer("Limite (Texto)", `LIMITE: ${product.limit.toUpperCase()}`, {
          x: limitX + limitW / 2,
          y: limitY + limitH / 2 + fontSize * 0.35,
          fontSize,
          colorHex: "#FFFFFF",
          fontName: "Arial-BoldMT",
          justification: "center",
        })
      );
    }

    // 2G. Selo Promocional (Fundo + Texto Editável)
    if (product.badge && product.badge.trim() && mCtx) {
      const badgeText = product.badge.trim().toUpperCase();
      mCtx.font = "900 10px 'Inter', Arial, sans-serif";
      const badgeW = Math.round(Math.min(barW - 16, mCtx.measureText(badgeText).width + 20));
      const badgeH = 20;
      const badgeX = Math.round(barX + 6);
      const badgeY = Math.round(cell.y + 6);

      let bgBadge = "#DC2626";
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

      const bCanvas = document.createElement("canvas");
      bCanvas.width = Math.max(4, badgeW);
      bCanvas.height = badgeH;
      const bCtx = bCanvas.getContext("2d");
      if (bCtx) {
        bCtx.fillStyle = bgBadge;
        roundRectPath(bCtx, 0, 0, badgeW, badgeH, 4);
        bCtx.fill();
      }
      boxChildren.push({
        name: "Selo (Fundo)",
        left: badgeX,
        top: badgeY,
        canvas: bCanvas,
      });
      boxChildren.push(
        makeTextLayer("Selo (Texto)", `★ ${badgeText}`, {
          x: badgeX + badgeW / 2,
          y: badgeY + badgeH / 2 + 3.5,
          fontSize: 9.5,
          colorHex: textBadgeColor,
          fontName: "Arial-BoldMT",
          justification: "center",
        })
      );
    }

    const shortDesc = (product.description || product.code || `Produto ${i + 1}`).trim().slice(0, 36);
    rootChildren.push({
      name: `Box ${i + 1} - ${shortDesc}`,
      opened: false,
      children: boxChildren,
    });
  }

  // 3. Grupo RODAPÉ (Faixa escura + Texto Editável)
  const footerBg = document.createElement("canvas");
  footerBg.width = width;
  footerBg.height = 65;
  const fCtx = footerBg.getContext("2d");
  if (fCtx) {
    fCtx.fillStyle = "#0a0204";
    fCtx.fillRect(0, 0, width, 65);
  }
  const footerChildren: Layer[] = [
    { name: "Faixa Rodapé", left: 0, top: 1855, canvas: footerBg },
  ];

  if (footerText && footerText.trim()) {
    const cleanFooter = footerText.trim().toUpperCase();
    const rawLines = cleanFooter.includes("\n")
      ? cleanFooter.split("\n").map((l) => l.trim()).filter(Boolean)
      : cleanFooter.length > 62 && cleanFooter.includes("OU ENQUANTO")
      ? [
          cleanFooter.split("OU ENQUANTO")[0].trim(),
          `OU ENQUANTO ${cleanFooter.split("OU ENQUANTO")[1].trim()}`,
        ]
      : [cleanFooter];

    footerChildren.push(
      makeTextLayer("Texto Rodapé", rawLines.join("\n"), {
        x: width / 2,
        y: rawLines.length >= 2 ? 1882 : 1893,
        fontSize: 16,
        colorHex: "#FFFFFF",
        fontName: "Arial-BoldMT",
        justification: "center",
      })
    );
  }

  rootChildren.push({
    name: "RODAPÉ",
    opened: true,
    children: footerChildren,
  });

  return {
    width,
    height,
    canvas: compositeCanvas,
    children: rootChildren,
  };
}
