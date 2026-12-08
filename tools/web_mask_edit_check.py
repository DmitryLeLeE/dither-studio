"""Browser regression check for the mask editing workflow.

Twelve scenarios from the UX stage brief:

 1. "+ Новая" activates editing of the mask right away.
 2. A new mask is not assigned to the selected step.
 3. Creating a mask does not enable the effect restriction (global mask off).
 4. Drawing on the canvas works immediately after creation.
 5. Clicking an existing mask switches the active mask.
 6. Assigning a mask changes only the selected step.
 7. Editing a mask is reflected in every step that uses it.
 8. Switching the pipeline step keeps the editing state.
 9. Undo cancels mask creation, redo restores it.
10. Saving and loading a project keeps masks and their bindings.
11. Group operations (select several, merge) keep active editing intact.
12. Old projects without a mask library still open (migrated from step masks).

Runs on 1440x900 and 390x844, also checks console errors, horizontal overflow
and touch target sizes.

Requires Playwright Python and Chromium:
    python tools/web_mask_edit_check.py
    python tools/web_mask_edit_check.py --chromium path\\to\\chrome.exe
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
PORT = 8771
LAYOUTS = ((1440, 900, "desktop"), (390, 844, "mobile"))


def wait_for_server(port: int, timeout: float = 15.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def open_page(page, name: str, mobile: bool) -> None:
    if mobile:
        page.click(f'#tabbar [data-tab="{name}"]')
    else:
        page.click(f'.rail-btn[data-page="{name}"]')
    page.wait_for_timeout(350)


def open_mask_page(page, mobile: bool) -> None:
    """Открыть страницу «Маска»; на телефоне — заодно выдвинуть инспектор."""
    opened = page.evaluate(
        """() => {
            const sheet = document.getElementById('inspector');
            return Boolean(sheet && sheet.dataset.open === '1');
        }"""
    )
    if mobile and not opened:
        open_page(page, "mask", mobile)
    elif not mobile:
        open_page(page, "mask", mobile)
    else:
        page.evaluate("() => window.DSAPP.setPage('mask')")
        page.wait_for_timeout(200)


def close_sheet(page, mobile: bool) -> None:
    if not mobile:
        return
    page.evaluate("() => window.DSPRO.closeSheet(true)")
    page.wait_for_timeout(250)


def drag(page, box, points, steps: int = 8) -> None:
    first = points[0]
    page.mouse.move(box["x"] + box["width"] * first[0], box["y"] + box["height"] * first[1])
    page.mouse.down()
    for fx, fy in points[1:]:
        page.mouse.move(box["x"] + box["width"] * fx, box["y"] + box["height"] * fy, steps=steps)
    page.mouse.up()
    page.wait_for_timeout(450)


def mask_state(page):
    return page.evaluate(
        """() => {
            const st = window.DSAPP.state;
            return {
                page: st.page,
                masks: st.masks.map((mask) => ({
                    id: mask.id,
                    name: mask.name,
                    shape: mask.shape,
                    x: mask.x, y: mask.y, w: mask.w, h: mask.h,
                    parts: Array.isArray(mask.parts) ? mask.parts.length : 0,
                    sourceIds: Array.isArray(mask.sourceIds) ? mask.sourceIds.slice() : null
                })),
                activeMaskId: st.activeMaskId,
                selectedMasks: (st.selectedMasks || []).slice(),
                maskEditMode: st.maskEditMode,
                maskSession: Boolean(st.maskSession),
                steps: st.pipeline.map((step) => ({
                    uid: step.uid,
                    maskId: step.maskId == null ? null : step.maskId,
                    mask: step.mask ? { x: step.mask.x, y: step.mask.y, w: step.mask.w, h: step.mask.h, shape: step.mask.shape } : null
                })),
                global: { enabled: Boolean(st.global && st.global.enabled), mask: Boolean(st.global && st.global.mask) }
            };
        }"""
    )


def check_layout(browser, width: int, height: int, tag: str, errors: list[str], shots: Path) -> None:
    mobile = width <= 900
    page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
    page.on("pageerror", lambda error: errors.append(f"{tag} pageerror: {error}"))
    page.on(
        "console",
        lambda message: errors.append(f"{tag} console: {message.text}")
        if message.type == "error"
        else None,
    )
    page.goto(f"http://127.0.0.1:{PORT}/app/?lang=ru", wait_until="networkidle")
    dismiss_start_screen(page)
    page.wait_for_timeout(1400)

    # Демо-снимок открывается с примером pipeline: чистим его, чтобы сценарий
    # проверял ровно два шага и ничего не зависело от набора пресета.
    open_page(page, "pipeline", mobile)
    if page.is_visible("#clearBtn") and not page.is_disabled("#clearBtn"):
        page.click("#clearBtn")
        page.wait_for_timeout(400)
    close_sheet(page, mobile)

    # Два эффекта, чтобы у маски было на что влиять. Первый шаг — целевой.
    open_page(page, "library", mobile)
    page.click('[data-effect="dither.ordered"]')
    page.wait_for_timeout(500)
    close_sheet(page, mobile)
    open_page(page, "library", mobile)
    page.click('[data-effect="color.palette"]')
    page.wait_for_timeout(700)
    close_sheet(page, mobile)
    page.evaluate("() => window.DSAPP.selectStep(window.DSAPP.state.pipeline[0].uid)")
    page.wait_for_timeout(250)

    # --- 1-4: создание маски сразу открывает правку, но ничего не назначает ----
    open_mask_page(page, mobile)
    assert page.is_visible("#maskLibrary"), f"{tag}: нет библиотеки масок"
    assert page.is_visible("#activeMaskPanel .mask-active-empty"), \
        f"{tag}: пустая активная маска не подсказывает, что делать"
    before = mask_state(page)
    page.click("#maskLibrary .mask-lib-head button")
    page.wait_for_timeout(600)
    create = mask_state(page)
    assert len(create["masks"]) == len(before["masks"]) + 1, f"{tag}: маска не создана {create['masks']}"
    created = create["masks"][-1]
    assert create["activeMaskId"] == created["id"], f"{tag}: новая маска не активна"
    assert create["page"] == "mask", f"{tag}: страница «Маска» не открылась"
    assert create["maskEditMode"] == "select", f"{tag}: инструмент правки не включён: {create['maskEditMode']}"
    assert all(step["maskId"] is None for step in create["steps"]), \
        f"{tag}: новая маска привязалась к шагу {create['steps']}"
    # Создание маски открывает её для правки, но НЕ ограничивает весь стек:
    # ограничение включается только явным переключателем (дефект 3.0, P0-4).
    assert create["global"]["enabled"] is False, f"{tag}: создание маски ограничило весь стек"
    assert page.evaluate("() => document.getElementById('overlay').dataset.active === '1'"), \
        f"{tag}: рамка активной маски не показана на холсте"
    assert page.is_visible(f'.mask-lib-row.is-active[data-mask-id="{created["id"]}"]'), \
        f"{tag}: активная маска не выделена розовым акцентом"
    assert page.is_visible("#activeMaskPanel .mask-tools"), f"{tag}: нет инструментов правки"
    close_sheet(page, mobile)
    page.screenshot(path=str(shots / f"{tag}-01-created.png"))

    # --- 4a: сразу можно рисовать новую область -------------------------------
    box = page.locator("#overlay").bounding_box()
    assert box, f"{tag}: оверлей неактивен после создания маски"
    drag(page, box, [(0.02, 0.03), (0.16, 0.12), (0.34, 0.30)])
    drawn = mask_state(page)
    assert abs(drawn["masks"][-1]["x"] - 0.02) < 0.05, f"{tag}: рисование не сработало {drawn['masks'][-1]}"

    # --- 4b: рамку можно двигать сразу ---------------------------------------
    geom = drawn["masks"][-1]
    center = (geom["x"] + geom["w"] / 2, geom["y"] + geom["h"] / 2)
    drag(page, box, [center, (center[0] + 0.2, center[1] + 0.2)])
    moved = mask_state(page)["masks"][-1]
    assert abs(moved["x"] - geom["x"]) > 0.01, f"{tag}: маска не двигается после создания {moved}"

    # --- 5: выбор существующей маски переключает активную --------------------
    open_mask_page(page, mobile)
    page.click("#maskLibrary .mask-lib-head button")
    page.wait_for_timeout(500)
    close_sheet(page, mobile)
    second = mask_state(page)
    assert second["activeMaskId"] == second["masks"][-1]["id"], f"{tag}: вторая маска не активна"
    open_mask_page(page, mobile)
    first_id = second["masks"][0]["id"]
    page.click(f'.mask-lib-row[data-mask-id="{first_id}"] .mask-lib-text')
    page.wait_for_timeout(400)
    picked = mask_state(page)
    assert picked["activeMaskId"] == first_id, f"{tag}: клик по маске не переключил активную"
    assert picked["selectedMasks"] == [first_id], f"{tag}: клик по маске не сделал её единственной выделенной"

    # --- 6: назначение меняет только выбранный шаг ---------------------------
    page.click("#maskLibrary .mask-lib-tools .btn.accent")
    page.wait_for_timeout(500)
    assigned = mask_state(page)
    assert assigned["steps"][0]["maskId"] == first_id, f"{tag}: маска не назначена шагу 1 {assigned['steps']}"
    assert assigned["steps"][1]["maskId"] is None, f"{tag}: назначение задело второй шаг"
    assert assigned["activeMaskId"] == first_id, f"{tag}: назначение сбросило активную маску"

    # Снятие привязки переключателем убирает маску только у шага, но не из
    # библиотеки: правка и применение — разные состояния.
    page.click("#activeMaskPanel .opt-row-switch input")
    page.wait_for_timeout(450)
    unbound = mask_state(page)
    assert unbound["steps"][0]["maskId"] is None, f"{tag}: переключатель не снял привязку {unbound['steps'][0]}"
    assert any(mask["id"] == first_id for mask in unbound["masks"]), \
        f"{tag}: снятие привязки удалило маску из библиотеки"
    assert unbound["activeMaskId"] == first_id, f"{tag}: снятие привязки сбросило правку"
    page.click("#activeMaskPanel .opt-row-switch input")
    page.wait_for_timeout(450)
    rebound = mask_state(page)
    assert rebound["steps"][0]["maskId"] == first_id, f"{tag}: привязка не вернулась {rebound['steps'][0]}"

    # Второй шаг — тоже эта маска: одна маска на нескольких шагах.
    page.evaluate("() => window.DSAPP.selectStep(window.DSAPP.state.pipeline[1].uid)")
    page.wait_for_timeout(300)
    open_mask_page(page, mobile)
    page.click(f'.mask-lib-row[data-mask-id="{first_id}"] .mask-lib-text')
    page.wait_for_timeout(250)
    page.click("#maskLibrary .mask-lib-tools .btn.accent")
    page.wait_for_timeout(500)
    shared = mask_state(page)
    assert shared["steps"][0]["maskId"] == first_id and shared["steps"][1]["maskId"] == first_id, \
        f"{tag}: одна маска не привязалась к двум шагам {shared['steps']}"

    # --- 7: правка общей маски видна во всех шагах ---------------------------
    close_sheet(page, mobile)
    page.evaluate("() => window.DSAPP.pickMask(window.DSAPP.state.activeMaskId)")
    page.wait_for_timeout(300)
    box = page.locator("#overlay").bounding_box()
    assert box, f"{tag}: активная маска не на холсте"
    geom = mask_state(page)["masks"][0]
    center = (geom["x"] + geom["w"] / 2, geom["y"] + geom["h"] / 2)
    drag(page, box, [center, (center[0] - 0.15, center[1] + 0.1)])
    edited = mask_state(page)
    lib_mask = [mask for mask in edited["masks"] if mask["id"] == first_id][0]
    for index, step in enumerate(edited["steps"]):
        assert step["maskId"] == first_id, f"{tag}: шаг {index + 1} потерял маску"
        assert step["mask"] and abs(step["mask"]["x"] - lib_mask["x"]) < 0.002, \
            f"{tag}: шаг {index + 1} не получил правку {step['mask']} != {lib_mask}"
    assert abs(edited["steps"][0]["mask"]["x"] - edited["steps"][1]["mask"]["x"]) < 0.002, \
        f"{tag}: шаги разошлись по геометрии"

    # --- 8: смена шага не сбрасывает правку ----------------------------------
    active_before = edited["activeMaskId"]
    page.evaluate("() => window.DSAPP.selectStep(window.DSAPP.state.pipeline[1].uid)")
    page.wait_for_timeout(300)
    page.evaluate("() => window.DSAPP.selectStep(window.DSAPP.state.pipeline[0].uid)")
    page.wait_for_timeout(300)
    switched = mask_state(page)
    assert switched["activeMaskId"] == active_before, f"{tag}: смена шага сбросила активную маску"
    assert page.evaluate("() => document.getElementById('overlay').dataset.active === '1'"), \
        f"{tag}: смена шага убрала рамку правки с холста"

    # --- 9: undo отменяет создание, redo возвращает --------------------------
    open_mask_page(page, mobile)
    page.click("#maskLibrary .mask-lib-head button")
    page.wait_for_timeout(500)
    close_sheet(page, mobile)
    with_new = mask_state(page)
    page.evaluate("() => window.DSAPP.restoreHistory(window.DSAPP.state.historyIndex - 1)")
    page.wait_for_timeout(500)
    undone = mask_state(page)
    assert len(undone["masks"]) == len(with_new["masks"]) - 1, \
        f"{tag}: undo не отменил создание маски ({len(undone['masks'])} vs {len(with_new['masks'])})"
    assert undone["activeMaskId"] is None or any(mask["id"] == undone["activeMaskId"] for mask in undone["masks"]), \
        f"{tag}: после undo активная маска ссылается на удалённую запись"
    page.evaluate("() => window.DSAPP.restoreHistory(window.DSAPP.state.historyIndex + 1)")
    page.wait_for_timeout(500)
    redone = mask_state(page)
    assert len(redone["masks"]) == len(with_new["masks"]), f"{tag}: redo не вернул маску"
    assert redone["activeMaskId"] == with_new["activeMaskId"], f"{tag}: redo не вернул активную маску"

    # --- 10: сохранение и загрузка проекта -----------------------------------
    roundtrip = page.evaluate(
        """async () => {
            const st = window.DSAPP.state;
            const built = await window.DSPROJECT.build({
                pipeline: window.DSAPP.serializePipeline(),
                tint: st.tint,
                globalMask: window.DSAPP.serializeGlobalMask(),
                masks: window.DSAPP.serializeMasks(),
                maskBindings: window.DSAPP.maskBindings(),
                sourceBytes: null,
                created: '2026-12-01T00:00:00',
                appName: 'Dither Studio Web',
                appVersion: 'test'
            });
            const before = {
                masks: st.masks.map((mask) => ({ id: mask.id, name: mask.name, x: mask.x, shape: mask.shape })),
                bindings: st.pipeline.map((step) => step.maskId == null ? null : step.maskId)
            };
            await window.DSPRO.loadProjectFile(new File([built.bytes], 'roundtrip.dstudio'));
            return {
                before,
                after: {
                    masks: window.DSAPP.state.masks.map((mask) => ({ id: mask.id, name: mask.name, x: mask.x, shape: mask.shape })),
                    bindings: window.DSAPP.state.pipeline.map((step) => step.maskId == null ? null : step.maskId)
                }
            };
        }"""
    )
    before_masks, after_masks = roundtrip["before"]["masks"], roundtrip["after"]["masks"]
    assert [mask["id"] for mask in after_masks] == [mask["id"] for mask in before_masks], \
        f"{tag}: маски не пережили сохранение {roundtrip}"
    assert [mask["name"] for mask in after_masks] == [mask["name"] for mask in before_masks], \
        f"{tag}: имена масок не пережили сохранение {roundtrip}"
    for before_mask, after_mask in zip(before_masks, after_masks):
        assert before_mask["shape"] == after_mask["shape"], f"{tag}: форма маски потерялась {roundtrip}"
        # Геометрия в проекте округляется до 6 знаков — сравниваем с допуском.
        assert abs(before_mask["x"] - after_mask["x"]) < 0.001, f"{tag}: геометрия маски потерялась {roundtrip}"
    assert roundtrip["after"]["bindings"] == roundtrip["before"]["bindings"], \
        f"{tag}: привязки масок не пережили сохранение {roundtrip}"
    assert len(set(binding for binding in roundtrip["after"]["bindings"] if binding)) == 1, \
        f"{tag}: общая маска распалась на разные записи {roundtrip['after']['bindings']}"

    # --- 11: групповые операции не ломают активную правку --------------------
    open_mask_page(page, mobile)
    # После загрузки проекта правка сброшена: сначала открываем маску щелчком.
    page.click('.mask-lib-row .mask-lib-text')
    page.wait_for_timeout(350)
    active_before = mask_state(page)["activeMaskId"]
    assert active_before is not None, f"{tag}: щелчок по маске не включил правку"
    rows = page.locator(".mask-lib-row")
    # Первая маска уже выделена щелчком: флажками добираем две другие.
    rows.nth(1).locator(".mask-lib-check input").click()
    rows.nth(2).locator(".mask-lib-check input").click()
    page.wait_for_timeout(300)
    grouped = mask_state(page)
    assert len(grouped["selectedMasks"]) >= 2, f"{tag}: флажки не выделили маски {grouped['selectedMasks']}"
    assert grouped["selectedMasks"] != [active_before], \
        f"{tag}: флажки не изменили выделение {grouped['selectedMasks']}"
    assert grouped["activeMaskId"] == active_before, f"{tag}: выделение сбросило активную маску"
    page.click('#maskLibrary .mask-lib-tools .btn:has-text("Объединить")')
    page.wait_for_timeout(600)
    merged = mask_state(page)
    assert any(mask["parts"] >= 2 for mask in merged["masks"]), f"{tag}: союз не собрался {merged['masks']}"
    assert merged["activeMaskId"] == active_before, f"{tag}: объединение сбросило активную маску"
    close_sheet(page, mobile)
    assert page.evaluate("() => document.getElementById('overlay').dataset.active === '1'"), \
        f"{tag}: после объединения рамка правки пропала"

    # --- 12: старый проект без библиотеки масок открывается ------------------
    legacy = page.evaluate(
        """async () => {
            const st = window.DSAPP.state;
            const pipeline = window.DSAPP.serializePipeline().map((step) => Object.assign({}, step, {
                maskId: null,
                mask: { shape: 'rect', x: 0.2, y: 0.2, w: 0.5, h: 0.5, feather: 0.1, invert: false }
            }));
            const built = await window.DSPROJECT.build({
                pipeline: pipeline,
                tint: st.tint,
                globalMask: null,
                masks: [],
                maskBindings: [],
                sourceBytes: null
            });
            await window.DSPRO.loadProjectFile(new File([built.bytes], 'legacy.dstudio'));
            return {
                masks: window.DSAPP.state.masks.map((mask) => ({ id: mask.id, shape: mask.shape, x: mask.x })),
                bindings: window.DSAPP.state.pipeline.map((step) => step.maskId)
            };
        }"""
    )
    assert legacy["masks"], f"{tag}: старый проект не поднял маску из шага {legacy}"
    assert all(binding is not None for binding in legacy["bindings"]), \
        f"{tag}: миграция не привязала маску к шагам {legacy['bindings']}"

    # --- вёрстка: вылет, консоль, тап-таргеты --------------------------------
    open_mask_page(page, mobile)
    page.evaluate(
        """() => {
            const st = window.DSAPP.state;
            if (st.masks.length) window.DSAPP.pickMask(st.activeMaskId || st.masks[0].id);
        }"""
    )
    page.wait_for_timeout(400)
    overflow = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 0, f"{tag}: горизонтальный вылет {overflow} px"
    small = page.evaluate(
        """() => {
            const nodes = Array.from(document.querySelectorAll('#activeMaskPanel .mask-tool, #maskLibrary .mask-lib-text, #maskLibrary .mask-lib-eye'));
            return nodes
                .map((node) => {
                    const box = node.getBoundingClientRect();
                    return { cls: node.className, w: Math.round(box.width), h: Math.round(box.height), visible: box.width > 0 };
                })
                .filter((item) => item.visible && (item.w < 24 || item.h < 24));
        }"""
    )
    assert not small, f"{tag}: мелкие элементы управления {small}"
    if mobile:
        tools = page.evaluate(
            """() => Array.from(document.querySelectorAll('#activeMaskPanel .mask-tool'))
                .map((node) => Math.round(node.getBoundingClientRect().height))"""
        )
        assert tools and min(tools) >= 40, f"{tag}: тап-таргеты инструментов {tools}"
    page.screenshot(path=str(shots / f"{tag}-02-mask-page.png"))

    # Скриншот холста с активной рамкой: панель свёрнута, видно результат.
    close_sheet(page, mobile)
    page.evaluate(
        """() => {
            const st = window.DSAPP.state;
            if (st.masks.length) window.DSAPP.pickMask(st.activeMaskId || st.masks[0].id);
        }"""
    )
    page.wait_for_timeout(400)
    page.screenshot(path=str(shots / f"{tag}-03-canvas.png"))

    # --- локализация: новые подписи должны существовать по-английски ---------
    open_mask_page(page, mobile)
    page.evaluate("() => window.DS_I18N.setLanguage('en')")
    page.wait_for_timeout(700)
    english = page.evaluate(
        """() => ({
            panel: document.getElementById('activeMaskPanel').innerText,
            library: document.getElementById('maskLibrary').innerText,
            lang: document.documentElement.lang || ''
        })"""
    )
    assert "Step inside this mask" in english["panel"], \
        f"{tag}: нет английской подписи переключателя {english['panel'][:120]!r}"
    assert "Ограничить эффект" not in english["panel"] + english["library"], \
        f"{tag}: русская подпись осталась в EN-режиме"
    assert "on step" in english["library"], f"{tag}: бейдж «у шага» не переведён"
    assert "Прямоугольник" not in english["library"] + english["panel"], \
        f"{tag}: русское название формы осталось в EN-режиме"
    page.screenshot(path=str(shots / f"{tag}-04-en.png"))
    page.evaluate("() => window.DS_I18N.setLanguage('ru')")
    page.wait_for_timeout(400)
    page.close()
    print(f"{tag}: mask editing scenarios OK")


def main() -> int:
    parser = argparse.ArgumentParser(description="Mask editing workflow browser check")
    parser.add_argument("--chromium", default="", help="Путь к chrome.exe (офлайн-сборка)")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--shots", default=str(ROOT / "docs" / "qa" / "mask-edit"))
    args = parser.parse_args()
    sys.stdout.reconfigure(errors="replace")
    shots = Path(args.shots)
    shots.mkdir(parents=True, exist_ok=True)
    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(args.port)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )
    errors: list[str] = []
    try:
        wait_for_server(args.port)
        with sync_playwright() as playwright:
            browser = launch_browser(playwright, args.chromium or "")
            for width, height, tag in LAYOUTS:
                check_layout(browser, width, height, tag, errors, shots)
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)
    if errors:
        for line in errors:
            print(line)
        print("web mask edit check: FAIL")
        return 1
    print("web mask edit check: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
