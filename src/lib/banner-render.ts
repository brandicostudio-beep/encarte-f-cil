import { BANNER_FORMATS, bannerFooter, podiumZoneFromRect, type BannerDocument, type BannerLayer, type NeonTone, type PodiumZonePct } from './banner-editor';
const imageCache = new Map<string, Promise<HTMLImageElement>>();
const cutoutCache = new Map<string, string>();
export function loadBannerImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src); if (cached) return cached;
  const result = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img); img.onerror = () => { imageCache.delete(src); reject(new Error('Não foi possível abrir a foto. Envie o arquivo PNG ou escolha outra foto.')); }; img.src = src;
  }); imageCache.set(src, result); return result;
}
function palette() {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(`--banner-${name}`).trim();
  return { ink: get('ink'), paper: get('paper'), edge: get('edge'), red: get('neon-red'), cyan: get('neon-cyan'), gold: get('neon-gold'), green: get('neon-green'), pink: get('neon-pink') };
}
function fittedText(ctx: CanvasRenderingContext2D, text: string, width: number, size: number, x: number, y: number, neon?: string) {
  ctx.font = `900 ${size}px Barlow, sans-serif`;
  while (size > 6 && ctx.measureText(text).width > width) { size -= 1; ctx.font = `900 ${size}px Barlow, sans-serif`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (neon) {
    const colors = palette();
    ctx.save(); ctx.lineJoin = 'round';
    ctx.fillStyle = colors.edge; ctx.fillText(text, x + size * .035, y + size * .06);
    ctx.shadowColor = neon; ctx.shadowBlur = size * .35; ctx.strokeStyle = neon; ctx.lineWidth = Math.max(1.5, size * .055);
    ctx.strokeText(text, x, y); ctx.shadowBlur = size * .12; ctx.strokeText(text, x, y);
    ctx.shadowBlur = 0; ctx.lineWidth = Math.max(.65, size * .014); ctx.strokeStyle = colors.paper; ctx.strokeText(text, x, y);
    ctx.restore();
  } else { ctx.fillStyle = palette().paper; ctx.fillText(text, x, y); }
}
export function drawBannerNeon(ctx: CanvasRenderingContext2D, layer: Pick<BannerLayer, 'x'|'y'|'width'|'height'|'text'|'subtitle'|'tone'>) {
  const colors = palette(); const neon = colors[layer.tone]; const { x, y, width: w, height: h } = layer;
  ctx.save(); ctx.fillStyle = colors.ink; ctx.strokeStyle = colors.edge; ctx.lineWidth = Math.max(2, w * .012);
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, w * .022); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = neon; ctx.lineWidth = Math.max(2, w * .007); ctx.shadowColor = neon; ctx.shadowBlur = w * .045;
  ctx.beginPath(); ctx.roundRect(x + w * .018, y + h * .04, w * .964, h * .92, w * .017); ctx.stroke(); ctx.stroke();
  ctx.shadowBlur = 0;
  fittedText(ctx, layer.text.toUpperCase(), w * .88, h * (layer.subtitle ? .34 : .38), x + w / 2, y + h * (layer.subtitle ? .38 : .5), neon);
  if (layer.subtitle) fittedText(ctx, layer.subtitle.toUpperCase(), w * .86, h * .21, x + w / 2, y + h * .74, neon);
  ctx.restore();
}
// Text is flattened in the provided templates: replace only plaque interiors and footer, not the headline or podium.
const PLATES = {
  home: { x: 936, y: 196, width: 360, height: 122 },
  mobile: { x: 223, y: 281, width: 172, height: 53 },
  story: { x: 218, y: 1470, width: 640, height: 215 },
};
function drawPlate(ctx: CanvasRenderingContext2D, doc: BannerDocument) {
  if (doc.format === 'encarte' || !doc.replaceTemplateText) return;
  const box = PLATES[doc.format]; const colors = palette();
  ctx.fillStyle = colors.ink; ctx.fillRect(box.x, box.y, box.width, box.height);
  if (!doc.plateEnabled) return;
  const neon = colors[doc.plateTone];
  fittedText(ctx, doc.plateTitle.toUpperCase(), box.width * .95, box.height * .36, box.x + box.width / 2, box.y + box.height * .29);
  fittedText(ctx, doc.plateSubtitle.toUpperCase(), box.width * .95, box.height * .43, box.x + box.width / 2, box.y + box.height * .73, neon);
}
export async function renderBanner(doc: BannerDocument, target?: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  const size = BANNER_FORMATS[doc.format]; const canvas = target ?? document.createElement('canvas');
  const background = doc.background ? await loadBannerImage(doc.background) : null;
  const photos = await Promise.all(doc.layers.map(async layer => layer.kind === 'photo' && layer.visible ? loadBannerImage(layer.src) : null));
  canvas.width = size.width; canvas.height = size.height;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Não foi possível preparar a imagem.');
  ctx.clearRect(0, 0, size.width, size.height);
  if (background) ctx.drawImage(background, 0, 0, size.width, size.height);
  drawPlate(ctx, doc);
  if (doc.format === 'story' && doc.replaceTemplateText) {
    ctx.fillStyle = palette().ink; ctx.fillRect(0, 1795, size.width, 125);
    if (doc.footerEnabled) bannerFooter(doc.start, doc.end).toUpperCase().split('\n').forEach((line, index) => fittedText(ctx, line, 980, 24, 540, 1840 + index * 33));
  }
  doc.layers.forEach((layer, index) => {
    if (!layer.visible) return;
    if (layer.kind === 'neon') { drawBannerNeon(ctx, layer); return; }
    const photo = photos[index]; if (!photo) return;
    ctx.save();
    if (layer.flip) { ctx.translate(layer.x + layer.width, layer.y); ctx.scale(-1, 1); ctx.drawImage(photo, 0, 0, layer.width, layer.height); }
    else ctx.drawImage(photo, layer.x, layer.y, layer.width, layer.height);
    ctx.restore();
  });
  return canvas;
}
export function bannerBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('É necessário enviar a foto como arquivo para exportar.')), 'image/png'));
}
export function bannerFileDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.')); reader.readAsDataURL(file); });
}
export async function removeBannerBackground(src: string, progress?: (value: string) => void): Promise<string> {
  const cached = cutoutCache.get(src); if (cached) return cached;
  const img = await loadBannerImage(src);
  const canvas = document.createElement('canvas'); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Recorte indisponível.'); ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let hasTransparent = false;
  for (let i = 3; i < pixels.length; i += 4) if ((pixels[i] ?? 255) < 12) { hasTransparent = true; break; }
  if (hasTransparent) { const result = await trimBannerPhoto(src); cutoutCache.set(src, result); return result; }
  const original = await bannerBlob(canvas);
  const { removeBackground } = await import('@imgly/background-removal');
  const result = await removeBackground(original, { model: 'isnet_quint8', device: 'cpu', proxyToWorker: false,
    progress: (_key, current, total) => progress?.(`Preparando recorte ${Math.round(current / Math.max(total, 1) * 100)}%`) });
  const resultSrc = await bannerFileDataUrl(result);
  const trimmed = await trimBannerPhoto(resultSrc); cutoutCache.set(src, trimmed); return trimmed;
}
export async function trimBannerPhoto(src: string): Promise<string> {
  const img = await loadBannerImage(src); const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d'); if (!ctx) return src; ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let left = canvas.width, right = -1, top = canvas.height, bottom = -1;
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    if ((data[(y * canvas.width + x) * 4 + 3] ?? 0) < 12) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right < left) throw new Error('O recorte não encontrou o produto. A foto original foi mantida.');
  const output = document.createElement('canvas'); output.width = right - left + 1; output.height = bottom - top + 1;
  output.getContext('2d')?.drawImage(canvas, left, top, output.width, output.height, 0, 0, output.width, output.height);
  return output.toDataURL('image/png');
}
export async function renderNeonFile(text: string, subtitle: string, tone: NeonTone): Promise<Blob> {
  await document.fonts.ready; const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 400;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Selo indisponível.');
  drawBannerNeon(ctx, { text, subtitle, tone, x: 30, y: 30, width: 940, height: 340 }); return bannerBlob(canvas);
}
export function downloadBanner(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/**
 * Lê os espaços da arte de fundo (KV) procurando a superfície horizontal do pódio
 * na metade inferior do banner (linhas com maior concentração de bordas horizontais).
 */
export async function detectPodiumZoneFromImage(src: string): Promise<PodiumZonePct | null> {
  try {
    const img = await loadBannerImage(src);
    const w = 240;
    const h = Math.max(60, Math.round((w * img.naturalHeight) / Math.max(1, img.naturalWidth)));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    const startY = Math.floor(h * 0.40);
    const endY = Math.floor(h * 0.94);
    const startX = Math.floor(w * 0.25);
    const endX = Math.floor(w * 0.95);

    let bestRow = Math.floor(h * 0.72);
    let bestRowScore = -1;
    let bestSpanStart = startX;
    let bestSpanEnd = endX;

    for (let y = startY; y < endY - 1; y++) {
      let rowScore = 0;
      let minActiveX = w;
      let maxActiveX = 0;
      for (let x = startX; x < endX; x++) {
        const idxTop = (y * w + x) * 4;
        const idxBot = ((y + 1) * w + x) * 4;
        const diff =
          Math.abs(data[idxTop] - data[idxBot]) +
          Math.abs(data[idxTop + 1] - data[idxBot + 1]) +
          Math.abs(data[idxTop + 2] - data[idxBot + 2]);
        if (diff > 32) {
          rowScore += diff;
          minActiveX = Math.min(minActiveX, x);
          maxActiveX = Math.max(maxActiveX, x);
        }
      }
      if (rowScore > bestRowScore && maxActiveX - minActiveX > w * 0.16) {
        bestRowScore = rowScore;
        bestRow = y;
        bestSpanStart = minActiveX;
        bestSpanEnd = maxActiveX;
      }
    }

    if (bestRowScore <= 0) return null;
    const rectY = Math.max(h * 0.40, bestRow - h * 0.08);
    const rectH = Math.min(h * 0.22, h - rectY - 2);
    return podiumZoneFromRect(bestSpanStart, rectY, bestSpanEnd - bestSpanStart, rectH, w, h);
  } catch {
    return null;
  }
}
