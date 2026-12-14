const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium' });
  const out = {};
  for (const [nombre, w, h] of [['escritorio', 1440, 900], ['movil', 390, 844]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto('http://localhost:4307/estudiante/reportes/nuevo?p=1', { waitUntil: 'networkidle' });
    await p.waitForTimeout(600);
    const pasos = [];
    for (let i = 0; i < 25; i++) {
      await p.keyboard.press('Tab');
      const r = await p.evaluate(() => {
        const e = document.activeElement; if (!e || e === document.body) return null;
        const s = getComputedStyle(e); const c = e.closest('.contador'); const cs = c && getComputedStyle(c);
        const visible = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (cs && cs.outlineStyle !== 'none') || s.boxShadow !== 'none';
        return { el: (e.tagName + ' ' + (e.id || e.getAttribute('aria-label') || e.textContent.trim())).slice(0, 48), fv: e.matches(':focus-visible'),
          anillo: s.outlineStyle !== 'none' ? `${s.outlineWidth} ${s.outlineColor}` : (cs && cs.outlineStyle !== 'none' ? `contenedor ${cs.outlineWidth} ${cs.outlineColor}` : (s.boxShadow !== 'none' ? 'box-shadow' : 'NINGUNO')), visible, enMain: !!e.closest('main') };
      });
      if (!r) continue; pasos.push(r);
      if (nombre === 'escritorio' && r.enMain && /semana|horas|Registrar|selector/.test(r.el)) await p.screenshot({ path: `/tmp/ape007/foco-${pasos.length}.png`, clip: await p.evaluate(() => { const r = (document.activeElement.closest('.contador') || document.activeElement).getBoundingClientRect(); return { x: Math.max(0, r.x - 20), y: Math.max(0, r.y - 20), width: Math.min(r.width + 40, 900), height: r.height + 40 }; }) });
    }
    const ancho = await p.evaluate(() => ({ scroll: document.documentElement.scrollWidth, vista: innerWidth }));
    out[nombre] = { ancho, pasos };
    if (nombre === 'movil') await p.screenshot({ path: '/tmp/ape007/e4-movil.png' });
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
