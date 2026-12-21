import type { ValidadeLoteCalculado } from "@/types/painel-validade";
import {
  formatRitmoBR,
  formatarPrecoBR,
  getMetricasPorModo,
  listarFontesFotoProduto,
  normalizeProductCode,
} from "./painel-validade-analytics";

export interface PrintPainelValidadeParams {
  lotes: ValidadeLoteCalculado[];
  snapshotName?: string;
  referenceDate?: string;
  modoMedia?: "fechada_3m" | "ponderada_atual";
  encartePrices?: Map<string, number>;
  encartePhotos?: ReadonlyMap<string, string>;
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

function describeQuantity(value: number): string {
  return `${quantity.format(value)} ${value === 1 ? "unidade" : "unidades"}`;
}

function readReferenceDate(value?: string): Date | null {
  if (!value) return null;
  const brazilian = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const dateOnly = brazilian ? `${brazilian[3]}-${brazilian[2]}-${brazilian[1]}` : value;
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(dateOnly) ? `${dateOnly}T12:00:00` : dateOnly);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Gera um relatório A4 em fichas que podem ser lidas separadamente.
 */
export function buildPainelValidadePrintHtml({
  lotes,
  snapshotName,
  referenceDate,
  modoMedia = "ponderada_atual",
  encartePrices,
  encartePhotos,
}: PrintPainelValidadeParams): string {
  const now = new Date();
  const issuedAt = now.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  const reference = readReferenceDate(referenceDate);
  const salesDate = reference ?? now;
  const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "short" });
  const monthName = (offset: number) =>
    monthFormat
      .format(new Date(salesDate.getFullYear(), salesDate.getMonth() - offset, 1))
      .replace(/\.$/, "");

  let totalEstoqueLivre = 0;
  let totalSobraUn = 0;
  let totalValorSobra = 0;
  let hasSurplusWithoutPrice = false;

  const cards = lotes.map((lote, index) => {
    const m = getMetricasPorModo(lote, modoMedia);
    const normCode = normalizeProductCode(lote.codprod);
    const encartePrice =
      encartePrices?.get(String(lote.codprod).trim()) ??
      (normCode ? encartePrices?.get(normCode) : undefined);
    const hasEncartePrice = encartePrice !== undefined && encartePrice > 0;
    const effectivePrice = hasEncartePrice ? encartePrice : lote.precoVenda;
    const sobraUn = Math.max(0, Math.round(m.sobraPrevistaUnidades));
    const projectedValue = sobraUn * (effectivePrice > 0 ? effectivePrice : 0);

    totalEstoqueLivre += Math.max(0, lote.estoque);
    totalSobraUn += sobraUn;
    totalValorSobra += projectedValue;
    hasSurplusWithoutPrice ||= sobraUn > 0 && !(effectivePrice > 0);

    const days = Math.abs(lote.diasParaVencer);
    const daysLabel = `${days} ${days === 1 ? "dia" : "dias"}`;
    const expiryStatus = lote.isVencido
      ? `Venceu há ${daysLabel}`
      : days === 0
        ? "Vence hoje"
        : `Faltam ${daysLabel}`;

    const buyer =
      lote.nomeComprador && lote.nomeComprador !== "Não informado"
        ? escapeHtml(lote.nomeComprador)
        : lote.codcomprador
          ? `Código ${escapeHtml(lote.codcomprador)}`
          : "";

    const ratio =
      m.ritmoAtualDia > 0 && lote.ritmoNecessarioDia > m.ritmoAtualDia
        ? lote.ritmoNecessarioDia / m.ritmoAtualDia
        : (lote.multiplicadorEsforco ?? 0);
    const urgent = lote.nivelEsforco === "critico_queima" || Math.round(ratio * 10) / 10 >= 3;
    const needsAction =
      !lote.isVencido &&
      lote.estoque > 0 &&
      (urgent || lote.nivelEsforco === "atencao" || sobraUn > 0);
    const reserved = lote.qtreserv ?? 0;
    const physicalStock = lote.estoqueFisico ?? lote.qtdisp_wms;

    const price = hasEncartePrice
      ? `Encarte <strong>${formatarPrecoBR(encartePrice)}</strong>${
          lote.precoVenda > 0 && Math.abs(lote.precoVenda - encartePrice) > 0.001
            ? `<div>Tabela <strong>${formatarPrecoBR(lote.precoVenda)}</strong></div>`
            : ""
        }`
      : effectivePrice > 0
        ? `Tabela <strong>${formatarPrecoBR(effectivePrice)}</strong>`
        : "Sem preço informado";

    const dailySales =
      lote.isVencido || lote.isTotalmenteReservado || lote.estoque <= 0
        ? "Sem meta aplicável"
        : `Atual <strong>${formatRitmoBR(m.ritmoAtualDia)}</strong> · Meta <strong>${formatRitmoBR(lote.ritmoNecessarioDia)}</strong>`;

    const surplus = lote.isTotalmenteReservado
      ? "Estoque reservado"
      : lote.estoque <= 0
        ? "Sem estoque disponível"
        : sobraUn > 0
          ? `<strong>${describeQuantity(sobraUn)}</strong><div>${
              effectivePrice > 0 ? formatarPrecoBR(projectedValue) : "Sem valor calculado"
            }</div>`
          : "Sem sobra prevista";

    const photos = listarFontesFotoProduto(lote.codprod, lote.foto, encartePhotos);
    const thumbnail = photos.length
      ? `<img src="${escapeHtml(photos[0])}" data-photo-alternatives="${escapeHtml(JSON.stringify(photos.slice(1)))}" alt="" />`
      : '<span class="no-photo">Sem foto</span>';

    return `
        <article class="lot-card" aria-labelledby="lote-${index + 1}">
          <div class="lot-heading">
            <div class="product-photo">${thumbnail}</div>
            <div class="product">
              <p class="product-meta">Código ${escapeHtml(lote.codprod)}${lote.noEncarte ? " · No encarte" : ""}${needsAction ? ` · <strong>${urgent ? "Prioridade alta" : "Atenção"}</strong>` : ""}</p>
              <h2 id="lote-${index + 1}">${escapeHtml(lote.descricao)}</h2>
              ${lote.embalagem || buyer ? `<p>${escapeHtml(lote.embalagem || "")}${lote.embalagem && buyer ? " · " : ""}${buyer ? `Comprador: ${buyer}` : ""}</p>` : ""}
            </div>
          </div>

          <div class="key-data">
            <div>
              <h3>Vencimento</h3>
              <strong class="key-value">${escapeHtml(lote.dtval)}</strong>
              <p>${expiryStatus}</p>
            </div>
            <div>
              <h3>Estoque disponível</h3>
              <strong class="key-value">${describeQuantity(lote.estoque)}</strong>
              ${reserved > 0 ? `<p>Reserva ${quantity.format(reserved)}${physicalStock !== undefined ? ` · Total ${quantity.format(physicalStock)}` : ""}</p>` : ""}
            </div>
            <div class="surplus">
              <h3>Sobra estimada</h3>
              ${surplus}
            </div>
          </div>

          <div class="details">
            <div>
              <h3>Vendas por dia</h3>
              ${dailySales}
            </div>
            <div>
              <h3>Preço</h3>
              ${price}
            </div>
          </div>
          <p class="sales-history">
            <strong>Vendas mensais</strong> · Este mês ${quantity.format(lote.vendaMesAtual)} · Média ${formatRitmoBR(m.mediaMensal)} ·
            ${monthName(3)} ${quantity.format(lote.vendaM3)} · ${monthName(2)} ${quantity.format(lote.vendaM2)} · ${monthName(1)} ${quantity.format(lote.vendaM1)}
          </p>
        </article>`;
  });

  const pairs = [];
  for (let index = 0; index < cards.length; index += 2) {
    pairs.push(`<div class="lot-pair">${cards.slice(index, index + 2).join("")}</div>`);
  }

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório de Acompanhamento de Validade</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 9mm 10mm 12mm;
      @bottom-left { content: "Cescom Distribuidor  |  Acompanhamento de Validade"; font: 9pt Arial; color: #333; }
      @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 9pt Arial; color: #333; }
    }
    * { box-sizing: border-box; }
    body { font: 12pt/1.27 Arial, Helvetica, sans-serif; color: #171717; background: #fff; margin: 0; }
    h1, h2, h3, p { margin: 0; }
    header { break-inside: avoid; }
    header h1 { font-size: 24pt; line-height: 1.05; margin: 0 0 5pt; }
    .report-meta { display: flex; justify-content: space-between; align-items: baseline; gap: 10pt; flex-wrap: wrap; font-size: 11pt; overflow-wrap: anywhere; }
    .summary {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 9pt;
      padding: 5pt 0;
      border-block: 1pt solid #333;
      margin: 5pt 0 4pt;
    }
    .summary strong { display: block; font-size: 16pt; line-height: 1.15; }
    .guide { margin-bottom: 5pt; font-size: 11pt; }
    .calculation-note { break-inside: avoid; font-size: 11pt; }
    .lot-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8pt; margin-bottom: 7pt; break-inside: avoid; }
    .lot-card { min-width: 0; border: 1pt solid #777; border-top: 2pt solid #272727; padding: 6pt 9pt; break-inside: avoid; overflow-wrap: anywhere; }
    .lot-heading { display: flex; align-items: flex-start; gap: 8pt; margin-bottom: 6pt; }
    .product-photo { display: grid; place-items: center; flex: 0 0 49pt; min-height: 49pt; text-align: center; }
    .product-photo img { display: block; width: 49pt; height: 49pt; object-fit: contain; }
    .product { min-width: 0; }
    .product-meta, .product p, .sales-history, .no-photo { font-size: 11pt; }
    .product h2 { font-size: 15pt; line-height: 1.1; margin: 2pt 0; }
    .key-data { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7pt; padding: 5pt 0; border-block: 1pt solid #b6b6b6; }
    h3 { font-size: 12pt; font-weight: 700; }
    .key-data strong { display: block; font-size: 15pt; line-height: 1.2; margin-top: 1pt; }
    .key-data p, .surplus div { font-size: 11pt; }
    .details { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7pt; margin: 5pt 0; }
    .sales-history { padding-top: 4pt; border-top: 1pt solid #ccc; }
    @media screen and (max-width: 620px) {
      .lot-pair, .summary { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header>
    <h1>Acompanhamento de Validade</h1>
    <div class="report-meta">
      <span>${reference ? `Dados de <strong>${reference.toLocaleDateString("pt-BR")}</strong>` : ""}${reference && snapshotName ? " · " : ""}${snapshotName ? escapeHtml(snapshotName) : ""}</span>
      <span>Emissão ${issuedAt}</span>
    </div>
    <section class="summary" aria-label="Resumo dos lotes">
      <div>Lotes no relatório <strong>${quantity.format(lotes.length)}</strong></div>
      <div>Disponível para venda <strong>${describeQuantity(totalEstoqueLivre)}</strong></div>
      <div>Sobra estimada <strong>${describeQuantity(totalSobraUn)}</strong></div>
      <div>Valor estimado da sobra <strong>${formatarPrecoBR(totalValorSobra)}</strong></div>
    </section>
    <div class="guide">
      <p><strong>Disponível</strong> desconta as reservas. <strong>Sobra</strong> é o que pode restar ao vencer. <strong>Meta diária</strong> é quanto vender por dia para zerar o lote.</p>
      ${hasSurplusWithoutPrice ? "<p>O total em reais considera os lotes com preço informado.</p>" : ""}
    </div>
  </header>

  <main aria-label="Fichas dos lotes">${pairs.join("")}</main>
  <p class="calculation-note">A estimativa usa ${modoMedia === "ponderada_atual" ? "as vendas deste mês e dos três anteriores." : "as vendas dos três meses completos anteriores."}</p>
</body>
</html>`;
}

function decodePrintImage(img: HTMLImageElement, waitMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), waitMs);
    img.decode().then(
      () => {
        clearTimeout(timer);
        resolve(img.naturalWidth > 0);
      },
      () => {
        clearTimeout(timer);
        resolve(false);
      },
    );
  });
}

export async function preparePainelValidadePrintPhotos(doc: Document): Promise<void> {
  const deadline = Date.now() + 6500;
  await Promise.all(
    Array.from(
      doc.querySelectorAll<HTMLImageElement>("img[data-photo-alternatives]"),
      async (img) => {
        const alternatives: string[] = JSON.parse(img.dataset["photoAlternatives"] ?? "[]");
        if (await decodePrintImage(img, 2500)) return;

        for (const url of alternatives) {
          const available = deadline - Date.now();
          if (available <= 0) break;
          img.src = url;
          if (await decodePrintImage(img, Math.min(available, 1800))) return;
        }
        const empty = doc.createElement("span");
        empty.className = "no-photo";
        empty.textContent = "Sem foto";
        img.replaceWith(empty);
      },
    ),
  );
}

/**
 * Abre a caixa de diálogo nativa de impressão com o relatório A4 formatado
 * usando iframe oculto (sem bloqueio de pop-up) e fallback para window.open.
 */
export function printPainelValidadeLotes(params: PrintPainelValidadeParams): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (!params.lotes || params.lotes.length === 0) return;

  const html = buildPainelValidadePrintHtml(params);

  try {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);

    const frame = iframe.contentWindow;
    if (frame) {
      const doc = frame.document;
      doc.open();
      doc.write(html);
      doc.close();
      void preparePainelValidadePrintPhotos(doc).then(() => {
        const removeFrame = () => iframe.remove();
        const cleanupTimer = setTimeout(removeFrame, 120_000);
        frame.addEventListener(
          "afterprint",
          () => {
            clearTimeout(cleanupTimer);
            removeFrame();
          },
          { once: true },
        );
        try {
          frame.focus();
          frame.print();
        } catch {
          clearTimeout(cleanupTimer);
          removeFrame();
        }
      });
      return;
    }
    iframe.remove();
  } catch {
    /* fallback para window.open */
  }

  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    void preparePainelValidadePrintPhotos(win.document).then(() => {
      if (win.closed) return;
      win.focus();
      win.print();
    });
  }
}
