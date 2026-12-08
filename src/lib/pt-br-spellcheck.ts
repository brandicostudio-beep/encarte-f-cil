/**
 * Corretor ortográfico automático em Português (PT-BR) focado em produtos de supermercado/varejo.
 * Corrige automaticamente palavras sem acento ou com grafia incorreta (ex: "AEROSOL" -> "AEROSSOL",
 * "SACHE" -> "SACHÊ", "ACUCAR" -> "AÇÚCAR", "CAFE" -> "CAFÉ"), preservando a capitalização original.
 */

const PT_BR_WORD_MAP: Record<string, string> = {
  // Grafia comum incorreta / consoantes / cedilha
  aerosol: "aerossol",
  aerossol: "aerossol",
  aerosois: "aerossóis",
  acucar: "açúcar",
  acucares: "açúcares",
  acafrao: "açafrão",
  adocante: "adoçante",
  alvejante: "alvejante",
  amendoa: "amêndoa",
  amendoas: "amêndoas",
  antisseptico: "antisséptico",
  antiseptico: "antisséptico",
  atun: "atum",
  avela: "avelã",
  avelas: "avelãs",
  bicarbonato: "bicarbonato",
  biscoito: "biscoito",
  bombon: "bombom",
  bombons: "bombons",
  brocolis: "brócolis",
  cachaca: "cachaça",
  cafe: "café",
  cafes: "cafés",
  camarao: "camarão",
  carvao: "carvão",
  cha: "chá",
  chas: "chás",
  champanhe: "champanhe",
  chiclete: "chiclete",
  classico: "clássico",
  classica: "clássica",
  condicionador: "condicionador",
  confeitaria: "confeitaria",
  cordeiro: "cordeiro",
  cupuacu: "cupuaçu",
  desodorante: "desodorante",
  detergente: "detergente",
  detegrente: "detergente",
  diluido: "diluído",
  duzia: "dúzia",
  economica: "econômica",
  economico: "econômico",
  energetico: "energético",
  energeticos: "energéticos",
  essencia: "essência",
  estomago: "estômago",
  extrato: "extrato",
  familia: "família",
  feijao: "feijão",
  flocao: "flocão",
  fosforo: "fósforo",
  fosforos: "fósforos",
  fragrancia: "fragrância",
  fragrancias: "fragrâncias",
  fuba: "fubá",
  galao: "galão",
  galoes: "galões",
  geleia: "geleia",
  glicerina: "glicerina",
  gratis: "grátis",
  guarana: "guaraná",
  higienico: "higiênico",
  higienica: "higiênica",
  hortela: "hortelã",
  instantaneo: "instantâneo",
  instantanea: "instantânea",
  isotonico: "isotônico",
  karite: "karité",
  lampada: "lâmpada",
  lancamento: "lançamento",
  limao: "limão",
  limoes: "limões",
  linhaca: "linhaça",
  liquida: "líquida",
  liquido: "líquido",
  locao: "loção",
  loucas: "louças",
  macarrao: "macarrão",
  maca: "maçã",
  macas: "maçãs",
  mamao: "mamão",
  manjericao: "manjericão",
  maracuja: "maracujá",
  melancia: "melancia",
  misterio: "mistério",
  moido: "moído",
  moida: "moída",
  mousse: "mousse",
  multi: "multi",
  multiuso: "multiuso",
  nao: "não",
  nutricao: "nutrição",
  oleo: "óleo",
  oleos: "óleos",
  oregano: "orégano",
  orquidea: "orquídea",
  pao: "pão",
  paes: "pães",
  pascoa: "páscoa",
  pessego: "pêssego",
  pimentao: "pimentão",
  po: "pó",
  promocao: "promoção",
  protecao: "proteção",
  pure: "purê",
  quinoa: "quinoa",
  refrescante: "refrescante",
  requeijao: "requeijão",
  rucula: "rúcula",
  sabao: "sabão",
  sache: "sachê",
  saches: "sachês",
  sanitaria: "sanitária",
  sanitario: "sanitário",
  sao: "são",
  saude: "saúde",
  shampoo: "shampoo",
  soluvel: "solúvel",
  tempero: "tempero",
  tonica: "tônica",
  tonico: "tônico",
  tradicional: "tradicional",
  unico: "único",
  unica: "única",
  uva: "uva",
  vitamina: "vitamina",
  vodca: "vodca",
  agua: "água",
  aguas: "águas",
  alcool: "álcool",
  alcoois: "álcoois",
  abobora: "abóbora",
  bambu: "bambu",
  caju: "caju",
  cao: "cão",
  caes: "cães",
  hortifruti: "hortifrúti",
};

function applySourceCasing(source: string, targetLower: string): string {
  if (source === source.toUpperCase()) {
    return targetLower.toUpperCase();
  }
  if (source === source.toLowerCase()) {
    return targetLower;
  }
  const first = source[0];
  if (first && first === first.toUpperCase()) {
    return targetLower.charAt(0).toUpperCase() + targetLower.slice(1);
  }
  return targetLower;
}

/**
 * Corrige ortografia e acentuação em descrições/nomes de produtos em PT-BR.
 */
export function correctPortugueseSpelling(text: string): string {
  if (!text || typeof text !== "string") return text;

  return text.replace(/(^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])([A-Za-zÀ-ÖØ-öø-ÿ]+)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])/g, (full, prefix: string, word: string) => {
    const key = word.toLowerCase();
    const corrected = PT_BR_WORD_MAP[key];
    if (!corrected || corrected === key) return full;
    return `${prefix}${applySourceCasing(word, corrected)}`;
  });
}
