/**
 * Parser de Planilha para o Encarte Semanal (.xlsx e .csv)
 * Identifica colunas pelo cabeçalho sem depender da ordem.
 * Ignora colunas desnecessárias (preço, validade, estoque, etc.).
 * Gera avisos para códigos vazios e duplicados sem criar produtos em branco.
 * Se a descrição estiver vazia, busca a descrição no acompanhamento quando houver.
 */

import type {
  EncarteSemanalProduct,
  EncarteSemanalImportResult,
} from "@/types/encarte-semanal";
import { normalizeHeader } from "./spreadsheet-parser";
import { correctPortugueseSpelling } from "./pt-br-spellcheck";
import { getActiveSnapshot } from "./painel-validade-storage";
import {
  buildPrincipalDescriptionWithVolumes,
  cleanPrincipalDescription,
  extractSingleUnitVolumeLabel,
  fetchCescomProductOnline,
  findBestPrincipalVariationOnline,
  findSemanalVariations,
  isNonFoodSemanalProduct,
  lookupProductByCode,
  parseVolumeToBaseAmount,
} from "./encarte-semanal-catalog";

export function parseBooleanFlag(val: any): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val === 1;
  if (!val) return false;
  const s = String(val).trim().toLowerCase();
  return (
    s === "sim" ||
    s === "s" ||
    s === "true" ||
    s === "1" ||
    s === "x" ||
    s === "principal" ||
    s === "yes" ||
    s === "y"
  );
}

/**
 * Normaliza código de produto (remove espaços, pontos e zeros à esquerda desnecessários)
 */
export function normalizeProductCode(rawCode: any): string {
  if (rawCode === null || rawCode === undefined) return "";
  const str = String(rawCode).trim();
  // Se for notação científica (ex: 2.4657e4), converte para número
  if (/^[0-9]+(\.[0-9]+)?e[+-]?[0-9]+$/i.test(str)) {
    const num = Number(str);
    if (!isNaN(num)) return String(Math.round(num));
  }
  return str;
}

/**
 * Busca descrição já existente no acompanhamento / snapshot da Rotina 8230 para o mesmo código.
 */
export function findKnownDescriptionFromAcompanhamento(code: string): string | undefined {
  if (!code) return undefined;
  try {
    const snapshot = getActiveSnapshot();
    if (snapshot && snapshot.lotes) {
      const cleanTarget = code.trim().toLowerCase();
      const found = snapshot.lotes.find(
        (l) => l.codprod && l.codprod.trim().toLowerCase() === cleanTarget
      );
      if (found && found.descricao && found.descricao.trim()) {
        return found.descricao.trim();
      }
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

/**
 * Lê o arquivo (.xlsx ou .csv) e converte em EncarteSemanalProduct[]
 */
export async function parseEncarteSemanalSpreadsheet(
  file: File | ArrayBuffer,
  fileName = "planilha.xlsx"
): Promise<EncarteSemanalImportResult> {
  const XLSX = await import("xlsx");
  let buffer: ArrayBuffer;

  if (
    file instanceof ArrayBuffer ||
    Object.prototype.toString.call(file) === "[object ArrayBuffer]"
  ) {
    buffer = file as ArrayBuffer;
  } else if (ArrayBuffer.isView(file)) {
    buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  } else if (typeof (file as any)?.arrayBuffer === "function") {
    buffer = await (file as File).arrayBuffer();
    fileName = (file as File).name;
  } else {
    buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = reject;
      reader.readAsArrayBuffer(file as File);
    });
    if ((file as File).name) {
      fileName = (file as File).name;
    }
  }

  const isCsv = fileName.toLowerCase().endsWith(".csv");
  const workbook = XLSX.read(buffer, {
    type: "array",
    cellDates: false,
    raw: true,
    ...(isCsv ? { codepage: 65001 } : {}),
  });

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName || !workbook.Sheets[firstSheetName]) {
    return {
      success: false,
      products: [],
      warnings: ["A planilha está vazia ou sem abas válidas."],
      errors: ["Planilha sem dados."],
      totalRows: 0,
      validRows: 0,
    };
  }

  const worksheet = workbook.Sheets[firstSheetName];
  const matrix: any[][] = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    raw: true,
    defval: "",
  });

  if (matrix.length === 0) {
    return {
      success: false,
      products: [],
      warnings: ["Nenhum registro encontrado na planilha."],
      errors: ["Planilha sem linhas de produtos."],
      totalRows: 0,
      validRows: 0,
    };
  }

  // Detecta a linha real do cabeçalho (suporta linha 1 de título como "Ação dia 09 a 14 de Novembro")
  let headerRowIndex = 0;
  for (let r = 0; r < Math.min(10, matrix.length); r++) {
    const cells = (matrix[r] || []).map((c) => normalizeHeader(String(c || "")));
    const hasCodeCol = cells.some(
      (n) =>
        n === "codprod" ||
        n === "cod" ||
        n === "codigo" ||
        n === "código" ||
        n === "cod_prod" ||
        n === "cod_produto" ||
        n === "sku"
    );
    const hasDescCol = cells.some(
      (n) =>
        n === "produto" ||
        n === "descricao" ||
        n === "descrição" ||
        n === "descprod" ||
        n === "nome"
    );
    if (hasCodeCol || hasDescCol) {
      headerRowIndex = r;
      break;
    }
  }

  const headerCells = (matrix[headerRowIndex] || []).map((c, idx) => {
    const text = String(c || "").trim();
    return text || `__EMPTY_${idx}`;
  });
  const rows: any[] = matrix.slice(headerRowIndex + 1).map((rowArr) => {
    const obj: Record<string, any> = {};
    headerCells.forEach((key, idx) => {
      obj[key] = rowArr?.[idx] ?? "";
    });
    return obj;
  });

  if (rows.length === 0) {
    return {
      success: false,
      products: [],
      warnings: ["Nenhum registro encontrado na planilha."],
      errors: ["Planilha sem linhas de produtos."],
      totalRows: 0,
      validRows: 0,
    };
  }

  const sampleRow = rows[0] || {};
  const headerKeys = Object.keys(sampleRow);

  // 1. Identificar coluna do Código
  const codeKey =
    headerKeys.find((k) => {
      const n = normalizeHeader(k);
      return (
        n === "codprod" ||
        n === "cod" ||
        n === "codigo" ||
        n === "cód" ||
        n === "código" ||
        n === "cod_prod" ||
        n === "cod_produto" ||
        n === "id" ||
        n === "sku" ||
        n === "referencia" ||
        n === "ref"
      );
    }) ||
    headerKeys.find((k) => {
      const n = normalizeHeader(k);
      return n.includes("cod") || n.includes("cód");
    }) ||
    headerKeys[0];

  // 2. Identificar coluna da Descrição
  const descKey =
    headerKeys.find((k) => {
      const n = normalizeHeader(k);
      return (
        n === "descricao" ||
        n === "descrição" ||
        n === "desc" ||
        n === "descprod" ||
        n === "produto" ||
        n === "nome" ||
        n === "nome_produto" ||
        n === "titulo"
      );
    }) ||
    headerKeys.find((k) => {
      const n = normalizeHeader(k);
      return n.includes("desc") || n.includes("prod");
    }) ||
    headerKeys[1];

  // 3. Identificar coluna de Limite opcional (ex: "LIMITE: 1000CX")
  const limitKey = headerKeys.find((k) => {
    const n = normalizeHeader(k);
    return n.includes("limit") || n.includes("faixa");
  });

  // 4. Identificar coluna de Principal opcional (ex: "Principal", "Destaque", "Flag", "Obs")
  const principalKey = headerKeys.find((k) => {
    const n = normalizeHeader(k);
    return (
      n.includes("principal") ||
      n.includes("destaque") ||
      n.includes("master") ||
      n === "flag"
    );
  });

  const obsKey = headerKeys.find((k) => {
    const n = normalizeHeader(k);
    return n === "obs" || n.includes("observa");
  });

  // 5. Identificar coluna de Categoria/Departamento opcional (Alimento vs Limpeza/Higiene)
  const categoryKey = headerKeys.find((k) => {
    const n = normalizeHeader(k);
    return (
      n.includes("categ") ||
      n.includes("depart") ||
      n.includes("grupo") ||
      n.includes("setor") ||
      n === "tipo"
    );
  });

  const warnings: string[] = [];
  const errors: string[] = [];
  const rawParsed: Array<EncarteSemanalProduct & { _category?: string }> = [];
  const seenCodes = new Set<string>();

  rows.forEach((row, index) => {
    const rowNumber = index + headerRowIndex + 2; // Linha humana considerando cabeçalho detectado
    const rawCode = row[codeKey];
    let code = normalizeProductCode(rawCode);
    let description = String(row[descKey] || "").trim();
    const obsText = obsKey && row[obsKey] ? String(row[obsKey]).trim() : "";
    const hasPrincipalCellText = Object.values(row).some((val) =>
      /^(item\s+|produto\s+)?principal$/i.test(String(val ?? "").trim())
    );
    const isPrincipalFlag =
      (principalKey ? parseBooleanFlag(row[principalKey]) : false) ||
      /\bprincipal\b/i.test(obsText) ||
      hasPrincipalCellText;
    const limitFromLimitCol = limitKey && row[limitKey] ? String(row[limitKey]).trim() : "";
    const limitFromObs =
      !limitFromLimitCol && /limite\s*[:\-]?\s*(.+)/i.test(obsText)
        ? obsText.replace(/^.*limite\s*[:\-]?\s*/i, "").trim().toUpperCase()
        : "";
    const limit = limitFromLimitCol || limitFromObs || undefined;
    const category = categoryKey && row[categoryKey] ? String(row[categoryKey]).trim() : undefined;

    // Se ambos estão vazios, ignora
    if (!code && !description) {
      warnings.push(`Linha ${rowNumber} ignorada: Código de produto e descrição vazios.`);
      return;
    }

    // Validação 1.1: Ignorar linha de cabeçalho duplicada (ex: linha onde código é "Codprod", "Código", etc.)
    const lowerCode = code.toLowerCase().trim();
    const isHeaderRow =
      lowerCode === "codprod" ||
      lowerCode === "codigo" ||
      lowerCode === "código" ||
      lowerCode === "cod" ||
      lowerCode === "cód" ||
      lowerCode === "sku" ||
      lowerCode === "id" ||
      lowerCode === "referencia" ||
      lowerCode === "ref";

    if (isHeaderRow) {
      return;
    }

    // Se for linha explicitamente marcada como Principal pelo cabeçalho ou observação
    if (isPrincipalFlag) {
      const originalCode = code;
      if (!description && code) {
        description =
          findKnownDescriptionFromAcompanhamento(code) ||
          lookupProductByCode(code)?.description ||
          "";
      }
      const originalDescription = description;
      const vol = extractSingleUnitVolumeLabel(originalDescription);
      const cleanDesc = originalDescription
        ? buildPrincipalDescriptionWithVolumes(originalDescription, [vol])
        : "";

      rawParsed.push({
        id: `semanal_${originalCode || "principal"}_${index}`,
        code: "",
        description: cleanDesc,
        isPrincipal: true,
        duplicatePhoto: true,
        limit,
        scale: 1.05,
        scale2: 1.05,
        offsetX: 0,
        offsetY: 0,
        overlapY: 8,
        included: true,
        originalCode,
        originalDescription,
        _category: category,
      });
      return;
    }

    // Validação 1: Código vazio para linhas normais
    if (!code) {
      warnings.push(`Linha ${rowNumber} ignorada: Código de produto vazio ou não informado.`);
      return;
    }

    // Validação 2: Código duplicado (apenas para itens normais com código preenchido)
    if (seenCodes.has(code.toLowerCase())) {
      warnings.push(
        `Código duplicado "${code}" detectado na linha ${rowNumber}. Apenas a primeira ocorrência foi incluída.`
      );
      return;
    }
    seenCodes.add(code.toLowerCase());

    const originalCode = code;
    const originalDescription = description;

    if (!description) {
      const fallbackDesc = findKnownDescriptionFromAcompanhamento(code);
      if (fallbackDesc) {
        description = fallbackDesc;
      } else {
        const lookedUp = lookupProductByCode(code);
        if (lookedUp && lookedUp.description && !lookedUp.description.startsWith("PRODUTO ")) {
          description = lookedUp.description;
        } else {
          description = `PRODUTO ${code}`;
          warnings.push(
            `Código ${code} na linha ${rowNumber} está sem descrição. Usando "${description}".`
          );
        }
      }
    }

    rawParsed.push({
      id: `semanal_${originalCode}_${index}`,
      code,
      description: correctPortugueseSpelling(description),
      isPrincipal: false,
      duplicatePhoto: true,
      limit,
      scale: 1.15,
      offsetX: 0,
      offsetY: 0,
      overlapY: 8,
      included: true,
      originalCode,
      originalDescription,
      _category: category,
    });
  });

  // Agrupamento inteligente de Principais da mesma família/marca (mesmo volume ou volumes diferentes ex: 500ML/2L)
  const products: Array<EncarteSemanalProduct & { _category?: string }> = [];
  const principalGroups = new Map<string, Array<EncarteSemanalProduct & { _category?: string }>>();
  const consumedIndices = new Set<number>();

  rawParsed.forEach((p, idx) => {
    if (!p.isPrincipal) return;
    const baseKey = cleanPrincipalDescription(p.originalDescription || p.description);
    if (!baseKey || baseKey.length < 3) return;
    const group = principalGroups.get(baseKey) || [];
    group.push(p);
    principalGroups.set(baseKey, group);
    consumedIndices.add(idx);
  });

  const mergedPrincipalByFirstKey = new Map<string, EncarteSemanalProduct & { _category?: string }>();
  for (const [baseKey, group] of principalGroups.entries()) {
    if (group.length >= 2) {
      const sortedByVol = [...group].sort(
        (a, b) =>
          parseVolumeToBaseAmount(extractSingleUnitVolumeLabel(a.originalDescription || a.description)) -
          parseVolumeToBaseAmount(extractSingleUnitVolumeLabel(b.originalDescription || b.description))
      );
      const first = sortedByVol[0];
      const second = sortedByVol[sortedByVol.length - 1];
      const vol1 = extractSingleUnitVolumeLabel(first.originalDescription || first.description);
      const vol2 = extractSingleUnitVolumeLabel(second.originalDescription || second.description);
      const mergedDesc = buildPrincipalDescriptionWithVolumes(
        first.originalDescription || first.description,
        [vol1, vol2]
      );
      const amt1 = parseVolumeToBaseAmount(vol1);
      const amt2 = parseVolumeToBaseAmount(vol2);
      const hasDiffVol = amt1 > 0 && amt2 > 0 && amt1 !== amt2;

      mergedPrincipalByFirstKey.set(baseKey, {
        ...first,
        code: "",
        description: mergedDesc,
        secondaryCode: second.originalCode || second.code || undefined,
        duplicatePhoto: false,
        scale: hasDiffVol ? 0.84 : 1.0,
        scale2: hasDiffVol ? 1.22 : 1.0,
      });
    } else if (group.length === 1) {
      const single = group[0];
      const origDesc = single.originalDescription || single.description;
      const origCode = single.originalCode || single.code;
      const vol = extractSingleUnitVolumeLabel(origDesc);
      const vars = findSemanalVariations(origDesc, origCode);
      const sameVolVar = vars.find(
        (v) => extractSingleUnitVolumeLabel(v.description) === vol && v.code !== origCode
      );
      const bestVar = sameVolVar || vars[0];
      mergedPrincipalByFirstKey.set(baseKey, {
        ...single,
        code: "",
        description: buildPrincipalDescriptionWithVolumes(origDesc, [vol]),
        secondaryCode: bestVar?.code || single.secondaryCode,
        secondaryImage: bestVar?.image || single.secondaryImage,
        duplicatePhoto: bestVar?.image || single.secondaryImage ? false : true,
      });
    }
  }

  const emittedPrincipalKeys = new Set<string>();
  rawParsed.forEach((p, idx) => {
    if (!consumedIndices.has(idx)) {
      products.push(p);
      return;
    }
    const baseKey = cleanPrincipalDescription(p.originalDescription || p.description);
    if (emittedPrincipalKeys.has(baseKey)) return;
    emittedPrincipalKeys.add(baseKey);
    const merged = mergedPrincipalByFirstKey.get(baseKey);
    if (merged) products.push(merged);
  });

  // Se houver produtos sem descrição preenchida na planilha, tenta buscar automaticamente do site https://www.cescom.com.br/
  const missingDescProds = products.filter(
    (p) => !p.description || p.description.startsWith("PRODUTO ")
  );
  if (missingDescProds.length > 0) {
    try {
      await Promise.all(
        missingDescProds.slice(0, 20).map(async (p) => {
          const online = await fetchCescomProductOnline(p.originalCode || p.code);
          if (online && online.description && !online.description.startsWith("PRODUTO ")) {
            if (p.isPrincipal) {
              p.originalDescription = online.description;
              const vol = extractSingleUnitVolumeLabel(online.description);
              p.description = buildPrincipalDescriptionWithVolumes(online.description, [vol]);
            } else {
              p.description = online.description;
            }
            if (!p.image && online.image) {
              p.image = online.image;
            }
          }
        })
      );
    } catch {}
  }

  // Para itens Principais que ainda não têm 2ª foto de variação, busca automaticamente em 2º plano no site Cescom
  const principalsMissingVar = products.filter(
    (p) =>
      p.isPrincipal &&
      !p.secondaryImage &&
      !p.secondaryCode &&
      (p.originalDescription || p.description)
  );
  if (principalsMissingVar.length > 0) {
    try {
      await Promise.all(
        principalsMissingVar.slice(0, 12).map(async (p) => {
          const origDesc = p.originalDescription || p.description;
          const origCode = p.originalCode || p.code || "";
          const bestVar = await findBestPrincipalVariationOnline(origDesc, origCode, products);
          if (bestVar) {
            p.secondaryCode = bestVar.code;
            if (bestVar.commonDescription) {
              p.description = buildPrincipalDescriptionWithVolumes(bestVar.commonDescription, [
                extractSingleUnitVolumeLabel(origDesc),
              ]);
            }
            if (bestVar.image) {
              p.secondaryImage = bestVar.image;
              p.duplicatePhoto = false;
            }
          }
        })
      );
    } catch {}
  }

  // Separação automática de páginas: Página 1 = Alimentos, Nova Página = Não-Alimentos (Limpeza/Higiene/Bazar)
  const foodItems: EncarteSemanalProduct[] = [];
  const nonFoodItems: EncarteSemanalProduct[] = [];

  for (const item of products) {
    const { _category, ...cleanItem } = item;
    if (isNonFoodSemanalProduct(cleanItem.originalDescription || cleanItem.description, _category)) {
      nonFoodItems.push(cleanItem);
    } else {
      foodItems.push(cleanItem);
    }
  }

  const paginatedProducts: EncarteSemanalProduct[] = [];
  if (foodItems.length > 0 && nonFoodItems.length > 0) {
    foodItems.forEach((item, idx) => {
      const pageIndex = Math.floor(idx / 20) + 1;
      const pageSlotIndex = idx % 20;
      paginatedProducts.push({
        ...item,
        pageIndex,
        pageSlotIndex,
        slotIndex: idx,
      });
    });

    const nonFoodStartPage = Math.ceil(foodItems.length / 20) + 1;
    nonFoodItems.forEach((item, idx) => {
      const pageIndex = nonFoodStartPage + Math.floor(idx / 20);
      const pageSlotIndex = idx % 20;
      paginatedProducts.push({
        ...item,
        pageIndex,
        pageSlotIndex,
        slotIndex: (nonFoodStartPage - 1) * 20 + idx,
      });
    });
  } else {
    const singleGroup = foodItems.length > 0 ? foodItems : nonFoodItems;
    singleGroup.forEach((item, idx) => {
      paginatedProducts.push({
        ...item,
        pageIndex: Math.floor(idx / 20) + 1,
        pageSlotIndex: idx % 20,
        slotIndex: idx,
      });
    });
  }

  return {
    success: paginatedProducts.length > 0,
    products: paginatedProducts,
    warnings,
    errors,
    totalRows: rows.length,
    validRows: paginatedProducts.length,
  };
}
