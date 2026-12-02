import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Check, Download, Eye, EyeOff, FlipHorizontal2, ImagePlus, Layers, Loader2, Plus, Redo2, Scissors, Search, Sparkles, Trash2, Undo2, Upload, ArrowUp, ArrowDown, Copy, Monitor, Smartphone, Wand2, Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BANNER_FORMATS, NEON_TONES, bannerChange, bannerUndo, bannerRedo, bannerPhotoLayer, bannerNeonLayer, createBannerDocument, layoutPodiumLayers, moveBannerLayer, podiumZoneFromRect, readBannerDraft, saveBannerDraft, type BannerDocument, type BannerFormat, type BannerGroup, type BannerHistory, type BannerLayer, type PodiumPresetId, type PodiumZonePct } from '@/lib/banner-editor';
import { bannerBlob, bannerFileDataUrl, detectPodiumZoneFromImage, downloadBanner, loadBannerImage, removeBannerBackground, renderBanner, renderNeonFile, trimBannerPhoto } from '@/lib/banner-render';
import { loadEncarteSemanalProducts, loadStoredCatalog, listRecentSemanalFlyers, type RecentSemanalFlyer } from '@/lib/encarte-semanal-storage';
import type { EncarteSemanalProduct } from '@/types/encarte-semanal';

type ProductPhoto = { code: string; name: string; sizeHint?: string; src: string; page: number };
function photosFrom(products: EncarteSemanalProduct[]): ProductPhoto[] {
  return products.flatMap((p, i) => {
    const page = p.pageIndex ?? Math.floor((p.slotIndex ?? i) / 20) + 1;
    const sizeHint = p.originalDescription || p.description;
    const photos: ProductPhoto[] = [{ code: p.code || p.originalCode || p.id, name: p.description, sizeHint, src: p.image || '', page }];
    if (p.secondaryImage) photos.push({ code: p.secondaryCode || `${p.code}-2`, name: `${p.description} · Foto 2`, sizeHint, src: p.secondaryImage, page });
    p.additionalProducts?.forEach(item => photos.push({ code: item.code, name: `${p.description} · ${item.code}`, sizeHint, src: item.image || '', page }));
    return photos;
  });
}
function normalize(text: string) { return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
export function BannerWorkspace({ initialPage = 1 }: { initialPage?: number }) {
  const [history, setHistory] = useState<BannerHistory>({ past: [], present: createBannerDocument('home', 'limpeza'), future: [] });
  const doc = history.present;
  const [loaded, setLoaded] = useState(false); const [saving, setSaving] = useState('Carregando rascunho…');
  const [selected, setSelected] = useState<string | null>(null); const [live, setLive] = useState<BannerDocument | null>(null);
  const [products, setProducts] = useState<ProductPhoto[]>([]); const [catalog, setCatalog] = useState<ProductPhoto[]>([]);
  const [recents, setRecents] = useState<RecentSemanalFlyer[]>([]); const [source, setSource] = useState('atual');
  const [pageFilter, setPageFilter] = useState(String(initialPage)); const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]); const [busy, setBusy] = useState(''); const [error, setError] = useState('');
  const [autoCutout, setAutoCutout] = useState(true);
  const [markingPodium, setMarkingPodium] = useState(false);
  const [podiumDrawRect, setPodiumDrawRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const podiumDrawOrigin = useRef<{ x: number; y: number } | null>(null);
  const [readyPng, setReadyPng] = useState<Blob | null>(null); const [readySeal, setReadySeal] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null); const backgroundInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null); const projectInput = useRef<HTMLInputElement>(null);
  const draftToken = useRef(0); const renderToken = useRef(0);
  const gesture = useRef<{ x: number; y: number; layer: BannerLayer; original: BannerDocument; current: BannerDocument; resize: boolean } | null>(null);
  const viewDoc = live ?? doc; const size = BANNER_FORMATS[doc.format];
  const layer = doc.layers.find(item => item.id === selected);
  const commit = useCallback((next: BannerDocument) => { setHistory(previous => bannerChange(previous, next)); }, []);
  const changeLayer = (patch: Partial<BannerLayer>) => {
    if (!selected) return;
    const isSpatial = 'x' in patch || 'y' in patch || 'width' in patch || 'height' in patch;
    commit({
      ...doc,
      layers: doc.layers.map(item =>
        item.id === selected ? { ...item, ...patch, ...(isSpatial ? { hasManualNudge: true } : {}) } : item
      ),
    });
  };
  const applyPodiumPreset = (preset: PodiumPresetId, forceAll = false, spacingOverride?: number, equalizeOverride?: boolean, customZoneOverride?: PodiumZonePct) => {
    const nextSpacing = spacingOverride ?? doc.podiumSpacing ?? 1;
    const nextEqualized = equalizeOverride ?? doc.podiumEqualized ?? true;
    const nextCustomZone = customZoneOverride ?? doc.customPodium;
    const nextLayers = layoutPodiumLayers(doc.layers, doc.format, preset, {
      spacing: nextSpacing,
      equalizeHeights: nextEqualized,
      forceAll,
      customZone: nextCustomZone,
    });
    commit({
      ...doc,
      podiumPreset: preset,
      podiumSpacing: nextSpacing,
      podiumEqualized: nextEqualized,
      customPodium: nextCustomZone,
      layers: nextLayers,
    });
  };
  useEffect(() => {
    const active = photosFrom(loadEncarteSemanalProducts()); setProducts(active);
    setCatalog(photosFrom(loadStoredCatalog()));
    void listRecentSemanalFlyers().then(setRecents);
    // Catalog is consumed read-only; no weekly or validity save function is called.
    void import('@/lib/encarte-semanal-catalog').then(module => setCatalog(previous => {
      const map = new Map(previous.map(item => [item.code, item]));
      module.getAllKnownProducts().forEach(item => { if (!map.has(item.code)) map.set(item.code, { code: item.code, name: item.description, src: item.image || '', page: 1 }); });
      return [...map.values()];
    })).catch(() => undefined);
    void readBannerDraft('home', 'limpeza').then(present => setHistory({ past: [], present, future: [] })).catch(() => setSaving('Rascunho indisponível')).finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (!loaded) return;
    setReadyPng(null); setReadySeal(null); setSaving('Salvando…');
    const timer = setTimeout(() => { void saveBannerDraft(doc).then(() => setSaving('Salvo neste navegador')).catch(() => setSaving('Falha ao salvar — baixe o projeto')); }, 350);
    return () => clearTimeout(timer);
  }, [doc, loaded]);
  useEffect(() => {
    const token = ++renderToken.current; setRendering(true);
    void renderBanner(viewDoc).then(result => {
      if (token !== renderToken.current || !canvas.current) return;
      canvas.current.width = result.width; canvas.current.height = result.height;
      canvas.current.getContext('2d')?.drawImage(result, 0, 0); setRendering(false);
    }).catch(err => { if (token === renderToken.current) { setError(String(err instanceof Error ? err.message : err)); setRendering(false); } });
  }, [viewDoc]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable="true"]')) return;
      if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
        event.preventDefault(); setHistory(previous => event.key.toLowerCase() === 'y' || event.shiftKey ? bannerRedo(previous) : bannerUndo(previous)); return;
      }
      if (!layer) return;
      const deltas: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const delta = deltas[event.key];
      if (delta) { event.preventDefault(); const step = event.shiftKey ? 5 : 1; changeLayer({ x: layer.x + delta[0] * step, y: layer.y + delta[1] * step }); }
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); commit({ ...doc, layers: doc.layers.filter(item => item.id !== selected) }); setSelected(null); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  async function switchDocument(format: BannerFormat, group: BannerGroup) {
    if (busy) return; const token = ++draftToken.current; setError(''); setLoaded(false);
    try { await saveBannerDraft(doc); const present = await readBannerDraft(format, group); if (token !== draftToken.current) return; setHistory({ past: [], present, future: [] }); setSelected(null); }
    catch { setError('Não foi possível trocar o rascunho. O trabalho atual foi mantido.'); }
    finally { if (token === draftToken.current) setLoaded(true); }
  }
  const candidates = query.trim() ? [...new Map([...products, ...catalog].map(p => [p.code, p])).values()].filter(p => normalize(`${p.code} ${p.name}`).includes(normalize(query))) : products;
  const visibleProducts = candidates.filter(p => pageFilter === 'all' || p.page === Number(pageFilter));
  async function addPhotos(items: ProductPhoto[]) {
    if (busy || !items.length) return; setBusy('Adicionando fotos…'); setError('');
    const next: BannerLayer[] = [];
    try {
      for (const product of items) {
        if (!product.src) throw new Error(`Produto ${product.code} está sem foto. Envie a imagem pelo botão de foto.`);
        const src = autoCutout ? await removeBannerBackground(product.src, setBusy) : await trimBannerPhoto(product.src);
        const image = await loadBannerImage(src);
        const item = bannerPhotoLayer(crypto.randomUUID(), product.name, src, image.naturalWidth / image.naturalHeight, doc.format, doc.layers.filter(l => l.kind === 'photo').length + next.length);
        next.push({ ...item, originalSrc: product.src, sizeHint: product.sizeHint });
      }
      const positioned = layoutPodiumLayers([...doc.layers, ...next], doc.format, doc.podiumPreset ?? 'stairs', {
        spacing: doc.podiumSpacing ?? 1,
        equalizeHeights: doc.podiumEqualized ?? true,
        customZone: doc.customPodium,
      });
      commit({ ...doc, layers: positioned }); setSelected(next.at(-1)?.id ?? null); setPicked([]);
    } catch (err) { setError(`${err instanceof Error ? err.message : 'Não foi possível adicionar as fotos.'} Tente novamente ou envie um PNG transparente.`); }
    finally { setBusy(''); }
  }
  function point(event: PointerEvent<HTMLElement>) {
    const rect = canvas.current?.getBoundingClientRect();
    return { x: rect ? (event.clientX - rect.left) * size.width / rect.width : 0, y: rect ? (event.clientY - rect.top) * size.height / rect.height : 0 };
  }
  function startGesture(event: PointerEvent<HTMLElement>, resize = false) {
    if (busy || rendering) return; const p = point(event);
    if (markingPodium && !resize) {
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      podiumDrawOrigin.current = p;
      setPodiumDrawRect({ x: p.x, y: p.y, width: 0, height: 0 });
      return;
    }
    const item = resize ? layer : [...doc.layers].reverse().find(l => l.visible && p.x >= l.x && p.x <= l.x + l.width && p.y >= l.y && p.y <= l.y + l.height);
    setSelected(item?.id ?? null); if (!item) return;
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); canvas.current?.focus({ preventScroll: true });
    gesture.current = { ...p, layer: item, original: doc, current: doc, resize };
  }
  function moveGesture(event: PointerEvent<HTMLElement>) {
    if (podiumDrawOrigin.current) {
      const p = point(event); const o = podiumDrawOrigin.current;
      setPodiumDrawRect({ x: Math.min(o.x, p.x), y: Math.min(o.y, p.y), width: Math.abs(p.x - o.x), height: Math.abs(p.y - o.y) });
      return;
    }
    const g = gesture.current; if (!g) return; const p = point(event); const dx = p.x - g.x; const dy = p.y - g.y;
    const scale = Math.max(.1, Math.min(8, 1 + dx / Math.max(1, g.layer.width)));
    const changed = g.resize ? { ...g.layer, width: g.layer.width * scale, height: g.layer.height * scale, hasManualNudge: true } : { ...g.layer, x: g.layer.x + dx, y: g.layer.y + dy, hasManualNudge: true };
    g.current = { ...g.original, layers: g.original.layers.map(l => l.id === changed.id ? changed : l) }; setLive(g.current);
  }
  function finishGesture(cancel = false) {
    if (podiumDrawOrigin.current) {
      const rect = podiumDrawRect;
      podiumDrawOrigin.current = null;
      setPodiumDrawRect(null);
      setMarkingPodium(false);
      if (!cancel && rect && rect.width > 30 && rect.height > 15) {
        const zone = podiumZoneFromRect(rect.x, rect.y, rect.width, rect.height, size.width, size.height);
        applyPodiumPreset(doc.podiumPreset ?? 'stairs', true, undefined, undefined, zone);
      }
      return;
    }
    const g = gesture.current; gesture.current = null; setLive(null); if (g && !cancel) commit(g.current);
  }
  async function uploadBackground(file: File) {
    setBusy('Abrindo arte e lendo pódio…'); setError('');
    try { const src = await bannerFileDataUrl(file); const image = await loadBannerImage(src);
      if (Math.abs(image.naturalWidth / image.naturalHeight - size.width / size.height) > .02 && !window.confirm(`A arte tem ${image.naturalWidth}×${image.naturalHeight}. Ajustar para ${size.width}×${size.height}?`)) return;
      const detectedZone = await detectPodiumZoneFromImage(src);
      const nextLayers = detectedZone
        ? layoutPodiumLayers(doc.layers, doc.format, doc.podiumPreset ?? 'stairs', { spacing: doc.podiumSpacing ?? 1, equalizeHeights: doc.podiumEqualized ?? true, forceAll: true, customZone: detectedZone })
        : doc.layers;
      commit({ ...doc, background: src, replaceTemplateText: false, plateEnabled: false, footerEnabled: false, customPodium: detectedZone ?? undefined, layers: nextLayers });
    } catch (err) { setError(err instanceof Error ? err.message : 'Arte inválida.'); } finally { setBusy(''); }
  }
  async function importProject(file: File) {
    try { const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object') throw new Error('Arquivo inválido.');
      if ('format' in parsed && parsed.format === 'banner-cescom' && 'document' in parsed) {
        const next = parsed.document as BannerDocument;
        if (!next || next.version !== 1 || !(next.format in BANNER_FORMATS) || !Array.isArray(next.layers)) throw new Error('Projeto de banner inválido.');
        if (!window.confirm('Abrir este projeto no lugar do rascunho atual?')) return;
        await saveBannerDraft(doc); setHistory({ past: [], present: next, future: [] }); setSelected(null); return;
      }
      if ('products' in parsed && Array.isArray(parsed.products)) { setProducts(photosFrom(parsed.products as EncarteSemanalProduct[])); setSource('arquivo'); setPageFilter('all'); setPicked([]); return; }
      throw new Error('Selecione um projeto de banner ou um encarte salvo.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível abrir o arquivo.'); }
  }
  async function preparePng() {
    setError('');
    if (doc.format === 'story' && doc.footerEnabled && (!doc.start || !doc.end)) { setError('Preencha as duas datas da oferta antes de gerar o Story.'); return; }
    if (doc.start && doc.end && doc.end < doc.start) { setError('A data final deve ser igual ou posterior à inicial.'); return; }
    if (doc.format === 'encarte' && !doc.background) { setError('Envie o PNG do encarte antes de adicionar o selo.'); return; }
    const outside = doc.layers.some(l => l.visible && (l.x < 0 || l.y < 0 || l.x + l.width > size.width || l.y + l.height > size.height));
    if (outside && !window.confirm('Há uma foto ou selo fora da arte. A parte externa será cortada. Gerar assim mesmo?')) return;
    setBusy('Gerando PNG…'); try { setReadyPng(await bannerBlob(await renderBanner(doc))); } catch (err) { setError(err instanceof Error ? err.message : 'Falha na exportação.'); } finally { setBusy(''); }
  }
  async function removeBackground() {
    if (!layer || layer.kind !== 'photo') return; setBusy('Preparando recorte…'); setError('');
    try { const src = await removeBannerBackground(layer.src, setBusy); const img = await loadBannerImage(src); changeLayer({ src, height: layer.width * img.naturalHeight / img.naturalWidth }); }
    catch { setError('Não foi possível concluir o recorte. A foto original foi mantida; tente novamente ou envie um PNG transparente.'); }
    finally { setBusy(''); }
  }
  const selectedLive = viewDoc.layers.find(l => l.id === selected);
  return <div className="banner-workspace min-h-screen bg-background text-foreground">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3">
      <div className="flex items-center gap-3"><Button variant="ghost" size="icon" asChild title="Voltar ao encarte semanal"><Link to="/encarte-semanal"><ArrowLeft className="size-4" /></Link></Button><div><h1 className="text-lg font-bold">Banners & Story</h1><p className="text-xs text-muted-foreground">Cescom · {saving}</p></div></div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="outline" title="Desfazer" aria-label="Desfazer" disabled={!history.past.length || !!busy} onClick={() => setHistory(bannerUndo)}><Undo2 className="size-4" /></Button>
        <Button size="icon" variant="outline" title="Refazer" aria-label="Refazer" disabled={!history.future.length || !!busy} onClick={() => setHistory(bannerRedo)}><Redo2 className="size-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => downloadBanner(new Blob([JSON.stringify({ format: 'banner-cescom', document: doc })], { type: 'application/json' }), `${doc.group}-${doc.format}.banner.json`)}><Download className="size-4" /> Projeto</Button>
        <Button size="sm" disabled={!!busy || !loaded} onClick={() => readyPng ? downloadBanner(readyPng, `cescom-${doc.group}-${doc.format}-${size.width}x${size.height}.png`) : void preparePng()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{readyPng ? 'Baixar PNG' : 'Gerar PNG'}</Button>
      </div>
    </header>
    <nav className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-2" aria-label="Formato e coleção">
      <div className="flex flex-wrap gap-1">{(Object.keys(BANNER_FORMATS) as BannerFormat[]).map(format => <Button key={format} variant={doc.format === format ? 'secondary' : 'ghost'} size="sm" disabled={!loaded || !!busy} aria-pressed={doc.format === format} onClick={() => void switchDocument(format, doc.group)}>{format === 'home' ? <Monitor className="size-4" /> : format === 'encarte' ? <Layers className="size-4" /> : <Smartphone className="size-4" />}{BANNER_FORMATS[format].label}</Button>)}</div>
      <div className="flex gap-1" aria-label="Coleção"><Button size="sm" variant={doc.group === 'limpeza' ? 'secondary' : 'ghost'} aria-pressed={doc.group === 'limpeza'} disabled={!loaded || !!busy} onClick={() => void switchDocument(doc.format, 'limpeza')}>Limpeza</Button><Button size="sm" variant={doc.group === 'alimentos' ? 'secondary' : 'ghost'} aria-pressed={doc.group === 'alimentos'} disabled={!loaded || !!busy} onClick={() => void switchDocument(doc.format, 'alimentos')}>Alimentos / doméstico</Button></div>
    </nav>
    {(error || busy) && <div role={error ? 'alert' : 'status'} className="border-b border-border bg-accent px-4 py-2 text-sm">{error || busy}</div>}
    <div className="banner-layout">
      <aside className="banner-products border-r border-border bg-card p-4 space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-bold"><ImagePlus className="size-4" /> Produtos do encarte</h2>
        <Label htmlFor="banner-source">Encarte de origem</Label>
        <select id="banner-source" className="banner-select" value={source} onChange={e => { const value = e.target.value; setSource(value); setProducts(photosFrom(value === 'atual' ? loadEncarteSemanalProducts() : recents.find(r => r.id === value)?.products ?? [])); setPageFilter('all'); setPicked([]); }}><option value="atual">Encarte atual</option>{source === 'arquivo' && <option value="arquivo">Encarte do arquivo</option>}{recents.map(recent => <option key={recent.id} value={recent.id}>{recent.name}</option>)}</select>
        <div className="flex gap-2"><Button size="sm" variant="outline" className="flex-1" onClick={() => projectInput.current?.click()}><Upload className="size-4" /> Abrir encarte / projeto</Button></div>
        <div className="relative"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Código ou nome do produto" aria-label="Buscar produto por código ou nome" value={query} onChange={e => setQuery(e.target.value)} /></div>
        <select className="banner-select" aria-label="Página do encarte" value={pageFilter} onChange={e => setPageFilter(e.target.value)}><option value="all">Todas as páginas</option>{[...new Set(products.map(p => p.page))].sort((a,b)=>a-b).map(page => <option key={page} value={page}>Encarte {page}</option>)}</select>
        <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{visibleProducts.length} produtos</span><span>{picked.length} selecionados</span></div>
        <div className="banner-product-list">{visibleProducts.map((product, index) => <label key={`${product.code}-${index}`} className="banner-product-row"><input type="checkbox" checked={picked.includes(product.code)} disabled={!product.src || !!busy} onChange={e => setPicked(previous => e.target.checked ? [...previous, product.code] : previous.filter(c => c !== product.code))} />{product.src ? <img src={product.src} alt="" className="size-12 object-contain" /> : <ImagePlus className="size-8 text-muted-foreground" />}<span className="min-w-0 flex-1"><span className="block text-xs font-semibold line-clamp-2">{product.name}</span><span className="text-xs text-muted-foreground">{product.code}{!product.src && ' · Sem foto'}</span></span></label>)}{!visibleProducts.length && <p className="py-4 text-sm text-muted-foreground">{query ? 'Nenhum produto encontrado.' : 'Nenhum produto neste encarte.'}</p>}</div>
        <Button className="w-full" disabled={!picked.length || !!busy} onClick={() => void addPhotos(visibleProducts.filter(p => picked.includes(p.code)))}><Plus className="size-4" /> Adicionar selecionados</Button>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={autoCutout} disabled={!!busy} onChange={e => setAutoCutout(e.target.checked)} />Remover fundo ao adicionar</label>
        <Button className="w-full" variant="outline" disabled={!!busy} onClick={() => photoInput.current?.click()}><ImagePlus className="size-4" /> Enviar foto</Button>
      </aside>
      <main className="banner-main min-w-0 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">{doc.group === 'limpeza' ? 'Limpeza e higiene' : 'Alimentos e uso doméstico'} · {size.label}</h2><span className="text-xs text-muted-foreground">{size.width} × {size.height} px</span></div><Button variant="outline" size="sm" disabled={!!busy} onClick={() => backgroundInput.current?.click()}><Upload className="size-4" /> {doc.format === 'encarte' ? 'Enviar PNG do encarte' : 'Trocar arte de fundo'}</Button></div>
        {/* Barra de Layout do Pódio (Presets, Auto-Ajustar, Equalizar Alturas, Espaçamento) */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Layout do Pódio">
            <span className="text-xs font-semibold text-muted-foreground mr-1">Layout do Pódio:</span>
            {([
              { id: 'stairs', label: '📐 Escada 3 Níveis' },
              { id: 'linear', label: '📏 Lado a Lado' },
              { id: 'pyramid', label: '👑 Centro Destaque' },
            ] as const).map(p => (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant={(doc.podiumPreset ?? 'stairs') === p.id ? 'secondary' : 'ghost'}
                disabled={!!busy}
                aria-pressed={(doc.podiumPreset ?? 'stairs') === p.id}
                onClick={() => applyPodiumPreset(p.id, true)}
                className="h-7 px-2.5 text-xs"
              >
                {p.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={markingPodium ? 'default' : 'outline'}
              disabled={!!busy}
              onClick={() => setMarkingPodium(v => !v)}
              className="h-7 px-2.5 text-xs"
              title="Arraste sobre o pódio da nova arte para definir onde os produtos devem ficar"
            >
              {markingPodium ? 'Desenhe sobre o pódio…' : '📍 Marcar Pódio'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!!busy || !doc.layers.some(l => l.kind === 'photo')}
              onClick={() => applyPodiumPreset(doc.podiumPreset ?? 'stairs', true)}
              className="h-7 px-2.5 text-xs"
              title="Recalcular e centralizar todos os produtos no preset ativo"
            >
              <Wand2 className="size-3.5 mr-1" />
              Auto-Ajustar
            </Button>
            <Button
              type="button"
              size="sm"
              variant={(doc.podiumEqualized ?? true) ? 'secondary' : 'outline'}
              disabled={!!busy || !doc.layers.some(l => l.kind === 'photo')}
              aria-pressed={doc.podiumEqualized ?? true}
              onClick={() => applyPodiumPreset(doc.podiumPreset ?? 'stairs', true, undefined, !(doc.podiumEqualized ?? true))}
              className="h-7 px-2.5 text-xs"
              title="Equalizar impacto visual de produtos com formatos diferentes"
            >
              <Scale className="size-3.5 mr-1" />
              Equalizar Alturas
            </Button>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Espaçamento</span>
              <input
                type="range"
                aria-label="Espaçamento do pódio"
                min="0.6"
                max="1.5"
                step="0.05"
                value={doc.podiumSpacing ?? 1}
                onChange={e => applyPodiumPreset(doc.podiumPreset ?? 'stairs', false, Number(e.target.value))}
                className="w-20 accent-primary"
              />
            </label>
          </div>
        </div>
        <div className="banner-stage-area"><div className={`banner-stage banner-stage-${doc.format}`} style={{ aspectRatio: `${size.width}/${size.height}` }}>
          <canvas ref={canvas} aria-label="Arte do banner" tabIndex={0} className={`block h-full w-full touch-none ${markingPodium ? 'cursor-crosshair' : ''}`} onPointerDown={e => startGesture(e)} onPointerMove={moveGesture} onPointerUp={() => finishGesture()} onPointerCancel={() => finishGesture(true)} />
          {rendering && <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/60"><Loader2 className="size-6 animate-spin" /></div>}
          {podiumDrawRect && <div className="pointer-events-none absolute border-2 border-dashed border-amber-400 bg-amber-400/20" style={{ left: `${podiumDrawRect.x / size.width * 100}%`, top: `${podiumDrawRect.y / size.height * 100}%`, width: `${podiumDrawRect.width / size.width * 100}%`, height: `${podiumDrawRect.height / size.height * 100}%` }} />}
          {selectedLive?.visible && <div className="banner-selection" style={{ left: `${selectedLive.x / size.width * 100}%`, top: `${selectedLive.y / size.height * 100}%`, width: `${selectedLive.width / size.width * 100}%`, height: `${selectedLive.height / size.height * 100}%` }}><Button variant="outline" size="icon" aria-label="Redimensionar camada" title="Redimensionar camada" className="banner-resize-handle" onPointerDown={e => startGesture(e, true)} onPointerMove={moveGesture} onPointerUp={() => finishGesture()} onPointerCancel={() => finishGesture(true)} /></div>}
        </div></div>
      </main>
      <aside className="banner-properties border-l border-border bg-card p-4 space-y-5">
        <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="text-sm font-bold">Camadas</h2><Button size="sm" variant="outline" disabled={!!busy} onClick={() => { const item = bannerNeonLayer(crypto.randomUUID(), doc.format); commit({ ...doc, layers: [...doc.layers, item] }); setSelected(item.id); }}><Sparkles className="size-4" /> Selo</Button></div>
          <div className="space-y-1">{[...doc.layers].reverse().map(item => <div key={item.id} className={`flex items-center gap-1 border rounded-md ${selected === item.id ? 'border-primary bg-accent' : 'border-border'}`}><Button variant="ghost" size="sm" className="min-w-0 flex-1 justify-start" onClick={() => setSelected(item.id)}>{item.kind === 'neon' ? <Sparkles className="size-3 shrink-0" /> : <ImagePlus className="size-3 shrink-0" />}<span className="truncate">{item.kind === 'neon' ? item.text : item.name}</span></Button><Button variant="ghost" size="icon" className="size-7 shrink-0" title={item.visible ? 'Ocultar camada' : 'Mostrar camada'} aria-label={item.visible ? 'Ocultar camada' : 'Mostrar camada'} onClick={() => commit({ ...doc, layers: doc.layers.map(l => l.id === item.id ? { ...l, visible: !l.visible } : l) })}>{item.visible ? <Eye className="size-3" /> : <EyeOff className="size-3" />}</Button></div>)}</div>
        </section>
        {layer && <section className="space-y-3 border-t border-border pt-4" aria-label="Propriedades da camada"><h2 className="text-sm font-bold">{layer.kind === 'photo' ? 'Foto selecionada' : 'Selo neon'}</h2>
          <div className="flex flex-wrap gap-1"><Button variant="outline" size="icon" title="Trazer para frente" aria-label="Trazer para frente" onClick={() => commit({ ...doc, layers: moveBannerLayer(doc.layers, layer.id, 'front') })}><ArrowUp className="size-4" /></Button><Button variant="outline" size="icon" title="Enviar para trás" aria-label="Enviar para trás" onClick={() => commit({ ...doc, layers: moveBannerLayer(doc.layers, layer.id, 'back') })}><ArrowDown className="size-4" /></Button><Button variant="outline" size="icon" title="Duplicar camada" aria-label="Duplicar camada" onClick={() => { const next = { ...layer, id: crypto.randomUUID(), x: layer.x + 10, y: layer.y + 10 }; commit({ ...doc, layers: [...doc.layers, next] }); setSelected(next.id); }}><Copy className="size-4" /></Button>{layer.kind === 'photo' && <Button variant="outline" size="icon" title="Espelhar foto" aria-label="Espelhar foto" onClick={() => changeLayer({ flip: !layer.flip })}><FlipHorizontal2 className="size-4" /></Button>}<Button variant="outline" size="icon" title="Excluir camada" aria-label="Excluir camada" onClick={() => { commit({ ...doc, layers: doc.layers.filter(item => item.id !== layer.id) }); setSelected(null); }}><Trash2 className="size-4" /></Button></div>
          <div className="grid grid-cols-2 gap-2">{(['x', 'y', 'width'] as const).map(key => <div key={key}><Label htmlFor={`layer-${key}`}>{key === 'width' ? 'Largura' : key.toUpperCase()} (px)</Label><Input id={`layer-${key}`} type="number" value={Math.round(layer[key])} onChange={e => { const value = Number(e.target.value); if (!Number.isFinite(value)) return; changeLayer(key === 'width' ? { width: Math.max(10, value), height: layer.height * Math.max(10, value) / layer.width } : { [key]: value }); }} /></div>)}<div><Label>Altura (px)</Label><Input type="number" aria-label="Altura da camada" value={Math.round(layer.height)} onChange={e => { const height = Math.max(10, Number(e.target.value)); changeLayer({ height, width: layer.width * height / layer.height }); }} /></div></div>
          <Label htmlFor="layer-scale">Tamanho</Label><input id="layer-scale" className="w-full accent-primary" type="range" min="20" max={size.width} value={Math.min(size.width, layer.width)} onChange={e => { const width = Number(e.target.value); changeLayer({ width, height: layer.height * width / layer.width }); }} />
          {layer.kind === 'photo' ? <><Button className="w-full" variant="outline" disabled={!!busy} onClick={() => void removeBackground()}><Scissors className="size-4" /> Remover fundo</Button><Button className="w-full" variant="ghost" size="sm" onClick={() => { void loadBannerImage(layer.originalSrc).then(img => changeLayer({ src: layer.originalSrc, height: layer.width * img.naturalHeight / img.naturalWidth })); }}>Restaurar foto original</Button></> : <><Label htmlFor="neon-title">Nome do selo</Label><Input id="neon-title" value={layer.text} onChange={e => changeLayer({ text: e.target.value })} /><Label htmlFor="neon-subtitle">Complemento</Label><Input id="neon-subtitle" value={layer.subtitle} onChange={e => changeLayer({ subtitle: e.target.value })} /><TonePicker value={layer.tone} onChange={tone => changeLayer({ tone })} /><Button className="w-full" variant="outline" disabled={!!busy} onClick={() => { if (readySeal) downloadBanner(readySeal, 'selo-neon.png'); else { setBusy('Gerando selo…'); void renderNeonFile(layer.text, layer.subtitle, layer.tone).then(setReadySeal).catch(() => setError('Não foi possível gerar o selo.')).finally(() => setBusy('')); } }}><Download className="size-4" />{readySeal ? 'Baixar selo PNG' : 'Gerar selo PNG'}</Button></>}
        </section>}
        {doc.format !== 'encarte' && <section className="space-y-3 border-t border-border pt-4"><h2 className="text-sm font-bold">Placa do modelo</h2><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={doc.replaceTemplateText} onChange={e => commit({ ...doc, replaceTemplateText: e.target.checked, plateEnabled: e.target.checked })} />Texto editável</label>{doc.replaceTemplateText && <><Label htmlFor="plate-title">{doc.format === 'story' ? 'Produto' : 'Título'}</Label><Input id="plate-title" value={doc.plateTitle} onChange={e => commit({ ...doc, plateTitle: e.target.value })} /><Label htmlFor="plate-subtitle">{doc.format === 'story' ? 'Nome / marca' : 'Categoria'}</Label><Input id="plate-subtitle" value={doc.plateSubtitle} onChange={e => commit({ ...doc, plateSubtitle: e.target.value })} /><TonePicker value={doc.plateTone} onChange={plateTone => commit({ ...doc, plateTone })} /></>}</section>}
        {doc.format === 'story' && <section className="space-y-3 border-t border-border pt-4"><h2 className="text-sm font-bold">Oferta no rodapé</h2><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={doc.footerEnabled} onChange={e => commit({ ...doc, footerEnabled: e.target.checked, replaceTemplateText: true })} />Exibir validade</label>{doc.footerEnabled && <><Label htmlFor="banner-start">Do dia</Label><Input id="banner-start" type="date" value={doc.start} onChange={e => commit({ ...doc, start: e.target.value })} /><Label htmlFor="banner-end">Até o dia</Label><Input id="banner-end" type="date" value={doc.end} min={doc.start} onChange={e => commit({ ...doc, end: e.target.value })} /></>}</section>}
      </aside>
    </div>
    <input ref={backgroundInput} type="file" accept="image/*" className="hidden" aria-label="Arquivo da arte de fundo" onChange={e => { const file = e.target.files?.[0]; if (file) void uploadBackground(file); e.target.value = ''; }} />
    <input ref={photoInput} type="file" accept="image/*" multiple className="hidden" aria-label="Arquivos de fotos" onChange={e => { const files = Array.from(e.target.files ?? []); void Promise.all(files.map(async file => ({ code: file.name, name: file.name.replace(/\.[^.]+$/, ''), src: await bannerFileDataUrl(file), page: 1 }))).then(addPhotos).catch(() => setError('Não foi possível abrir as fotos.')); e.target.value = ''; }} />
    <input ref={projectInput} type="file" accept=".json,.encarte" className="hidden" aria-label="Arquivo de encarte ou projeto" onChange={e => { const file = e.target.files?.[0]; if (file) void importProject(file); e.target.value = ''; }} />
  </div>;
}
function TonePicker({ value, onChange }: { value: BannerLayer['tone']; onChange: (tone: BannerLayer['tone']) => void }) {
  const names = { red: 'Vermelho', cyan: 'Ciano', gold: 'Dourado', green: 'Verde', pink: 'Rosa' };
  return <div className="flex flex-wrap gap-2" role="group" aria-label="Cor do neon">{NEON_TONES.map(tone => <Button key={tone} size="icon" variant="outline" className={`banner-swatch banner-swatch-${tone}`} title={names[tone]} aria-label={`Neon ${names[tone]}`} aria-pressed={value === tone} onClick={() => onChange(tone)}>{value === tone && <Check className="size-4" />}</Button>)}</div>;
}
