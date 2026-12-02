import { describe, expect, it } from 'vitest';
import { BANNER_FORMATS, PODIUM_SAFE_TOP_PX, bannerChange, bannerFooter, bannerNeonLayer, bannerPhotoLayer, bannerRedo, bannerUndo, createBannerDocument, layoutPodiumLayers, moveBannerLayer, podiumZoneFromRect, type BannerFormat, type PodiumPresetId } from './banner-editor';
describe('Banner formats and isolated editing', () => {
  it('exports Home at exactly 1920 by 480', () => expect([BANNER_FORMATS.home.width, BANNER_FORMATS.home.height]).toEqual([1920,480]));
  it('exports Mobile at exactly 600 by 400', () => expect([BANNER_FORMATS.mobile.width, BANNER_FORMATS.mobile.height]).toEqual([600,400]));
  it('exports Story at exactly 1080 by 1920', () => expect([BANNER_FORMATS.story.width, BANNER_FORMATS.story.height]).toEqual([1080,1920]));
  it('home adds photos without product descriptions or prices', () => { const layer = bannerPhotoLayer('1', 'Produto', 'photo', .5, 'home', 0); expect(layer.kind).toBe('photo'); expect(layer.text).toBe(''); expect(layer.subtitle).toBe(''); expect(layer.height / layer.width).toBe(2); });
  it('undo and redo recover a moved photo without changing original document', () => { const present = createBannerDocument('home','limpeza'); const layer = bannerPhotoLayer('1','Produto','photo',1,'home',0); present.layers = [layer]; const initial = { past: [], present, future: [] }; const changed = bannerChange(initial, { ...present, layers: [{ ...layer, x: 1700 }] }); expect(bannerUndo(changed).present.layers[0]?.x).toBe(layer.x); expect(bannerRedo(bannerUndo(changed)).present.layers[0]?.x).toBe(1700); expect(present.layers[0]?.x).toBe(layer.x); });
  it('layer order can move front and back', () => { const a = bannerNeonLayer('a','story'); const b = bannerNeonLayer('b','story'); expect(moveBannerLayer([a,b],'a','front').map(l=>l.id)).toEqual(['b','a']); expect(moveBannerLayer([a,b],'b','back').map(l=>l.id)).toEqual(['b','a']); });
  it('supports custom neon titles and colors', () => { const layer = { ...bannerNeonLayer('a','mobile'), text: 'SOMENTE HOJE', tone: 'cyan' }; expect(layer.text).toBe('SOMENTE HOJE'); expect(layer.tone).toBe('cyan'); });
  it('keeps food and cleaning drafts independent', () => { const cleaning = createBannerDocument('home','limpeza'); const food = createBannerDocument('home','alimentos'); food.layers.push(bannerNeonLayer('a','home')); expect(cleaning.layers).toHaveLength(0); expect(food.layers).toHaveLength(1); expect(cleaning.plateSubtitle).not.toBe(food.plateSubtitle); });
  it('story has editable dates while home and mobile have no footer', () => { expect(createBannerDocument('story','limpeza').footerEnabled).toBe(true); expect(createBannerDocument('home','limpeza').footerEnabled).toBe(false); expect(createBannerDocument('mobile','limpeza').footerEnabled).toBe(false); expect(bannerFooter('2026-12-02','2026-12-05')).toContain('02/12 até 05/12'); });

  it('auto-positions 1 to 5 products across home, mobile and story without top clipping or distortion', () => {
    const formats: BannerFormat[] = ['home', 'mobile', 'story'];
    const presets: PodiumPresetId[] = ['stairs', 'linear', 'pyramid'];
    for (const format of formats) {
      const size = BANNER_FORMATS[format];
      for (const preset of presets) {
        for (const count of [1, 2, 3, 4, 5]) {
          const layers = Array.from({ length: count }, (_, i) =>
            bannerPhotoLayer(`p-${i}`, `Produto ${i + 1}`, 'photo', i % 2 === 0 ? 0.55 : 1.4, format, i)
          );
          const laidOut = layoutPodiumLayers(layers, format, preset);
          expect(laidOut).toHaveLength(count);
          for (const item of laidOut) {
            expect(item.y).toBeGreaterThanOrEqual(PODIUM_SAFE_TOP_PX);
            expect(item.y + item.height).toBeLessThanOrEqual(size.height);
            expect(item.x).toBeGreaterThanOrEqual(0);
            expect(item.x + item.width).toBeLessThanOrEqual(size.width);
            expect(item.width / item.height).toBeCloseTo(item.aspect ?? 1, 2);
          }
        }
      }
    }
  });

  it('handles extreme aspect ratios (tall bottle + wide box) on desktop 1920x480 with bottom alignment and safe top', () => {
    const tallBottle = bannerPhotoLayer('bottle', 'Detergente 500ml', 'bottle', 0.35, 'home', 0);
    const wideBox = bannerPhotoLayer('box', 'Sabão em Pó 1kg', 'box', 2.2, 'home', 1);
    const laidOut = layoutPodiumLayers([tallBottle, wideBox], 'home', 'linear', { equalizeHeights: true });

    const b = laidOut.find(l => l.id === 'bottle')!;
    const w = laidOut.find(l => l.id === 'box')!;
    expect(b.y).toBeGreaterThanOrEqual(PODIUM_SAFE_TOP_PX);
    expect(w.y).toBeGreaterThanOrEqual(PODIUM_SAFE_TOP_PX);
    // Ambos tocam o mesmo piso no preset linear
    expect(Math.round(b.y + b.height)).toBe(Math.round(w.y + w.height));
    // Preserva proporção original sem distorção
    expect(b.width / b.height).toBeCloseTo(0.35, 2);
    expect(w.width / w.height).toBeCloseTo(2.2, 2);
  });

  it('orders z-index by podium step depth (back 10 -> mid 20 -> front 30) in stairs preset', () => {
    const layers = [0, 1, 2].map(i => bannerPhotoLayer(`s-${i}`, `P${i}`, 'photo', 0.8, 'home', i));
    const laidOut = layoutPodiumLayers(layers, 'home', 'stairs');
    expect(laidOut.map(l => l.slotZ)).toEqual([10, 20, 30]);
  });

  it('preserves manually nudged products when adding new products and resets only on forceAll', () => {
    const first = { ...bannerPhotoLayer('p1', 'P1', 'photo', 1, 'home', 0), x: 1555, y: 111, hasManualNudge: true };
    const second = bannerPhotoLayer('p2', 'P2', 'photo', 1, 'home', 1);
    const afterAdd = layoutPodiumLayers([first, second], 'home', 'stairs');
    const keptFirst = afterAdd.find(l => l.id === 'p1')!;
    expect(keptFirst.x).toBe(1555);
    expect(keptFirst.y).toBe(111);
    expect(keptFirst.hasManualNudge).toBe(true);

    const afterForce = layoutPodiumLayers(afterAdd, 'home', 'stairs', { forceAll: true });
    expect(afterForce.find(l => l.id === 'p1')!.hasManualNudge).toBe(false);
  });

  it('sizes products realistically by description/gramatura so 25g sachet is smaller than 500ml bottle and 2L bottle', () => {
    const tang = bannerPhotoLayer('tang', 'REFRESCO TANG 25G', 't', 0.85, 'home', 0);
    const azeite = bannerPhotoLayer('azeite', 'AZEITE EXTRA VIRGEM 500ML', 'a', 0.45, 'home', 1);
    const agua = bannerPhotoLayer('agua', 'AGUA SANITARIA YPE 2L', 'w', 0.55, 'home', 2);

    const laidOut = layoutPodiumLayers([tang, azeite, agua], 'home', 'stairs');
    const t = laidOut.find(l => l.id === 'tang')!;
    const a = laidOut.find(l => l.id === 'azeite')!;
    const w = laidOut.find(l => l.id === 'agua')!;

    expect(t.height).toBeLessThan(a.height);
    expect(a.height).toBeLessThanOrEqual(w.height);
    // Produtos maiores ficam atrás/em cima (slotZ menor) e sachê menor na frente (slotZ maior)
    expect(w.slotZ).toBeLessThan(t.slotZ!);
  });

  it('positions products onto a custom podium zone marked on a new KV (e.g. center-bottom podium)', () => {
    const customZone = podiumZoneFromRect(740, 340, 720, 100, 1920, 480);
    const layers = [
      bannerPhotoLayer('p1', 'MAIONESE LIZA 500G', 'm', 0.65, 'home', 0),
      bannerPhotoLayer('p2', 'REFRESCO TANG 25G', 't', 0.85, 'home', 1),
    ];
    const laidOut = layoutPodiumLayers(layers, 'home', 'stairs', { customZone });
    for (const item of laidOut) {
      const center = item.x + item.width / 2;
      expect(center).toBeGreaterThan(700);
      expect(center).toBeLessThan(1500);
      expect(item.y + item.height).toBeGreaterThanOrEqual(335);
      expect(item.y).toBeGreaterThanOrEqual(PODIUM_SAFE_TOP_PX);
    }
  });
});
