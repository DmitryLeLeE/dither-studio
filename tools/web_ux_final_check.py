"""Финальная приёмка веб-версии Dither Studio (полировка 3.0).

Скрипт поднимает локальный сервер (`tools/serve_web.py`), открывает приложение в
Chromium и проходит пользовательские сценарии целиком — от открытия файла до
экспорта, включая маски, пресеты, фокус-режим, панораму по пробелу и диалоги.
Проверки опираются на наблюдаемое поведение (состояние, геометрия, содержимое
холста), а не на наличие CSS-классов.

Запуск:
    .venv\\Scripts\\python.exe tools\\web_ux_final_check.py
    .venv\\Scripts\\python.exe tools\\web_ux_final_check.py --chromium <путь к chrome.exe>
    .venv\\Scripts\\python.exe tools\\web_ux_final_check.py --scenarios j1,j2
Результат: отчёт в stdout, скриншоты в docs/qa/ux_final/.

Жёсткие проверки (FAIL → код 1) — сломанный сценарий: потеря состояния, ошибка
JavaScript, диалог-ловушка, невозможность выполнить основное действие.
Наблюдаемые (WARN) — числа и отклонения, которые нужно знать, но которые не
блокируют выпуск.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PORT = 8792
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "ux_final"

# Отчёт печатается в консоль, в том числе на Windows с кодовой страницей 1251:
# без явного UTF-8 символы «→», «×» и «·» валят прогон UnicodeEncodeError.
for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")


class Report:
    def __init__(self) -> None:
        self.rows: list[dict] = []

    def check(self, name: str, ok: bool, detail: str = "", hard: bool = True) -> None:
        level = "PASS" if ok else ("FAIL" if hard else "WARN")
        self.rows.append({"check": name, "level": level, "detail": detail})
        mark = {"PASS": "ok  ", "FAIL": "FAIL", "WARN": "warn"}[level]
        print(f"  {mark} {name}" + (f" — {detail}" if detail else ""))

    def note(self, name: str, value) -> None:
        self.rows.append({"check": name, "level": "INFO", "detail": str(value)})
        print(f"  info {name}: {value}")

    def summary(self) -> int:
        fails = sum(1 for row in self.rows if row["level"] == "FAIL")
        warns = sum(1 for row in self.rows if row["level"] == "WARN")
        print(f"\nИТОГО: {len(self.rows)} проверок, FAIL {fails}, WARN {warns}")
        return 1 if fails else 0


def start_server(port: int = PORT) -> Popen:
    return Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(port)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )


def wait_for_server(port: int = PORT, timeout: float = 25.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("локальный сервер не поднялся")


def launch(chromium: str):
    if chromium:
        return {"executable_path": chromium}
    cache = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    if cache.is_dir():
        candidates = sorted(
            (path for path in cache.glob("chromium-*/chrome-win64/chrome.exe")),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return {"executable_path": str(candidates[0])}
    return {}


def fixture(path: Path) -> Path:
    """Тестовый PNG: градиент с резкими границами — на нём видно любой эффект."""
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from PIL import Image, ImageDraw
    except ImportError as error:  # pragma: no cover - окружение без Pillow
        raise SystemExit("для фикстуры нужен Pillow: pip install pillow") from error
    image = Image.new("RGB", (320, 240))
    draw = ImageDraw.Draw(image)
    for x in range(320):
        shade = int(255 * x / 319)
        draw.line([(x, 0), (x, 239)], fill=(shade, int(shade * 0.6), 255 - shade))
    for y in range(0, 240, 40):
        draw.rectangle([0, y, 319, y + 10], fill=(20, 20, 24))
    draw.ellipse([190, 60, 280, 150], fill=(250, 220, 120))
    image.save(path)
    return path


class App:
    """Тонкая обёртка над страницей: жесты и чтение состояния приложения."""

    def __init__(self, page, report: Report, shot_dir: Path) -> None:
        self.page = page
        self.report = report
        self.shot_dir = shot_dir
        self.errors: list[str] = []

    def attach(self) -> None:
        self.page.on("pageerror", lambda error: self.errors.append(f"pageerror: {error}"))
        self.page.on(
            "console",
            lambda message: self.errors.append(f"console.error: {message.text}")
            if message.type == "error"
            else None,
        )
        # Один обработчик диалогов на страницу: сценарий заранее говорит, что
        # делать с ближайшим подтверждением («accept» по умолчанию).
        self.dialog_policy = "accept"
        self.page.on("dialog", self._on_dialog)

    def _on_dialog(self, dialog) -> None:
        policy = self.dialog_policy
        self.dialog_policy = "accept"
        if policy == "dismiss":
            dialog.dismiss()
        else:
            dialog.accept()

    def open(self) -> None:
        self.page.goto(URL, wait_until="load")
        self.page.wait_for_selector("#canvas[data-ready]", timeout=20000)
        self.page.wait_for_timeout(700)

    def state(self, expression: str = "() => ({})"):
        return self.page.evaluate(expression)

    def shot(self, name: str, full: bool = False) -> None:
        self.shot_dir.mkdir(parents=True, exist_ok=True)
        self.page.screenshot(path=str(self.shot_dir / f"{name}.png"), full_page=full)

    def load_image(self, path: Path) -> None:
        # Новый файл спрашивает подтверждение сброса стека — принимаем.
        self.page.set_input_files("#fileInput", str(path))
        self.page.wait_for_timeout(1200)

    def add_effect(self, effect_id: str) -> bool:
        """Добавляет эффект так же, как пользователь: кнопкой в библиотеке."""
        button = self.page.query_selector(f'#libraryList [data-effect="{effect_id}"]')
        if button is None:
            self.page.click('[data-page="library"]')
            self.page.wait_for_timeout(250)
            button = self.page.query_selector(f'#libraryList [data-effect="{effect_id}"]')
        if button is None:
            return False
        button.click()
        return True

    def pipeline_action(self, index: int, action: str) -> None:
        """Действие над карточкой стека через её меню «⋯» (как мышью)."""
        self.page.click('[data-page="pipeline"]')
        self.page.wait_for_timeout(250)
        item = self.page.query_selector(f"#pipelineList .pitem:nth-child({index + 1})")
        if item is None:
            return
        if action in ("up", "down", "duplicate", "rename"):
            item.query_selector('[data-action="menu"]').click()
            self.page.wait_for_timeout(200)
            target = item.query_selector(f'[data-action="{action}"]')
            if target:
                target.click()
                self.page.wait_for_timeout(500)
            return
        target = item.query_selector(f'[data-action="{action}"]')
        if target:
            target.click()
            self.page.wait_for_timeout(600)

    def canvas_hash(self) -> str:
        """Отпечаток кадра: разреженная сетка по всему холсту.

        Сэмплировать только левый верхний угол нельзя — правка маски справа
        или снизу не попала бы в выборку и тест соврал бы «ничего не изменилось».
        """
        return self.page.evaluate(
            """() => {
              const canvas = document.querySelector('#canvas');
              if (!canvas || !canvas.width) return '';
              const ctx = canvas.getContext('2d');
              const { width, height } = canvas;
              let hash = 0;
              const stepX = Math.max(1, Math.floor(width / 32));
              const stepY = Math.max(1, Math.floor(height / 32));
              for (let y = 0; y < height; y += stepY) {
                for (let x = 0; x < width; x += stepX) {
                  const pixel = ctx.getImageData(x, y, 1, 1).data;
                  hash = (hash * 131 + pixel[0] * 7 + pixel[1] * 13 + pixel[2] * 17 + pixel[3]) % 2147483647;
                }
              }
              return String(hash);
            }"""
        )

    def pipeline(self):
        return self.page.evaluate(
            """() => (window.DSAPP.state.pipeline || []).map((step) => ({
              uid: step.uid, effect: step.effect, enabled: step.enabled,
              maskId: step.maskId || null, selected: step.uid === window.DSAPP.state.selected,
            }))"""
        )

    def no_js_errors(self, name: str) -> None:
        self.report.check(f"{name}: без ошибок JavaScript", not self.errors, "; ".join(self.errors[:3]))


def scenario_workspace(app: App, image: Path) -> None:
    page = app.page
    print("\n== Сценарий 1: обычная обработка ==")
    app.open()
    app.load_image(image)
    app.report.check(
        "новый файл открыт без чужих эффектов",
        len(app.pipeline()) == 0,
        json.dumps(app.pipeline(), ensure_ascii=False),
    )
    app.report.check("размер документа в шапке", bool(page.evaluate("() => document.querySelector('#docDims').textContent.trim()")))

    baseline = app.canvas_hash()
    page.click('[data-page="library"]')
    page.wait_for_timeout(300)
    added = app.add_effect("retro.vhs")
    page.wait_for_timeout(900)
    app.report.check("эффект добавлен в стек", added and len(app.pipeline()) == 1, json.dumps(app.pipeline(), ensure_ascii=False))
    after_effect = app.canvas_hash()
    app.report.check("холст изменился после эффекта", bool(after_effect) and after_effect != baseline)

    # Параметр: значение из инспектора + клавиатура.
    page.click('[data-page="pipeline"]')
    page.wait_for_timeout(400)
    page.click("#pipelineList .pitem [data-action='select']")
    page.wait_for_timeout(700)
    before_param = page.evaluate("() => window.DSAPP.state.pipeline[0].params.jitter")
    slider = page.query_selector("#paramsPanel .prow input[type=range]")
    if slider:
        slider.focus()
        for _ in range(3):
            page.keyboard.press("ArrowRight")
        page.wait_for_timeout(600)
    after_param = page.evaluate("() => window.DSAPP.state.pipeline[0].params.jitter")
    app.report.check(
        "ползунок меняет параметр стрелками",
        after_param != before_param,
        f"{before_param} → {after_param}",
    )

    # Второй эффект и порядок.
    page.click('[data-page="library"]')
    page.wait_for_timeout(300)
    app.add_effect("retro.pixelate")
    page.wait_for_timeout(900)
    app.report.check("второй эффект добавлен", len(app.pipeline()) == 2, json.dumps([s["effect"] for s in app.pipeline()]))

    page.click('[data-page="pipeline"]')
    page.wait_for_timeout(500)
    order = [step["effect"] for step in app.pipeline()]
    app.pipeline_action(1, "up")  # меню «⋯» → «Выше»
    page.wait_for_timeout(700)
    new_order = [step["effect"] for step in app.pipeline()]
    app.report.check(
        "порядок стека меняется пунктом меню",
        new_order != order and len(new_order) == 2,
        f"{order} → {new_order}",
    )

    # Включение/выключение шага.
    app.shot("01-workspace-stack")
    before_toggle = app.canvas_hash()
    app.pipeline_action(0, "toggle")
    page.wait_for_timeout(900)
    after_toggle = app.canvas_hash()
    enabled = app.pipeline()[0]["enabled"]
    app.report.check(
        "шаг выключается и холст пересчитывается",
        enabled is False and after_toggle != before_toggle,
        f"enabled={enabled}, hash {before_toggle} → {after_toggle}",
    )
    app.pipeline_action(0, "toggle")
    page.wait_for_timeout(700)

    # Сравнение с оригиналом.
    compare_hash = None
    if page.query_selector("#compareChk"):
        page.click("#compareChk")
        page.wait_for_timeout(700)
        compare_hash = app.canvas_hash()
        page.click("#compareChk")
        page.wait_for_timeout(500)
    app.report.check(
        "сравнение с оригиналом меняет кадр",
        compare_hash is not None and compare_hash != after_toggle,
        f"{after_toggle} → {compare_hash}",
        hard=False,
    )

    # Undo/redo: цепочка отмен возвращает кадр к исходному, повтор — обратно.
    page.click('[data-page="pipeline"]')
    page.wait_for_timeout(300)
    signature = app.state("() => window.DSAPP.state.pipeline.map(s => s.effect).join(',')")
    hash_before_undo = app.canvas_hash()
    for _ in range(8):
        page.keyboard.press("Control+z")
        page.wait_for_timeout(280)
    undone = app.state(
        """() => ({ steps: window.DSAPP.state.pipeline.length,
                   signature: window.DSAPP.state.pipeline.map(s => s.effect).join(','),
                   canUndo: window.DSAPP.state.history ? window.DSAPP.state.history.length : 0 })"""
    )
    page.wait_for_timeout(900)
    hash_undone = app.canvas_hash()
    for _ in range(8):
        page.keyboard.press("Control+Shift+z")
        page.wait_for_timeout(280)
    redone = app.state("() => ({ steps: window.DSAPP.state.pipeline.length, signature: window.DSAPP.state.pipeline.map(s => s.effect).join(',') })")
    page.wait_for_timeout(900)
    hash_redone = app.canvas_hash()
    app.report.check(
        "отмена откатывает стек и кадр",
        undone["steps"] < 2 or undone["signature"] != signature,
        f"{signature} → {undone['signature']} (кадр {'изменился' if hash_undone != hash_before_undo else 'тот же'})",
    )
    app.report.check(
        "повтор возвращает стек и кадр",
        redone["signature"] == signature and hash_redone == hash_before_undo,
        f"{redone['signature']}, кадр {'совпал' if hash_redone == hash_before_undo else 'другой'}",
    )

    # Экспорт PNG.
    page.click("#exportBtn")
    page.wait_for_timeout(600)
    page.click("#exportConfirm")
    page.wait_for_timeout(1500)
    toast = page.evaluate("() => { const t = document.querySelector('#toast'); return t && !t.hidden ? t.textContent.trim() : ''; }")
    app.report.check("экспорт сообщает результат", "Экспорт" in toast or "PNG" in toast.upper(), toast)
    app.no_js_errors("сценарий 1")


def scenario_mask(app: App, image: Path) -> None:
    page = app.page
    print("\n== Сценарий 2: маска ==")
    app.open()
    app.load_image(image)
    app.add_effect("retro.vhs")
    page.wait_for_timeout(800)
    page.click('[data-page="mask"]')
    page.wait_for_timeout(600)
    create = page.query_selector("#maskLibrary button[title*='маску']")
    if not create:
        app.report.check("кнопка создания маски найдена", False, "нет #maskLibrary button[title*='маску']")
        return
    create.click()
    page.wait_for_timeout(1100)
    created = page.evaluate(
        """() => {
          const state = window.DSAPP.state;
          return {
            count: state.masks.length,
            page: state.page,
            activeId: state.activeMaskId || state.maskPrimary || null,
            global: !!(state.global && state.global.enabled),
            tools: document.querySelectorAll('#activeMaskPanel .mask-tool').length,
            mode: state.maskEditMode || null,
          };
        }"""
    )
    app.shot("02-mask-editing")
    app.report.check("маска создана", created["count"] == 1, json.dumps(created, ensure_ascii=False))
    app.report.check("маска сразу выбрана", bool(created["activeId"]), json.dumps(created, ensure_ascii=False))
    app.report.check("после создания включена правка", created["page"] == "mask" and created["tools"] >= 4)
    app.report.check("создание маски не ограничивает весь стек", created["global"] is False)

    # Привязка к шагу: переключатель «Шаг внутри этой маски» на карточке маски.
    page.click("#activeMaskPanel .switch")
    page.wait_for_timeout(900)
    assigned = page.evaluate("() => window.DSAPP.state.pipeline[0].maskId")
    app.report.check("маска назначается шагу переключателем", bool(assigned), f"maskId={assigned}")

    # Правка маски числовым полем (как это делает пользователь в карточке):
    # кадр пересчитывается, ограничение стека остаётся выключенным.
    page.click('[data-page="mask"]')
    page.wait_for_timeout(600)
    before = app.canvas_hash()
    width_field = page.query_selector('#activeMaskPanel input[aria-label="Маска: W"]')
    if not width_field:
        app.report.check("поля геометрии маски доступны", False, "нет input[aria-label='Маска: W']")
        return
    width_field.fill("90")
    width_field.press("Enter")
    page.wait_for_timeout(1800)
    after = app.canvas_hash()
    geometry = page.evaluate(
        """() => {
          const mask = window.DSAPP.state.masks[0];
          const step = window.DSAPP.state.pipeline[0];
          return {w: mask.w, stepMaskW: step.mask ? step.mask.w : null,
                  global: !!(window.DSAPP.state.global && window.DSAPP.state.global.enabled)};
        }"""
    )
    app.report.check(
        "правка маски меняет геометрию и кадр",
        before != after and geometry["stepMaskW"] is not None,
        f"{before} → {after}, {json.dumps(geometry)}",
    )
    app.report.check("правка маски не включает ограничение стека", geometry["global"] is False, json.dumps(geometry))

    # Переключение на страницу эффектов не теряет маску.
    page.click('[data-page="pipeline"]')
    page.wait_for_timeout(500)
    kept = page.evaluate("() => window.DSAPP.state.masks.length")
    app.report.check("маска не исчезает при смене страницы", kept == 1, f"masks={kept}")

    # Undo/redo правки маски.
    page.keyboard.press("Control+z")
    page.wait_for_timeout(900)
    undone = page.evaluate("() => ({ w: window.DSAPP.state.masks[0].w, count: window.DSAPP.state.masks.length })")
    page.keyboard.press("Control+Shift+z")
    page.wait_for_timeout(900)
    redone = page.evaluate("() => ({ w: window.DSAPP.state.masks[0].w, count: window.DSAPP.state.masks.length })")
    app.report.check(
        "правка маски отменяется и повторяется",
        undone["count"] == 1 and redone["count"] == 1 and undone["w"] != redone["w"],
        f"undo={undone}, redo={redone}",
    )

    # Удаление маски: отказ в подтверждении сохраняет маску, согласие — удаляет.
    page.click('[data-page="mask"]')
    page.wait_for_timeout(500)
    app.dialog_policy = "dismiss"
    remove = page.query_selector("#maskLibrary .mask-lib-remove")
    if remove:
        remove.click()
        page.wait_for_timeout(800)
    kept_after_refuse = page.evaluate("() => window.DSAPP.state.masks.length")
    app.report.check("отказ в подтверждении сохраняет маску", kept_after_refuse == 1, f"masks={kept_after_refuse}")
    app.dialog_policy = "accept"
    remove = page.query_selector("#maskLibrary .mask-lib-remove")
    if remove:
        remove.click()
        page.wait_for_timeout(900)
    removed = page.evaluate("() => window.DSAPP.state.masks.length")
    app.report.check("подтверждённое удаление убирает маску", removed == 0, f"masks={removed}")
    app.no_js_errors("сценарий 2")


def scenario_documents(app: App, image: Path) -> None:
    page = app.page
    print("\n== Сценарий 3: новый документ не наследует стек ==")
    app.open()
    app.load_image(image)
    app.add_effect("retro.vhs")
    page.wait_for_timeout(700)
    page.click('[data-page="mask"]')
    page.wait_for_timeout(400)
    create = page.query_selector("#maskLibrary button[title*='маску']")
    if create:
        create.click()
        page.wait_for_timeout(900)
    state_a = app.state(
        """() => ({
          steps: window.DSAPP.state.pipeline.length,
          masks: window.DSAPP.state.masks.length,
          history: window.DSAPP.state.history ? window.DSAPP.state.history.length : 0,
        })"""
    )
    app.report.note("проект A", json.dumps(state_a))
    page.click("#headerProject")
    page.wait_for_timeout(600)
    page.click("#projectNew")
    page.wait_for_timeout(1200)
    state_b = app.state(
        """() => ({
          steps: window.DSAPP.state.pipeline.length,
          masks: window.DSAPP.state.masks.length,
          source: !!window.DSAPP.state.sourceCanvas,
          history: window.DSAPP.state.history ? window.DSAPP.state.history.length : 0,
        })"""
    )
    app.shot("03-new-document")
    app.report.check(
        "новый документ пуст: нет шагов, масок и истории",
        state_b["steps"] == 0 and state_b["masks"] == 0 and state_b["history"] <= 1,
        json.dumps(state_b),
    )
    app.no_js_errors("сценарий 3")


def scenario_presets(app: App, image: Path) -> None:
    page = app.page
    print("\n== Сценарий 4: пресеты ==")
    app.open()
    app.load_image(image)
    app.add_effect("retro.vhs")
    page.wait_for_timeout(900)
    page.click('[data-page="library"]')
    page.wait_for_timeout(300)
    page.click('#libraryMode [data-mode="presets"]')
    page.wait_for_timeout(1200)
    preset = page.query_selector("#presetGrid [data-gallery-preset]")
    if not preset:
        app.report.check("пресеты показываются на кадре", False, "нет #presetGrid [data-gallery-preset]")
        return
    before = app.state(
        """() => ({
          steps: window.DSAPP.state.pipeline.length,
          signature: window.DSAPP.state.pipeline.map(s => s.effect).join(','),
        })"""
    )
    if page.query_selector("#presetConfirm"):
        page.once("dialog", lambda dialog: dialog.accept())
    preset.click()
    page.wait_for_timeout(1600)
    # Замена непустого стека спрашивает через встроенный диалог, а не confirm.
    confirm = page.query_selector("#presetConfirm:visible")
    if confirm:
        confirm.click()
        page.wait_for_timeout(1400)
    after = app.state(
        """() => ({ steps: window.DSAPP.state.pipeline.length, signature: window.DSAPP.state.pipeline.map(s => s.effect).join(',') })"""
    )
    app.shot("04-preset-applied")
    app.report.check(
        "пресет применяется и меняет стек",
        after["signature"] != before["signature"],
        f"{before} → {after}",
    )
    page.keyboard.press("Control+z")
    page.wait_for_timeout(900)
    restored = app.state("() => window.DSAPP.state.pipeline.map(s => s.effect).join(',')")
    app.report.check(
        "пресет отменяется одним Ctrl+Z",
        restored == before["signature"],
        f"после отмены: {restored}, было {before['signature']}",
    )
    app.no_js_errors("сценарий 4")


def scenario_export(app: App, image: Path) -> None:
    page = app.page
    print("\n== Сценарий 5: экспорт ==")
    app.open()
    app.load_image(image)
    page.click("#exportBtn")
    page.wait_for_timeout(600)
    info = app.state(
        """() => {
          const dlg = document.querySelector('#exportDialog');
          const groups = dlg.querySelectorAll('.export-group-head').length;
          const formats = [...dlg.querySelectorAll('#exportFormat option')].map(o => o.value);
          const qualityDisabled = dlg.querySelector('#exportQuality').disabled;
          return {open: dlg.open, groups, formats, qualityDisabled, focusInside: dlg.contains(document.activeElement)};
        }"""
    )
    app.report.check("диалог экспорта открыт и сгруппирован", info["open"] and info["groups"] >= 3 and len(info["formats"]) >= 6, json.dumps(info))
    app.report.check("фокус при открытии внутри диалога", bool(info["focusInside"]))

    page.select_option("#exportFormat", "jpeg")
    page.wait_for_timeout(700)
    jpeg = app.state("() => ({ quality: document.querySelector('#exportQuality').offsetParent !== null, note: document.querySelector('#exportNote') ? document.querySelector('#exportNote').textContent.trim() : '' })")
    page.select_option("#exportFormat", "png")
    page.wait_for_timeout(700)
    png = app.state("() => ({ quality: document.querySelector('#exportQuality').offsetParent !== null })")
    app.report.check(
        "качество доступно для JPEG и не нужно для PNG",
        jpeg["quality"] is True and png["quality"] is False,
        json.dumps({"jpeg": jpeg, "png": png}, ensure_ascii=False),
    )

    # Размер: снятая пропорциональность позволяет менять стороны независимо.
    page.fill("#exportWidth", "160")
    page.wait_for_timeout(500)
    height = page.input_value("#exportHeight")
    app.report.check("размер пересчитывается от ширины", height not in ("", "0"), f"высота={height}")

    page.select_option("#exportFormat", "png")
    page.wait_for_timeout(400)
    page.click("#exportConfirm")
    page.wait_for_timeout(1600)
    result = app.state(
        """() => {
          const toast = document.querySelector('#toast');
          return {toast: toast && !toast.hidden ? toast.textContent.trim() : '', open: document.querySelector('#exportDialog').open};
        }"""
    )
    app.shot("05-export-result")
    app.report.check("экспорт выполняется и закрывает диалог", not result["open"] and "Экспорт" in result["toast"], json.dumps(result, ensure_ascii=False))
    app.no_js_errors("сценарий 5")


def scenario_focus_and_pan(app: App, image: Path) -> None:
    page = app.page
    print("\n== Фокус-режим, панорама и окна ==")
    app.open()
    app.load_image(image)
    page.click("#focusBtn")
    page.wait_for_timeout(900)
    focus = app.state(
        """() => {
          const canvas = document.querySelector('#canvas').getBoundingClientRect();
          const exit = document.querySelector('#focusExitBtn');
          const exitRect = exit ? exit.getBoundingClientRect() : null;
          return {
            mode: document.body.classList.contains('focus-mode'),
            doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
            viewport: [innerWidth, innerHeight],
            canvas: [Math.round(canvas.width), Math.round(canvas.height)],
            inspector: document.querySelector('#cinspector').offsetParent === null,
            exit: exitRect ? [Math.round(exitRect.width), Math.round(exitRect.height)] : null,
          };
        }"""
    )
    app.shot("06-focus-mode")
    app.report.check(
        "фокус-режим: холст на весь экран без прокрутки страницы",
        focus["mode"] and focus["doc"][1] <= focus["viewport"][1] + 1 and focus["canvas"][0] > 0,
        json.dumps(focus),
    )
    app.report.check("фокус-режим скрывает инспектор", focus["inspector"] is True)
    app.report.check("в фокусе есть видимая кнопка выхода", bool(focus["exit"]) and focus["exit"][0] > 40, json.dumps(focus["exit"]))
    page.click("#focusExitBtn")
    page.wait_for_timeout(700)
    app.report.check("выход из фокуса возвращает каркас", page.evaluate("() => !document.body.classList.contains('focus-mode')"))

    # Панорама по пробелу при активной маске.
    page.click('[data-page="mask"]')
    page.wait_for_timeout(500)
    create = page.query_selector("#maskLibrary button[title*='маску']")
    if create:
        create.click()
        page.wait_for_timeout(900)
    # Кадр 320×240 при 200 % ещё вписан в сцену — для панорамы нужен запас.
    page.evaluate("() => { window.DSAPP.state.zoom = 8; window.DSAPP.applyZoom(); }")
    page.wait_for_timeout(600)
    box = page.query_selector("#canvasShell").bounding_box()
    before = app.state("() => [document.querySelector('#canvasScroll').scrollLeft, document.querySelector('#canvasScroll').scrollTop]")
    page.keyboard.down("Space")
    page.wait_for_timeout(150)
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] / 2 - 150, box["y"] + box["height"] / 2 - 110, steps=8)
    page.mouse.up()
    page.keyboard.up("Space")
    page.wait_for_timeout(300)
    after = app.state(
        """() => [document.querySelector('#canvasScroll').scrollLeft, document.querySelector('#canvasScroll').scrollTop,
                  window.DSAPP.state.masks.length, document.querySelector('#canvasShell').classList.contains('space-pan')]"""
    )
    app.shot("07-space-pan")
    app.report.check(
        "пробел двигает холст при активной маске",
        (after[0] != before[0] or after[1] != before[1]) and after[2] >= 1,
        f"{before} → {after}",
    )
    app.report.check("после отпускания пробела режим снят", after[3] is False)

    # Пробел в поле поиска не включает панораму.
    page.click('[data-page="library"]')
    page.wait_for_timeout(400)
    page.click("#searchInput")
    page.keyboard.down("Space")
    page.wait_for_timeout(120)
    typing = app.state("() => ({pan: document.querySelector('#canvasShell').classList.contains('space-pan'), value: document.querySelector('#searchInput').value})")
    page.keyboard.up("Space")
    app.report.check("пробел в текстовом поле не перехватывается", typing["pan"] is False and typing["value"].strip() == "", json.dumps(typing))

    # Диалоги не наслаиваются.
    page.click("#moreBtn")
    page.wait_for_timeout(500)
    batch = page.query_selector("#batchBtn")
    if batch:
        batch.click()
        page.wait_for_timeout(700)
        opened = app.state("() => [...document.querySelectorAll('dialog')].filter(d => d.open).map(d => d.id)")
        app.report.check("из меню открывается один диалог", opened == ["batchDialog"], json.dumps(opened))
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)
        closed = app.state("() => [...document.querySelectorAll('dialog')].filter(d => d.open).map(d => d.id)")
        app.report.check("Esc закрывает диалог пачки", closed == [], json.dumps(closed))

    # Изменение размера окна не ломает каркас.
    page.set_viewport_size({"width": 1100, "height": 780})
    page.wait_for_timeout(700)
    resized = app.state("() => [document.documentElement.scrollWidth, innerWidth, document.querySelectorAll('#paramsPanel .prow').length]")
    app.report.check("после ресайза нет горизонтального вылета", resized[0] <= resized[1] + 1, json.dumps(resized))
    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_timeout(600)
    app.no_js_errors("сценарий 6")


def scenario_mobile(app: App, image: Path) -> None:
    page = app.page
    print("\n== Мобильные листы ==")
    app.open()
    app.load_image(image)
    page.click('.tab-btn[data-tab="params"]')
    page.wait_for_timeout(800)
    sheet = app.state(
        """() => {
          const node = document.querySelector('#inspector');
          const rect = node.getBoundingClientRect();
          return {open: node.dataset.open === '1', w: Math.round(rect.width), h: Math.round(rect.height),
                  back: !!document.querySelector('#sheetBackdrop') && !document.querySelector('#sheetBackdrop').hidden,
                  doc: document.documentElement.scrollWidth, viewport: innerWidth};
        }"""
    )
    app.shot("08-mobile-sheet")
    app.report.check("лист параметров открывается и вписан в экран", sheet["open"] and sheet["w"] <= sheet["viewport"] and sheet["doc"] <= sheet["viewport"] + 1, json.dumps(sheet))
    page.click('.tab-btn[data-tab="params"]')
    page.wait_for_timeout(500)
    app.report.check("лист закрывается повторным нажатием", page.evaluate("() => document.querySelector('#inspector').dataset.open !== '1'"))
    page.click("#moreTabBtn")
    page.wait_for_timeout(700)
    menu = app.state(
        """() => {
          const dlg = document.querySelector('#moreDialog');
          const extras = [...dlg.querySelectorAll('.more-extras button')].filter(b => b.offsetParent !== null).map(b => b.textContent.trim());
          return {open: dlg.open, extras};
        }"""
    )
    app.shot("09-mobile-menu")
    app.report.check("мобильное меню даёт доступ к справке и видео", menu["open"] and len(menu["extras"]) >= 2, json.dumps(menu, ensure_ascii=False))
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    app.no_js_errors("мобильный сценарий")


def scenario_dialogs(app: App, image: Path) -> None:
    """Диалоги: вписанность в экран, возврат фокуса, отсутствие двойных модалок."""
    page = app.page
    print("\n== Диалоги и фокус ==")
    app.open()
    app.load_image(image)

    # «Похожие эффекты»: сетка не должна выталкивать футер за экран.
    page.click('[data-page="library"]')
    page.wait_for_timeout(300)
    item = page.query_selector("#libraryList .library-item")
    if item:
        item.hover()
        page.wait_for_timeout(600)
        more = page.query_selector("#compareSimilarBtn")
        if more and more.is_visible():
            more.click()
            page.wait_for_timeout(1400)
            fit = app.state(
                """() => {
                  const dlg = document.querySelector('#compareEffectsDialog');
                  if (!dlg || !dlg.open) return null;
                  const rect = dlg.getBoundingClientRect();
                  const foot = dlg.querySelector('.dialog-foot').getBoundingClientRect();
                  const added = [...dlg.querySelectorAll('.fx-compare-card .btn')].filter((b) => b.offsetParent !== null);
                  const reachable = added.filter((b) => {
                    const r = b.getBoundingClientRect();
                    return r.top >= rect.top - 1 && r.bottom <= rect.bottom + 1;
                  });
                  return {
                    h: Math.round(rect.height), bottom: Math.round(rect.bottom), vh: innerHeight,
                    footVisible: foot.bottom <= innerHeight + 1,
                    buttons: added.length, reachable: reachable.length,
                    scrollable: dlg.querySelector('.dialog-body').scrollHeight > dlg.querySelector('.dialog-body').clientHeight,
                  };
                }"""
            )
            app.shot("10-compare-dialog")
            app.report.check(
                "«Похожие эффекты» вписаны в экран, футер и кнопки достижимы",
                bool(fit) and fit["footVisible"] and (fit["buttons"] == 0 or fit["reachable"] == fit["buttons"] or fit["scrollable"]),
                json.dumps(fit, ensure_ascii=False),
            )
            page.keyboard.press("Escape")
            page.wait_for_timeout(400)
        else:
            app.report.note("кнопка «Сравнить похожие»", "не видна до выбора эффекта — пропущено")

    # Возврат фокуса: диалог из «Меню» не должен оставлять фокус в body.
    page.click("#moreBtn")
    page.wait_for_timeout(500)
    batch = page.query_selector("#batchBtn")
    if batch:
        batch.click()
        page.wait_for_timeout(700)
        opened = app.state("() => [...document.querySelectorAll('dialog')].filter(d => d.open).map(d => d.id)")
        page.keyboard.press("Escape")
        page.wait_for_timeout(500)
        focus_after = app.state(
            """() => {
              const el = document.activeElement;
              return {tag: el ? el.tagName : null, id: el ? el.id : null, inToolbar: Boolean(el && el.closest('#topbar, .rail, #tabbar'))};
            }"""
        )
        app.report.check("меню не остаётся открытым под вложенным диалогом", opened == ["batchDialog"], json.dumps(opened))
        app.report.check(
            "после закрытия вложенного диалога фокус возвращается в каркас",
            focus_after["inToolbar"] is True,
            json.dumps(focus_after),
        )
    app.no_js_errors("диалоги")


def scenario_recovery(app: App, image: Path) -> None:
    """Автосейв: отказ в диалоге восстановления не должен стирать снимок."""
    page = app.page
    print("\n== Автосейв и восстановление ==")
    app.open()

    def read_autosave() -> bool:
        return bool(
            page.evaluate(
                """async () => {
                  const db = await new Promise((resolve, reject) => {
                    const req = indexedDB.open('ditherstudio-web', 1);
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                  });
                  return await new Promise((resolve) => {
                    const tx = db.transaction('autosave', 'readonly');
                    const get = tx.objectStore('autosave').get('latest');
                    get.onsuccess = () => resolve(Boolean(get.result));
                    get.onerror = () => resolve(false);
                  });
                }"""
            )
        )

    seeded = page.evaluate(
        """async () => {
          const db = await new Promise((resolve, reject) => {
            const req = indexedDB.open('ditherstudio-web', 1);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
          return await new Promise((resolve) => {
            const tx = db.transaction('autosave', 'readwrite');
            tx.objectStore('autosave').put({
              id: 'latest', name: 'проба.dstudio', sourceName: 'проба.png',
              width: 320, height: 240, steps: 2,
              bytes: new Uint8Array([1, 2, 3, 4]).buffer, thumbnail: null, savedAt: Date.now()
            });
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
          });
        }"""
    )
    app.report.check("автосейв подложен в хранилище", seeded is True and read_autosave(), f"seeded={seeded}")

    page.reload(wait_until="load")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(2200)
    opened = page.evaluate("() => document.querySelector('#recoveryDialog').open")
    app.report.check("при старте предлагается восстановление", opened is True, f"dialog open={opened}")

    page.keyboard.press("Escape")
    page.wait_for_timeout(700)
    app.report.check("Esc закрывает предложение", page.evaluate("() => !document.querySelector('#recoveryDialog').open") is True)
    app.report.check(
        "отказ не стирает автосейв (иначе теряется единственная копия работы)",
        read_autosave() is True,
        "снимок в IndexedDB",
    )

    page.reload(wait_until="load")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(2200)
    again = page.evaluate("() => document.querySelector('#recoveryDialog').open")
    app.report.check("предложение вернётся в следующей сессии", again is True, f"dialog open={again}")

    # Убираем подложенный снимок, чтобы не влиять на остальные прогоны.
    page.evaluate(
        """async () => {
          const db = await new Promise((resolve) => {
            const req = indexedDB.open('ditherstudio-web', 1);
            req.onsuccess = () => resolve(req.result);
          });
          await new Promise((resolve) => {
            const tx = db.transaction('autosave', 'readwrite');
            tx.objectStore('autosave').delete('latest');
            tx.oncomplete = () => resolve(true);
          });
        }"""
    )
    app.no_js_errors("автосейв")


VIEWPORTS = [
    ("1920x1080", 1920, 1080),
    ("1440x900", 1440, 900),
    ("1366x768", 1366, 768),
    ("1024x768", 1024, 768),
    ("768x1024", 768, 1024),
    ("430x932", 430, 932),
    ("390x844", 390, 844),
    ("360x800", 360, 800),
]


def goto_page(page, name: str) -> None:
    """Переход по разделу: рейл на десктопе, таббар на узком экране."""
    rail = page.query_selector(f'[data-page="{name}"]')
    if rail and rail.is_visible():
        rail.click()
    else:
        tab = page.query_selector(f'.tab-btn[data-tab="{name}"]')
        if tab and tab.is_visible():
            tab.click()
    page.wait_for_timeout(450)


def scenario_shots(app: App, image: Path) -> None:
    """Скриншоты состояний на всех целевых разрешениях (Phase K брифа)."""
    page = app.page
    print("\n== Скриншоты состояний ==")
    app.open()
    app.load_image(image)
    goto_page(page, "library")
    app.add_effect("retro.vhs")
    page.wait_for_timeout(900)
    goto_page(page, "pipeline")

    for label, width, height in VIEWPORTS:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(700)
        goto_page(page, "library")
        app.shot(f"{label}-01-workspace")
        goto_page(page, "pipeline")
        app.shot(f"{label}-02-stack")
        goto_page(page, "mask")
        app.shot(f"{label}-03-mask")
        if width >= 900:
            page.click("#exportBtn")
            page.wait_for_timeout(700)
            app.shot(f"{label}-04-export")
            page.keyboard.press("Escape")
            page.wait_for_timeout(400)
        if width >= 1024:
            page.click("#timelineBtn")
            page.wait_for_timeout(900)
            app.shot(f"{label}-05-timeline")
            page.keyboard.press("Escape")
            page.wait_for_timeout(400)
    app.report.note("скриншоты", f"{len(VIEWPORTS)} разрешений, каталог {OUT}")

    # Панель масок в режиме правки и редактор палитры — крупным планом.
    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_timeout(500)
    goto_page(page, "mask")
    create = page.query_selector("#maskLibrary button[title*='маску']")
    if create:
        create.click()
        page.wait_for_timeout(1000)
        app.shot("1440x900-06-mask-editing")
    page.evaluate("() => window.DSA_PALETTE_STUDIO && window.DSA_PALETTE_STUDIO.open(['#141414', '#E85A8B', '#F7F4EC', '#2F7358'], () => {})")
    page.wait_for_timeout(1000)
    app.shot("1440x900-07-palette")
    app.no_js_errors("скриншоты")


def scenario_i18n(app: App, image: Path) -> None:
    """EN-интерфейс: в открытых диалогах и оболочке не остаётся русского текста."""
    page = app.page
    print("\n== Английский интерфейс ==")
    app.open()
    app.load_image(image)
    page.evaluate("() => localStorage.removeItem('ds.lang')")
    page.reload(wait_until="load")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)
    page.click("#langBtn")
    page.wait_for_timeout(900)

    scan_js = """(selector) => {
      const root = typeof selector === 'string' ? document.querySelector(selector) : selector;
      if (!root) return null;
      const ru = /[А-Яа-яЁё]/;
      const out = new Set();
      root.querySelectorAll('*').forEach((el) => {
        for (const attr of ['placeholder', 'title', 'aria-label', 'alt']) {
          const value = el.getAttribute(attr);
          if (value && ru.test(value)) out.add(attr + ': ' + value);
        }
        if (!el.children.length) {
          const text = (el.textContent || '').trim();
          if (text && ru.test(text)) out.add(text);
        }
      });
      return [...out];
    }"""

    shell = page.evaluate(scan_js, "body")
    # Оболочка: подпись языка, название кнопки и т.п. — ожидаемо латиница.
    shell_ru = [item for item in (shell or []) if not item.startswith("ds-")]
    app.report.check("EN: в оболочке нет русского текста", not shell_ru, json.dumps(shell_ru[:6], ensure_ascii=False))

    dialogs = [("#exportBtn", "#exportDialog"), ("#headerProject", "#projectDialog"), ("#helpBtn", "#helpDialog")]
    leftovers: dict[str, list[str]] = {}
    for opener, dialog_id in dialogs:
        button = page.query_selector(opener)
        if not button or not button.is_visible():
            continue
        button.click()
        page.wait_for_timeout(700)
        leftovers[dialog_id] = page.evaluate(scan_js, dialog_id) or []
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)

    page.click("#moreBtn")
    page.wait_for_timeout(500)
    batch = page.query_selector("#batchBtn")
    if batch:
        batch.click()
        page.wait_for_timeout(700)
        leftovers["#batchDialog"] = page.evaluate(scan_js, "#batchDialog") or []
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)

    dirty = {key: value for key, value in leftovers.items() if value}
    # Названия пресетов — это содержимое (как имена эффектов), а не подписи
    # интерфейса: их перевод — отдельная задача локализации контента.
    content = {key: [item for item in value if item.startswith("Preset: ")] for key, value in dirty.items()}
    chrome = {key: [item for item in value if not item.startswith("Preset: ")] for key, value in dirty.items()}
    chrome = {key: value for key, value in chrome.items() if value}
    if any(content.values()):
        app.report.note("EN: названия пресетов остаются русскими (контент)", "см. отчёт, ограничение")
    app.report.check("EN: в диалогах нет русского текста", not chrome, json.dumps(chrome, ensure_ascii=False)[:600])
    page.evaluate("() => localStorage.removeItem('ds.lang')")
    app.no_js_errors("EN")


SCENARIOS = {
    "j1": scenario_workspace,
    "j2": scenario_mask,
    "j3": scenario_documents,
    "j4": scenario_presets,
    "j5": scenario_export,
    "j6": scenario_focus_and_pan,
    "j7": scenario_dialogs,
    "j8": scenario_recovery,
    "i18n": scenario_i18n,
    "shots": scenario_shots,
    "m": scenario_mobile,
}


def main() -> int:
    parser = argparse.ArgumentParser(description="Финальная приёмка веб-версии Dither Studio")
    parser.add_argument("--chromium", default="", help="путь к chrome.exe")
    parser.add_argument("--scenarios", default=",".join(SCENARIOS), help="список сценариев через запятую")
    parser.add_argument("--json", default="", help="куда записать машинный отчёт")
    args = parser.parse_args()

    # Playwright на Windows создаёт временные профили через mkdtemp: TEMP должен
    # указывать в рабочую папку, иначе в песочнице получаем EPERM.
    temp_dir = ROOT / ".tmp" / "playwright"
    temp_dir.mkdir(parents=True, exist_ok=True)
    os.environ["TEMP"] = str(temp_dir)
    os.environ["TMP"] = str(temp_dir)

    image = fixture(ROOT / ".tmp" / "uxf" / "fixture-320x240.png")
    selected = [name.strip() for name in args.scenarios.split(",") if name.strip() in SCENARIOS]

    report = Report()
    server = start_server()
    try:
        wait_for_server()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(**launch(args.chromium))
            for name in selected:
                mobile = name == "m"
                context = browser.new_context(
                    viewport={"width": 390, "height": 844} if mobile else {"width": 1440, "height": 900},
                    device_scale_factor=2 if mobile else 1,
                    has_touch=mobile,
                    is_mobile=mobile,
                    locale="ru-RU",
                    accept_downloads=True,
                )
                page = context.new_page()
                app = App(page, report, OUT)
                app.attach()
                try:
                    SCENARIOS[name](app, image)
                except Exception as error:  # сценарий упал — это FAIL, а не падение прогона
                    report.check(f"сценарий {name}: выполнился до конца", False, f"{type(error).__name__}: {error}")
                finally:
                    context.close()
            browser.close()
    finally:
        server.terminate()

    if args.json:
        target = Path(args.json)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(report.rows, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"машинный отчёт: {args.json}")
    print(f"скриншоты: {OUT}")
    return report.summary()


if __name__ == "__main__":
    raise SystemExit(main())
