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
  modoMedia = "ponderada_atual",
  encartePrices,
}: PrintPainelValidadeParams): string {
  const issuedAt = new Date().toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const refDt = referenceDate ? new Date(referenceDate) : new Date();
  const safeRefDt = Number.isNaN(refDt.getTime()) ? new Date() : refDt;
  const refFormatted = referenceDate ? safeRefDt.toLocaleDateString("pt-BR") : "";

  const MONTH_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const mIdx = safeRefDt.getMonth();
  const m1Name = MONTH_SHORT[(mIdx + 11) % 12];
  const m2Name = MONTH_SHORT[(mIdx + 10) % 12];
  const m3Name = MONTH_SHORT[(mIdx + 9) % 12];
  const prev3MonthsLabel = `${m3Name}/${m2Name}/${m1Name}`;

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

      const diasAbs = Math.abs(lote.diasParaVencer);
      const diasLabel = lote.isVencido
        ? `Venceu há ${diasAbs} ${diasAbs === 1 ? "dia" : "dias"}`
        : lote.diasParaVencer === 0
        ? "Vence hoje"
        : `Faltam ${lote.diasParaVencer} ${lote.diasParaVencer === 1 ? "dia" : "dias"}`;

      const estoqueInfo =
        (lote.qtreserv ?? 0) > 0
          ? `<strong>${lote.estoque} un</strong><br/><span class="muted nowrap">Físico: ${lote.estoqueFisico ?? lote.qtdisp_wms ?? lote.estoque} | Res: ${lote.qtreserv}</span>`
          : `<strong>${lote.estoque} un</strong>`;

      const precoInfo =
        encPrice && encPrice > 0
          ? `<strong>${formatarPrecoBR(encPrice)}</strong> <span class="tag-encarte">ENCARTE</span>${
              lote.precoVenda > 0 && Math.abs(lote.precoVenda - encPrice) > 0.001
                ? `<br/><span class="muted">Tabela: ${formatarPrecoBR(lote.precoVenda)}</span>`
                : ""
            }`
          : lote.precoVenda > 0
          ? `<strong>${formatarPrecoBR(lote.precoVenda)}</strong>`
          : `<span class="muted">—</span>`;

      const sobraUn = Math.max(0, Math.round(m.sobraPrevistaUnidades));
      const valorSobraItem = sobraUn * (effectivePrice || 0);

      const sobraInfo = lote.isTotalmenteReservado
        ? `<span class="muted">Reservado</span>`
        : lote.estoque <= 0
        ? `<span class="muted">Sem estoque</span>`
        : sobraUn > 0
        ? `<strong class="warn">${sobraUn} un</strong><br/><span class="warn-sub">${formatarPrecoBR(valorSobraItem)}</span><br/><span class="muted">Vende ~${Math.round(m.escoaTempoPercent)}%</span>`
        : `<strong class="ok">0 un</strong><br/><span class="muted">Vende 100%</span>`;

      const compradorLabel = lote.nomeComprador
        ? escapeHtml(lote.nomeComprador)
        : lote.codcomprador
        ? `Cód. ${escapeHtml(lote.codcomprador)}`
        : "";

      const mult =
        m.ritmoAtualDia > 0 && lote.ritmoNecessarioDia > m.ritmoAtualDia
          ? Math.round((lote.ritmoNecessarioDia / m.ritmoAtualDia) * 10) / 10
          : lote.multiplicadorEsforco && lote.multiplicadorEsforco > 1
          ? lote.multiplicadorEsforco
          : null;

      const ritmoInfo = lote.isVencido
        ? `<span class="warn">Vencido</span>`
        : lote.estoque <= 0
        ? `<span class="muted">—</span>`
        : `Venda/dia: <strong>${formatRitmoBR(m.ritmoAtualDia)}</strong><br/>Meta/dia: <strong>${formatRitmoBR(lote.ritmoNecessarioDia)}</strong>${
            sobraUn === 0
              ? `<br/><span class="ok-sub">Dentro da meta</span>`
              : ""
          }`;

      const acaoBadge = lote.isVencido
        ? `<span class="tag-crit">VENCIDO</span>`
        : lote.nivelEsforco === "critico_queima" || (mult && mult >= 3)
        ? `<span class="tag-crit">CRÍTICO / QUEIMA</span>`
        : lote.nivelEsforco === "atencao" || sobraUn > 0
        ? `<span class="tag-warn">ATENÇÃO</span>`
        : "";

      const statusTag = lote.noEncarte ? `<span class="badge">NO ENCARTE</span>` : "";
      const tagsHtml = [statusTag, acaoBadge].filter(Boolean).join(" ");

      return `
        <tr>
          <td class="center mono">${idx + 1}</td>
          <td class="mono bold nowrap">${escapeHtml(lote.codprod)}</td>
          <td>
            <div class="prod-name">${escapeHtml(lote.descricao)}</div>
            <div class="muted">
              ${escapeHtml(lote.embalagem || "")}${compradorLabel ? ` • <strong>Comprador:</strong> ${compradorLabel}` : ""}
            </div>
            ${tagsHtml ? `<div class="tags-row">${tagsHtml}</div>` : ""}
          </td>
          <td class="center mono nowrap">
            <strong>${escapeHtml(lote.dtval)}</strong><br/>
            <span class="${lote.isVencido || lote.diasParaVencer <= 7 ? "warn" : "muted"}">${diasLabel}</span>
          </td>
          <td class="right mono">${estoqueInfo}</td>
          <td class="right mono">
            <div>Este mês: <strong>${lote.vendaMesAtual}</strong> • Média: <strong>${formatRitmoBR(m.mediaMensal).replace("/mês", "")}</strong>/mês</div>
            <div class="muted nowrap">${prev3MonthsLabel}: ${lote.vendaM3} / ${lote.vendaM2} / ${lote.vendaM1}</div>
          </td>
          <td class="right mono nowrap">${ritmoInfo}</td>
          <td class="right mono">${sobraInfo}</td>
          <td class="right mono nowrap">${precoInfo}</td>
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
      size: A4 landscape;
      margin: 8mm;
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
      font-size: 9.5px;
      line-height: 1.3;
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
    .nowrap { white-space: nowrap; }
    .mono { font-family: Consolas, "Courier New", monospace; }
    .bold { font-weight: 700; }
    .prod-name { font-weight: 700; font-size: 10px; color: #111827; }
    .muted { color: #4b5563; font-size: 8.5px; }
    .warn { color: #991b1b; font-weight: 700; }
    .warn-sub { color: #991b1b; font-size: 8.5px; font-weight: 700; }
    .ok { color: #065f46; font-weight: 700; }
    .ok-sub { color: #065f46; font-size: 8px; font-weight: 700; }
    .tags-row { margin-top: 2px; display: flex; gap: 3px; flex-wrap: wrap; }
    .badge {
      display: inline-block;
      border: 1px solid #92400e;
      background: #fef3c7;
      color: #78350f;
      font-size: 7.5px;
      font-weight: 700;
      padding: 0 3px;
      border-radius: 2px;
      margin-left: 3px;
      vertical-align: middle;
    }
    .tag-encarte {
      display: inline-block;
      font-size: 7px;
      font-weight: 700;
      border: 1px solid #065f46;
      padding: 0 2px;
      border-radius: 2px;
      color: #065f46;
    }
    .tag-mult {
      display: inline-block;
      font-size: 7.5px;
      font-weight: 700;
      border: 1px solid #991b1b;
      background: #fef2f2;
      color: #991b1b;
      padding: 0 3px;
      border-radius: 2px;
      margin-top: 1px;
    }
    .tag-crit {
      display: inline-block;
      font-size: 7px;
      font-weight: 700;
      border: 1px solid #991b1b;
      background: #fee2e2;
      color: #991b1b;
      padding: 0 3px;
      border-radius: 2px;
    }
    .tag-warn {
      display: inline-block;
      font-size: 7px;
      font-weight: 700;
      border: 1px solid #b45309;
      background: #fef3c7;
      color: #92400e;
      padding: 0 3px;
      border-radius: 2px;
    }
    .tag-irreg {
      display: inline-block;
      font-size: 7px;
      font-weight: 700;
      border: 1px solid #4b5563;
      background: #f3f4f6;
      color: #374151;
      padding: 0 3px;
      border-radius: 2px;
    }
    .notes-col {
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
        • Ritmo: <strong>${modoMedia === "ponderada_atual" ? "Incluindo este mês" : "Só 3 meses anteriores"}</strong>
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

  <div class="muted" style="margin-bottom: 6px;">
    <strong>Como ler:</strong> <strong>Estoque Livre</strong> = disponível para venda (descontando reservas) • <strong>Ritmo Diário</strong> = venda atual por dia vs. meta diária para zerar antes de vencer • <strong>Sobra Prevista</strong> = estimativa do que não será vendido até a validade.
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 2.5%;" class="center">#</th>
        <th style="width: 5%;">Cód.</th>
        <th style="width: 23.5%;">Produto e Comprador</th>
        <th style="width: 8.5%;" class="center">Validade</th>
        <th style="width: 10%;" class="right">Estoque Livre</th>
        <th style="width: 14.5%;" class="right">Histórico de Vendas</th>
        <th style="width: 10.5%;" class="right">Ritmo Diário</th>
        <th style="width: 10%;" class="right">Sobra Prevista</th>
        <th style="width: 8.5%;" class="right">Preço</th>
        <th style="width: 7%;">Anotação</th>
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
