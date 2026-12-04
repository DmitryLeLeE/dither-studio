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

  /* Разметка собирается один раз; стили — в modules.css (.ps-*). */
  function ensureDialog() {
    let dlg = document.getElementById('paletteStudioDialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'paletteStudioDialog';
    dlg.className = 'app-dialog ps-dialog';
    dlg.setAttribute('aria-labelledby', 'paletteTitle');
    dlg.innerHTML = `
      <form method="dialog" class="dialog-head">
        <h2 id="paletteTitle">Редактор палитры</h2>
        <button class="icon-btn" type="submit" aria-label="Закрыть">✕</button>
      </form>
      <div class="dialog-body ps-body">
        <div id="psSwatches" class="ps-swatches" role="group" aria-label="Цвета палитры"></div>
        <p id="psEmpty" class="ps-empty" hidden>Палитр нет</p>
        <div class="ps-toolbar">
          <button type="button" class="btn tiny secondary" id="psAddColor">+ Цвет</button>
          <button type="button" class="btn tiny ghost" id="psDelColor">Удалить цвет</button>
          <label class="ps-field"><span>Цветов</span>
            <input type="number" id="psCount" min="2" max="16" value="5">
          </label>
          <button type="button" class="btn tiny secondary" id="psRandom">Случайная</button>
          <label class="ps-field"><span>Сортировать</span>
            <select id="psSort" class="pselect">
              <option value="">Без сортировки</option>
              <option value="luminance">По яркости</option>
              <option value="hue">По оттенку</option>
              <option value="saturation">По насыщенности</option>
            </select>
          </label>
        </div>
        <div class="ps-editor">
          <input type="color" id="psPicker" class="ps-picker" aria-label="Цвет">
          <div class="ps-channels">
            <div class="ps-hex-row">
              <label class="ps-chan">HEX
                <input type="text" id="psHex" class="ps-hex" aria-label="HEX">
              </label>
              <button type="button" class="btn tiny ghost" id="psCopyHex">Скопировать HEX</button>
            </div>
            <div class="ps-chan-row">
              <label class="ps-chan">R <input type="number" id="psR" min="0" max="255"></label>
              <label class="ps-chan">G <input type="number" id="psG" min="0" max="255"></label>
              <label class="ps-chan">B <input type="number" id="psB" min="0" max="255"></label>
            </div>
            <div class="ps-chan-row">
              <label class="ps-chan">H <input type="number" id="psH" min="0" max="360"></label>
              <label class="ps-chan">S <input type="number" id="psS" min="0" max="100"></label>
              <label class="ps-chan">L <input type="number" id="psL" min="0" max="100"></label>
            </div>
          </div>
        </div>
        <div class="ps-harmonies" role="group" aria-label="Гармонии">
          <button type="button" class="chip" data-ps-harmony="complementary">Комплементарная</button>
          <button type="button" class="chip" data-ps-harmony="analogous">Аналоговая</button>
          <button type="button" class="chip" data-ps-harmony="triadic">Триада</button>
          <button type="button" class="chip" data-ps-harmony="split_complementary">Раздельно-комплементарная</button>
          <button type="button" class="chip" data-ps-harmony="tetradic">Тетрада</button>
        </div>
        <div class="ps-preview">
          <canvas id="psGradient" class="ps-gradient" width="512" height="48" role="img" aria-label="Градиент палитры"></canvas>
          <div class="ps-actions">
            <button type="button" class="btn tiny secondary" id="psExportPng">Градиент PNG (4K)</button>
            <button type="button" class="btn tiny secondary" id="psExportJson">Экспорт JSON</button>
            <button type="button" class="btn tiny secondary" id="psImportJson">Импорт JSON</button>
            <input type="file" id="psJsonFile" accept=".json,application/json" hidden>
          </div>
        </div>
      </div>
      <div class="dialog-foot ps-foot">
        <p class="ps-status" id="psStatus" role="status" aria-live="polite"></p>
        <div class="ps-foot-actions">
          <button type="button" class="btn ghost" id="psClose">Отмена</button>
          <button type="button" class="btn accent" id="psApply">Применить к эффекту</button>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);
    return dlg;
  }

  function open(initialColors, onApply) {
    const dlg = ensureDialog();
    // Фокус возвращается туда, откуда диалог открыли: кнопка «Palette Studio»
    // живёт в параметрах шага и перерисовывается вместе с инспектором.
    const opener = document.activeElement;
    let colors = Array.isArray(initialColors) && initialColors.length
      ? initialColors.map((c) => rgbToHex(...hexToRgb(c)))
      : ['#141414', '#E85A8B', '#F7F4EC'];
    let selected = 0;
    let copyTimer = null;

    const swHost = dlg.querySelector('#psSwatches');
    const emptyMsg = dlg.querySelector('#psEmpty');
    const picker = dlg.querySelector('#psPicker');
    const hexIn = dlg.querySelector('#psHex');
    const rIn = dlg.querySelector('#psR');
    const gIn = dlg.querySelector('#psG');
    const bIn = dlg.querySelector('#psB');
    const hIn = dlg.querySelector('#psH');
    const sIn = dlg.querySelector('#psS');
    const lIn = dlg.querySelector('#psL');
    const gradCanvas = dlg.querySelector('#psGradient');
    const statusEl = dlg.querySelector('#psStatus');

    function setStatus(text, isError) {
      statusEl.textContent = text || '';
      statusEl.classList.toggle('is-error', Boolean(isError));
    }

    function syncFields() {
      selected = clamp(selected, 0, colors.length - 1);
      const hex = colors[selected];
      if (!hex) return;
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
      emptyMsg.hidden = colors.length > 0;
      colors.forEach((c, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ps-swatch';
        // Цвет образца приходит из данных: единственная рантайм-настройка —
        // custom property, поэтому фон и рамка остаются в CSS.
        btn.style.setProperty('--ps-color', c);
        btn.setAttribute('aria-pressed', String(idx === selected));
        btn.setAttribute('aria-label', `Цвет ${idx + 1}: ${c}`);
        btn.title = c;
        btn.addEventListener('click', () => {
          selected = idx;
          setStatus('');
          renderSwatches();
        });
        swHost.appendChild(btn);
      });
      syncFields();
    }

    function setSelectedHex(nextHex) {
      colors[selected] = rgbToHex(...hexToRgb(nextHex));
      renderSwatches();
    }

    // Обратная связь на копирование: тост приложения, если он доступен, иначе
    // короткая подпись в футере диалога на 1,5 с.
    function copyFeedback(message) {
      if (window.DSAPP && typeof window.DSAPP.announce === 'function') {
        window.DSAPP.announce(message);
        return;
      }
      setStatus('Скопировано');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => setStatus(''), 1500);
    }

    function legacyCopy(text) {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'readonly');
      area.className = 'ps-copy-buffer';
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_e) { ok = false; }
      area.remove();
      return ok;
    }

    picker.oninput = () => setSelectedHex(picker.value);
    hexIn.onchange = () => setSelectedHex(hexIn.value);
    const onRgb = () => setSelectedHex(rgbToHex(rIn.value, gIn.value, bIn.value));
    rIn.oninput = onRgb; gIn.oninput = onRgb; bIn.oninput = onRgb;
    const onHsl = () => setSelectedHex(rgbToHex(...hslToRgb(hIn.value, sIn.value, lIn.value)));
    hIn.oninput = onHsl; sIn.oninput = onHsl; lIn.oninput = onHsl;

    dlg.querySelector('#psCopyHex').onclick = async () => {
      const hex = colors[selected];
      if (!hex) return;
      let ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(hex);
          ok = true;
        }
      } catch (_e) { ok = false; }
      if (!ok) ok = legacyCopy(hex);
      if (ok) copyFeedback(`HEX ${hex} скопирован`);
      else setStatus('Не удалось скопировать', true);
    };

    dlg.querySelector('#psAddColor').onclick = () => {
      colors.push(colors[selected] || '#E85A8B');
      selected = colors.length - 1;
      setStatus('');
      renderSwatches();
    };
    dlg.querySelector('#psDelColor').onclick = () => {
      if (colors.length <= 2) {
        setStatus('В палитре минимум два цвета', true);
        return;
      }
      colors.splice(selected, 1);
      selected = clamp(selected, 0, colors.length - 1);
      setStatus('');
      renderSwatches();
    };
    dlg.querySelector('#psRandom').onclick = () => {
      colors = randomPalette(dlg.querySelector('#psCount').value);
      selected = 0;
      setStatus('');
      renderSwatches();
    };
    dlg.querySelector('#psSort').onchange = (e) => {
      if (!e.target.value) return;
      colors = sortColors(colors, e.target.value);
      e.target.value = '';
      setStatus('');
      renderSwatches();
    };
    dlg.querySelectorAll('[data-ps-harmony]').forEach((btn) => {
      btn.onclick = () => {
        colors = harmonyColors(colors[selected], btn.dataset.psHarmony);
        selected = 0;
        setStatus('');
        renderSwatches();
      };
    });
    dlg.querySelector('#psExportPng').onclick = () => {
      const c = document.createElement('canvas');
      c.width = 3840;
      c.height = 2160;
      drawGradient(c, colors);
      c.toBlob((blob) => {
        if (!blob) {
          setStatus('Не удалось создать PNG', true);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'palette-gradient-4k.png';
        a.click();
        URL.revokeObjectURL(url);
        setStatus('Градиент PNG сохранён');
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
      setStatus('JSON сохранён');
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
          setStatus(`Загружено цветов: ${colors.length}`);
        } else {
          setStatus('В файле нет списка цветов', true);
        }
      } catch (_e) {
        // Раньше ошибка разбора гасилась молча — файл не менялся, и это
        // выглядело как «ничего не произошло». Теперь причина видна.
        setStatus('Не удалось прочитать файл', true);
      }
      jsonIn.value = '';
    };
    dlg.querySelector('#psClose').onclick = () => dlg.close();
    dlg.querySelector('#psApply').onclick = () => {
      if (typeof onApply === 'function') onApply(colors.slice());
      dlg.close();
    };
    dlg.onclose = () => {
      clearTimeout(copyTimer);
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
        opener.focus({ preventScroll: true });
      }
    };

    setStatus('');
    renderSwatches();
    dlg.showModal();
    // Фокус при открытии — на первый образец палитры: это главный объект работы.
    const firstSwatch = swHost.querySelector('.ps-swatch');
    if (firstSwatch) firstSwatch.focus({ preventScroll: true });
  }

  root.DSA_PALETTE_STUDIO = { open, hexToRgb, rgbToHex, rgbToHsl, hslToRgb, harmonyColors, randomPalette, sortColors };
})(typeof self !== 'undefined' ? self : this);
