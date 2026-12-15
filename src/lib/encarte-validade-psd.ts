import type { Layer } from "ag-psd";
import type { CampaignConfig, EncarteProduct, StoreConfig } from "@/types/encarte";
import { DEFAULT_TEMPLATE_9_16_AREA } from "@/types/encarte";
import { formatPrice } from "./parse-product";

function loadValidadeImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    if (/^https?:\/\//i.test(src.trim())) {
      img.src = `/api/proxy-image?url=${encodeURIComponent(src.trim())}`;
    } else {
      img.src = src;
    }
  });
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
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function makeValidadeTextLayer(
  name: string,
  text: string,
  opts: {
    x: number;
    y: number;
    fontSize: number;
    colorHex: string;
    justification?: "left" | "center" | "right";
  }
): Layer {
  const lines = text.split("\n");
  const lineHeight = Math.round(opts.fontSize * 1.18);
  const just = opts.justification || "center";

  const probe = document.createElement("canvas");
  const pCtx = probe.getContext("2d");
  const cssFont = `700 ${opts.fontSize}px 'Inter', Arial, sans-serif`;
  let maxW = opts.fontSize * 4;
  if (pCtx) {
    pCtx.font = cssFont;
    maxW = Math.max(20, ...lines.map((l) => Math.ceil(pCtx.measureText(l).width)));
  }

  const padX = 12;
  const padY = 6;
  const cw = maxW + padX * 2;
  const ch = Math.max(opts.fontSize + 8, lines.length * lineHeight + 8) + padY * 2;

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
      warp: { style: "none", value: 0, perspective: 0, perspectiveOther: 0, rotate: "horizontal" },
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
      paragraphStyle: { justification: just, autoLeading: 1.2, leadingType: 0 },
      style: {
        font: { name: "Arial-BoldMT" },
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

/**
 * Exporta a página atual do Encarte de Validade (1080×1920) como PSD agrupado e editável.
 */
export async function exportEncarteValidadePageAsPsd(params: {
  pageProducts: EncarteProduct[];
  store: StoreConfig;
  campaign: CampaignConfig;
  pageNumber: number;
}): Promise<void> {
  const { writePsd } = await import("ag-psd");
  const { pageProducts, store, campaign, pageNumber } = params;
  const width = 1080;
  const height = 1920;

  // 1. Fundo
  const bgCanvas = document.createElement("canvas");
  bgCanvas.width = width;
  bgCanvas.height = height;
  const bgCtx = bgCanvas.getContext("2d");
  const tplSrc = campaign.template916Image || "/templates/template-detona-precos-9-16.png";
  if (bgCtx) {
    try {
      const bgImg = await loadValidadeImage(tplSrc);
      bgCtx.drawImage(bgImg, 0, 0, width, height);
    } catch {
      bgCtx.fillStyle = "#180205";
      bgCtx.fillRect(0, 0, width, height);
    }
  }

  const children: Layer[] = [
    {
      name: "FUNDO",
      opened: true,
      children: [{ name: "Arte de Fundo (KV)", left: 0, top: 0, canvas: bgCanvas }],
    },
  ];

  // 2. Grade da área de produtos
  const area = campaign.template916Area || DEFAULT_TEMPLATE_9_16_AREA;
  const baseCanvasW = area.canvasWidth || 1080;
  const baseCanvasH = area.canvasHeight || 1920;
  const areaX = Math.round((area.x / baseCanvasW) * width);
  const areaY = Math.round((area.y / baseCanvasH) * height);
  const areaW = Math.round((area.width / baseCanvasW) * width);
  const areaH = Math.round((area.height / baseCanvasH) * height);

  const count = Math.max(1, pageProducts.length);
  const cols = count <= 2 ? count : count <= 4 ? 2 : count <= 6 ? 2 : 2;
  const rows = Math.max(1, Math.ceil(count / cols));
  const gap = 16;
  const cellW = Math.floor((areaW - gap * (cols - 1)) / cols);
  const cellH = Math.floor((areaH - gap * (rows - 1)) / rows);

  for (let i = 0; i < pageProducts.length; i++) {
    const p = pageProducts[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cs = p.customStyle || {};
    const cx = areaX + col * (cellW + gap) + (cs.boxOffsetX || 0);
    const cy = areaY + row * (cellH + gap) + (cs.boxOffsetY || 0);

    const boxChildren: Layer[] = [];

    // Fundo do Card
    const cardCanvas = document.createElement("canvas");
    cardCanvas.width = cellW;
    cardCanvas.height = cellH;
    const cCtx = cardCanvas.getContext("2d");
    if (cCtx) {
      cCtx.fillStyle = cs.boxBgColor || "#FFFFFF";
      roundRect(cCtx, 0, 0, cellW, cellH, 16);
      cCtx.fill();
    }
    boxChildren.push({ name: "Card (Fundo)", left: cx, top: cy, canvas: cardCanvas });

    // Foto do produto
    if (p.image) {
      try {
        const pImg = await loadValidadeImage(p.image);
        const aspect = (pImg.naturalWidth || pImg.width) / (pImg.naturalHeight || pImg.height);
        const imgScale = cs.imageScale || 1;
        const maxW = Math.round(cellW * 0.45 * imgScale);
        const maxH = Math.round(cellH * 0.65 * imgScale);
        let drawW = maxW;
        let drawH = drawW / aspect;
        if (drawH > maxH) {
          drawH = maxH;
          drawW = drawH * aspect;
        }
        const imgX = Math.round(cx + 16 + (cs.imageOffsetX || 0));
        const imgY = Math.round(cy + (cellH - drawH) / 2 + (cs.imageOffsetY || 0));
        const pCanvas = document.createElement("canvas");
        pCanvas.width = Math.max(4, Math.ceil(drawW));
        pCanvas.height = Math.max(4, Math.ceil(drawH));
        pCanvas.getContext("2d")?.drawImage(pImg, 0, 0, drawW, drawH);
        boxChildren.push({
          name: `Foto (${p.code || i + 1})`,
          left: imgX,
          top: imgY,
          canvas: pCanvas,
          effects: {
            dropShadow: [
              {
                enabled: true,
                blendMode: "multiply",
                color: { r: 0, g: 0, b: 0 },
                opacity: 0.35,
                angle: 90,
                distance: { value: 4, units: "Pixels" },
                size: { value: 8, units: "Pixels" },
                choke: { value: 0, units: "Pixels" },
              },
            ],
          },
        });
      } catch {
        /* ignore failed image */
      }
    }

    const textColX = cx + Math.round(cellW * 0.52);
    const nameSize = cs.nameFontSize || 24;
    const nameColor = cs.nameColor || "#111827";
    boxChildren.push(
      makeValidadeTextLayer("Nome (Texto)", (p.name || "").toUpperCase(), {
        x: textColX + Math.round(cellW * 0.22),
        y: cy + 48,
        fontSize: nameSize,
        colorHex: nameColor,
        justification: "center",
      })
    );

    // Pílula de Preço + Texto Preço
    const pillW = Math.round(cellW * 0.42);
    const pillH = 58;
    const pillX = Math.round(cx + cellW - pillW - 14 + (cs.priceOffsetX || 0));
    const pillY = Math.round(cy + cellH - pillH - 28 + (cs.priceOffsetY || 0));
    const pillCanvas = document.createElement("canvas");
    pillCanvas.width = pillW;
    pillCanvas.height = pillH;
    const plCtx = pillCanvas.getContext("2d");
    if (plCtx) {
      plCtx.fillStyle = cs.pillBgColor || "#E30613";
      roundRect(plCtx, 0, 0, pillW, pillH, 12);
      plCtx.fill();
    }
    boxChildren.push({ name: "Pílula Preço (Fundo)", left: pillX, top: pillY, canvas: pillCanvas });

    const priceText = `R$ ${formatPrice(p.price || "0,00")}`;
    boxChildren.push(
      makeValidadeTextLayer("Preço (Texto)", priceText, {
        x: pillX + pillW / 2,
        y: pillY + pillH / 2 + 11,
        fontSize: cs.priceFontSize || 32,
        colorHex: cs.pillTextColor || "#FFFFFF",
        justification: "center",
      })
    );

    if (p.validity) {
      boxChildren.push(
        makeValidadeTextLayer("Validade (Texto)", `VAL: ${p.validity}`, {
          x: textColX + Math.round(cellW * 0.22),
          y: pillY - 10,
          fontSize: 16,
          colorHex: "#B91C1C",
          justification: "center",
        })
      );
    }

    children.push({
      name: `Produto ${i + 1} - ${(p.name || p.code || "Item").slice(0, 32)}`,
      opened: false,
      children: boxChildren,
    });
  }

  // 3. Rodapé
  if (store.name || campaign.subtitle) {
    children.push({
      name: "RODAPÉ",
      opened: true,
      children: [
        makeValidadeTextLayer(
          "Rodapé (Texto)",
          (campaign.subtitle || store.name || "").toUpperCase(),
          {
            x: width / 2,
            y: height - 42,
            fontSize: 20,
            colorHex: "#FFFFFF",
            justification: "center",
          }
        ),
      ],
    });
  }

  const buffer = writePsd({ width, height, children });
  const blob = new Blob([buffer], { type: "application/octet-stream" });
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "_");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `encarte_validade_${dateStr}_pag_${pageNumber}.psd`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}
