import type { RebaixaRecord } from "./rebaixa-history";
import { formatIsoDateBR } from "./rebaixa-history";

function escHtml(s?: string | null): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface BuildRebaixaPrintHtmlOptions {
  records: RebaixaRecord[];
  queryLabel?: string;
  now?: Date;
}

export function buildRebaixaReportPrintHtml({
  records,
  queryLabel,
  now = new Date(),
}: BuildRebaixaPrintHtmlOptions): string {
  const printedAt = now.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const rowsHtml = records
    .map((rec, idx) => {
      const periodo =
        rec.dataInicio === rec.dataFim
          ? formatIsoDateBR(rec.dataInicio)
          : `${formatIsoDateBR(rec.dataInicio)} a ${formatIsoDateBR(rec.dataFim)}`;
      const statusBadge = rec.ativoNoEncarte
        ? `<span class="tag-ativa">ATIVA</span>`
        : `<span class="tag-ant">ANTERIOR</span>`;
      const origemLabel = rec.origem === "legado_canva" ? "Arte Antiga" : "Encarte Atual";
      const unitPart = rec.unit ? ` / ${escHtml(rec.unit)}` : "";

      return `
        <tr>
          <td class="c-num">${idx + 1}</td>
          <td class="c-cod">${escHtml(rec.codprod)}</td>
          <td class="c-prod">
            <div class="prod-name">${escHtml(rec.descricao)}</div>
            ${rec.embalagem ? `<div class="prod-sub">${escHtml(rec.embalagem)}</div>` : ""}
          </td>
          <td class="c-status">${statusBadge}</td>
          <td class="c-per">${escHtml(periodo)}</td>
          <td class="c-val"><strong>${rec.precoRebaixaNum > 0 ? `R$ ${escHtml(rec.precoRebaixa)}` : escHtml(rec.precoRebaixa)}</strong>${rec.precoRebaixaNum > 0 ? unitPart : ""}</td>
          <td class="c-dtval">${rec.validadeLote ? escHtml(rec.validadeLote) : "—"}</td>
          <td class="c-orig">${origemLabel}</td>
        </tr>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Relatório de Histórico de Rebaixas - Cescom</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #111827;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.35;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #111827;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .header h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 0.3px;
      text-transform: uppercase;
    }
    .header-sub {
      font-size: 10.5px;
      color: #4b5563;
      margin-top: 2px;
    }
    .meta {
      text-align: right;
      font-size: 10px;
      color: #4b5563;
    }
    .summary {
      display: flex;
      gap: 10px;
      margin-bottom: 10px;
      font-size: 10.5px;
    }
    .summary-pill {
      border: 1px solid #d1d5db;
      border-radius: 6px;
      padding: 4px 8px;
      background: #f9fafb;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th, td {
      border: 1px solid #d1d5db;
      padding: 5px 6px;
      text-align: left;
      vertical-align: middle;
    }
    th {
      background: #f3f4f6;
      font-size: 9.5px;
      font-weight: 800;
      text-transform: uppercase;
      color: #374151;
    }
    tr:nth-child(even) td {
      background: #fafafa;
    }
    .c-num { width: 26px; text-align: center; color: #6b7280; }
    .c-cod { width: 58px; font-family: monospace; font-weight: 700; }
    .prod-name { font-weight: 700; font-size: 10.5px; }
    .prod-sub { font-size: 9.5px; color: #6b7280; }
    .c-status { width: 68px; text-align: center; }
    .c-per { width: 118px; white-space: nowrap; font-weight: 600; }
    .c-val { width: 88px; white-space: nowrap; }
    .c-dtval { width: 72px; white-space: nowrap; text-align: center; }
    .c-orig { width: 74px; text-align: center; font-size: 9.5px; color: #4b5563; }
    .tag-ativa {
      display: inline-block;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 800;
      background: #dcfce7;
      color: #166534;
      border: 1px solid #86efac;
    }
    .tag-ant {
      display: inline-block;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 700;
      background: #f3f4f6;
      color: #374151;
      border: 1px solid #d1d5db;
    }
    .footer {
      margin-top: 10px;
      text-align: right;
      font-size: 9.5px;
      color: #6b7280;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Relatório de Histórico de Rebaixas</h1>
      <div class="header-sub">Consulta Comercial • Encartes de Validade Curta</div>
    </div>
    <div class="meta">
      <div>Impresso em: <strong>${escHtml(printedAt)}</strong></div>
      ${queryLabel ? `<div>Filtro: <strong>${escHtml(queryLabel)}</strong></div>` : ""}
    </div>
  </div>

  <div class="summary">
    <div class="summary-pill">Registros: <strong>${records.length}</strong></div>
    <div class="summary-pill">Ativas: <strong>${records.filter((r) => r.ativoNoEncarte).length}</strong></div>
    <div class="summary-pill">Anteriores: <strong>${records.filter((r) => !r.ativoNoEncarte).length}</strong></div>
  </div>

  <table>
    <thead>
      <tr>
        <th class="c-num">#</th>
        <th class="c-cod">Cód.</th>
        <th>Produto</th>
        <th class="c-status">Status</th>
        <th class="c-per">Período</th>
        <th class="c-val">Valor Rebaixa</th>
        <th class="c-dtval">Val. Lote</th>
        <th class="c-orig">Origem</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="footer">Controle de Rebaixas • Cescom Distribuidor</div>
  <script>
    window.addEventListener("load", function () {
      setTimeout(function () { window.print(); }, 150);
    });
  </script>
</body>
</html>`;
}

export function printRebaixaReport(options: BuildRebaixaPrintHtmlOptions): boolean {
  if (typeof window === "undefined") return false;
  const html = buildRebaixaReportPrintHtml(options);
  const win = window.open("", "_blank", "width=980,height=720");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
