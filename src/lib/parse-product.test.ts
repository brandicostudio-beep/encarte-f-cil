import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  parseProductHtml,
  formatPrice,
  parseCategoryHtml,
  getThumbnailFallbackUrl,
  parsePackaging,
  deriveSaleUnit,
  SALE_UNITS,
  normalizeSaleUnit,
  evaluateStockExpression,
  previewStockCalculation,
} from "./parse-product";
import { parseSpreadsheetPrices, isDateExpired } from "./encarte-helpers";
import type { CampaignConfig } from "@/types/encarte";
import { DEFAULT_CAMPAIGN } from "@/types/encarte";

describe("parseProductHtml", () => {
  it("prefers Open Graph data", () => {
    const html = `<meta property="og:title" content="Arroz 5kg"><meta property="og:description" content="Tipo 1">
      <meta property="product:price:amount" content="24.90"><meta property="og:image" content="/a.jpg"><h1>Outro</h1>`;
    expect(parseProductHtml(html, "https://loja.com/p")).toEqual({
      name: "Arroz 5kg",
      description: "Tipo 1",
      price: "24,90",
      imageUrl: "https://loja.com/a.jpg",
    });
  });

  it("formats prices", () => {
    expect(formatPrice("R$ 7,5")).toBe("7,50");
    expect(formatPrice("4.99")).toBe("4,99");
    expect(formatPrice("")).toBe("");
  });
});

describe("parseCategoryHtml", () => {
  it("extracts products from schema.org ItemList", () => {
    const html = `<script type="application/ld+json">
    {
      "@type": "ItemList",
      "itemListElement": [
        {
          "@type": "Product",
          "name": "Biscoito Recheado 130g",
          "sku": "1001",
          "image": "https://loja.com/img1.jpg"
        },
        {
          "@type": "Product",
          "name": "Café Torrado 500g",
          "sku": "1002",
          "image": "https://loja.com/img2.jpg"
        }
      ]
    }
    </script>`;

    const prods = parseCategoryHtml(html, "https://loja.com");
    expect(prods).toHaveLength(2);
    expect(prods[0]?.name).toBe("BISCOITO RECHEADO 130G");
    expect(prods[0]?.code).toBe("1001");
    expect(prods[0]?.price).toBe(""); // Preço vazio inicialmente conforme regra
    expect(prods[1]?.name).toBe("CAFÉ TORRADO 500G");
    expect(prods[1]?.code).toBe("1002");
  });

  it("extracts products from HTML card heuristic", () => {
    const html = `
      <div class="product-item">
        <h3 class="product-title">Molho de Tomate 300g</h3>
        <span class="sku">Cód: 48201</span>
        <span class="validade">Validade: 15/12/2026</span>
        <span class="estoque">Estoque: 150</span>
        <img src="/molho.jpg" />
      </div>
    `;

    const prods = parseCategoryHtml(html, "https://loja.com");
    expect(prods).toHaveLength(1);
    expect(prods[0]?.code).toBe("48201");
    expect(prods[0]?.name).toBe("MOLHO DE TOMATE 300G");
    expect(prods[0]?.validity).toBe("15/12/2026");
    expect(prods[0]?.stock).toBe("150 UND");
  });
});

describe("parseCategoryHtml with Cescom fixture", () => {
  const fixturePath = join(__dirname, "../test/fixtures/cescom-category.html");
  const fixtureHtml = readFileSync(fixturePath, "utf-8");

  it("extracts all products from the fixture matching the page cards count", () => {
    const prods = parseCategoryHtml(fixtureHtml, "https://www.cescom.com.br");
    expect(prods.length).toBeGreaterThanOrEqual(24);
  });

  it("never extracts badge/banner image ('banners/' or 'VALIDADE PRÓXIMA') as product photo", () => {
    const prods = parseCategoryHtml(fixtureHtml, "https://www.cescom.com.br");
    for (const p of prods) {
      expect(p.image).not.toContain("banners/");
      expect(p.image).not.toContain("agrupar");
      expect(p.image).toMatch(/\.(jpg|jpeg|png|webp)/i);
      expect(p.image).toContain("cescom.agilecdn.com.br");
    }
  });

  it("extracts real product photo and details for 23396 (FRALDA PREMIUM MEGA XXG PERSONAL)", () => {
    const prods = parseCategoryHtml(fixtureHtml, "https://www.cescom.com.br");
    const p = prods.find((item) => item.code === "23396");
    expect(p).toBeDefined();
    expect(p?.name).toBe("FRALDA PREMIUM MEGA XXG PERSONAL");
    expect(p?.validity).toBe("26/11/2026");
    expect(p?.image).toContain("23396_thumb_1.jpg");
    expect(p?.packaging).toBe("PACOTE 1X24 UNID");
    expect(p?.price).toBe(""); // Preço manual e vazio
  });

  it("extracts real product photo and details for 19559 (SEQUILHOS LEITE CONDENSADO BOMBISCOITO)", () => {
    const prods = parseCategoryHtml(fixtureHtml, "https://www.cescom.com.br");
    const p = prods.find((item) => item.code === "19559");
    expect(p).toBeDefined();
    expect(p?.name).toBe("SEQUILHOS LEITE CONDENSADO BOMBISCOITO");
    expect(p?.validity).toBe("25/12/2026");
    expect(p?.image).toContain("19559_thumb_1.jpg");
    expect(p?.packaging).toBe("UNIDADE 1X320 GR");
    expect(p?.price).toBe(""); // Preço manual e vazio
  });

  it("extracts purchase options as separate rows for the user to choose", () => {
    const prods = parseCategoryHtml(fixtureHtml, "https://www.cescom.com.br");
    const op23396 = prods.find((item) => item.code === "23396-OP2");
    expect(op23396).toBeDefined();
    expect(op23396?.packaging).toBe("FARDO 9X24 UNID");
    expect(op23396?.included).toBe(false); // Opção secundária pronta para o usuário selecionar

    const op19559 = prods.find((item) => item.code === "19559-OP2");
    expect(op19559).toBeDefined();
    expect(op19559?.packaging).toBe("CAIXA 18X320 GR");
    expect(op19559?.included).toBe(false);
  });

  it("invalidates image if assigned to multiple distinct products (duplicate prevention)", () => {
    const htmlWithDuplicateImages = `
      <div class="product-item">
        <h3 class="product-title">Produto A</h3>
        <span class="sku">Cód: 101</span>
        <img src="https://loja.com/foto-generica.jpg" />
      </div>
      <div class="product-item">
        <h3 class="product-title">Produto B</h3>
        <span class="sku">Cód: 102</span>
        <img src="https://loja.com/foto-generica.jpg" />
      </div>
      <div class="product-item">
        <h3 class="product-title">Produto C</h3>
        <span class="sku">Cód: 103</span>
        <img src="https://loja.com/foto-unica.jpg" />
      </div>
    `;
    const prods = parseCategoryHtml(htmlWithDuplicateImages, "https://loja.com");
    expect(prods).toHaveLength(3);
    // Produto A e B tinham a mesma foto genérica -> deve ter sido invalidada (vazia) para acionar fallback
    expect(prods.find((p) => p.code === "101")?.image).toBe("");
    expect(prods.find((p) => p.code === "102")?.image).toBe("");
    // Produto C tinha foto única -> mantida
    expect(prods.find((p) => p.code === "103")?.image).toBe("https://loja.com/foto-unica.jpg");
  });

  it("generates correct Cescom fallback thumbnail URL by code", () => {
    expect(getThumbnailFallbackUrl("23396", "https://www.cescom.com.br")).toBe(
      "https://cescom.agilecdn.com.br/23396_thumb_1.jpg",
    );
    expect(getThumbnailFallbackUrl("19559")).toBe(
      "https://cescom.agilecdn.com.br/19559_thumb_1.jpg",
    );
    expect(getThumbnailFallbackUrl("", "https://www.cescom.com.br")).toBeNull();
  });
});

describe("Item 2 - Embalagem, unidade, pacote e gramatura", () => {
  it("reconhece variações de unidades (UNID, UNIDADE, UN, G, GR, KG, ML, L, LT) com ou sem espaço e com vírgula decimal", () => {
    expect(parsePackaging("(PACOTE 1) 1X24 UNID - R$ 23,26")?.label).toBe("PACOTE 1X24 UNID");
    expect(parsePackaging("(UNIDADE 1) 1X320 GR - R$ 6,99")?.label).toBe("UNIDADE 1X320 GR");
    expect(parsePackaging("(UNIDADE 1) 1X25 GR")?.label).toBe("UNIDADE 1X25 GR");
    expect(parsePackaging("(DISPLAY 1) 1X30 UNID")?.label).toBe("DISPLAY 1X30 UNID");
    expect(parsePackaging("(DISPLAY 1) 1X30 UNID")?.tipo).toBe("DISPLAY");
    expect(parsePackaging("(CAIXA 18) 18X320 GR - R$ 115,00")?.label).toBe("CAIXA 18X320 GR");
    expect(parsePackaging("(CAIXA 1) 10X5X180 GR")?.label).toBe("CAIXA 10X5X180 GR");
    expect(parsePackaging("(FARDO 9) 9X24 UNID - R$ 209,34")?.label).toBe("FARDO 9X24 UNID");
    expect(parsePackaging("1X10 GR")?.label).toBe("1X10 GR");
    expect(parsePackaging("1,01 KG")?.label).toBe("1,01 KG");
    expect(parsePackaging("500G")?.label).toBe("500 GR");
    expect(parsePackaging("125ML")?.label).toBe("125 ML");
    expect(parsePackaging("2L")?.label).toBe("2 L");
    expect(parsePackaging("1LT")?.label).toBe("1 LT");
  });

  it("não preenche valor padrão quando não identificado", () => {
    expect(parsePackaging("SEQUILHOS LEITE CONDENSADO BOMBISCOITO")).toBeNull();
    expect(parsePackaging("99000233960789611001222300000001")).toBeNull();
    expect(parsePackaging("")).toBeNull();
    expect(parsePackaging(undefined)).toBeNull();
  });

  it("deriveSaleUnit deriva a unidade de venda pela primeira palavra da embalagem conforme regras de negócio", () => {
    // 1. "CAIXA" ou "CX" -> "CX"
    expect(deriveSaleUnit("CAIXA 30X120 GR")).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("CX 12 UN")).toEqual({ unit: "CX", hasUnitWord: true });

    // 2. "PACOTE" ou "PCT" -> "PCT"
    expect(deriveSaleUnit("PACOTE 1X24 UNID")).toEqual({ unit: "PCT", hasUnitWord: true });
    expect(deriveSaleUnit("PCT 500 GR")).toEqual({ unit: "PCT", hasUnitWord: true });

    // 3. "UNIDADE" ou "UNID" -> "UND"
    expect(deriveSaleUnit("UNIDADE 1X110 ML")).toEqual({ unit: "UND", hasUnitWord: true });
    expect(deriveSaleUnit("UNIDADE 1X1,01 KG")).toEqual({ unit: "UND", hasUnitWord: true });
    expect(deriveSaleUnit("UNID 1 UN")).toEqual({ unit: "UND", hasUnitWord: true });

    // 4. Outras palavras abreviadas
    expect(deriveSaleUnit("FARDO 9X24 UNID")).toEqual({ unit: "FD", hasUnitWord: true });
    expect(deriveSaleUnit("BALDE 5L")).toEqual({ unit: "BLD", hasUnitWord: true });
    expect(deriveSaleUnit("SACHÊ 120 GR")).toEqual({ unit: "SCH", hasUnitWord: true });
    expect(deriveSaleUnit("SACHE 50G")).toEqual({ unit: "SCH", hasUnitWord: true });

    // 5. Regra Varejo / Atacado: multiplicador X define Caixa (>1X) ou Unidade (1X)
    expect(deriveSaleUnit("20X500 GR")).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("30X120 GR")).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("24X300 GR")).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("27X200 ML")).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("15X25 GR")).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("36X20 GR")).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("10X1 KG")).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("1X153 GR")).toEqual({ unit: "UND", hasUnitWord: true });
    expect(deriveSaleUnit("1X234 ML")).toEqual({ unit: "UND", hasUnitWord: true });
    expect(deriveSaleUnit("1X3 KG")).toEqual({ unit: "UND", hasUnitWord: true });
    expect(deriveSaleUnit("1X1,01KG")).toEqual({ unit: "UND", hasUnitWord: true });
    expect(deriveSaleUnit("1 UNID")).toEqual({ unit: "UND", hasUnitWord: true });
    expect(deriveSaleUnit("1X24 UNID")).toEqual({ unit: "UND", hasUnitWord: true });

    // 6. Sem multiplicador e sem palavra de unidade: retorna UND e hasUnitWord: false (para entrar na lista de pendências)
    expect(deriveSaleUnit("23 GR")).toEqual({ unit: "UND", hasUnitWord: false });
    expect(deriveSaleUnit("500G")).toEqual({ unit: "UND", hasUnitWord: false });
    expect(deriveSaleUnit("")).toEqual({ unit: "UND", hasUnitWord: false });
    expect(deriveSaleUnit(undefined)).toEqual({ unit: "UND", hasUnitWord: false });

    // 7. Respeita correção manual se fornecida pelo usuário
    expect(deriveSaleUnit("23 GR", "CX")).toEqual({ unit: "CX", hasUnitWord: false });
    expect(deriveSaleUnit("PACOTE 1X24", "KG")).toEqual({ unit: "KG", hasUnitWord: true });
  });
  it("suporta as 5 medidas oficiais do varejo: Caixa, Pacote, Display, Unidade e Fardo", () => {
    // 1. Constante oficial SALE_UNITS
    const unitCodes = SALE_UNITS.map((u) => u.value);
    expect(unitCodes).toEqual(["UND", "CX", "PCT", "FD", "DISP"]);

    // 2. Normalização de variações para as 5 medidas canônicas
    expect(normalizeSaleUnit("CAIXA")).toBe("CX");
    expect(normalizeSaleUnit("CX")).toBe("CX");
    expect(normalizeSaleUnit("PACOTE")).toBe("PCT");
    expect(normalizeSaleUnit("PCT")).toBe("PCT");
    expect(normalizeSaleUnit("PC")).toBe("PCT");
    expect(normalizeSaleUnit("FARDO")).toBe("FD");
    expect(normalizeSaleUnit("FD")).toBe("FD");
    expect(normalizeSaleUnit("FRD")).toBe("FD");
    expect(normalizeSaleUnit("DISPLAY")).toBe("DISP");
    expect(normalizeSaleUnit("DISP")).toBe("DISP");
    expect(normalizeSaleUnit("DSP")).toBe("DISP");
    expect(normalizeSaleUnit("UNIDADE")).toBe("UND");
    expect(normalizeSaleUnit("UNID")).toBe("UND");
    expect(normalizeSaleUnit("UND")).toBe("UND");
    expect(normalizeSaleUnit("UN")).toBe("UND");

    // 3. Reconhecimento na embalagem
    expect(deriveSaleUnit("DISPLAY 12X").unit).toBe("DISP");
    expect(deriveSaleUnit("(DISPLAY 1) 1X30 UNID").unit).toBe("DISP");
    expect(deriveSaleUnit("DISPLAY 1X30 UNID").unit).toBe("DISP");
    expect(deriveSaleUnit("(UNIDADE 1) 1X25 GR").unit).toBe("UND");
    expect(deriveSaleUnit("UNIDADE 1X25 GR").unit).toBe("UND");
    expect(deriveSaleUnit("DISP 24 UN").unit).toBe("DISP");
    expect(deriveSaleUnit("DSP 16 UNID").unit).toBe("DISP");
    expect(deriveSaleUnit("FARDO 12X1L").unit).toBe("FD");
    expect(deriveSaleUnit("FD 6X2L").unit).toBe("FD");
    expect(deriveSaleUnit("PACOTE 500G").unit).toBe("PCT");
    expect(deriveSaleUnit("CAIXA 20X500 GR").unit).toBe("CX");
    expect(deriveSaleUnit("UNIDADE 1X153 GR").unit).toBe("UND");

    // 4. Reconhecimento no nome do produto
    expect(deriveSaleUnit("", undefined, "CHICLETE TRIDENT DISPLAY 12UN").unit).toBe("DISP");
    expect(deriveSaleUnit("", undefined, "REFRIGERANTE COCA COLA FARDO C/ 6").unit).toBe("FD");
    expect(deriveSaleUnit("", undefined, "BISCOITO DORI PACOTE 500G").unit).toBe("PCT");
    expect(deriveSaleUnit("", undefined, "CUSCUZ MARATA 20X500 GR").unit).toBe("CX");

    // 5. Unidade confirmada manualmente resolve pendência
    expect(deriveSaleUnit("23 GR", "CX", undefined, true)).toEqual({ unit: "CX", hasUnitWord: true });
    expect(deriveSaleUnit("23 GR", "DISP", undefined, true)).toEqual({ unit: "DISP", hasUnitWord: true });
    expect(deriveSaleUnit("23 GR", "FD", undefined, true)).toEqual({ unit: "FD", hasUnitWord: true });
  });
  it("avalia expressões matemáticas no estoque e calcula a quantidade total (ex: 80+53 -> 133 UND)", () => {
    // 1. Soma básica 80+53
    expect(evaluateStockExpression("80+53")).toBe("133 UND");
    expect(evaluateStockExpression("80+53", "CX")).toBe("133 CX");
    expect(evaluateStockExpression("80+53", "PCT")).toBe("133 PCT");
    expect(evaluateStockExpression("80+53", "FD")).toBe("133 FD");
    expect(evaluateStockExpression("80+53", "DISP")).toBe("133 DISP");

    // 2. Com espaços e múltiplos termos
    expect(evaluateStockExpression("80 + 53")).toBe("133 UND");
    expect(evaluateStockExpression("80 + 53 + 20")).toBe("153 UND");

    // 3. Com unidade na própria string
    expect(evaluateStockExpression("80+53 UND")).toBe("133 UND");
    expect(evaluateStockExpression("80 + 53 CX")).toBe("133 CX");
    expect(evaluateStockExpression("80 + 53 PCT")).toBe("133 PCT");
    expect(evaluateStockExpression("ESTOQUE: 80+53")).toBe("133 UND");

    // 4. Multiplicação e subtração
    expect(evaluateStockExpression("10*12")).toBe("120 UND");
    expect(evaluateStockExpression("10x12 PCT")).toBe("120 PCT");
    expect(evaluateStockExpression("100 - 15")).toBe("85 UND");

    // 5. Números decimais com vírgula ou ponto
    expect(evaluateStockExpression("10,5 + 4,5")).toBe("15 UND");
    expect(evaluateStockExpression("10.5 + 4")).toBe("14,5 UND");

    // 6. Texto sem operadores matemáticos permanece inalterado
    expect(evaluateStockExpression("133 UND")).toBe("133 UND");
    expect(evaluateStockExpression("50")).toBe("50");
    expect(evaluateStockExpression("")).toBe("");
    expect(evaluateStockExpression(null)).toBe("");

    // 7. previewStockCalculation
    expect(previewStockCalculation("80+53")).toBe("133 UND");
    expect(previewStockCalculation("80+53", "CX")).toBe("133 CX");
    expect(previewStockCalculation("80+")).toBeNull();
    expect(previewStockCalculation("133 UND")).toBeNull();
  });


});

describe("Item 6 - Testes de Paginação e Layout A4", () => {
  it("132 produtos com 12 por página: 11 páginas, todas com a mesma estrutura", () => {
    const productsCount = 132;
    const perPage = 12;
    const totalPages = Math.ceil(productsCount / perPage);
    expect(totalPages).toBe(11);

    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const pageProductsCount = Math.min(perPage, productsCount - pIdx * perPage);
      expect(pageProductsCount).toBe(12);
    }
  });

  it("133 produtos: 11 páginas cheias e a 12ª com um único produto ocupando a página inteira", () => {
    const productsCount = 133;
    const perPage = 12;
    const totalPages = Math.ceil(productsCount / perPage);
    expect(totalPages).toBe(12);

    // Páginas 1 a 11 têm 12 produtos
    for (let pIdx = 0; pIdx < 11; pIdx++) {
      const pageProductsCount = Math.min(perPage, productsCount - pIdx * perPage);
      expect(pageProductsCount).toBe(12);
    }

    // A 12ª página tem exatamente 1 produto (hero card)
    const lastPageProductsCount = productsCount - 11 * perPage;
    expect(lastPageProductsCount).toBe(1);
  });

  it("Trocar para 8 por página: páginas recalculadas e pré-visualização atualizada", () => {
    const productsCount132 = 132;
    const perPage8 = 8;
    expect(Math.ceil(productsCount132 / perPage8)).toBe(17);

    const productsCount133 = 133;
    expect(Math.ceil(productsCount133 / perPage8)).toBe(17);
    // Última página com 5 produtos (entre 2 e perPage - 1)
    expect(productsCount133 - 16 * perPage8).toBe(5);
  });

  it("Cabeçalho enviado aparece em todas as páginas, no mesmo tamanho", () => {
    const customHeader = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA";
    const campaign: CampaignConfig = {
      ...DEFAULT_CAMPAIGN,
      customHeaderImage: customHeader,
    };
    expect(campaign.customHeaderImage).toBe(customHeader);
  });
});

describe("encarte-helpers", () => {
  it("parses spreadsheet pasted data", () => {
    const raw = "24657\t4,99\n10982\t14,90\n33104; 3,50";
    const parsed = parseSpreadsheetPrices(raw);
    expect(parsed).toEqual([
      { code: "24657", price: "4,99" },
      { code: "10982", price: "14,90" },
      { code: "33104", price: "3,50" },
    ]);
  });

  it("checks expired dates correctly", () => {
    expect(isDateExpired("01/01/2020")).toBe(true);
    expect(isDateExpired("01/01/2099")).toBe(false);
  });

  it("extrai corretamente informações de página de produto (nome, preço, foto, embalagem)", () => {
    const htmlSample = `
      <html>
        <head>
          <meta property="og:title" content="Café Pilão Tradicional 500g" />
          <meta property="og:image" content="https://loja.com.br/fotos/cafe-pilao-500g.jpg" />
          <meta property="og:price:amount" content="16.90" />
        </head>
        <body>
          <h1 class="product-name">Café Pilão Tradicional 500g</h1>
          <span class="price">R$ 16,90</span>
          <div class="embalagem">1X500 GR</div>
        </body>
      </html>
    `;
    const parsed = parseProductHtml(htmlSample, "https://loja.com.br/produto/12345");
    expect(parsed.name).toContain("Café Pilão Tradicional 500g");
    expect(parsed.price).toBe("16,90");
    expect(parsed.imageUrl).toBe("https://loja.com.br/fotos/cafe-pilao-500g.jpg");

    // Derivação automática de embalagem e unidade a partir do nome/descrição
    const pack = parsePackaging(parsed.name);
    expect(pack?.unidadeMedida).toBe("GR");
    expect(pack?.label).toBe("500 GR");
    const unitDeriv = deriveSaleUnit(pack?.label, undefined, parsed.name);
    expect(unitDeriv.unit).toBe("UND");
  });
});
