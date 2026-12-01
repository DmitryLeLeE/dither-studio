/* Dither Studio Web — Palette Studio: RGB/HEX/HSL, гармонии, сортировка, градиенты 4K и JSON. */
(function (root) {
  'use strict';

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function hexToRgb(hex) {
    let s = String(hex || '').trim().replace(/^#/, '');
    if (s.length === 3) s = s.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return [0, 0, 0];
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }

  function rgbToHex(r, g, b) {
    const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return [0, 0, Math.round(l * 100)];
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
    return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
  }

  function hslToRgb(h, s, l) {
    const hue = ((Number(h) % 360) + 360) % 360;
    const sat = clamp(Number(s), 0, 100) / 100;
    const lig = clamp(Number(l), 0, 100) / 100;
    const c = (1 - Math.abs(2 * lig - 1)) * sat;
    const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
    const m = lig - c / 2;
    let r = 0; let g = 0; let b = 0;
    if (hue < 60) [r, g, b] = [c, x, 0];
    else if (hue < 120) [r, g, b] = [x, c, 0];
    else if (hue < 180) [r, g, b] = [0, c, x];
    else if (hue < 240) [r, g, b] = [0, x, c];
    else if (hue < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }

  function harmonyColors(baseHex, kind) {
    const [r, g, b] = hexToRgb(baseHex);
    const [h, s, l] = rgbToHsl(r, g, b);
    const map = {
      complementary: [0, 180],
      analogous: [-30, 0, 30],
      triadic: [0, 120, 240],
      split_complementary: [0, 150, 210],
      tetradic: [0, 90, 180, 270]
    };
    const offsets = map[kind] || [0, 180];
    return offsets.map((off) => rgbToHex(...hslToRgb(h + off, Math.max(30, s), clamp(l, 20, 82))));
  }

  function randomPalette(count) {
    const n = clamp(Number(count) || 5, 2, 16);
    const baseH = Math.random() * 360;
    const list = [];
    for (let i = 0; i < n; i += 1) {
      const h = (baseH + i * (360 / n) + (Math.random() * 36 - 18)) % 360;
      const s = 40 + Math.random() * 50;
      const l = 22 + Math.random() * 60;
      list.push(rgbToHex(...hslToRgb(h, s, l)));
    }
    return list;
  }

  function sortColors(colors, by) {
    return colors.slice().sort((a, b) => {
      const ra = hexToRgb(a);
      const rb = hexToRgb(b);
      if (by === 'hue') return rgbToHsl(...ra)[0] - rgbToHsl(...rb)[0];
      if (by === 'saturation') return rgbToHsl(...ra)[1] - rgbToHsl(...rb)[1];
      return (0.2126 * ra[0] + 0.7152 * ra[1] + 0.0722 * ra[2]) -
        (0.2126 * rb[0] + 0.7152 * rb[1] + 0.0722 * rb[2]);
    });
  }

  function drawGradient(canvas, colors) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const list = colors.length ? colors : ['#000000', '#FFFFFF'];
    const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
    if (list.length === 1) {
      grad.addColorStop(0, list[0]);
      grad.addColorStop(1, list[0]);
    } else {
      list.forEach((c, idx) => grad.addColorStop(idx / (list.length - 1), c));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function ensureDialog() {
    let dlg = document.getElementById('paletteStudioDialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'paletteStudioDialog';
    dlg.className = 'app-dialog';
    dlg.style.maxWidth = '560px';
    dlg.innerHTML = `
      <form method="dialog" class="dialog-head">
        <h2>Palette Studio</h2>
        <button class="icon-btn" type="submit" aria-label="Закрыть">✕</button>
      </form>
      <div class="dialog-body" style="display:flex;flex-direction:column;gap:12px;">
        <div id="psSwatches" style="display:flex;flex-wrap:wrap;gap:6px;"></div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <button type="button" class="btn tiny" id="psAddColor">+ Цвет</button>
          <button type="button" class="btn tiny" id="psDelColor">✕ Удалить</button>
          <input type="number" id="psCount" min="2" max="16" value="5" style="width:52px;" title="Количество цветов">
          <button type="button" class="btn tiny" id="psRandom">Случайная</button>
          <select id="psSort" class="pselect" style="width:auto;">
            <option value="">Сортировка…</option>
            <option value="luminance">По яркости</option>
            <option value="hue">По оттенку</option>
            <option value="saturation">По насыщенности</option>
          </select>
        </div>
        <div style="display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:center;padding:10px;border:1px solid var(--line);border-radius:10px;">
          <input type="color" id="psPicker" style="width:54px;height:54px;border:none;background:none;cursor:pointer;">
          <div style="display:flex;flex-direction:column;gap:6px;">
            <label style="display:flex;gap:6px;align-items:center;"><span>HEX</span><input type="text" id="psHex" style="width:96px;"></label>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <label>R <input type="number" id="psR" min="0" max="255" style="width:56px;"></label>
              <label>G <input type="number" id="psG" min="0" max="255" style="width:56px;"></label>
              <label>B <input type="number" id="psB" min="0" max="255" style="width:56px;"></label>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <label>H <input type="number" id="psH" min="0" max="360" style="width:56px;"></label>
              <label>S <input type="number" id="psS" min="0" max="100" style="width:56px;"></label>
              <label>L <input type="number" id="psL" min="0" max="100" style="width:56px;"></label>
            </div>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" class="chip" data-ps-harmony="complementary">Complementary</button>
          <button type="button" class="chip" data-ps-harmony="analogous">Analogous</button>
          <button type="button" class="chip" data-ps-harmony="triadic">Triadic</button>
          <button type="button" class="chip" data-ps-harmony="split_complementary">Split Compl.</button>
          <button type="button" class="chip" data-ps-harmony="tetradic">Tetradic</button>
        </div>
        <div>
          <canvas id="psGradient" width="512" height="48" style="width:100%;height:48px;border-radius:8px;border:1px solid var(--line);"></canvas>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
            <button type="button" class="btn tiny" id="psExportPng">Градиент PNG (4K)</button>
            <button type="button" class="btn tiny" id="psExportJson">Экспорт JSON</button>
            <button type="button" class="btn tiny" id="psImportJson">Импорт JSON</button>
            <input type="file" id="psJsonFile" accept=".json,application/json" hidden>
          </div>
        </div>
      </div>
      <div class="dialog-foot" style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn" id="psClose">Отмена</button>
        <button type="button" class="btn accent" id="psApply">Применить к эффекту</button>
      </div>
    `;
    document.body.appendChild(dlg);
    return dlg;
  }

  function open(initialColors, onApply) {
    const dlg = ensureDialog();
    let colors = Array.isArray(initialColors) && initialColors.length
      ? initialColors.map((c) => rgbToHex(...hexToRgb(c)))
      : ['#141414', '#E85A8B', '#F7F4EC'];
    let selected = 0;

    const swHost = dlg.querySelector('#psSwatches');
    const picker = dlg.querySelector('#psPicker');
    const hexIn = dlg.querySelector('#psHex');
    const rIn = dlg.querySelector('#psR');
    const gIn = dlg.querySelector('#psG');
    const bIn = dlg.querySelector('#psB');
    const hIn = dlg.querySelector('#psH');
    const sIn = dlg.querySelector('#psS');
    const lIn = dlg.querySelector('#psL');
    const gradCanvas = dlg.querySelector('#psGradient');

    function syncFields() {
      selected = clamp(selected, 0, colors.length - 1);
      const hex = colors[selected];
      const [r, g, b] = hexToRgb(hex);
      const [h, s, l] = rgbToHsl(r, g, b);
      picker.value = hex;
      hexIn.value = hex;
      rIn.value = r; gIn.value = g; bIn.value = b;
      hIn.value = h; sIn.value = s; lIn.value = l;
      drawGradient(gradCanvas, colors);
    }

    function renderSwatches() {
      swHost.innerHTML = '';
      colors.forEach((c, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.cssText = `width:34px;height:34px;border-radius:8px;background:${c};border:${idx === selected ? '2px solid #E85A8B' : '1px solid var(--line)'};cursor:pointer;`;
        btn.title = c;
        btn.addEventListener('click', () => {
          selected = idx;
          renderSwatches();
          syncFields();
        });
        swHost.appendChild(btn);
      });
      syncFields();
    }

    function setSelectedHex(nextHex) {
      colors[selected] = rgbToHex(...hexToRgb(nextHex));
      renderSwatches();
    }

    picker.oninput = () => setSelectedHex(picker.value);
    hexIn.onchange = () => setSelectedHex(hexIn.value);
    const onRgb = () => setSelectedHex(rgbToHex(rIn.value, gIn.value, bIn.value));
    rIn.oninput = onRgb; gIn.oninput = onRgb; bIn.oninput = onRgb;
    const onHsl = () => setSelectedHex(rgbToHex(...hslToRgb(hIn.value, sIn.value, lIn.value)));
    hIn.oninput = onHsl; sIn.oninput = onHsl; lIn.oninput = onHsl;

    dlg.querySelector('#psAddColor').onclick = () => {
      colors.push(colors[selected] || '#E85A8B');
      selected = colors.length - 1;
      renderSwatches();
    };
    dlg.querySelector('#psDelColor').onclick = () => {
      if (colors.length <= 2) return;
      colors.splice(selected, 1);
      selected = clamp(selected, 0, colors.length - 1);
      renderSwatches();
    };
    dlg.querySelector('#psRandom').onclick = () => {
      colors = randomPalette(dlg.querySelector('#psCount').value);
      selected = 0;
      renderSwatches();
    };
    dlg.querySelector('#psSort').onchange = (e) => {
      if (!e.target.value) return;
      colors = sortColors(colors, e.target.value);
      e.target.value = '';
      renderSwatches();
    };
    dlg.querySelectorAll('[data-ps-harmony]').forEach((btn) => {
      btn.onclick = () => {
        colors = harmonyColors(colors[selected], btn.dataset.psHarmony);
        selected = 0;
        renderSwatches();
      };
    });
    dlg.querySelector('#psExportPng').onclick = () => {
      const c = document.createElement('canvas');
      c.width = 3840;
      c.height = 2160;
      drawGradient(c, colors);
      c.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'palette-gradient-4k.png';
        a.click();
        URL.revokeObjectURL(url);
      }, 'image/png');
    };
    dlg.querySelector('#psExportJson').onclick = () => {
      const blob = new Blob([JSON.stringify({ name: 'Palette Studio', colors }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'palette.json';
      a.click();
      URL.revokeObjectURL(url);
    };
    const jsonIn = dlg.querySelector('#psJsonFile');
    dlg.querySelector('#psImportJson').onclick = () => jsonIn.click();
    jsonIn.onchange = async () => {
      const file = jsonIn.files && jsonIn.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (Array.isArray(data.colors) && data.colors.length) {
          colors = data.colors.map((c) => rgbToHex(...hexToRgb(c)));
          selected = 0;
          renderSwatches();
        }
      } catch (_e) { /* ignore invalid json */ }
      jsonIn.value = '';
    };
    dlg.querySelector('#psClose').onclick = () => dlg.close();
    dlg.querySelector('#psApply').onclick = () => {
      if (typeof onApply === 'function') onApply(colors.slice());
      dlg.close();
    };

    renderSwatches();
    dlg.showModal();
  }

  root.DSA_PALETTE_STUDIO = { open, hexToRgb, rgbToHex, rgbToHsl, hslToRgb, harmonyColors, randomPalette, sortColors };
})(typeof self !== 'undefined' ? self : this);
