import React, { useState } from "react";
import { Package } from "lucide-react";
import { listarFontesFotoProduto } from "@/lib/painel-validade-analytics";

export interface PainelValidadeProductImageProps {
  src?: string;
  alt: string;
  codprod?: string;
  encartePhotos?: ReadonlyMap<string, string>;
  className?: string;
  size?: "sm" | "md" | "lg";
}

export const PainelValidadeProductImage: React.FC<PainelValidadeProductImageProps> = ({
  src,
  alt,
  codprod,
  encartePhotos,
  className = "",
  size = "md",
}) => {
  const [failed, setFailed] = useState<string[]>([]);
  const photo = listarFontesFotoProduto(codprod ?? "", src, encartePhotos)
    .find((candidate) => !failed.includes(candidate));

  const sizeContainerClasses = {
    sm: "w-12 h-12 min-w-12 min-h-12",
    md: "w-16 h-16 sm:w-20 sm:h-20 min-w-16 min-h-16 sm:min-w-20 sm:min-h-20",
    lg: "w-20 h-20 sm:w-24 sm:h-24 min-w-20 min-h-20 sm:min-w-24 sm:min-h-24",
  }[size];

  if (!photo) {
    return (
      <div
        className={`relative ${sizeContainerClasses} rounded-xl bg-neutral-100/90 border border-neutral-200 flex flex-col items-center justify-center p-1.5 shrink-0 select-none text-neutral-600 ${className}`}
        title={codprod ? `Produto ${codprod} (Sem foto)` : alt}
        aria-label={`Foto indisponível de ${alt}`}
      >
        <Package className="h-6 w-6 sm:h-7 sm:w-7 text-neutral-400 stroke-[1.5]" />
        <span className="mt-0.5 text-center text-xs leading-tight">Sem foto</span>
      </div>
    );
  }

  return (
    <div
      className={`relative ${sizeContainerClasses} rounded-xl bg-white border border-neutral-200/90 p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs group-hover:border-neutral-300 transition-all ${className}`}
    >
      <img
        key={photo}
        src={photo}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed((previous) => [...previous, photo])}
        className="max-h-full max-w-full object-contain"
      />
    </div>
  );
};
