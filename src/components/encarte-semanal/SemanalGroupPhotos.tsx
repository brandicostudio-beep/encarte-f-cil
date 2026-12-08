import React, { useEffect, useRef, useState } from "react";
import type { EncarteSemanalProduct } from "@/types/encarte-semanal";
import { computeSemanalGroupLayout, semanalSizeAmount } from "@/lib/encarte-semanal-groups";
import { buildPhotoCraftFilter } from "@/lib/photocraft-styles";

interface Props {
  product: EncarteSemanalProduct;
  width: number;
  photoAreaHeight: number;
  interactive: boolean;
  previewZoom: number;
  onUpdateProduct?: (updated: EncarteSemanalProduct) => void;
}

/** Fotos do Box Família/Marca: lado a lado, alinhadas pela base, cada uma arrastável. */
export const SemanalGroupPhotos: React.FC<Props> = ({ product, width, photoAreaHeight, interactive, previewZoom, onUpdateProduct }) => {
  const items = product.groupItems || [];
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
  const [aspects, setAspects] = useState<number[]>(() => items.map(() => 0.6));
  const [failedMap, setFailedMap] = useState<Record<number, boolean>>({});
  const [live, setLive] = useState<{ index: number; x: number; y: number } | null>(null);
  const drag = useRef<{ index: number; cx: number; cy: number; x: number; y: number } | null>(null);

  useEffect(() => {
    setAspects((prev) => items.map((_, i) => prev[i] ?? 0.6));
  }, [items.length]);

  const transforms = items.map((_, i) => {
    const t = product.photoTransforms?.[i] ?? { x: 0, y: 0, scale: 1 };
    return live?.index === i ? { ...t, x: live.x, y: live.y } : t;
  });
  const rects = computeSemanalGroupLayout({
    kind: product.boxKind || "familia",
    boxWidth: width,
    photoAreaHeight,
    barY: photoAreaHeight,
    aspects,
    amounts: items.map((i) => semanalSizeAmount(i.description)),
    scale: product.scale,
    transforms,
  });

  const commit = (index: number, x: number, y: number) => {
    if (!onUpdateProduct) return;
    const next = items.map((_, i) => product.photoTransforms?.[i] ?? { x: 0, y: 0, scale: 1 });
    next[index] = { ...next[index], x: Math.round(x), y: Math.round(y) };
    onUpdateProduct({ ...product, photoTransforms: next });
  };

  return (
    <>
      {items.map((item, i) => {
        const r = rects[i];
        if (!r) return null;
        return (
          <div
            key={`${item.code}-${i}`}
            className={`absolute ${interactive ? "cursor-move" : ""}`}
            style={{ left: r.x, top: r.y, width: r.width, height: r.height, zIndex: 11 + i }}
            data-testid="semanal-group-photo"
            onPointerDown={(e) => {
              if (!interactive || !onUpdateProduct) return;
              e.stopPropagation();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              drag.current = { index: i, cx: e.clientX, cy: e.clientY, x: transforms[i].x, y: transforms[i].y };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const z = previewZoom || 1;
              setLive({ index: d.index, x: d.x + (e.clientX - d.cx) / z, y: d.y + (e.clientY - d.cy) / z });
            }}
            onPointerUp={() => {
              const d = drag.current;
              drag.current = null;
              if (d && live && live.index === d.index) commit(d.index, live.x, live.y);
              setLive(null);
            }}
          >
            {item.image && !failedMap[i] ? (
              <img
                src={item.image}
                alt={item.description}
                draggable={false}
                style={photoFilter ? { filter: photoFilter } : undefined}
                className="w-full h-full object-contain pointer-events-none"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  const a = img.naturalWidth / img.naturalHeight;
                  if (a > 0 && isFinite(a)) setAspects((prev) => prev.map((v, k) => (k === i ? a : v)));
                }}
                onError={() => setFailedMap((prev) => ({ ...prev, [i]: true }))}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[9px] font-bold text-amber-300 bg-black/40 rounded">
                {item.code}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
};
