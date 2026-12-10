/**
 * Integração de Fotos para o Encarte Semanal.
 * Reaproveita rigorosamente matchPhotosWithProducts e as regras de sufixo de src/lib/photo-bank.ts.
 * Suporta Pasta Local do Computador, Upload de Imagens / ZIP e Google Drive.
 */

import type { EncarteSemanalProduct } from "@/types/encarte-semanal";
import type { EncarteProduct } from "@/types/encarte";
import {
  matchPhotosWithProducts,
  processPhotoBankUpload,
  type LoadedPhoto,
} from "./photo-bank";
import {
  getCachedPhoto,
  setCachedPhoto,
  isPhotoCacheValid,
} from "./drive-cache";
import { getActiveSnapshot, getActiveEncartePhotoMap } from "./painel-validade-storage";
import { getThumbnailFallbackUrl } from "./parse-product";
import {
  indexDriveFolder,
  downloadCampaignDrivePhotos,
} from "./product.functions";
import { fileToDataUrl, type LocalIndexedFile } from "./local-folder-service";
import { autoTrimImageWhitespace } from "./image-normalizer";
import { parsePhotoCodeAndSuffix } from "./drive-api";

export async function trimEmptyMarginsSafe(dataUrl: string): Promise<string> {
  if (!dataUrl || typeof window === "undefined" || typeof document === "undefined") return dataUrl;
  try {
    const res = await Promise.race([
      autoTrimImageWhitespace(dataUrl, 12),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
    ]);
    return res?.trimmedSrc || dataUrl;
  } catch {
    return dataUrl;
  }
}

import {
  OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_ID,
  OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
  resolvePhotoSilent,
  getAgileCdnPhotoUrl,
  getGlobalStudioSettings,
} from "./unified-photo-resolver";

export {
  OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_ID,
  OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
};

const PHOTO_SETTINGS_STORAGE_KEY = "encarte_semanal_photo_settings_v1";

export interface EncarteSemanalPhotoSourceSettings {
  driveFolderUrl: string;
  allowBackgroundDriveFallback: boolean;
  allowBackgroundCescomFallback: boolean;
}

export const DEFAULT_SEMANAL_PHOTO_SETTINGS: EncarteSemanalPhotoSourceSettings = {
  driveFolderUrl: OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
  allowBackgroundDriveFallback: true,
  allowBackgroundCescomFallback: false,
};

export function getSemanalPhotoSettings(): EncarteSemanalPhotoSourceSettings {
  if (typeof window === "undefined" || !window.localStorage) {
    return { ...DEFAULT_SEMANAL_PHOTO_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(PHOTO_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SEMANAL_PHOTO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<EncarteSemanalPhotoSourceSettings>;
    return {
      driveFolderUrl:
        typeof parsed.driveFolderUrl === "string" && parsed.driveFolderUrl.trim()
          ? parsed.driveFolderUrl.trim()
          : OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
      allowBackgroundDriveFallback:
        typeof parsed.allowBackgroundDriveFallback === "boolean"
          ? parsed.allowBackgroundDriveFallback
          : true,
      allowBackgroundCescomFallback:
        typeof parsed.allowBackgroundCescomFallback === "boolean"
          ? parsed.allowBackgroundCescomFallback
          : false,
    };
  } catch {
    return { ...DEFAULT_SEMANAL_PHOTO_SETTINGS };
  }
}

export function saveSemanalPhotoSettings(
  next: Partial<EncarteSemanalPhotoSourceSettings>
): EncarteSemanalPhotoSourceSettings {
  const merged: EncarteSemanalPhotoSourceSettings = {
    ...getSemanalPhotoSettings(),
    ...next,
  };
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(PHOTO_SETTINGS_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      /* ignore quota */
    }
  }
  return merged;
}

export interface LocalFolderPhotoStatus {
  connected: boolean;
  folderName: string;
  photoCount: number;
}

// Índice em memória da Pasta Local de Fotos conectada (Fotos_Palm) — Prioridade 1 absoluta
const localFolderPhotoMap = new Map<string, { dataUrl: string; suffixOrder: number; isPng: boolean }>();
const localFolderHandleMap = new Map<string, LocalIndexedFile>();
let localFolderNameState = "";
let localFolderTotalCount = 0;

/**
 * Registra os handles indexados da Pasta Local conectada para leitura sob demanda
 * mesmo quando a grade ainda está vazia (Modo Manual).
 */
export function registerLocalFolderHandles(
  files: LocalIndexedFile[],
  folderName = "Pasta Local"
): number {
  localFolderHandleMap.clear();
  localFolderNameState = folderName;
  localFolderTotalCount = files.length;

  for (const file of files) {
    if (!file.code || !file.handle) continue;
    const key = file.code.trim().toLowerCase();
    const isPng = /\.png$/i.test(file.name || "");
    const existing = localFolderHandleMap.get(key);
    const existingIsPng = existing ? /\.png$/i.test(existing.name || "") : false;

    if (
      !existing ||
      file.suffixOrder < existing.suffixOrder ||
      (file.suffixOrder === existing.suffixOrder && isPng && !existingIsPng)
    ) {
      localFolderHandleMap.set(key, file);
    }
  }

  return localFolderHandleMap.size;
}

/**
 * Lê sob demanda a foto original da Pasta Local conectada (preservando transparência PNG sem recomprimir em JPEG).
 */
export async function fetchLocalFolderHandlePhotoForCode(code: string): Promise<string | undefined> {
  const existing = getLocalFolderPhotoForCode(code);
  if (existing) return existing;

  const clean = code.trim().toLowerCase();
  const stripped = /^\d+$/.test(clean) ? String(parseInt(clean, 10)) : clean;
  const fileEntry = localFolderHandleMap.get(clean) || localFolderHandleMap.get(stripped);
  if (fileEntry?.handle?.getFile) {
    try {
      const fileObj: File = await fileEntry.handle.getFile();
      const rawDataUrl = await fileToDataUrl(fileObj);
      if (rawDataUrl) {
        const dataUrl = await trimEmptyMarginsSafe(rawDataUrl);
        localFolderPhotoMap.set(clean, {
          dataUrl,
          suffixOrder: fileEntry.suffixOrder ?? 0,
          isPng: /\.png$/i.test(fileEntry.name || ""),
        });
        return dataUrl;
      }
    } catch {
      /* ignore */
    }
  }

  // Fallback nativo quando rodando localmente: lê diretamente de C:\Users\JOAO_VITOR\Desktop\fotos
  if (typeof window !== "undefined" && typeof fetch === "function") {
    try {
      const res = await fetch(`/api/local-photos?code=${encodeURIComponent(code.trim())}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && data.dataUrl) {
          const trimmed = await trimEmptyMarginsSafe(data.dataUrl);
          localFolderPhotoMap.set(clean, {
            dataUrl: trimmed,
            suffixOrder: 0,
            isPng: /\.png$/i.test(data.filename || ""),
          });
          return trimmed;
        }
      }
    } catch {
      /* ignore */
    }
  }
  return undefined;
}

/**
 * Registra fotos indexadas da Pasta Local conectada (Fotos_Palm) para resolução instantânea com Prioridade 1.
 */
export function registerLocalFolderPhotos(
  photos: LoadedPhoto[],
  folderName = "Pasta Local"
): number {
  localFolderPhotoMap.clear();
  localFolderNameState = folderName;
  localFolderTotalCount = photos.length;

  for (const photo of photos) {
    if (!photo.extractedCode || !photo.dataUrl) continue;
    const key = photo.extractedCode.trim().toLowerCase();
    const suffixOrder = parsePhotoCodeAndSuffix(photo.filename)?.suffixOrder ?? 0;
    const isPng = /\.png$/i.test(photo.filename || "");
    const existing = localFolderPhotoMap.get(key);

    // Mantém a foto de menor sufixo ou preferência para PNG transparente
    const shouldReplace =
      !existing ||
      suffixOrder < existing.suffixOrder ||
      (suffixOrder === existing.suffixOrder && isPng && !existing.isPng);

    if (shouldReplace) {
      localFolderPhotoMap.set(key, {
        dataUrl: photo.dataUrl,
        suffixOrder,
        isPng,
      });
    }
  }

  return localFolderPhotoMap.size;
}

/**
 * Retorna a foto da Pasta Local conectada para um código (Prioridade 1).
 */
export function getLocalFolderPhotoForCode(code: string): string | undefined {
  if (!code || localFolderPhotoMap.size === 0) return undefined;
  const clean = code.trim().toLowerCase();
  const exact = localFolderPhotoMap.get(clean);
  if (exact?.dataUrl) return exact.dataUrl;

  // Fallback removendo zeros à esquerda se for numérico
  if (/^\d+$/.test(clean)) {
    const stripped = String(parseInt(clean, 10));
    const alt = localFolderPhotoMap.get(stripped);
    if (alt?.dataUrl) return alt.dataUrl;
  }

  return undefined;
}

/**
 * Retorna o status atual da Pasta Local de Fotos conectada.
 */
export function getLocalFolderStatus(): LocalFolderPhotoStatus {
  return {
    connected: localFolderTotalCount > 0 || localFolderPhotoMap.size > 0,
    folderName: localFolderNameState,
    photoCount: localFolderTotalCount || localFolderPhotoMap.size,
  };
}

/**
 * Limpa o índice da Pasta Local de Fotos conectada (útil para testes e reset).
 */
export function clearLocalFolderPhotos(): void {
  localFolderPhotoMap.clear();
  localFolderHandleMap.clear();
  localFolderNameState = "";
  localFolderTotalCount = 0;
}

/**
 * Copia o código do produto para a Área de Transferência com fallback seguro via document.execCommand('copy').
 */
export async function copyProductCodeToClipboard(code?: string | null): Promise<boolean> {
  const clean = (code || "").trim();
  if (!clean) return false;

  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(clean);
      return true;
    }
  } catch {
    // Fallback para execCommand abaixo
  }

  try {
    if (typeof document !== "undefined" && document.body) {
      const textarea = document.createElement("textarea");
      textarea.value = clean;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
      document.body.removeChild(textarea);
      return ok;
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Associa as fotos carregadas aos produtos do Encarte Semanal.
 * Aplica a regra de sufixos de photo-bank.ts:
 * - Menor sufixo (ex: 24657.jpg ou 24657-1.jpg) vira a foto principal.
 * - As demais viram fotos alternativas.
 */
export function matchPhotosWithSemanalProducts(
  loadedPhotos: LoadedPhoto[],
  products: EncarteSemanalProduct[],
  defaultSource: "drive" | "zip" | "upload" | "folder" = "upload"
): {
  updatedProducts: EncarteSemanalProduct[];
  matchedCount: number;
  unmatchedPhotos: string[];
} {
  // Converte temporariamente para o formato EncarteProduct esperado por matchPhotosWithProducts
  const tempEncarteProducts: EncarteProduct[] = products.map((p) => ({
    id: p.id,
    code: p.code,
    description: p.description,
    image: p.image || "",
    name: p.description,
    packaging: "", validity: "", price: "", badge: "nenhum",
    unit: "UN",
    included: p.included !== false,
  }));

  const matchResult = matchPhotosWithProducts(
    loadedPhotos,
    tempEncarteProducts,
    defaultSource === "folder" ? "upload" : defaultSource
  );

  // Mapeia de volta para EncarteSemanalProduct mantendo customizações
  const updatedProducts = products.map((product, idx) => {
    const updated = matchResult.updatedProducts[idx];
    if (updated && updated.image && updated.image.trim() !== "") {
      const alternatives = (updated.alternativePhotos || []).filter(alt => Boolean(alt.dataUrl)).map((alt) => ({
        filename: alt.filename,
        dataUrl: alt.dataUrl || "",
        source: alt.source || defaultSource,
      }));

      return {
        ...product,
        image: updated.image,
        alternativePhotos: alternatives.length > 0 ? alternatives : undefined,
      };
    }
    return product;
  });

  return {
    updatedProducts,
    matchedCount: matchResult.matchedCount,
    unmatchedPhotos: matchResult.unmatchedPhotos,
  };
}

export function getLocalPalmPhotoApiUrl(code: string): string | undefined {
  if (typeof window === "undefined") return undefined;
  const cleanCode = String(code || "").trim();
  if (!cleanCode) return undefined;
  return `/api/local-palm-photo?code=${encodeURIComponent(cleanCode)}`;
}

/**
 * Tenta encontrar automaticamente uma foto para o código seguindo a ordem estrita de prioridade:
 * 1. (Máxima) Pasta Local conectada (Fotos_Palm)
 * 2. Fotos do Acompanhamento de Validade / mapa de encartes salvos
 * 3. Cache local do Google Drive
 * 4. (Último recurso) Fallback Cescom AgileCDN (https://cescom.agilecdn.com.br/{code}_thumb_1.jpg)
 */
export function findKnownPhotoForCode(code: string): string | undefined {
  const priorityPhoto = findLocalOrCachedPhotoForCode(code);
  if (priorityPhoto) return priorityPhoto;

  if (!code) return undefined;
  const cleanCode = code.trim();

  // 4. Último recurso (se habilitado nas configurações): Fallback direto do AgileCDN Cescom
  if (getSemanalPhotoSettings().allowBackgroundCescomFallback && getGlobalStudioSettings().enableCdnFallback) {
    const cdnUrl = getAgileCdnPhotoUrl(cleanCode);
    if (cdnUrl) return cdnUrl;
  }

  return undefined;
}

/**
 * Busca foto apenas nas prioridades locais/Drive (Pasta Local > Drive Cache > Validade/Encartes sem CDN branco),
 * sem recorrer ao fallback externo da Cescom.
 */
export function findLocalOrCachedPhotoForCode(code: string): string | undefined {
  if (!code) return undefined;
  const cleanCode = code.trim();

  // 1. Prioridade Máxima: Pasta Local conectada opcionalmente (Fotos_Palm)
  const localPhoto = getLocalFolderPhotoForCode(cleanCode);
  if (localPhoto && localPhoto.trim()) {
    return localPhoto.trim();
  }

  // 2 & 3. Cache do Drive + Acompanhamento de Validade via resolvedor unificado (sem CDN)
  const resolved = resolvePhotoSilent(cleanCode, { allowCdnFallback: false });
  return resolved.url;
}

/**
 * Resolve a melhor foto disponível garantindo que a Pasta Local (e caches locais) tenham
 * prioridade absoluta sobre a imagem retornada online pelo site da Cescom.
 */
export function resolveBestPhotoForCode(
  code: string,
  onlineImage?: string
): string | undefined {
  const localOrCached = findLocalOrCachedPhotoForCode(code);
  if (localOrCached) return localOrCached;
  if (onlineImage && onlineImage.trim()) return onlineImage.trim();
  return findKnownPhotoForCode(code);
}

export interface SyncDrivePhotosResult {
  ok: boolean;
  photoByCode: Map<string, string>;
  downloadedCount: number;
  cachedHitsCount: number;
  error?: string;
  errorCode?: string;
}

/**
 * Busca fotos em lote da pasta local Palm servida pelo servidor local (/api/local-palm-batch),
 * salvando no cache para carregamento instantâneo e sem fundo branco.
 */
export async function syncSemanalPhotosFromLocalPalmEndpoint(
  codes: string[]
): Promise<Map<string, string>> {
  const photoByCode = new Map<string, string>();
  const cleanCodes = Array.from(new Set(codes.map((c) => c.trim()).filter(Boolean)));
  if (cleanCodes.length === 0 || typeof fetch === "undefined") {
    return photoByCode;
  }

  try {
    const CHUNK_SIZE = 20;
    for (let i = 0; i < cleanCodes.length; i += CHUNK_SIZE) {
      const chunk = cleanCodes.slice(i, i + CHUNK_SIZE);
      const res = await fetch("/api/local-palm-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codes: chunk }),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { ok?: boolean; found?: Record<string, string> };
      if (json?.ok && json.found) {
        for (const [code, dataUrl] of Object.entries(json.found)) {
          if (dataUrl && dataUrl.startsWith("data:image/")) {
            photoByCode.set(code.trim().toLowerCase(), dataUrl);
            try {
              setCachedPhoto({
                code: code.trim(),
                fileId: `local_palm_${code.trim()}`,
                modifiedTime: "",
                filename: `${code.trim()}.png`,
                dataUrl,
                cachedAt: Date.now(),
              });
            } catch {
              /* ignore */
            }
          }
        }
      }
    }
  } catch {
    /* endpoint local indisponível na nuvem; ignora silenciosamente */
  }
  return photoByCode;
}

/**
 * Sincroniza fotos de uma pasta do Google Drive (padrão: FOTOS PALM CESCOM) para os códigos informados,
 * salvando cada foto baixada no cache local (setCachedPhoto) para carregamento instantâneo futuro.
 */
export async function syncSemanalPhotosFromDriveFolder(params: {
  url?: string;
  codes: string[];
}): Promise<SyncDrivePhotosResult> {
  const folderUrl = (params.url || OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL).trim();
  const cleanCodes = Array.from(
    new Set(params.codes.map((c) => c.trim()).filter(Boolean))
  );
  const photoByCode = new Map<string, string>();
  let cachedHitsCount = 0;
  let downloadedCount = 0;

  if (cleanCodes.length === 0) {
    return { ok: true, photoByCode, downloadedCount: 0, cachedHitsCount: 0 };
  }

  try {
    const indexRes = await indexDriveFolder({
      data: {
        url: folderUrl,
        knownCodes: cleanCodes,
      },
    });

    if (!indexRes || !indexRes.ok) {
      return {
        ok: false,
        photoByCode,
        downloadedCount: 0,
        cachedHitsCount: 0,
        error:
          (indexRes as { errorMessage?: string; error?: string })?.errorMessage ||
          (indexRes as { error?: string })?.error ||
          "Não foi possível acessar a pasta do Google Drive.",
        errorCode: (indexRes as { errorCode?: string })?.errorCode,
      };
    }

    const wantedSet = new Set<string>();
    for (const c of cleanCodes) {
      const lower = c.toLowerCase();
      wantedSet.add(lower);
      if (/^\d+$/.test(lower)) {
        wantedSet.add(String(parseInt(lower, 10)));
      }
    }
    const bestByCode = new Map<
      string,
      { id: string; code: string; filename: string; modifiedTime?: string; suffixOrder: number }
    >();

    for (const item of indexRes.indexedPhotos || []) {
      const codeLower = (item.code || "").trim().toLowerCase();
      const codeStripped = /^\d+$/.test(codeLower) ? String(parseInt(codeLower, 10)) : codeLower;
      if (!codeLower || (!wantedSet.has(codeLower) && !wantedSet.has(codeStripped))) continue;
      const targetKey = wantedSet.has(codeLower) ? codeLower : codeStripped;
      const existing = bestByCode.get(targetKey);
      const itemOrder = item.suffixOrder ?? 0;
      const isPng = /\.png$/i.test(item.name || "");
      const existingIsPng = existing ? /\.png$/i.test(existing.filename || "") : false;

      if (
        !existing ||
        itemOrder < existing.suffixOrder ||
        (itemOrder === existing.suffixOrder && isPng && !existingIsPng)
      ) {
        bestByCode.set(targetKey, {
          id: item.id,
          code: item.code.trim(),
          filename: item.name,
          modifiedTime: item.modifiedTime,
          suffixOrder: itemOrder,
        });
      }
    }

    const itemsToDownload: Array<{
      id: string;
      code: string;
      filename: string;
      modifiedTime?: string;
      isPrimary?: boolean;
    }> = [];

    for (const [, item] of bestByCode.entries()) {
      if (isPhotoCacheValid(item.code, item.id, item.modifiedTime)) {
        const cached = getCachedPhoto(item.code);
        if (cached?.dataUrl) {
          photoByCode.set(item.code.toLowerCase(), cached.dataUrl);
          cachedHitsCount++;
          continue;
        }
      }
      itemsToDownload.push({
        id: item.id,
        code: item.code,
        filename: item.filename,
        modifiedTime: item.modifiedTime,
        isPrimary: true,
      });
    }

    if (itemsToDownload.length > 0) {
      const dlRes = await downloadCampaignDrivePhotos({
        data: { items: itemsToDownload },
      });

      if (dlRes && dlRes.ok && Array.isArray(dlRes.photos)) {
        for (const p of dlRes.photos) {
          if (!p.code || !p.dataUrl) continue;
          const trimmedDataUrl = await trimEmptyMarginsSafe(p.dataUrl);
          setCachedPhoto({
            code: p.code,
            fileId: p.fileId,
            filename: p.filename,
            modifiedTime: p.modifiedTime,
            dataUrl: trimmedDataUrl,
            cachedAt: Date.now(),
          });
          photoByCode.set(p.code.trim().toLowerCase(), trimmedDataUrl);
          downloadedCount++;
        }
      }
    }

    return {
      ok: true,
      photoByCode,
      downloadedCount,
      cachedHitsCount,
    };
  } catch (err: any) {
    return {
      ok: false,
      photoByCode,
      downloadedCount: 0,
      cachedHitsCount: 0,
      error: err?.message || "Erro ao sincronizar pasta do Google Drive.",
    };
  }
}

/**
 * Busca dinamicamente a foto de um único código na pasta oficial do Google Drive (FOTOS PALM CESCOM)
 * quando não encontrada no cache local, salvando no cache (setCachedPhoto) após baixar.
 */
export async function fetchSingleDrivePhotoForCode(
  code: string,
  folderUrl = OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL
): Promise<string | undefined> {
  const clean = (code || "").trim();
  if (!clean) return undefined;

  const localOrCached = findLocalOrCachedPhotoForCode(clean);
  if (localOrCached) return localOrCached;

  const res = await syncSemanalPhotosFromDriveFolder({
    url: folderUrl,
    codes: [clean],
  });
  if (res.ok) {
    return res.photoByCode.get(clean.toLowerCase());
  }
  return undefined;
}

/**
 * Puxa automaticamente as fotos para todos os produtos que ainda não possuem foto,
 * utilizando o mesmo sistema do acompanhamento de validade.
 */
export function autoResolvePhotosForSemanalProducts(products: EncarteSemanalProduct[]): {
  updatedProducts: EncarteSemanalProduct[];
  resolvedCount: number;
} {
  let resolvedCount = 0;
  const updatedProducts = products.map((prod) => {
    let nextImage = prod.image?.trim() || "";
    let nextSecondaryImage = prod.secondaryImage?.trim() || "";
    let changed = false;

    const primaryLookupCode = (prod.code || prod.originalCode || "").trim();
    if (!nextImage && primaryLookupCode) {
      const photo = findKnownPhotoForCode(primaryLookupCode);
      if (photo && photo.trim()) {
        nextImage = photo.trim();
        resolvedCount++;
        changed = true;
      }
    }

    const secLookupCode = (prod.secondaryCode || "").trim();
    if (!nextSecondaryImage && secLookupCode) {
      const secPhoto = findKnownPhotoForCode(secLookupCode);
      if (secPhoto && secPhoto.trim()) {
        nextSecondaryImage = secPhoto.trim();
        resolvedCount++;
        changed = true;
      }
    }

    if (!changed) return prod;
    return {
      ...prod,
      image: nextImage || prod.image,
      secondaryImage: nextSecondaryImage || prod.secondaryImage,
      duplicatePhoto: nextSecondaryImage ? false : prod.duplicatePhoto,
    };
  });

  return {
    updatedProducts,
    resolvedCount,
  };
}

export type BgRemovalProvider = "removebg" | "photoroom";

export interface BgRemovalConfig {
  provider: BgRemovalProvider;
  apiKey: string;
}

const BG_REMOVAL_STORAGE_KEY = "encarte_semanal_bg_removal_config";
const OLD_EXHAUSTED_PHOTOROOM_KEY =
  "sk_pr_encartevalidade_5b58b034b2cfd8ad5c1885858dbf9738ca7e6439";

export const DEFAULT_BG_REMOVAL_CONFIG: BgRemovalConfig = {
  provider: "photoroom",
  apiKey: "",
};

export function isWatermarkSandboxKey(apiKey: string): boolean {
  return apiKey.trim().toLowerCase().startsWith("sandbox_");
}

export function getBgRemovalConfig(): BgRemovalConfig {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = localStorage.getItem(BG_REMOVAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BgRemovalConfig>;
        const savedKey = (parsed.apiKey || "").trim();
        if (
          savedKey &&
          savedKey !== OLD_EXHAUSTED_PHOTOROOM_KEY &&
          !isWatermarkSandboxKey(savedKey)
        ) {
          return {
            provider: inferBgProviderFromKey(
              savedKey,
              parsed.provider === "removebg" ? "removebg" : "photoroom"
            ),
            apiKey: savedKey,
          };
        }
      }
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_BG_REMOVAL_CONFIG };
}

export function inferBgProviderFromKey(apiKey: string, fallback: BgRemovalProvider): BgRemovalProvider {
  const trimmed = (apiKey || "").trim();
  if (trimmed.startsWith("sandbox_sk_pr_") || trimmed.startsWith("sk_pr_")) {
    return "photoroom";
  }
  return fallback;
}

export function saveBgRemovalConfig(config: BgRemovalConfig): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const apiKey = (config.apiKey || "").trim();
      const provider = inferBgProviderFromKey(
        apiKey,
        config.provider === "photoroom" ? "photoroom" : "removebg"
      );
      localStorage.setItem(
        BG_REMOVAL_STORAGE_KEY,
        JSON.stringify({
          provider,
          apiKey,
        })
      );
    }
  } catch {
    /* ignore */
  }
}

const BG_REMOVED_CACHE_KEY = "encarte_bg_removed_cache_v1";
const bgRemovedMemoryCache = new Map<string, string>();

function computeImageCacheKey(imageSrc: string): string {
  // Hash leve FNV-1a para evitar guardar data URLs enormes como chave
  let hash = 2166136261;
  const sample = imageSrc.length > 4096 ? `${imageSrc.slice(0, 2048)}|${imageSrc.slice(-2048)}|${imageSrc.length}` : imageSrc;
  for (let i = 0; i < sample.length; i++) {
    hash ^= sample.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `bg_${(hash >>> 0).toString(36)}`;
}

function getCachedBgRemovedImage(key: string): string | null {
  const mem = bgRemovedMemoryCache.get(key);
  if (mem) return mem;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = localStorage.getItem(BG_REMOVED_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        if (parsed[key]) {
          bgRemovedMemoryCache.set(key, parsed[key]);
          return parsed[key];
        }
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function setCachedBgRemovedImage(key: string, dataUrl: string): void {
  bgRemovedMemoryCache.set(key, dataUrl);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = localStorage.getItem(BG_REMOVED_CACHE_KEY);
      const parsed: Record<string, string> = raw ? JSON.parse(raw) : {};
      const keys = Object.keys(parsed);
      if (keys.length >= 25) {
        delete parsed[keys[0]];
      }
      parsed[key] = dataUrl;
      localStorage.setItem(BG_REMOVED_CACHE_KEY, JSON.stringify(parsed));
    }
  } catch {
    /* ignore quota errors */
  }
}

export async function removePhotoBackgroundViaApi(
  imageSrc: string,
  override?: Partial<BgRemovalConfig>
): Promise<{ ok: boolean; dataUrl?: string; error?: string; needsApiKey?: boolean; fromCache?: boolean }> {
  if (!imageSrc || !imageSrc.trim()) {
    return { ok: false, error: "Imagem não informada." };
  }

  const cacheKey = computeImageCacheKey(imageSrc);
  const cached = getCachedBgRemovedImage(cacheKey);
  if (cached) {
    return { ok: true, dataUrl: cached, fromCache: true };
  }

  const stored = getBgRemovalConfig();
  const apiKey = (override?.apiKey ?? stored.apiKey).trim();
  if (!apiKey || isWatermarkSandboxKey(apiKey)) {
    return {
      ok: false,
      error: "Chave sandbox bloqueada para evitar marca d'água; usando recorte local sem marca d'água.",
      needsApiKey: true,
    };
  }
  const provider = inferBgProviderFromKey(apiKey, override?.provider ?? stored.provider);

  try {
    const res = await fetch("/api/remove-bg", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageDataUrl: imageSrc,
        provider,
        apiKey: apiKey || undefined,
      }),
    });
    const data = await res.json();
    if (!data?.ok || !data?.dataUrl) {
      return {
        ok: false,
        error: data?.error || "Não foi possível remover o fundo.",
        needsApiKey: Boolean(data?.needsApiKey),
      };
    }
    const trimmed = await trimEmptyMarginsSafe(data.dataUrl);
    setCachedBgRemovedImage(cacheKey, trimmed);
    return { ok: true, dataUrl: trimmed };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro de conexão ao remover fundo." };
  }
}

/**
 * Remove o fundo usando o servidor local danielgatis/rembg + ZhengPeng7/BiRefNet (/api/rembg-local).
 * Retorna null silenciosamente se estiver rodando na nuvem sem o servidor Python local.
 */
export type RembgModelName =
  | "birefnet-general"
  | "birefnet-general-lite"
  | "isnet-general-use"
  | "u2net";

export async function removePhotoBackgroundWithRembg(
  imageSrc: string,
  model: RembgModelName = "isnet-general-use"
): Promise<{ dataUrl: string; model: string } | null> {
  if (!imageSrc || !imageSrc.trim() || typeof fetch === "undefined") return null;

  const cacheKey = `${model}_${computeImageCacheKey(imageSrc)}`;
  const cached = getCachedBgRemovedImage(cacheKey);
  if (cached) return { dataUrl: cached, model };

  try {
    const res = await fetch("/api/rembg-local", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageDataUrl: imageSrc, model }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; dataUrl?: string; model?: string };
    if (!json?.ok || !json.dataUrl) return null;

    setCachedBgRemovedImage(cacheKey, json.dataUrl);
    return { dataUrl: json.dataUrl, model: json.model || model };
  } catch {
    return null;
  }
}

/**
 * Remove o fundo 100% localmente no navegador com IA (@imgly/background-removal),
 * sem depender de cota do PhotoRoom ou remove.bg.
 */
export async function removePhotoBackgroundWithLocalAi(
  imageSrc: string
): Promise<string | null> {
  if (!imageSrc || !imageSrc.trim() || typeof window === "undefined") return null;

  const cacheKey = computeImageCacheKey(imageSrc);
  const cached = getCachedBgRemovedImage(cacheKey);
  if (cached) return cached;

  try {
    let fetchTarget = imageSrc.trim();
    if (/^https?:\/\//i.test(fetchTarget)) {
      fetchTarget = `/api/proxy-image?url=${encodeURIComponent(fetchTarget)}`;
    }
    const resp = await fetch(fetchTarget);
    if (!resp.ok) return null;
    const inputBlob = await resp.blob();

    const { removeBackground } = await import("@imgly/background-removal");
    const outputBlob = await removeBackground(inputBlob, {
      model: "isnet_quint8",
      device: "cpu",
      proxyToWorker: false,
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Falha ao ler imagem recortada"));
      reader.readAsDataURL(outputBlob);
    });

    const trimmed = await trimEmptyMarginsSafe(dataUrl);
    setCachedBgRemovedImage(cacheKey, trimmed);
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Segmenta o assunto principal preservando exatamente as dimensões originais da imagem
 * (sem recortar margens transparentes), para gerar máscara de seleção 1:1 antes de aplicar remoção.
 */
export async function segmentSubjectMaskFromUrl(
  imageSrc: string
): Promise<string | null> {
  if (!imageSrc || !imageSrc.trim() || typeof window === "undefined") return null;

  const cacheKey = `subject_mask_v3_${computeImageCacheKey(imageSrc)}`;
  const cached = getCachedBgRemovedImage(cacheKey);
  if (cached) return cached;

  try {
    // Tenta rembg local com timeout curto (1.2s) para não travar quando não estiver rodando
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1200);
      const res = await fetch("/api/rembg-local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: imageSrc, model: "isnet-general-use" }),
        signal: controller.signal,
      });
      clearTimeout(t);
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; dataUrl?: string };
        if (json?.ok && json.dataUrl) {
          setCachedBgRemovedImage(cacheKey, json.dataUrl);
          return json.dataUrl;
        }
      }
    } catch {
      /* segue para IA local no navegador */
    }

    let fetchTarget = imageSrc.trim();
    if (/^https?:\/\//i.test(fetchTarget)) {
      fetchTarget = `/api/proxy-image?url=${encodeURIComponent(fetchTarget)}`;
    }
    const resp = await fetch(fetchTarget);
    if (!resp.ok) return null;
    let inputBlob = await resp.blob();

    // Reduz imagem para máx 512px antes da segmentação IA (4x mais rápido mantendo alinhamento 1:1)
    try {
      const bmp = await createImageBitmap(inputBlob);
      const maxDim = 512;
      if (bmp.width > maxDim || bmp.height > maxDim) {
        const scale = Math.min(maxDim / bmp.width, maxDim / bmp.height);
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bmp.width * scale));
        c.height = Math.max(1, Math.round(bmp.height * scale));
        c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
        const resizedBlob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
        if (resizedBlob) inputBlob = resizedBlob;
      }
      bmp.close();
    } catch {
      /* usa blob original */
    }

    const { removeBackground } = await import("@imgly/background-removal");
    const outputBlob = await removeBackground(inputBlob, {
      model: "isnet_quint8",
      device: "cpu",
      proxyToWorker: false,
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Falha ao ler máscara do assunto"));
      reader.readAsDataURL(outputBlob);
    });

    setCachedBgRemovedImage(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

export { processPhotoBankUpload };
