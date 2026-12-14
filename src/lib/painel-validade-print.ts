import type { ValidadeLoteCalculado } from "@/types/painel-validade";
import {
  formatRitmoBR,
  formatarPrecoBR,
  getMetricasPorModo,
  normalizeProductCode,
} from "./painel-validade-analytics";

export interface PrintPainelValidadeParams {
  lotes: ValidadeLoteCalculado[];
  snapshotName?: string;
  referenceDate?: string;
  modoMedia?: "fechada_3m" | "ponderada_atual";
  encartePrices?: Map<string, number>;
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Gera documento HTML otimizado para impressão em folha A4 (preto/cinza alto contraste),
 * organizado em tabela com repetição de cabeçalho por página e coluna de anotações.
 */
export function buildPainelValidadePrintHtml({
  lotes,
  snapshotName,
  referenceDate,
  modoMedia = "fechada_3m",
  encartePrices,
}: PrintPainelValidadeParams): string {
  const issuedAt = new Date().toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const refFormatted = referenceDate
    ? new Date(referenceDate).toLocaleDateString("pt-BR")
    : "";

  let totalEstoqueLivre = 0;
  let totalSobraUn = 0;
  let totalValorSobra = 0;

  const rowsHtml = lotes
    .map((lote, idx) => {
      const m = getMetricasPorModo(lote, modoMedia);
      const normCode = normalizeProductCode(lote.codprod);
      const encPrice =
        encartePrices?.get(String(lote.codprod).trim()) ??
        (normCode ? encartePrices?.get(normCode) : undefined);
      const effectivePrice = encPrice && encPrice > 0 ? encPrice : lote.precoVenda;

      totalEstoqueLivre += Math.max(0, lote.estoque);
      totalSobraUn += Math.max(0, m.sobraPrevistaUnidades);
      totalValorSobra += Math.max(0, m.sobraPrevistaUnidades) * (effectivePrice || 0);

      const diasLabel = lote.isVencido
        ? `Vencido (${Math.abs(lote.diasParaVencer)}d)`
        : `${lote.diasParaVencer}d`;

      const estoqueInfo =
        (lote.qtreserv ?? 0) > 0
          ? `<strong>${lote.estoque} un</strong><br/><span class="muted">WMS: ${lote.estoqueFisico ?? lote.qtdisp_wms ?? lote.estoque} | Res: ${lote.qtreserv}</span>`
          : `<strong>${lote.estoque} un</strong>`;

      const precoInfo =
        encPrice && encPrice > 0
          ? `<strong>${formatarPrecoBR(encPrice)}</strong> <span class="tag-encarte">ENCARTE</span>${
              lote.precoVenda > 0 && Math.abs(lote.precoVenda - encPrice) > 0.001
                ? `<br/><span class="muted">Winthor: ${formatarPrecoBR(lote.precoVenda)}</span>`
                : ""
            }`
          : lote.precoVenda > 0
          ? `<strong>${formatarPrecoBR(lote.precoVenda)}</strong>`
          : `<span class="muted">—</span>`;

      const sobraInfo = lote.isTotalmenteReservado
        ? `<span class="muted">Reservado</span>`
        : lote.estoque <= 0
        ? `<span class="muted">Sem est.</span>`
        : m.sobraPrevistaUnidades > 0
        ? `<strong class="warn">${Math.round(m.sobraPrevistaUnidades)} un</strong><br/><span class="muted">${Math.round(m.escoaTempoPercent)}% escoa</span>`
        : `<strong class="ok">0 un</strong><br/><span class="muted">100% escoa</span>`;

      const statusTag = lote.noEncarte ? `<span class="badge">NO ENCARTE</span>` : "";

      return `
        <tr>
          <td class="center mono">${idx + 1}</td>
          <td class="mono bold">${escapeHtml(lote.codprod)}</td>
          <td>
            <div class="prod-name">${escapeHtml(lote.descricao)} ${statusTag}</div>
            <div class="muted">${escapeHtml(lote.embalagem || "")}${lote.comprador ? ` • Comp.: ${escapeHtml(lote.comprador)}` : ""}</div>
          </td>
          <td class="center mono">
            <strong>${escapeHtml(lote.dtval)}</strong><br/>
            <span class="${lote.isVencido || lote.diasParaVencer <= 7 ? "warn" : "muted"}">${diasLabel}</span>
          </td>
          <td class="right mono">${estoqueInfo}</td>
          <td class="right mono">
            Mês: <strong>${lote.vendaMesAtual}</strong><br/>
            <span class="muted">Méd: ${formatRitmoBR(m.mediaMensal).replace("/mês", "")}/mês</span>
          </td>
          <td class="right mono">${sobraInfo}</td>
          <td class="right mono">${precoInfo}</td>
          <td class="notes-col"></td>
        </tr>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Acompanhamento de Validade — Impressão</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #111827;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 10.5px;
      line-height: 1.35;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #111827;
      padding-bottom: 8px;
      margin-bottom: 10px;
      gap: 12px;
    }
    .header h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    .header-meta {
      font-size: 10px;
      color: #374151;
      margin-top: 2px;
    }
    .summary-strip {
      display: flex;
      gap: 12px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }
    .summary-box {
      border: 1px solid #d1d5db;
      border-radius: 4px;
      padding: 5px 10px;
      background: #f9fafb;
      font-size: 10px;
    }
    .summary-box strong {
      font-size: 12px;
      color: #111827;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    th {
      background: #f3f4f6;
      color: #111827;
      font-weight: 700;
      text-transform: uppercase;
      font-size: 9px;
      padding: 6px 5px;
      border: 1px solid #9ca3af;
      text-align: left;
    }
    td {
      padding: 5px;
      border: 1px solid #d1d5db;
      vertical-align: top;
      word-wrap: break-word;
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .mono { font-family: Consolas, "Courier New", monospace; }
    .bold { font-weight: 700; }
    .prod-name { font-weight: 700; font-size: 10.5px; color: #111827; }
    .muted { color: #4b5563; font-size: 9px; }
    .warn { color: #991b1b; font-weight: 700; }
    .ok { color: #065f46; font-weight: 700; }
    .badge {
      display: inline-block;
      border: 1px solid #92400e;
      background: #fef3c7;
      color: #78350f;
      font-size: 8px;
      font-weight: 700;
      padding: 0 3px;
      border-radius: 2px;
      margin-left: 4px;
      vertical-align: middle;
    }
    .tag-encarte {
      display: inline-block;
      font-size: 7.5px;
      font-weight: 700;
      border: 1px solid #065f46;
      padding: 0 2px;
      border-radius: 2px;
      color: #065f46;
    }
    .notes-col {
      min-width: 72px;
      background: #ffffff;
    }
    .footer-note {
      margin-top: 8px;
      font-size: 9px;
      color: #6b7280;
      text-align: right;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Relatório de Acompanhamento de Validade</h1>
      <div class="header-meta">
        ${snapshotName ? `Arquivo: <strong>${escapeHtml(snapshotName)}</strong>` : "Relatório Ativo"}
        ${refFormatted ? ` • Ref.: <strong>${escapeHtml(refFormatted)}</strong>` : ""}
        • Ritmo: <strong>${modoMedia === "ponderada_atual" ? "Ponderada c/ Mês Atual" : "Média 3M Fechados"}</strong>
      </div>
    </div>
    <div class="header-meta right">
      Impresso em: <strong>${escapeHtml(issuedAt)}</strong>
    </div>
  </div>

  <div class="summary-strip">
    <div class="summary-box">Itens: <strong>${lotes.length}</strong></div>
    <div class="summary-box">Estoque Livre Total: <strong>${totalEstoqueLivre} un</strong></div>
    <div class="summary-box">Sobra Prevista Total: <strong>${Math.round(totalSobraUn)} un</strong></div>
    <div class="summary-box">Valor Sobra Estimado: <strong>${formatarPrecoBR(totalValorSobra)}</strong></div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 24px;" class="center">#</th>
        <th style="width: 52px;">Cód.</th>
        <th style="width: auto;">Produto / Embalagem</th>
        <th style="width: 68px;" class="center">Validade</th>
        <th style="width: 72px;" class="right">Estoque</th>
        <th style="width: 68px;" class="right">Vendas</th>
        <th style="width: 64px;" class="right">Sobra</th>
        <th style="width: 74px;" class="right">Preço</th>
        <th style="width: 78px;">Anotação</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="footer-note">
    Controle de Validade • Cescom Distribuidor
  </div>
</body>
</html>`;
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

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => {
            iframe.remove();
          }, 1500);
        }
      }, 150);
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
    win.focus();
    setTimeout(() => win.print(), 200);
  }
}
