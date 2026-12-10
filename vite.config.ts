// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [
      {
        name: "proxy-image-dev-plugin",
        configureServer(server) {
          let localPalmIndex: Map<string, { filePath: string; isPng: boolean; suffixOrder: number }> | null = null;
          let localPalmIndexPromise: Promise<Map<string, { filePath: string; isPng: boolean; suffixOrder: number }>> | null = null;

          const getPalmCandidateDirs = async () => {
            const path = await import("node:path");
            const os = await import("node:os");
            return [
              process.env["LOCAL_PALM_DIR"],
              "\\\\10.248.22.8\\Fotos_Palm",
              path.join(os.homedir(), "Desktop", "fotos"),
              path.join(os.homedir(), "Desktop", "Fotos_Palm"),
              path.join(os.homedir(), "Desktop", "Fotos_Palm", "fotos"),
            ].filter(Boolean) as string[];
          };

          const getLocalPalmIndex = async () => {
            if (localPalmIndex) return localPalmIndex;
            if (localPalmIndexPromise) return localPalmIndexPromise;

            localPalmIndexPromise = (async () => {
              const fs = await import("node:fs");
              const path = await import("node:path");
              const index = new Map<string, { filePath: string; isPng: boolean; suffixOrder: number }>();
              const candidates = await getPalmCandidateDirs();

              const scanDir = async (dir: string, depth = 0) => {
                if (depth > 3) return;
                let entries: any[];
                try {
                  entries = await fs.promises.readdir(dir, { withFileTypes: true });
                } catch {
                  return;
                }
                for (const entry of entries) {
                  const full = path.join(dir, entry.name);
                  if (entry.isDirectory()) {
                    await scanDir(full, depth + 1);
                    continue;
                  }
                  if (!/\.(png|jpe?g|webp)$/i.test(entry.name)) continue;
                  const match = entry.name.match(/^(\d+)(?:[-_](\d+))?/i);
                  if (!match) continue;
                  const rawCode = match[1].toLowerCase();
                  const stripped = String(parseInt(rawCode, 10));
                  const suffixOrder = match[2] ? parseInt(match[2], 10) : 0;
                  const isPng = /\.png$/i.test(entry.name);

                  for (const key of [rawCode, stripped]) {
                    const prev = index.get(key);
                    if (
                      !prev ||
                      (isPng && !prev.isPng) ||
                      (isPng === prev.isPng && suffixOrder < prev.suffixOrder)
                    ) {
                      index.set(key, { filePath: full, isPng, suffixOrder });
                    }
                  }
                }
              };

              for (const dir of candidates) {
                await scanDir(dir);
              }
              localPalmIndex = index;
              return index;
            })();

            return localPalmIndexPromise;
          };

          const resolvePalmPhotoFileFast = async (rawCodeInput: string) => {
            const fs = await import("node:fs");
            const path = await import("node:path");
            const code = rawCodeInput.trim().toLowerCase();
            if (!code) return null;
            const stripped = /^\d+$/.test(code) ? String(parseInt(code, 10)) : code;

            if (localPalmIndex) {
              const cached = localPalmIndex.get(code) || localPalmIndex.get(stripped);
              if (cached) return cached;
            }

            const candidates = await getPalmCandidateDirs();
            const codeVariants = code === stripped ? [code] : [code, stripped];
            const exts = [".png", ".jpg", ".jpeg", ".webp"];

            for (const dir of candidates) {
              for (const c of codeVariants) {
                for (const ext of exts) {
                  const candidatePath = path.join(dir, `${c}${ext}`);
                  try {
                    await fs.promises.access(candidatePath, fs.constants.R_OK);
                    return { filePath: candidatePath, isPng: ext === ".png" };
                  } catch {
                    /* tenta próximo */
                  }
                }
                for (const suffix of ["-1.png", "_1.png", "-1.jpg", "_1.jpg"]) {
                  const candidatePath = path.join(dir, `${c}${suffix}`);
                  try {
                    await fs.promises.access(candidatePath, fs.constants.R_OK);
                    return { filePath: candidatePath, isPng: suffix.endsWith(".png") };
                  } catch {
                    /* tenta próximo */
                  }
                }
              }
            }

            const idx = await getLocalPalmIndex();
            return idx.get(code) || idx.get(stripped) || null;
          };

          server.middlewares.use(async (req, res, next) => {
            if (req.url && req.url.startsWith("/api/proxy-image")) {
              try {
                const parsedUrl = new URL(req.url, "http://localhost");
                const targetUrl = parsedUrl.searchParams.get("url");
                if (!targetUrl) {
                  res.statusCode = 400;
                  res.end("Missing url param");
                  return;
                }
                const upstream = await fetch(targetUrl, {
                  headers: {
                    "User-Agent":
                      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                  },
                });
                res.statusCode = upstream.status;
                const contentType =
                  upstream.headers.get("content-type") || "image/jpeg";
                res.setHeader("Content-Type", contentType);
                res.setHeader("Access-Control-Allow-Origin", "*");
                res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
                res.setHeader("Cache-Control", "public, max-age=604800, immutable");
                const buf = Buffer.from(await upstream.arrayBuffer());
                res.end(buf);
              } catch (err: any) {
                res.statusCode = 500;
                res.end(err?.message || "Proxy error");
              }
            } else if (req.url && req.url.startsWith("/api/cescom-product")) {
              try {
                const parsedUrl = new URL(req.url, "http://localhost");
                const code = parsedUrl.searchParams.get("code")?.trim();
                const query = parsedUrl.searchParams.get("q")?.trim();
                const onlyPackaging = parsedUrl.searchParams.get("onlyPackaging") === "1";
                const directUrl = parsedUrl.searchParams.get("url")?.trim();
                res.setHeader("Content-Type", "application/json");
                res.setHeader("Access-Control-Allow-Origin", "*");
                if (!code && !query) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ ok: false, error: "Missing code or q" }));
                  return;
                }
                const { parse } = await import("node-html-parser");

                if (code && directUrl && /^https?:\/\/(www\.)?cescom\.com\.br\//i.test(directUrl)) {
                  try {
                    const detailRes = await fetch(directUrl, {
                      headers: {
                        "User-Agent":
                          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                      },
                      signal: AbortSignal.timeout(8000),
                    });
                    if (detailRes.ok) {
                      const detailHtml = await detailRes.text();
                      const detailRoot = parse(detailHtml);
                      const featEl = detailRoot.querySelector(".product__features--embalagem-nome");
                      let packaging = featEl
                        ? featEl.text.replace(/embalagem\s*:\s*/i, "").replace(/\s+/g, " ").trim()
                        : "";
                      if (!packaging) {
                        const opt = detailRoot.querySelector("select option, .product-card__embalagem-select option, .product__options option");
                        if (opt) packaging = opt.text.replace(/\s+/g, " ").trim();
                      }
                      if (packaging) {
                        res.statusCode = 200;
                        res.end(JSON.stringify({
                          ok: true,
                          product: { code, packaging, source: "cescom.com.br" },
                        }));
                        return;
                      }
                    }
                  } catch {
                    /* fallback para /busca?s= */
                  }
                }

                const searchTerm = code || query || "";
                const upstream = await fetch(`https://www.cescom.com.br/busca?s=${encodeURIComponent(searchTerm)}`, {
                  headers: {
                    "User-Agent":
                      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                  },
                  signal: AbortSignal.timeout(10000),
                });
                const html = await upstream.text();
                const root = parse(html);

                if (query && !code) {
                  const products: Array<{ code: string; description: string; image: string; source: string }> = [];
                  const seen = new Set<string>();
                  const allCards = root.querySelectorAll(".product-card");
                  for (const card of allCards) {
                    const infoEl = card.querySelector("[data-codigo-produto], [data-id-produto]");
                    const cCode = (
                      infoEl?.getAttribute("data-codigo-produto") ||
                      infoEl?.getAttribute("data-id-produto") ||
                      ""
                    ).trim();
                    const cName = (
                      infoEl?.getAttribute("data-nome") ||
                      card.querySelector(".product-card__name a")?.text ||
                      card.querySelector(".product-card__name")?.text ||
                      ""
                    ).trim();
                    if (!cCode || !cName || seen.has(cCode)) continue;
                    seen.add(cCode);
                    products.push({
                      code: cCode,
                      description: cName.toUpperCase(),
                      image: `https://cescom.agilecdn.com.br/${cCode}_thumb_1.jpg`,
                      source: "cescom.com.br",
                    });
                    if (products.length >= 12) break;
                  }
                  res.statusCode = 200;
                  res.end(JSON.stringify({ ok: products.length > 0, products }));
                  return;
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
                    if (card.text.includes(code || "")) {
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
                  if (!onlyPackaging) {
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
                            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                        },
                        signal: AbortSignal.timeout(8000),
                      });
                      if (detailRes.ok) {
                        const detailHtml = await detailRes.text();
                        const detailRoot = parse(detailHtml);
                        const featEl = detailRoot.querySelector(".product__features--embalagem-nome");
                        if (featEl) {
                          packaging = featEl.text.replace(/embalagem\s*:\s*/i, "").replace(/\s+/g, " ").trim();
                        } else {
                          const opt = detailRoot.querySelector("select option, .product-card__embalagem-select option, .product__options option");
                          if (opt) packaging = opt.text.replace(/\s+/g, " ").trim();
                        }
                      }
                    } catch {
                      /* ignora timeout/erro na página de detalhe */
                    }
                  }

                  res.statusCode = 200;
                  res.end(JSON.stringify({
                    ok: true,
                    product: {
                      code: matchedCode || code,
                      description: foundName.toUpperCase(),
                      image: resolvedImage,
                      packaging,
                      source: "cescom.com.br",
                    },
                  }));
                } else {
                  res.statusCode = 200;
                  res.end(JSON.stringify({ ok: false, error: "Produto não encontrado no site Cescom" }));
                }
              } catch (err: any) {
                res.statusCode = 200;
                res.end(JSON.stringify({ ok: false, error: err?.message || "Erro de busca" }));
              }
            } else if (req.url && req.url.startsWith("/api/local-palm-photo")) {
              try {
                const fs = await import("node:fs");
                const parsedUrl = new URL(req.url, "http://localhost");
                const code = (parsedUrl.searchParams.get("code") || "").trim();
                const hit = await resolvePalmPhotoFileFast(code);
                if (!hit) {
                  res.statusCode = 404;
                  res.end("Not found");
                  return;
                }
                res.statusCode = 200;
                res.setHeader("Content-Type", hit.isPng ? "image/png" : "image/jpeg");
                res.setHeader("Access-Control-Allow-Origin", "*");
                res.setHeader("Cache-Control", "public, max-age=86400");
                res.end(await fs.promises.readFile(hit.filePath));
              } catch (err: any) {
                res.statusCode = 500;
                res.end(err?.message || "Local Palm error");
              }
            } else if (req.url && req.url.startsWith("/api/local-palm-batch") && req.method === "POST") {
              try {
                const fs = await import("node:fs");
                const chunks: Buffer[] = [];
                for await (const chunk of req) {
                  chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
                }
                const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as {
                  codes?: string[];
                };
                const codes = Array.isArray(body.codes) ? body.codes : [];
                const found: Record<string, string> = {};
                await Promise.all(
                  codes.map(async (raw) => {
                    const c = String(raw || "").trim();
                    if (!c) return;
                    const hit = await resolvePalmPhotoFileFast(c);
                    if (hit) {
                      const mime = hit.isPng ? "image/png" : "image/jpeg";
                      const b64 = (await fs.promises.readFile(hit.filePath)).toString("base64");
                      found[c] = `data:${mime};base64,${b64}`;
                    }
                  })
                );
                res.statusCode = 200;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ ok: true, totalIndexed: localPalmIndex?.size || Object.keys(found).length, found }));
              } catch (err: any) {
                res.statusCode = 200;
                res.end(JSON.stringify({ ok: false, found: {}, error: err?.message || "Batch error" }));
              }
            } else if (req.url && req.url.startsWith("/api/rembg-local") && req.method === "POST") {
              try {
                const path = await import("node:path");
                const { spawn } = await import("node:child_process");
                const rembgPort = process.env['REMBG_PORT'] || "7123";
                const rembgBase = `http://127.0.0.1:${rembgPort}`;

                const ensureRembgServer = async () => {
                  try {
                    const h = await fetch(`${rembgBase}/health`, {
                      signal: AbortSignal.timeout(800),
                    });
                    if (h.ok) return true;
                  } catch {
                    /* não está rodando ainda */
                  }

                  const scriptPath = path.resolve(process.cwd(), "scripts", "rembg_server.py");
                  const child = spawn("python", [scriptPath], {
                    detached: true,
                    stdio: "ignore",
                    windowsHide: true,
                  });
                  child.unref();

                  for (let i = 0; i < 20; i++) {
                    await new Promise((r) => setTimeout(r, 400));
                    try {
                      const h = await fetch(`${rembgBase}/health`, {
                        signal: AbortSignal.timeout(800),
                      });
                      if (h.ok) return true;
                    } catch {
                      /* aguardando boot */
                    }
                  }
                  return false;
                };

                const chunks: Buffer[] = [];
                for await (const chunk of req) {
                  chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
                }
                const rawBody = Buffer.concat(chunks).toString("utf8") || "{}";

                const ready = await ensureRembgServer();
                if (!ready) {
                  res.statusCode = 503;
                  res.setHeader("Content-Type", "application/json");
                  res.end(
                    JSON.stringify({
                      ok: false,
                      error: "Servidor local rembg/BiRefNet não respondeu.",
                    })
                  );
                  return;
                }

                const upstream = await fetch(`${rembgBase}/remove`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: rawBody,
                  signal: AbortSignal.timeout(120000),
                });
                const text = await upstream.text();
                res.statusCode = upstream.status;
                res.setHeader("Content-Type", "application/json");
                res.end(text);
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ ok: false, error: err?.message || "Erro rembg-local" }));
              }
            } else if (req.url?.startsWith("/api/photocraft/fetch-image")) {
              try {
                const reqUrl = new URL(req.url, "http://localhost");
                const targetUrl = reqUrl.searchParams.get("url") || "";
                if (!/^https?:\/\//i.test(targetUrl)) {
                  res.statusCode = 400;
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify({ ok: false, error: "URL inválida." }));
                  return;
                }
                const fetched = await fetch(targetUrl, {
                  headers: { "User-Agent": "Mozilla/5.0" },
                  signal: AbortSignal.timeout(15000),
                });
                if (!fetched.ok) {
                  res.statusCode = 502;
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify({ ok: false, error: "Falha ao baixar imagem." }));
                  return;
                }
                const contentType = fetched.headers.get("content-type") || "image/png";
                const buf = Buffer.from(await fetched.arrayBuffer());
                res.statusCode = 200;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ ok: true, dataUrl: `data:${contentType};base64,${buf.toString("base64")}` }));
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ ok: false, error: err?.message || "Erro ao baixar imagem" }));
              }
            } else if (req.url?.startsWith("/api/photocraft/open") && req.method === "POST") {
              try {
                const fs = await import("node:fs");
                const path = await import("node:path");
                const os = await import("node:os");
                const { spawn } = await import("node:child_process");

                const chunks: Buffer[] = [];
                for await (const chunk of req) {
                  chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
                }
                const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
                const imageSrc = String(body.image || "").trim();
                const psdBase64 = typeof body.psdBase64 === "string" ? body.psdBase64.trim() : "";
                const label = String(body.name || "produto")
                  .replace(/[^a-zA-Z0-9_-]/g, "_")
                  .slice(0, 32);

                const exeCandidates = [
                  process.env["PHOTOCRAFT_EXE"],
                  "C:\\Program Files\\ArtCraft\\PhotoCraft\\photocraft.exe",
                  path.join(os.homedir(), "AppData", "Local", "Programs", "PhotoCraft", "photocraft.exe"),
                ].filter(Boolean) as string[];
                const exePath = exeCandidates.find((p) => fs.existsSync(p));
                if (!exePath) {
                  res.statusCode = 200;
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify({ ok: false, reason: "not_installed" }));
                  return;
                }

                const dir = path.join(os.tmpdir(), "encarte-photocraft-smart-objects");
                fs.mkdirSync(dir, { recursive: true });
                const sessionId = `pc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                const altPsdPath = path.join(dir, `${sessionId}_${label}.psd`);
                const altPngPath = path.join(dir, `${sessionId}_${label}.png`);

                let filePath = altPngPath;
                if (psdBase64) {
                  const psdBuf = Buffer.from(psdBase64, "base64");
                  if (psdBuf.length >= 4 && psdBuf.subarray(0, 4).toString("ascii") === "8BPS") {
                    filePath = altPsdPath;
                    fs.writeFileSync(filePath, psdBuf);
                  }
                }

                if (filePath === altPngPath) {
                  let imgBuf: Buffer | null = null;
                  if (imageSrc.startsWith("data:image")) {
                    const base64Part = imageSrc.split(",")[1] || "";
                    imgBuf = Buffer.from(base64Part, "base64");
                  } else if (/^https?:\/\//i.test(imageSrc)) {
                    const fetched = await fetch(imageSrc, {
                      headers: { "User-Agent": "Mozilla/5.0" },
                      signal: AbortSignal.timeout(15000),
                    });
                    if (fetched.ok) {
                      imgBuf = Buffer.from(await fetched.arrayBuffer());
                    }
                  } else if (imageSrc.startsWith("/")) {
                    const localFile = path.join(process.cwd(), "public", imageSrc.replace(/^\/+/, ""));
                    if (fs.existsSync(localFile)) {
                      imgBuf = fs.readFileSync(localFile);
                    }
                  }

                  if (!imgBuf || imgBuf.length === 0) {
                    res.statusCode = 400;
                    res.setHeader("Content-Type", "application/json");
                    res.end(JSON.stringify({ ok: false, error: "Imagem inválida para abrir no PhotoCraft." }));
                    return;
                  }
                  fs.writeFileSync(filePath, imgBuf);
                }

                const mtimeMs = fs.statSync(filePath).mtimeMs;

                const globalStore = globalThis as unknown as {
                  __photocraftSmartSessions?: Map<
                    string,
                    { filePath: string; altPsdPath: string; altPngPath: string; lastMtimeMs: number }
                  >;
                };
                if (!globalStore.__photocraftSmartSessions) {
                  globalStore.__photocraftSmartSessions = new Map();
                }
                globalStore.__photocraftSmartSessions.set(sessionId, {
                  filePath,
                  altPsdPath,
                  altPngPath,
                  lastMtimeMs: mtimeMs,
                });

                const child = spawn(exePath, [filePath], {
                  detached: true,
                  stdio: "ignore",
                  windowsHide: false,
                });
                child.unref();

                res.statusCode = 200;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ ok: true, sessionId, filePath }));
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ ok: false, error: err?.message || "Erro ao abrir PhotoCraft" }));
              }
            } else if (req.url?.startsWith("/api/photocraft/poll")) {
              try {
                const fs = await import("node:fs");
                const reqUrl = new URL(req.url, "http://localhost");
                const sessionId = reqUrl.searchParams.get("sessionId") || "";
                const globalStore = globalThis as unknown as {
                  __photocraftSmartSessions?: Map<
                    string,
                    { filePath: string; altPsdPath: string; altPngPath: string; lastMtimeMs: number }
                  >;
                };
                const session = globalStore.__photocraftSmartSessions?.get(sessionId);
                if (!session) {
                  res.statusCode = 200;
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify({ ok: true, updated: false }));
                  return;
                }
                const candidates = Array.from(
                  new Set([session.filePath, session.altPsdPath, session.altPngPath].filter(Boolean))
                );
                for (const candidate of candidates) {
                  if (!fs.existsSync(candidate)) continue;
                  const stat = fs.statSync(candidate);
                  if (stat.size === 0 || stat.mtimeMs <= session.lastMtimeMs + 50) continue;
                  const buf = fs.readFileSync(candidate);
                  if (buf.length === 0) continue;

                  if (candidate.toLowerCase().endsWith(".psd")) {
                    if (buf.length < 4 || buf.subarray(0, 4).toString("ascii") !== "8BPS") continue;
                    session.lastMtimeMs = stat.mtimeMs;
                    session.filePath = candidate;
                    res.statusCode = 200;
                    res.setHeader("Content-Type", "application/json");
                    res.end(JSON.stringify({ ok: true, updated: true, psdBase64: buf.toString("base64") }));
                    return;
                  }

                  session.lastMtimeMs = stat.mtimeMs;
                  session.filePath = candidate;
                  const dataUrl = `data:image/png;base64,${buf.toString("base64")}`;
                  res.statusCode = 200;
                  res.setHeader("Content-Type", "application/json");
                  res.end(JSON.stringify({ ok: true, updated: true, dataUrl }));
                  return;
                }
                res.statusCode = 200;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ ok: true, updated: false }));
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ ok: false, error: err?.message || "Erro poll PhotoCraft" }));
              }
            } else {
              next();
            }
          });
        },
      },
    ],
  },
});
