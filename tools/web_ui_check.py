"""Проверка нового интерфейса веб-версии: инспектор, галерея пресетов, слои.

Запуск (нужен сервер `tools/serve_web.py --port 8123`):

    .venv\\Scripts\\python.exe tools\\web_ui_check.py ^
        --chromium %LOCALAPPDATA%\\ms-playwright\\chromium-1234\\chrome-win64\\chrome.exe

Что проверяется:
  * постоянный инспектор справа на широком экране (параметры шага рядом с холстом,
    добавление эффекта не уводит со страницы, «Скрыть» возвращает вкладку);
  * на узком экране инспектора нет, страница «Параметры» на своём месте;
  * галерея «Пресеты на кадре»: все плитки нарисованы, фильтр по категории,
    применение пресета без ухода с экрана;
  * параметры шага прямо в списке слоёв: раскрытие, переключатель маски, слайдер.
"""

from __future__ import annotations

import argparse
import sys
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

try:
    from browser_launch import launch_browser
except ImportError:
    from tools.browser_launch import launch_browser
from web_qa import dismiss_start_screen

ROOT = Path(__file__).resolve().parents[1]
PORT = 8769
URL = f"http://127.0.0.1:{PORT}/app/?lang=ru"


def wait_for_server(port: int = PORT, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def check_inspector(page, errors, problems):
    if page.evaluate("() => Boolean(document.querySelector('#cinspector')?.hidden)"):
        page.click('.rail-btn[data-page="library"]')
        page.wait_for_timeout(300)
        page.locator('#libraryList .fx-item, #libraryList [data-effect]').nth(0).click()
        page.wait_for_timeout(500)
    state = page.evaluate("""() => {
        const aside = document.querySelector('#cinspector');
        const section = document.querySelector('.page[data-page="params"]');
        const shell = document.querySelector('#shell');
        return {
            mode: window.DSAPP.state.inspectorMode,
            hidden: aside.hidden,
            width: Math.round(aside.getBoundingClientRect().width),
            moved: section.parentElement.id === 'cinspectorBody',
            columns: getComputedStyle(shell).gridTemplateColumns.split(' ').map((v) => parseInt(v, 10)),
        };
    }""")
    print('инспектор:', state)
    if not state['mode'] or state['hidden'] or not state['moved']:
        problems.append(f'инспектор не включился: {state}')
        return
    if state['width'] < 260:
        problems.append(f"инспектор слишком узкий: {state['width']}")

    page.click('.rail-btn[data-page="library"]')
    page.wait_for_timeout(500)
    before = page.evaluate('() => window.DSAPP.state.pipeline.length')
    page.locator('#libraryList .fx-item, #libraryList [data-effect]').nth(1).click()
    page.wait_for_timeout(1400)
    after = page.evaluate("""() => ({
        page: window.DSAPP.state.page,
        steps: window.DSAPP.state.pipeline.length,
        inspectorText: document.querySelector('#cinspectorBody').textContent.trim().length,
    })""")
    print('добавление эффекта:', after, '| было:', before)
    if after['steps'] != before + 1:
        problems.append('эффект не добавился из библиотеки')
    if after['page'] != 'library':
        problems.append(f"интерфейс ушёл из библиотеки в {after['page']}")
    if after['inspectorText'] < 50:
        problems.append('инспектор пуст после добавления эффекта')

    page.click('#inspectorHideBtn')
    page.wait_for_timeout(500)
    hidden = page.evaluate("""() => ({
        hidden: document.querySelector('#cinspector').hidden,
        back: document.querySelector('.page[data-page="params"]').parentElement.id === 'paramsSlot',
    })""")
    print('после «Скрыть»:', hidden)
    if not hidden['hidden'] or not hidden['back']:
        problems.append(f"'Скрыть' не вернул параметры на вкладку: {hidden}")
    if errors:
        problems.append(f'ошибки консоли: {errors[:2]}')


def check_gallery(page, problems):
    page.goto(URL.replace('lang=ru', 'lang=ru'), wait_until='networkidle')
    dismiss_start_screen(page)
    page.wait_for_timeout(2200)
    page.click('#libraryMode [data-mode="presets"]')
    page.wait_for_timeout(3000)
    grid = page.evaluate("""() => {
        const tiles = Array.from(document.querySelectorAll('.preset-tile'));
        const painted = tiles.filter((tile) => {
            const canvas = tile.querySelector('canvas');
            const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            let filled = 0;
            for (let i = 3; i < data.length; i += 4) if (data[i] > 0) filled += 1;
            return filled > canvas.width * canvas.height * 0.5;
        }).length;
        return { tiles: tiles.length, painted, counter: document.querySelector('#effectCount').textContent };
    }""")
    print('галерея:', grid)
    if grid['tiles'] < 32:
        problems.append(f"плиток {grid['tiles']}, ожидалось 32")
    if grid['painted'] < grid['tiles'] - 1:
        problems.append(f"нарисовано {grid['painted']} из {grid['tiles']}")
    if grid['counter'] != str(grid['tiles']):
        problems.append(f"счётчик {grid['counter']} не совпадает с плитками {grid['tiles']}")

    page.click('#presetCategories [data-category="Печать"]')
    page.wait_for_timeout(1800)
    filtered = page.evaluate("""() => ({
        tiles: document.querySelectorAll('.preset-tile').length,
        expected: Object.values(window.DSAPP.PRESETS).filter((preset) => preset.category === 'Печать').length,
    })""")
    print('фильтр «Печать»:', filtered)
    if filtered['tiles'] != filtered['expected']:
        problems.append(f"фильтр дал {filtered['tiles']} вместо {filtered['expected']}")

    page.click('.preset-tile')
    page.wait_for_timeout(1500)
    applied = page.evaluate("""() => ({
        steps: window.DSAPP.state.pipeline.length,
        page: window.DSAPP.state.page,
        pressed: Boolean(document.querySelector('.preset-tile[aria-pressed="true"]')),
    })""")
    print('после применения:', applied)
    if not applied['steps']:
        problems.append('пресет не применился')
    if applied['page'] != 'library':
        problems.append(f"применение пресета увело со экрана в {applied['page']}")
    if not applied['pressed']:
        problems.append('плитка не помечена активной')


def check_inline(page, problems):
    page.click('.rail-btn[data-page="pipeline"]')
    page.wait_for_timeout(500)
    page.click('#pipelineList .pitem [data-action="select"]')
    page.wait_for_timeout(600)
    expanded = page.evaluate("""() => {
        const body = document.querySelector('#pipelineList .pitem-body');
        return {
            inspectorMode: Boolean(window.DSAPP.state.inspectorMode),
            bodies: document.querySelectorAll('#pipelineList .pitem-body').length,
            rows: body ? body.querySelectorAll('.prow').length : 0,
            mask: body ? Boolean(body.querySelector('.pitem-mask-row')) : false,
            page: window.DSAPP.state.page,
            selected: window.DSAPP.state.selected,
        };
    }""")
    print('раскрытие слоя:', expanded)
    if expanded['page'] != 'pipeline':
        problems.append('раскрытие слоя увело со вкладки Pipeline')
    if expanded['inspectorMode']:
        if expanded['bodies'] != 0 or not expanded['selected']:
            problems.append(f"на широком экране инспектор не должен дублироваться в Pipeline: {expanded}")
        return
    if expanded['bodies'] != 1 or expanded['rows'] < 1 or not expanded['mask']:
        problems.append(f"слой не раскрылся: {expanded}")

    page.click('#pipelineList .pitem-mask-row input')
    page.wait_for_timeout(1000)
    mask = page.evaluate("""() => {
        const step = window.DSAPP.state.pipeline.find((s) => s.uid === window.DSAPP.state.selected);
        const badge = document.querySelector('#pipelineList .pitem-badge');
        return { mask: Boolean(step && step.mask), badge: badge ? badge.textContent : null };
    }""")
    print('маска из списка:', mask)
    if not mask['mask'] or mask['badge'] != 'маска':
        problems.append(f'маска не включилась из списка слоёв: {mask}')

    changed = page.evaluate("""() => {
        const rows = Array.from(document.querySelectorAll('#pipelineList .pitem-body .prow'));
        const row = rows.find((item) => item.querySelector('input[type="range"]'));
        const input = row ? row.querySelector('input[type="range"]') : null;
        const step = window.DSAPP.state.pipeline.find((s) => s.uid === window.DSAPP.state.selected);
        if (!input) return { changed: false, reason: 'у шага нет числовых параметров' };
        const before = JSON.stringify(step.params);
        input.value = String(Number(input.max) * 0.8);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return { changed: before !== JSON.stringify(step.params), before, after: JSON.stringify(step.params) };
    }""")
    print('слайдер в списке:', changed)
    if not changed['changed']:
        # Включение маски переводит вкладку на «Маски» — возвращаемся в «Стек».
        page.click('.rail-btn[data-page="pipeline"]')
        page.wait_for_timeout(350)
        # У выбранного шага может не быть числовых параметров: перебираем слои,
        # каждый раз заново находя строку (после клика список перерисовывается).
        switched = {"changed": False, "reason": "нет шага с числовыми параметрами"}
        count = page.locator('#pipelineList .pitem').count()
        for index in range(count):
            page.locator('#pipelineList .pitem').nth(index).locator('[data-action="select"]').click()
            page.wait_for_timeout(350)
            has_range = page.evaluate(
                "() => Boolean(document.querySelector('#pipelineList .pitem-body .prow input[type=\"range\"]'))"
            )
            if not has_range:
                continue
            switched = page.evaluate("""() => {
                const input = document.querySelector('#pipelineList .pitem-body .prow input[type="range"]');
                const step = window.DSAPP.state.pipeline.find((s) => s.uid === window.DSAPP.state.selected);
                const before = JSON.stringify(step.params);
                input.value = String(Number(input.max) * 0.8);
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                return { changed: before !== JSON.stringify(step.params), effect: step.effect };
            }""")
            break
        print('слайдер в другом слое:', switched)
        if not switched['changed']:
            problems.append(f"слайдер в списке слоёв не изменил параметр: {switched}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--chromium', default=None)
    args = parser.parse_args()
    problems: list[str] = []
    server = Popen(
        [sys.executable, str(ROOT / 'tools' / 'serve_web.py'), '--port', str(PORT)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )
    try:
        wait_for_server()
    except RuntimeError:
        server.terminate()
        print('web ui check: FAIL — сервер не поднялся')
        return 1
    with sync_playwright() as playwright:
        browser = launch_browser(playwright, args.chromium or '')

        errors: list[str] = []
        wide = browser.new_page(viewport={'width': 1440, 'height': 900})
        wide.on('pageerror', lambda error: errors.append(str(error)))
        wide.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
        wide.goto(URL, wait_until='networkidle')
        dismiss_start_screen(wide)
        wide.wait_for_timeout(2600)
        check_inspector(wide, errors, problems)
        check_gallery(wide, problems)
        check_inline(wide, problems)
        wide.screenshot(path='docs/qa/screenshots/web-inspector.png')

        narrow = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        narrow.goto(URL, wait_until='networkidle')
        dismiss_start_screen(narrow)
        narrow.wait_for_timeout(2200)
        mobile = narrow.evaluate("""() => ({
            mode: window.DSAPP.state.inspectorMode,
            hidden: document.querySelector('#cinspector').hidden,
            slot: document.querySelector('.page[data-page="params"]').parentElement.id === 'paramsSlot',
            overflow: document.documentElement.scrollWidth - window.innerWidth,
        })""")
        print('узкий экран:', mobile)
        if mobile['mode'] or not mobile['hidden'] or not mobile['slot']:
            problems.append(f'на узком экране инспектор ведёт себя неверно: {mobile}')
        if mobile['overflow'] > 1:
            problems.append(f"горизонтальный вылет {mobile['overflow']} px")
        browser.close()
    server.terminate()
    server.wait(timeout=10)

    if problems:
        print('web ui check: FAIL')
        for item in problems:
            print(f'  - {item}')
        return 1
    print('web ui check: PASS')
    return 0


if __name__ == '__main__':
    sys.exit(main())
