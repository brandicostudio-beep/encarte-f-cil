/**
 * Resolvedor Unificado de Fotos (Padrão Acompanhamento).
 * Atende Validade, Semanal, Acompanhamento, Coleções e Banners
 * com resolução silenciosa em cascata, sem exigir seleção de pastas ou ZIP:
 * 1. Cache em Memória / IndexedDB / Acompanhamento
 * 2. Google Drive Oficial (FOTOS PALM CESCOM - ID 1E-MmRqMVnbm6LsOyV7Tc9E1crOhZTF5T)
 * 3. CDN Cescom AgileCDN (https://cescom.agilecdn.com.br/{code}_thumb_1.jpg)
 */

import { getCachedPhoto } from "./drive-cache";
import { getActiveSnapshot, getActiveEncartePhotoMap } from "./painel-validade-storage";
import { getThumbnailFallbackUrl } from "./parse-product";

export const OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_ID = "1E-MmRqMVnbm6LsOyV7Tc9E1crOhZTF5T";
export const OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL =
  "https://drive.google.com/drive/folders/1E-MmRqMVnbm6LsOyV7Tc9E1crOhZTF5T";

const GLOBAL_SETTINGS_STORAGE_KEY = "geraencarte_global_settings_v1";

export interface GlobalStudioSettings {
  defaultColumns: number;
  defaultRows: number;
  defaultItemsPerPage: number;
  canvasWidth: number;
  canvasHeight: number;
  exportScale: number;
  footerFontColor: string;
  footerFontFamily: string;
  driveFolderUrl: string;
  enableDriveFallback: boolean;
  enableCdnFallback: boolean;
}

export const DEFAULT_GLOBAL_STUDIO_SETTINGS: GlobalStudioSettings = {
  defaultColumns: 4,
  defaultRows: 5,
  defaultItemsPerPage: 20,
  canvasWidth: 1080,
  canvasHeight: 1920,
  exportScale: 2,
  footerFontColor: "#FFFFFF",
  footerFontFamily: "Inter, sans-serif",
  driveFolderUrl: OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
  enableDriveFallback: true,
  enableCdnFallback: false,
};

export function getGlobalStudioSettings(): GlobalStudioSettings {
  if (typeof window === "undefined" || !window.localStorage) {
    return { ...DEFAULT_GLOBAL_STUDIO_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(GLOBAL_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GLOBAL_STUDIO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GlobalStudioSettings>;
    return {
      ...DEFAULT_GLOBAL_STUDIO_SETTINGS,
      ...parsed,
      driveFolderUrl:
        typeof parsed.driveFolderUrl === "string" && parsed.driveFolderUrl.trim()
          ? parsed.driveFolderUrl.trim()
          : OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
    };
  } catch {
    return { ...DEFAULT_GLOBAL_STUDIO_SETTINGS };
  }
}

export function saveGlobalStudioSettings(
  next: Partial<GlobalStudioSettings>
): GlobalStudioSettings {
  const merged: GlobalStudioSettings = {
    ...getGlobalStudioSettings(),
    ...next,
  };
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(GLOBAL_SETTINGS_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      /* ignore quota */
    }
  }
  return merged;
}

export type UnifiedPhotoSource = "cache" | "acompanhamento" | "cdn" | "none";

export interface UnifiedPhotoResolution {
  url?: string;
  source: UnifiedPhotoSource;
}

/**
 * URL oficial do CDN Cescom AgileCDN para qualquer código de produto.
 */
export function getAgileCdnPhotoUrl(code: string): string | undefined {
  if (!code) return undefined;
  const cleanCode = code.trim();
  if (!cleanCode) return undefined;
  try {
    return getThumbnailFallbackUrl(cleanCode) || `https://cescom.agilecdn.com.br/${cleanCode}_thumb_1.jpg`;
  } catch {
    return `https://cescom.agilecdn.com.br/${cleanCode}_thumb_1.jpg`;
  }
}

/**
 * Resolve silenciosamente a foto de um código sem bloquear nem pedir pasta local:
 * 1. Cache em Memória / IndexedDB (Drive Cache)
 * 2. Acompanhamento de Validade / Encartes ativos
 * 3. CDN Cescom AgileCDN (se habilitado)
 */
export function resolvePhotoSilent(
  code: string,
  options?: { allowCdnFallback?: boolean }
): UnifiedPhotoResolution {
  if (!code || !code.trim()) return { source: "none" };
  const cleanCode = code.trim();
  const cleanLower = cleanCode.toLowerCase();
  const normalizedNum = /^\d+$/.test(cleanCode) ? String(parseInt(cleanCode, 10)) : cleanCode;

  // 1. Cache em Memória / IndexedDB (Google Drive Palm Cescom)
  try {
    const cached = getCachedPhoto(cleanCode) || getCachedPhoto(normalizedNum);
    if (cached?.dataUrl) {
      return { url: cached.dataUrl, source: "cache" };
    }
  } catch {
    /* ignore */
  }

  // 2. Acompanhamento de Validade / Encartes salvos (ignora URLs de fundo branco do CDN)
  try {
    const encarteMap = getActiveEncartePhotoMap();
    const encartePhoto = encarteMap.get(cleanCode) || encarteMap.get(normalizedNum);
    if (
      encartePhoto &&
      encartePhoto.trim() &&
      !encartePhoto.includes("agilecdn.com.br") &&
      !encartePhoto.includes("cescom.com.br")
    ) {
      return { url: encartePhoto.trim(), source: "acompanhamento" };
    }
  } catch {
    /* ignore */
  }

  try {
    const snapshot = getActiveSnapshot();
    if (snapshot?.lotes) {
      const found = snapshot.lotes.find(
        (l) => l.codprod && l.codprod.trim().toLowerCase() === cleanLower
      );
      if (
        found?.foto &&
        !found.foto.includes("agilecdn.com.br") &&
        !found.foto.includes("cescom.com.br")
      ) {
        return { url: found.foto, source: "acompanhamento" };
      }
    }
  } catch {
    /* ignore */
  }

  // 3. CDN Cescom AgileCDN
  const allowCdn =
    options?.allowCdnFallback !== undefined
      ? options.allowCdnFallback
      : getGlobalStudioSettings().enableCdnFallback;

  if (allowCdn) {
    const cdnUrl = getAgileCdnPhotoUrl(cleanCode);
    if (cdnUrl) {
      return { url: cdnUrl, source: "cdn" };
    }
  }

  return { source: "none" };
}
