/**
 * Box Família e Box da Marca do Encarte Semanal (somente semanal; não afeta a validade).
 * - Família: mesma marca + mesmo produto em tamanhos diferentes, até 3 itens, todos os códigos,
 *   descrição única e linha de tamanhos ("500ml | 1L | 5L"), fotos do menor para o maior.
 * - Marca: sugerido quando o encarte tem mais de 4 itens do mesmo fornecedor; ocupa um box normal,
 *   mostra o nome da marca e aceita mais de 3 produtos.
 * O layout das fotos é compartilhado entre a prévia e a exportação PNG.
 */
import type { EncarteSemanalProduct, SemanalGroupItem } from "@/types/encarte-semanal";
import {
  cleanPrincipalDescription,
  extractSingleUnitVolumeLabel,
  getNormalizedVolumeAmount,
} from "./encarte-semanal-catalog";

export const SEMANAL_FAMILY_MAX_ITEMS = 3;
export const SEMANAL_BRAND_MAX_ITEMS = 4;
export const SEMANAL_BRAND_BOX_MIN_ITEMS = 5; // "mais de 4 itens do mesmo fornecedor"

const KNOWN_BRANDS = [
  "Q BOA", "YPE", "OMO", "TODDY", "NESCAU", "NESTLE", "OREO", "COMFORT", "DOWNY", "VEJA", "PINHO SOL",
  "SANOL", "MINUANO", "LIMPOL", "BRILHANTE", "TIXAN", "ARIEL", "SURF", "ASSIM", "KAITO", "PALMOLIVE",
  "COLGATE", "SORRISO", "DOVE", "REXONA", "NIVEA", "LUX", "PROTEX", "ALBANY", "PERSONAL", "NEVE",
  "SCOTT", "HUGGIES", "PAMPERS", "MONICA", "BOMBRIL", "SCOTCH BRITE", "SBP", "RAID", "BAYGON",
  "VIGOR", "PIRACANJUBA", "ITALAC", "ITAMBE", "PREDILECTA", "QUERO", "FUGINI", "OLE", "GALLO",
  "ANDORINHA", "LIZA", "SOYA", "PRIMOR", "QUALY", "SADIA", "PERDIGAO", "SEARA", "AURORA", "FRIBOI",
  "COCA COLA", "GUARANA ANTARCTICA", "FANTA", "PEPSI", "DEL VALLE", "MAGUARY", "TANG", "FRESH",
  "PILAO", "MELITTA", "3 CORACOES", "CAFE BRASILEIRO", "CAMIL", "TIO JOAO", "KICALDO", "KNORR", "MAGGI",
  "SAZON", "HELLMANNS", "HEINZ", "QUERO", "ELMA CHIPS", "LACTA", "GAROTO", "BAUDUCCO", "VITARELLA",
  "MARILAN", "PIRAQUE", "ADRIA", "RENATA", "SANTA AMALIA", "DONA BENTA", "FLEISCHMANN", "DR OETKER",
  "LA VIOLETERA", "LA SERENISSIMA", "COCAMAR", "VEMAX", "PEDIGREE", "WHISKAS", "FRISKIES",
];

function norm(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[-–—.]/g, " ")
    .replace(/\bQBOA\b/g, "Q BOA")
    .replace(/\s+/g, " ")
    .trim();
}

/** Marca do produto: lista conhecida e, na falta, última palavra significativa do nome-base. */
export function extractSemanalBrand(description: string): string {
  const n = ` ${norm(description)} `;
  const known = KNOWN_BRANDS.filter((b) => n.includes(` ${b} `)).sort((a, b) => b.length - a.length)[0];
  if (known) return known;
  const base = norm(cleanPrincipalDescription(description)).split(" ").filter((w) => w.length > 1 && !/^\d/.test(w));
  return base.at(-1) || "";
}

/** Chave do "mesmo produto" sem tamanho/embalagem (ex.: "AGUA SANITARIA Q BOA"). */
export function semanalFamilyKey(description: string): string {
  return norm(cleanPrincipalDescription(description));
}

export function semanalSizeAmount(description: string): number {
  return getNormalizedVolumeAmount(description);
}

/** "500ML" -> "500ml", "1L" -> "1L", "1.5L" -> "1,5L", "1KG" -> "1kg". */
export function formatSemanalSizeLabel(description: string): string {
  const v = extractSingleUnitVolumeLabel(description);
  if (!v) return "";
  const m = v.match(/^(\d+(?:\.\d+)?)(ML|L|KG|G)$/);
  if (!m) return v;
  const num = m[1].replace(".", ",");
  return `${num}${m[2] === "L" ? "L" : m[2].toLowerCase()}`;
}

export function sortSemanalGroupBySize<T extends { description: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => semanalSizeAmount(a.description) - semanalSizeAmount(b.description));
}

export type SemanalFamilyCheck = { ok: true } | { ok: false; reason: string };

/** Valida a entrada de um novo item no Box Família: mesma marca e no máximo 3 itens. */
export function canAddToSemanalFamily(items: SemanalGroupItem[], candidate: SemanalGroupItem): SemanalFamilyCheck {
  if (items.some((i) => i.code.trim() === candidate.code.trim())) return { ok: false, reason: "Esse código já está no box." };
  if (items.length >= SEMANAL_FAMILY_MAX_ITEMS) return { ok: false, reason: "O Box Família aceita no máximo 3 produtos." };
  const first = items[0];
  if (first) {
    const brandA = extractSemanalBrand(first.description);
    const brandB = extractSemanalBrand(candidate.description);
    if (brandA && brandB && brandA !== brandB) {
      return { ok: false, reason: `Marca diferente (${brandB}). O Box Família só aceita a marca ${brandA}.` };
    }
  }
  return { ok: true };
}

/** Sugere os outros tamanhos da mesma marca e do mesmo produto. */
export function findSemanalFamilySizes(
  target: { code: string; description: string },
  catalog: Array<{ code: string; description: string; image?: string }>,
  limit = 8
): Array<{ code: string; description: string; image?: string }> {
  const key = semanalFamilyKey(target.description);
  const brand = extractSemanalBrand(target.description);
  if (!key) return [];
  const seen = new Set([target.code.trim()]);
  const out: Array<{ code: string; description: string; image?: string }> = [];
  for (const item of catalog) {
    const code = (item.code || "").trim();
    if (!code || seen.has(code)) continue;
    if (semanalFamilyKey(item.description) !== key) continue;
    if (brand && extractSemanalBrand(item.description) !== brand) continue;
    seen.add(code);
    out.push(item);
    if (out.length >= limit) break;
  }
  return sortSemanalGroupBySize(out);
}

/** Monta os campos de um Box Família a partir dos itens (ordena do menor para o maior). */
export function buildSemanalFamilyFields(items: SemanalGroupItem[]): Pick<
  EncarteSemanalProduct,
  "boxKind" | "groupItems" | "description" | "sizesLabel" | "brandName" | "code" | "image" | "isPrincipal"
> {
  const sorted = sortSemanalGroupBySize(items).slice(0, SEMANAL_FAMILY_MAX_ITEMS);
  const first = sorted[0];
  const sizes = [...new Set(sorted.map((i) => formatSemanalSizeLabel(i.description)).filter(Boolean))];
  return {
    boxKind: "familia",
    groupItems: sorted,
    description: first ? cleanPrincipalDescription(first.description) : "",
    sizesLabel: sizes.join(" | "),
    brandName: first ? extractSemanalBrand(first.description) : "",
    code: first?.code || "",
    image: first?.image,
    isPrincipal: false,
  };
}

export function formatSemanalBrandDescription(brand: string): string {
  const clean = (brand || "").trim().toUpperCase();
  if (!clean) return "PRODUTOS SELECIONADOS";
  if (clean.startsWith("PRODUTOS SELECIONADOS")) return clean;
  return `PRODUTOS SELECIONADOS ${clean}`;
}

export function buildSemanalBrandFields(brand: string, items: SemanalGroupItem[]): Pick<
  EncarteSemanalProduct,
  "boxKind" | "groupItems" | "description" | "sizesLabel" | "brandName" | "code" | "image" | "isPrincipal"
> {
  const cleanBrand = (brand || "").trim().toUpperCase();
  const limited = items.slice(0, SEMANAL_BRAND_MAX_ITEMS);
  return {
    boxKind: "marca",
    groupItems: limited,
    description: formatSemanalBrandDescription(cleanBrand),
    sizesLabel: undefined,
    brandName: cleanBrand,
    code: limited[0]?.code || "",
    image: limited[0]?.image,
    isPrincipal: false,
  };
}

/** Códigos exibidos na barra do box agrupado (somente Box Família; Box da Marca exibe só descrição). */
export function semanalGroupCodes(product: EncarteSemanalProduct): string[] {
  if (product.boxKind === "marca") return [];
  return (product.groupItems || []).map((i) => i.code.trim()).filter(Boolean);
}

/** Encontra outros produtos normais do encarte que pertencem à marca informada. */
export function findMatchingBrandProducts(
  brand: string,
  products: EncarteSemanalProduct[],
  excludeId?: string
): EncarteSemanalProduct[] {
  const targetBrand = norm(brand.replace(/^PRODUTOS SELECIONADOS\s+/i, ""));
  if (!targetBrand) return [];
  return products.filter((p) => {
    if (p.id === excludeId || p.boxKind || p.included === false) return false;
    const detected = extractSemanalBrand(p.description || "");
    if (detected === targetBrand) return true;
    return ` ${norm(p.description || "")} `.includes(` ${targetBrand} `);
  });
}

/** Linhas de código para a barra: até 3 linhas; com muitos códigos agrupa 2 por linha. */
export function semanalGroupCodeLines(codes: string[]): { lines: string[]; fontSize: number } {
  if (codes.length <= 1) return { lines: codes, fontSize: 15 };
  if (codes.length === 2) return { lines: codes, fontSize: 13 };
  if (codes.length === 3) return { lines: codes, fontSize: 11 };
  const lines: string[] = [];
  for (let i = 0; i < codes.length; i += 2) lines.push(codes.slice(i, i + 2).join(" "));
  return { lines: lines.slice(0, 3), fontSize: 9 };
}

export interface SemanalBrandSuggestion {
  brand: string;
  products: EncarteSemanalProduct[];
}

/** Marcas com mais de 4 itens (normais) no mesmo encarte. */
export function detectSemanalBrandSuggestions(products: EncarteSemanalProduct[]): SemanalBrandSuggestion[] {
  const map = new Map<string, EncarteSemanalProduct[]>();
  for (const p of products) {
    if (p.included === false || p.boxKind) continue;
    const brand = extractSemanalBrand(p.description);
    if (!brand) continue;
    map.set(brand, [...(map.get(brand) || []), p]);
  }
  return [...map.entries()]
    .filter(([, list]) => list.length >= SEMANAL_BRAND_BOX_MIN_ITEMS)
    .map(([brand, list]) => ({ brand, products: list }));
}

export interface SemanalRect { x: number; y: number; width: number; height: number }

/**
 * Layout das fotos de um box agrupado. Família: lado a lado, alinhadas pela base, altura proporcional
 * ao tamanho. Marca: fotos reduzidas para caber (2 fileiras acima de 4 itens).
 */
export function computeSemanalGroupLayout(params: {
  kind: "familia" | "marca";
  boxX?: number;
  boxWidth: number;
  photoAreaHeight: number;
  barY: number;
  aspects: number[];
  amounts: number[];
  scale?: number;
  transforms?: Array<{ x: number; y: number; scale: number } | undefined>;
}): SemanalRect[] {
  const { kind, boxX = 0, boxWidth, photoAreaHeight, barY, aspects, amounts, transforms = [] } = params;
  const n = aspects.length;
  if (!n) return [];
  const rawScale = params.scale ?? 1;
  const baseScale = rawScale > 10 ? rawScale / 100 : rawScale || 1;
  const availableW = Math.max(20, boxWidth - 16);
  const availableH = Math.max(20, photoAreaHeight - 12);
  const bottom = barY - 2;
  const rows = kind === "marca" && n > 4 ? 2 : 1;
  const perRow = Math.ceil(n / rows);
  const maxAmount = Math.max(...amounts, 0);
  const rowH = rows === 2 ? availableH * 0.62 : availableH;

  // Fator de altura fiel à volumetria (raiz cúbica) para Família e Marca
  const sizeFactors = aspects.map((_, i) => {
    if (maxAmount <= 0) return 1;
    if (amounts[i] > 0) return 0.45 + 0.55 * Math.cbrt(amounts[i] / maxAmount);
    return 0.82;
  });

  const rects: SemanalRect[] = new Array(n);

  for (let row = 0; row < rows; row++) {
    const start = row === 0 ? 0 : perRow;
    const end = row === 0 ? Math.min(perRow, n) : n;
    const indices = Array.from({ length: end - start }, (_, k) => start + k);
    if (!indices.length) continue;

    // Calcula largura ideal com altura proporcional e aplica escala uniforme na fileira
    // para que embalagens mais largas (ex: 2L com alça) nunca fiquem menores que 1L/500ml.
    const ideals = indices.map((i) => {
      const aspect = aspects[i] > 0 && isFinite(aspects[i]) ? aspects[i] : 1;
      const h = rowH * sizeFactors[i];
      const w = h * aspect;
      return { i, h, w };
    });

    const totalIdealW = ideals.reduce((acc, it) => acc + it.w, 0);
    const maxRowW = availableW * 1.1;
    const rowFit = totalIdealW > maxRowW ? maxRowW / totalIdealW : 1;

    const fitted = ideals.map((it) => ({
      i: it.i,
      h: it.h * rowFit,
      w: it.w * rowFit,
    }));

    const totalFittedW = fitted.reduce((acc, it) => acc + it.w, 0) || 1;
    let cumW = 0;
    const rowBottom = rows === 2 && row === 0 ? bottom - availableH * 0.34 : bottom;

    for (const item of fitted) {
      const t = transforms[item.i];
      const s = baseScale * (t?.scale ?? 1);
      const w = item.w * s;
      const h = item.h * s;
      const centerX = boxX + 8 + ((cumW + item.w / 2) / totalFittedW) * availableW;
      cumW += item.w;
      rects[item.i] = {
        x: centerX - w / 2 + (t?.x ?? 0),
        y: rowBottom - h + (t?.y ?? 0),
        width: w,
        height: h,
      };
    }
  }

  return rects;
}
