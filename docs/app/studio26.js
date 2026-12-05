/* Dither Studio Web — каркас модулей 2.6.
 *
 * Общий слой для Look Lab, Smart Palette Lab, Brush Mask Studio, Command
 * Palette, Start Screen и браузера пресетов: полноэкранные рабочие области в
 * стиле Rose Quartz, внедрение CSS модуля (один <style> на модуль), запуск
 * модулей из одного места и тосты. Модули не дублируют каркас: они получают
 * готовый dialog с шапкой, телом и строкой состояния.
 *
 * Подключается после pro.js: использует window.DSAPP и window.DSA.
 */
(function (root) {
  'use strict';

  const doc = root.document;
  const modules = new Map();
  const styleIds = new Set();
  const TOAST_MS = 2600;

  /* ------------------------------------------------------------------ утилиты */
  /* Перевод для нативных диалогов: i18n переводит DOM, но не строки,
   * которые уходят в confirm()/prompt(). */
  function T(text) {
    return root.DS_I18N && typeof root.DS_I18N.t === 'function' ? root.DS_I18N.t(text) : text;
  }

  function app() {
    return root.DSAPP || null;
  }

  function state() {
    return root.DSAPP ? root.DSAPP.state : null;
  }

  function el(tag, attrs, children) {
    const node = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((key) => {
        const value = attrs[key];
        if (value == null || value === false) return;
        if (key === 'class' || key === 'className') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'html') node.innerHTML = value;
        else if (key === 'dataset') Object.assign(node.dataset, value);
        else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
        else if (key.slice(0, 2) === 'on' && typeof value === 'function') node.addEventListener(key.slice(2), value);
        else if (value === true) node.setAttribute(key, '');
        else node.setAttribute(key, value);
      });
    }
    (children || []).forEach((child) => {
      if (child == null) return;
      node.appendChild(typeof child === 'string' ? doc.createTextNode(child) : child);
    });
    return node;
  }

  function css(id, text) {
    if (!doc || styleIds.has(id)) return null;
    styleIds.add(id);
    const style = el('style', { dataset: { s26: id } });
    style.textContent = text;
    doc.head.appendChild(style);
    return style;
  }

  function toast(message, kind) {
    if (!doc) return;
    let host = doc.getElementById('s26Toasts');
    if (!host) {
      host = el('div', { id: 's26Toasts', class: 's26-toasts', role: 'status', 'aria-live': 'polite' });
      doc.body.appendChild(host);
    }
    const node = el('div', { class: 's26-toast' + (kind === 'err' ? ' is-err' : ''), text: String(message || '') });
    host.appendChild(node);
    setTimeout(() => {
      node.classList.add('is-out');
      setTimeout(() => node.remove(), 240);
    }, TOAST_MS);
  }

  function announce(message, isError) {
    if (app() && app().announce) app().announce(message, isError);
    else toast(message, isError ? 'err' : 'ok');
  }

  /* ------------------------------------------------------------------ данные */
  function sourceCanvas() {
    const s = state();
    return s && s.sourceCanvas ? s.sourceCanvas : null;
  }

  function sourceSize() {
    const s = state();
    if (!s || !s.sourceCanvas) return null;
    return { width: s.sourceWidth || s.sourceCanvas.width, height: s.sourceHeight || s.sourceCanvas.height };
  }

  /* Кадр-источник в уменьшенном размере: variant-сетки и миниатюры считаются
   * на нём, полное разрешение при исследовании не нужно. */
  function sourceImage(maxSide) {
    const canvas = sourceCanvas();
    if (!canvas) return null;
    const limit = Math.max(32, Math.round(Number(maxSide) || 512));
    const scale = Math.min(1, limit / Math.max(canvas.width, canvas.height));
    const width = Math.max(1, Math.round(canvas.width * scale));
    const height = Math.max(1, Math.round(canvas.height * scale));
    const buffer = doc.createElement('canvas');
    buffer.width = width;
    buffer.height = height;
    const ctx = buffer.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  }

  /* Текущий кадр результата (превью пайплайна) — для «до/после» и сравнений. */
  function previewImage() {
    const s = state();
    if (s && s.preview && s.preview.data) return s.preview;
    return null;
  }

  function imageToCanvas(image, canvas) {
    if (!image || !canvas) return null;
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    const data = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
    ctx.putImageData(data, 0, 0);
    return canvas;
  }

  function imageStats(image) {
    if (!image || !image.data) return { mean: 128, contrast: 0, lo: 0, hi: 255 };
    const data = image.data;
    let sum = 0;
    let sumSq = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += luma;
      sumSq += luma * luma;
      count += 1;
    }
    if (!count) return { mean: 128, contrast: 0, lo: 0, hi: 255 };
    const mean = sum / count;
    const variance = Math.max(0, sumSq / count - mean * mean);
    return { mean, contrast: Math.sqrt(variance) / 128, lo: 0, hi: 255, pixels: count };
  }

  /* --------------------------------------------------- применение pipeline */
  function currentSteps() {
    return app() && app().serializePipeline ? app().serializePipeline() : [];
  }

  /* Замена/дополнение пайплайна набором шагов. Возвращает true, если применили.
   * Поведение как у пресета: подтверждение при непустом стеке, запись в историю
   * до изменения, перерисовка. */
  function applySteps(steps, options) {
    const APP = app();
    if (!APP) return false;
    const opts = options || {};
    const list = Array.isArray(steps) ? steps : [];
    if (!list.length) {
      announce('Нечего применять: набор шагов пуст', true);
      return false;
    }
    const replace = opts.mode !== 'append';
    const had = APP.state.pipeline.length;
    const label = opts.label || 'набор';
    if (replace && had && opts.confirm !== false) {
      const question = opts.question ||
        `Заменить текущий стек (${had}) на «${label}»? Отменить можно кнопкой «Вернуть».`;
      if (typeof root.confirm === 'function' && !root.confirm(T(question))) return false;
    }
    const lib = root.DSA_MASKS;
    const built = list.map((entry) => {
      const created = APP.makeStep(entry.effect, Object.assign({}, entry.params));
      created.enabled = entry.enabled !== false;
      created.opacity = entry.opacity == null ? 1 : entry.opacity;
      created.blend = entry.blend || 'normal';
      created.mask = entry.mask ? (lib ? lib.geometryOf(entry.mask) : Object.assign({}, entry.mask)) : null;
      created.maskId = entry.maskId == null ? null : entry.maskId;
      return created;
    });
    APP.state.pipeline = replace ? built : APP.state.pipeline.concat(built);
    APP.state.selected = built.length ? built[0].uid : null;
    APP.pushHistory();
    APP.refreshAfterPipeline();
    APP.scheduleRender('full');
    if (APP.updateActions) APP.updateActions();
    announce(`Pipeline: ${label}${replace ? '' : ' (добавлено)'}`);
    return true;
  }

  function requireSource() {
    if (sourceCanvas()) return true;
    toast('Сначала откройте изображение', 'err');
    return false;
  }

  /* ---------------------------------------------------------- рабочие области */
  function closeOpenMenu() {
    const more = doc.getElementById('moreDialog');
    if (more && more.open) more.close();
  }

  function openWorkspace(opts) {
    const options = opts || {};
    const id = options.id || 'workspace';
    const dialog = el('dialog', {
      class: 'app-dialog s26-ws' + (options.size === 'full' ? ' is-full' : ''),
      dataset: { s26workspace: id },
      'aria-labelledby': 's26Title-' + id
    });
    const title = el('h2', { id: 's26Title-' + id, class: 's26-title', text: options.title || 'Студия' });
    const subtitle = el('p', { class: 's26-sub', text: options.subtitle || '' });
    const actions = el('div', { class: 's26-head-acts' });
    const head = el('form', { method: 'dialog', class: 's26-head' }, [
      el('div', { class: 's26-head-main' }, [title, subtitle]),
      actions,
      el('button', {
        class: 'icon-btn',
        type: 'submit',
        'aria-label': 'Закрыть',
        title: 'Закрыть (Esc)',
        html: '✕'
      })
    ]);
    const body = el('div', { class: 's26-body' });
    const status = el('div', { class: 's26-status', role: 'status', 'aria-live': 'polite' });
    const footer = el('div', { class: 's26-footer' }, [status, el('span', { class: 's26-hint', text: options.hint || 'Esc — закрыть' })]);
    dialog.appendChild(head);
    dialog.appendChild(body);
    if (options.footer !== false) dialog.appendChild(footer);
    dialog.addEventListener('close', () => {
      if (typeof options.onClose === 'function') options.onClose();
      dialog.remove();
    });

    const controller = {
      id,
      dialog,
      body,
      head,
      actions,
      title,
      subtitle,
      setActions(list) {
        actions.textContent = '';
        (list || []).forEach((item) => {
          if (!item) return;
          const button = el('button', {
            type: 'button',
            class: 'btn ' + (item.accent ? 'accent' : item.variant || 'secondary'),
            text: item.label,
            title: item.title || item.label,
            disabled: Boolean(item.disabled)
          });
          button.dataset.s26Action = item.id || item.label;
          button.addEventListener('click', () => item.onClick && item.onClick());
          actions.appendChild(button);
        });
      },
      setSubtitle(text) {
        subtitle.textContent = text || '';
      },
      setStatus(text, kind) {
        status.textContent = text || '';
        status.classList.toggle('is-err', kind === 'err');
      },
      close() {
        if (dialog.open) dialog.close();
      }
    };

    controller.setActions(options.actions);
    if (options.toolbar) {
      const bar = el('div', { class: 's26-toolbar' });
      body.appendChild(bar);
      controller.toolbar = bar;
    }
    closeOpenMenu();
    doc.body.appendChild(dialog);
    if (!dialog.open) dialog.showModal();
    return controller;
  }

  /* ------------------------------------------------------------- реестр модулей */
  function registerModule(def) {
    if (!def || !def.id) throw new Error('Модулю нужен id');
    modules.set(def.id, def);
    return def;
  }

  function listModules() {
    return Array.from(modules.values()).sort((a, b) => (a.order || 100) - (b.order || 100));
  }

  function openModule(id) {
    const def = modules.get(id);
    if (!def) {
      toast('Модуль не подключён: ' + id, 'err');
      return null;
    }
    try {
      return def.open({ workspace: openWorkspace, app: app(), sourceImage, applySteps, toast })
        || null;
    } catch (error) {
      toast('Модуль упал: ' + (error && error.message ? error.message : error), 'err');
      if (root.console) root.console.error(error);
      return null;
    }
  }

  let launcher = null;
  function launch() {
    if (launcher && launcher.dialog.open) {
      launcher.close();
      launcher = null;
      return null;
    }
    const view = openWorkspace({
      id: 'launcher',
      title: 'Студия 2.6',
      subtitle: 'Исследование, цвет, маски и быстрый доступ к действиям',
      size: 'full'
    });
    const grid = el('div', { class: 's26-launcher' });
    listModules().forEach((def) => {
      const card = el('button', { type: 'button', class: 's26-launch-card' }, [
        el('span', { class: 's26-launch-icon', 'aria-hidden': 'true', html: def.icon || '◆' }),
        el('span', { class: 's26-launch-text' }, [
          el('strong', { text: def.title }),
          el('span', { class: 's26-muted', text: def.description || '' })
        ])
      ]);
      card.addEventListener('click', () => {
        view.close();
        launcher = null;
        setTimeout(() => openModule(def.id), 0);
      });
      grid.appendChild(card);
    });
    if (!listModules().length) {
      grid.appendChild(el('p', { class: 's26-muted', text: 'Модули 2.6 не загрузились.' }));
    }
    view.body.appendChild(grid);
    launcher = view;
    return view;
  }

  /* ------------------------------------------------------------- горячие клавиши */
  function isTextField(node) {
    if (!node) return false;
    const tag = (node.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || node.isContentEditable;
  }

  function onKeydown(event) {
    if (event.defaultPrevented) return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = (event.key || '').toLowerCase();
    if (key !== 'k') return;
    if (isTextField(event.target)) return; // Ctrl+K остаётся браузеру в полях
    const open = doc.querySelector('dialog[open]');
    if (open && open.dataset.s26workspace === 'command-palette') return;
    if (modules.has('command-palette')) {
      event.preventDefault();
      openModule('command-palette');
    }
  }

  /* ------------------------------------------------------------ кнопка «Студия» */
  function ensureRailButton() {
    if (!doc || doc.getElementById('studioBtn')) return;
    const rail = doc.getElementById('rail');
    if (!rail) return;
    const more = doc.getElementById('moreBtn');
    const button = el('button', {
      class: 'rail-btn',
      type: 'button',
      id: 'studioBtn',
      title: 'Студия: Look Lab, палитры, маски, команды',
      'aria-label': 'Студия',
      'aria-haspopup': 'dialog'
    }, [
      el('span', { class: 'rail-lbl', text: 'Студия' })
    ]);
    button.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2l2.4 5 5.4.7-4 3.7 1 5.3-4.8-2.6-4.8 2.6 1-5.3-4-3.7 5.4-.7z"/></svg>');
    button.addEventListener('click', () => launch());
    if (more && more.parentNode === rail) rail.insertBefore(button, more);
    else rail.appendChild(button);
  }

  function whenReady(fn) {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', fn, { once: true });
    else fn();
  }

  function init() {
    ensureRailButton();
    doc.addEventListener('keydown', onKeydown);
    // Модули регистрируются своими файлами; здесь только shell-стили.
    css('shell', '');
  }

  root.DSSTUDIO = {
    css,
    el,
    toast,
    announce,
    openWorkspace,
    registerModule,
    listModules,
    openModule,
    launch,
    sourceCanvas,
    sourceSize,
    sourceImage,
    previewImage,
    imageToCanvas,
    imageStats,
    currentSteps,
    applySteps,
    requireSource,
    isTextField,
    app
  };

  whenReady(init);
})(typeof self !== 'undefined' ? self : this);
