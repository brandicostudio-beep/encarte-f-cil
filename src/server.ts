import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

const CESCOM_FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
};

interface ServerCescomItem {
  code: string;
  description: string;
  image: string;
  source: string;
}

const serverCescomCatalog = new Map<string, ServerCescomItem>();

function normalizeServerSearchText(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function indexServerCescomItems(items: ServerCescomItem[]): void {
  for (const item of items) {
    if (!item.code || !item.description) continue;
    const key = item.code.trim();
    const prev = serverCescomCatalog.get(key);
    if (!prev || (!prev.image && item.image) || item.description.length > prev.description.length) {
      serverCescomCatalog.set(key, {
        code: key,
        description: item.description.toUpperCase().trim(),
        image: item.image || prev?.image || `https://cescom.agilecdn.com.br/${key}_thumb_1.jpg`,
        source: "cescom.com.br",
      });
    }
  }
}

function searchServerCescomCatalog(query: string, limit = 25): ServerCescomItem[] {
  const raw = query.trim();
  if (!raw) return [];
  const norm = normalizeServerSearchText(raw);
  const tokens = norm.split(/\s+/).filter(Boolean);
  const isNumeric = /^\d+$/.test(raw);
  const exact: ServerCescomItem[] = [];
  const prefix: ServerCescomItem[] = [];
  const phrase: ServerCescomItem[] = [];
  const tokenMatches: ServerCescomItem[] = [];

  for (const item of serverCescomCatalog.values()) {
    const code = item.code.trim();
    const descNorm = normalizeServerSearchText(item.description);
    if (code === raw) {
      exact.push(item);
    } else if (isNumeric && code.startsWith(raw)) {
      prefix.push(item);
    } else if (code.includes(raw)) {
      prefix.push(item);
    } else if (descNorm.includes(norm)) {
      phrase.push(item);
    } else if (tokens.length > 1 && tokens.every((t) => descNorm.includes(t) || code.includes(t))) {
      tokenMatches.push(item);
    }
  }
  return [...exact, ...prefix, ...phrase, ...tokenMatches].slice(0, limit);
}

function extractProductsFromCescomRoot(root: any): ServerCescomItem[] {
  const items: ServerCescomItem[] = [];
  const seenCodes = new Set<string>();
  const cards = root.querySelectorAll(".product-card, [data-codigo-produto]");
  for (const card of cards) {
    const cardCode =
      card.getAttribute("data-codigo-produto")?.trim() ||
      card.querySelector("[data-codigo-produto]")?.getAttribute("data-codigo-produto")?.trim() ||
      card.getAttribute("data-id-produto")?.trim() ||
      card.querySelector("[data-id-produto]")?.getAttribute("data-id-produto")?.trim() ||
      "";
    const name =
      card.getAttribute("data-nome")?.trim() ||
      card.querySelector("[data-nome]")?.getAttribute("data-nome")?.trim() ||
      card.querySelector(".product-card__name a")?.text?.trim() ||
      card.querySelector(".product-card__name")?.text?.trim() ||
      "";
    if (cardCode && name && !seenCodes.has(cardCode)) {
      seenCodes.add(cardCode);
      const imgEl = card.querySelector?.("img");
      const rawImg =
        imgEl?.getAttribute?.("src") ||
        imgEl?.getAttribute?.("data-src") ||
        imgEl?.getAttribute?.("data-lazy") ||
        "";
      items.push({
        code: cardCode,
        description: name.toUpperCase().trim(),
        image: /^https?:\/\//i.test(rawImg)
          ? rawImg
          : `https://cescom.agilecdn.com.br/${cardCode}_thumb_1.jpg`,
        source: "cescom.com.br",
      });
    }
  }
  indexServerCescomItems(items);
  return items;
}

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const captured = consumeLastCapturedError();
  const err = captured ?? new Error(`h3 swallowed SSR error: ${body}`);
  console.error(err);
  return new Response(renderErrorPage(err), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    if (env && typeof env === "object") {
      try {
        (globalThis as any).__CF_ENV__ = env;
      } catch {}
    }

    // Proxy de imagens remoto com CORS irrestrito para recorte transparente no canvas
    try {
      const reqUrl = new URL(request.url);
      if (reqUrl.pathname === "/api/proxy-image") {
        const targetUrl = reqUrl.searchParams.get("url");
        if (!targetUrl) {
          return new Response("Missing url param", { status: 400 });
        }
        const upstream = await fetch(targetUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
          },
        });
        if (!upstream.ok) {
          return new Response(`Upstream error: ${upstream.status}`, {
            status: upstream.status,
          });
        }
        const contentType = upstream.headers.get("content-type") || "image/jpeg";
        const body = await upstream.arrayBuffer();
        return new Response(body, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Cache-Control": "public, max-age=604800, immutable",
          },
        });
      }

      // Remoção de fundo profissional via API (remove.bg ou PhotoRoom)
      if (reqUrl.pathname === "/api/remove-bg" && request.method === "POST") {
        try {
          const body = (await request.json()) as {
            imageDataUrl?: string;
            provider?: "removebg" | "photoroom";
            apiKey?: string;
          };
          const imageDataUrl = (body?.imageDataUrl || "").trim();
          const rawKey = (body?.apiKey || "").trim();
          const requestedProvider = body?.provider === "removebg" ? "removebg" : "photoroom";
          const provider =
            rawKey.startsWith("sandbox_sk_pr_") || rawKey.startsWith("sk_pr_")
              ? "photoroom"
              : requestedProvider;
          const apiKey = (
            rawKey ||
            (provider === "photoroom"
              ? process.env['PHOTOROOM_API_KEY']
              : process.env['REMOVE_BG_API_KEY']) ||
            ""
          ).trim();

          if (!imageDataUrl) {
            return new Response(JSON.stringify({ ok: false, error: "Imagem não informada." }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (!apiKey) {
            return new Response(
              JSON.stringify({
                ok: false,
                error: `Chave de API do ${provider === "photoroom" ? "PhotoRoom" : "remove.bg"} não configurada.`,
                needsApiKey: true,
              }),
              {
                status: 400,
                headers: { "Content-Type": "application/json" },
              }
            );
          }

          let imageBlob: Blob;
          if (imageDataUrl.startsWith("data:")) {
            const commaIdx = imageDataUrl.indexOf(",");
            const header = imageDataUrl.slice(5, commaIdx);
            const mime = header.split(";")[0] || "image/png";
            const b64 = imageDataUrl.slice(commaIdx + 1);
            const bytes = Buffer.from(b64, "base64");
            imageBlob = new Blob([bytes], { type: mime });
          } else {
            const imgRes = await fetch(imageDataUrl);
            if (!imgRes.ok) {
              return new Response(JSON.stringify({ ok: false, error: "Falha ao baixar a imagem original." }), {
                status: 400,
                headers: { "Content-Type": "application/json" },
              });
            }
            const arrBuf = await imgRes.arrayBuffer();
            const contentType = imgRes.headers.get("content-type") || "image/png";
            imageBlob = new Blob([arrBuf], { type: contentType });
          }

          const formData = new FormData();
          formData.append("image_file", imageBlob, "product.png");

          let apiRes: Response;
          if (provider === "photoroom") {
            apiRes = await fetch("https://sdk.photoroom.com/v1/segment", {
              method: "POST",
              headers: { "x-api-key": apiKey },
              body: formData,
            });
          } else {
            formData.append("size", "auto");
            formData.append("format", "png");
            apiRes = await fetch("https://api.remove.bg/v1.0/removebg", {
              method: "POST",
              headers: { "X-Api-Key": apiKey },
              body: formData,
            });
          }

          if (!apiRes.ok) {
            const errText = await apiRes.text().catch(() => "");
            return new Response(
              JSON.stringify({
                ok: false,
                error: `Erro ${apiRes.status} na API ${provider}: ${errText.slice(0, 180)}`,
              }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              }
            );
          }

          const outBuf = Buffer.from(await apiRes.arrayBuffer());
          const outDataUrl = `data:image/png;base64,${outBuf.toString("base64")}`;
          return new Response(JSON.stringify({ ok: true, dataUrl: outDataUrl }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          return new Response(
            JSON.stringify({ ok: false, error: err?.message || "Erro interno ao remover fundo." }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }
          );
        }
      }

      // Leitura nativa da pasta local padrão (quando executado localmente no Windows)
      if (reqUrl.pathname === "/api/local-photos") {
        const code = reqUrl.searchParams.get("code")?.trim();
        if (!code) {
          return new Response(JSON.stringify({ ok: false, error: "Missing code" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        try {
          const fs = await import("node:fs");
          const path = await import("node:path");
          const baseDir = process.env['LOCAL_PHOTOS_DIR'] || "C:\\Users\\JOAO_VITOR\\Desktop\\fotos";
          if (!fs.existsSync(baseDir)) {
            return new Response(JSON.stringify({ ok: false }), {
              status: 404,
              headers: { "Content-Type": "application/json" },
            });
          }
          const clean = code.toLowerCase();
          const stripped = /^\d+$/.test(clean) ? String(parseInt(clean, 10)) : clean;
          const entries = fs.readdirSync(baseDir);
          const match = entries.find((name) => {
            const m = name.match(/^([^.\-_]+)(?:[-_]\d+)?\.(png|jpe?g|webp)$/i);
            if (!m) return false;
            const stem = m[1].trim().toLowerCase();
            return stem === clean || stem === stripped;
          });
          if (!match) {
            return new Response(JSON.stringify({ ok: false }), {
              status: 404,
              headers: { "Content-Type": "application/json" },
            });
          }
          const fullPath = path.join(baseDir, match);
          const buf = fs.readFileSync(fullPath);
          const ext = path.extname(match).toLowerCase().replace(".", "");
          const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
          const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
          return new Response(JSON.stringify({ ok: true, filename: match, dataUrl }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch {
          return new Response(JSON.stringify({ ok: false }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
      }

      // Sincronização e leitura do catálogo completo do site https://www.cescom.com.br/
      if (reqUrl.pathname === "/api/cescom-catalog") {
        const action = reqUrl.searchParams.get("action") || "categories";
        const jsonHeaders = {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        };

        if (action === "all") {
          return new Response(
            JSON.stringify({
              ok: true,
              products: Array.from(serverCescomCatalog.values()),
              totalIndexed: serverCescomCatalog.size,
            }),
            { status: 200, headers: jsonHeaders }
          );
        }

        const { parse } = await import("node-html-parser");

        if (action === "categories") {
          try {
            const homeRes = await fetch("https://www.cescom.com.br/", {
              headers: CESCOM_FETCH_HEADERS,
              signal: AbortSignal.timeout(8000),
            });
            const isWafBlocked = homeRes.status === 202 || homeRes.status === 403;
            if (!homeRes.ok || isWafBlocked) {
              return new Response(
                JSON.stringify({
                  ok: false,
                  wafBlocked: isWafBlocked,
                  categories: [],
                  totalIndexed: serverCescomCatalog.size,
                  error: isWafBlocked
                    ? `Site Cescom solicitou verificação anti-bot (HTTP ${homeRes.status})`
                    : `Cescom HTTP ${homeRes.status}`,
                }),
                { status: 200, headers: jsonHeaders }
              );
            }
            const html = await homeRes.text();
            const root = parse(html);
            const homeProducts = extractProductsFromCescomRoot(root);
            const catMap = new Map<string, { url: string; label: string }>();
            for (const a of root.querySelectorAll("a[href]")) {
              const href = (a.getAttribute("href") || "").trim();
              if (!/\/c\/\d+/i.test(href)) continue;
              const abs = new URL(href, "https://www.cescom.com.br/").toString().split("?")[0];
              if (!catMap.has(abs)) {
                const label = a.text.replace(/\s+/g, " ").trim() || abs.split("/").pop() || abs;
                catMap.set(abs, { url: abs, label });
              }
            }
            return new Response(
              JSON.stringify({
                ok: true,
                categories: Array.from(catMap.values()),
                products: homeProducts,
                totalIndexed: serverCescomCatalog.size,
              }),
              { status: 200, headers: jsonHeaders }
            );
          } catch (err: any) {
            return new Response(
              JSON.stringify({ ok: false, error: err?.message || "Erro ao ler categorias", categories: [] }),
              { status: 200, headers: jsonHeaders }
            );
          }
        }

        if (action === "sync") {
          const catUrl = reqUrl.searchParams.get("url")?.trim();
          const page = Math.max(1, Number(reqUrl.searchParams.get("page") || "1") || 1);
          if (!catUrl || !/^https:\/\/(www\.)?cescom\.com\.br\//i.test(catUrl)) {
            return new Response(JSON.stringify({ ok: false, error: "URL inválida" }), {
              status: 400,
              headers: jsonHeaders,
            });
          }
          try {
            const target = new URL(catUrl);
            target.searchParams.set("page", String(page));
            const resPage = await fetch(target.toString(), {
              headers: CESCOM_FETCH_HEADERS,
              signal: AbortSignal.timeout(8000),
            });
            const isWafBlocked = resPage.status === 202 || resPage.status === 403;
            if (!resPage.ok || isWafBlocked) {
              return new Response(
                JSON.stringify({
                  ok: false,
                  wafBlocked: isWafBlocked,
                  products: [],
                  hasNextPage: false,
                  totalIndexed: serverCescomCatalog.size,
                  error: isWafBlocked
                    ? `Site Cescom solicitou verificação anti-bot (HTTP ${resPage.status})`
                    : `Cescom HTTP ${resPage.status}`,
                }),
                { status: 200, headers: jsonHeaders }
              );
            }
            const html = await resPage.text();
            const root = parse(html);
            const products = extractProductsFromCescomRoot(root);
            const hasNextPage =
              products.length > 0 &&
              Boolean(
                root.querySelector(`a[href*="page=${page + 1}"], .pagination .page-item:not(.disabled) a[rel="next"]`)
              );
            return new Response(
              JSON.stringify({
                ok: true,
                products,
                hasNextPage,
                nextPage: hasNextPage ? page + 1 : null,
                totalIndexed: serverCescomCatalog.size,
              }),
              { status: 200, headers: jsonHeaders }
            );
          } catch (err: any) {
            return new Response(
              JSON.stringify({ ok: false, error: err?.message || "Erro ao sincronizar página", products: [] }),
              { status: 200, headers: jsonHeaders }
            );
          }
        }
      }

      // Busca oficial de produto no site https://www.cescom.com.br por código ou descrição
      if (reqUrl.pathname === "/api/cescom-product") {
        const code = reqUrl.searchParams.get("code")?.trim();
        const query = reqUrl.searchParams.get("q")?.trim();
        const searchTerm = code || query;
        if (!searchTerm) {
          return new Response(JSON.stringify({ ok: false, error: "Missing code or q" }), {
            status: 400,
            headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
          });
        }
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 6000);
          let upstream: Response;
          try {
            upstream = await fetch(`https://www.cescom.com.br/busca?s=${encodeURIComponent(searchTerm)}`, {
              signal: controller.signal,
              headers: CESCOM_FETCH_HEADERS,
            });
          } finally {
            clearTimeout(timeoutId);
          }
          const isWafBlocked = upstream.status === 202 || upstream.status === 403;
          if (!upstream.ok || isWafBlocked) {
            const cachedMatches = query && !code ? searchServerCescomCatalog(query, 25) : [];
            const cachedExact = code ? serverCescomCatalog.get(code) : undefined;
            if (cachedExact) {
              return new Response(JSON.stringify({ ok: true, product: cachedExact, fromCache: true }), {
                status: 200,
                headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
              });
            }
            return new Response(
              JSON.stringify({
                ok: cachedMatches.length > 0,
                products: cachedMatches,
                wafBlocked: isWafBlocked,
                error: isWafBlocked
                  ? `Site Cescom solicitou verificação anti-bot (HTTP ${upstream.status})`
                  : `Cescom HTTP ${upstream.status}`,
              }),
              {
                status: 200,
                headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
              }
            );
          }
          const html = await upstream.text();
          const { parse } = await import("node-html-parser");
          const root = parse(html);

          if (query && !code) {
            const extracted = extractProductsFromCescomRoot(root);
            const cachedMatches = searchServerCescomCatalog(query, 25);
            const mergedMap = new Map<string, ServerCescomItem>();
            for (const item of [...extracted, ...cachedMatches]) {
              if (!mergedMap.has(item.code)) mergedMap.set(item.code, item);
            }
            const items = Array.from(mergedMap.values()).slice(0, 25);

            return new Response(
              JSON.stringify({
                ok: items.length > 0,
                products: items,
                totalIndexed: serverCescomCatalog.size,
              }),
              {
                status: 200,
                headers: {
                  "Content-Type": "application/json",
                  "Access-Control-Allow-Origin": "*",
                  ...(items.length > 0 ? { "Cache-Control": "public, max-age=1800" } : {}),
                },
              }
            );
          }

          let foundName = "";
          let matchedCode = code || "";
          let matchedCard: any = null;
          const matches = root.querySelectorAll(`[data-codigo-produto='${code}'], [data-id-produto='${code}']`);
          for (const m of matches) {
            const cardContainer = m.closest(".product-card") || m;
            const dn =
              m.getAttribute("data-nome")?.trim() ||
              cardContainer.querySelector("[data-nome]")?.getAttribute("data-nome")?.trim() ||
              cardContainer.querySelector(".product-card__name a")?.text?.trim() ||
              cardContainer.querySelector(".product-card__name")?.text?.trim();
            if (dn) {
              foundName = dn;
              matchedCard = cardContainer;
              break;
            }
          }
          if (!foundName) {
            const allCards = root.querySelectorAll(".product-card");
            for (const card of allCards) {
              if (code && card.text.includes(code)) {
                const name = card.querySelector(".product-card__name a")?.text?.trim()
                  || card.querySelector("[data-nome]")?.getAttribute("data-nome")
                  || card.querySelector(".product-card__name")?.text?.trim();
                if (name) {
                  foundName = name;
                  matchedCard = card;
                  break;
                }
              }
            }
          }
          if (!foundName) {
            const first = root.querySelector(".product-card");
            if (first) {
              const name = first.querySelector(".product-card__name a")?.text?.trim()
                || first.querySelector("[data-nome]")?.getAttribute("data-nome")
                || first.querySelector(".product-card__name")?.text?.trim();
              if (name) {
                foundName = name;
                matchedCard = first;
              }
            }
          }

          if (foundName) {
            const infoEl = matchedCard?.querySelector?.("[data-codigo-produto], [data-id-produto]") || matchedCard;
            const cardCode = infoEl?.getAttribute?.("data-codigo-produto")?.trim();
            const cardId = infoEl?.getAttribute?.("data-id-produto")?.trim();
            if (cardCode) matchedCode = cardCode;
            else if (cardId) matchedCode = cardId;

            const imgEl = matchedCard?.querySelector?.("img");
            const rawImgSrc =
              imgEl?.getAttribute?.("src") ||
              imgEl?.getAttribute?.("data-src") ||
              imgEl?.getAttribute?.("data-lazy") ||
              "";
            const candidates = Array.from(
              new Set(
                [
                  /^https?:\/\//i.test(rawImgSrc) ? rawImgSrc : "",
                  matchedCode ? `https://cescom.agilecdn.com.br/${matchedCode}_thumb_1.jpg` : "",
                  cardId && cardId !== matchedCode ? `https://cescom.agilecdn.com.br/${cardId}_thumb_1.jpg` : "",
                ].filter(Boolean)
              )
            );
            let resolvedImage = "";
            for (const cand of candidates) {
              try {
                const headRes = await fetch(cand, {
                  method: "HEAD",
                  signal: AbortSignal.timeout(2500),
                });
                if (headRes.ok) {
                  resolvedImage = cand;
                  break;
                }
              } catch {
                /* ignora timeout/erro de rede na verificação */
              }
            }

            const productHref =
              matchedCard?.getAttribute?.("href") ||
              matchedCard?.querySelector?.("a[href]")?.getAttribute?.("href") ||
              matchedCard?.closest?.(".product-card")?.querySelector?.("a[href]")?.getAttribute?.("href") ||
              "";
            let packaging = "";
            if (productHref && /^https?:\/\//i.test(productHref)) {
              try {
                const detailRes = await fetch(productHref, {
                  headers: {
                    "User-Agent":
                      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
                  },
                  signal: AbortSignal.timeout(4500),
                });
                if (detailRes.ok) {
                  const detailHtml = await detailRes.text();
                  const detailRoot = parse(detailHtml);
                  const featEl = detailRoot.querySelector(".product__features--embalagem-nome");
                  if (featEl) {
                    packaging = featEl.text.replace(/embalagem\s*:\s*/i, "").replace(/\s+/g, " ").trim();
                  }
                }
              } catch {
                /* ignora timeout/erro na página de detalhe */
              }
            }

            return new Response(
              JSON.stringify({
                ok: true,
                product: {
                  code: matchedCode || code,
                  description: foundName.toUpperCase(),
                  image: resolvedImage,
                  packaging,
                  source: "cescom.com.br",
                },
              }),
              {
                status: 200,
                headers: {
                  "Content-Type": "application/json",
                  "Access-Control-Allow-Origin": "*",
                  "Cache-Control": "public, max-age=86400",
                },
              }
            );
          }

          return new Response(JSON.stringify({ ok: false, error: "Produto não encontrado no site Cescom" }), {
            status: 200,
            headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
          });
        } catch (err: any) {
          return new Response(JSON.stringify({ ok: false, error: err?.message || "Erro de busca" }), {
            status: 200,
            headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
          });
        }
      }
    } catch (err: any) {
      console.warn("Proxy image / lookup error:", err);
    }

    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(error), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
