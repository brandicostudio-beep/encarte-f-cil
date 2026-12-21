export interface KvPalettePreset {
  label: string;
  barColor: string;
  barTextColor: string;
  backdropColor: string;
  barFontFamily: string;
  contrastRatio: number;
}

type Rgb = [number, number, number];

function luminance(rgb: Rgb): number {
  const [red, green, blue] = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

async function sampleImageColor(src: string): Promise<Rgb | null> {
  if (!src || typeof document === "undefined") return null;
  try {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = src;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 16;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const top = Math.round(image.naturalHeight * 0.25);
    const height = Math.round(image.naturalHeight * 0.65);
    context.drawImage(image, 0, top, image.naturalWidth, Math.max(1, height), 0, 0, 16, 16);
    const { data } = context.getImageData(0, 0, 16, 16);
    const sums: Rgb = [0, 0, 0];
    let weight = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3] / 255;
      sums[0] += data[i] * alpha;
      sums[1] += data[i + 1] * alpha;
      sums[2] += data[i + 2] * alpha;
      weight += alpha;
    }
    return weight ? (sums.map((sum) => Math.round(sum / weight)) as Rgb) : null;
  } catch {
    return null;
  }
}

export async function sampleImageAreaLuminance(src: string): Promise<number | null> {
  const color = await sampleImageColor(src);
  return color ? luminance(color) : null;
}

export function computeAdaptiveShadowFactor(
  color?: string,
  imageLuminance?: number | null,
): number {
  const hex = color?.match(/^#([0-9a-f]{6})$/i)?.[1];
  const background = hex
    ? luminance([0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16)) as Rgb)
    : imageLuminance;
  return background == null ? 1 : 0.55 + Math.max(0, Math.min(1, background)) * 0.45;
}

export async function analyzeKvPaletteOptionsFromImage(src: string): Promise<KvPalettePreset[]> {
  const color = await sampleImageColor(src);
  if (!color) return [];
  const mix = (target: number, amount: number): Rgb =>
    color.map((channel) => Math.round(channel + (target - channel) * amount)) as Rgb;
  const toHex = (rgb: Rgb) =>
    "#" + rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("");
  const backdropColor = toHex(mix(0, 0.45));
  return [
    { label: "Clara", rgb: mix(255, 0.75) },
    { label: "Escura", rgb: mix(0, 0.45) },
  ].map(({ label, rgb }) => {
    const light = luminance(rgb);
    const blackContrast = (light + 0.05) / 0.05;
    const whiteContrast = 1.05 / (light + 0.05);
    return {
      label,
      barColor: toHex(rgb),
      barTextColor: blackContrast >= whiteContrast ? "#000000" : "#FFFFFF",
      backdropColor,
      barFontFamily: "Inter, system-ui, sans-serif",
      contrastRatio: Math.round(Math.max(blackContrast, whiteContrast) * 10) / 10,
    };
  });
}

export async function analyzeKvPaletteFromImage(src: string): Promise<KvPalettePreset | null> {
  return (await analyzeKvPaletteOptionsFromImage(src))[0] ?? null;
}
