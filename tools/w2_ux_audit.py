"""W2 UX-аудит веб-версии: одинаковый набор состояний на всех размерах.

Навигация определяется по фактической структуре интерфейса на каждом размере:
  * рейл (#rail виден)      — `.rail-btn[data-page]`, #timelineBtn, #moreBtn;
  * нижний tabbar (#tabbar) — `.tab-btn[data-tab]`, «Меню» → диалог «Ещё».

Состояния: start, loaded, library, pipeline, mask, inspector(params), timeline,
color (диалог «Меню/Ещё» с блоком «Управление цветом»), export, а также проверки:
панель открывается и закрывается, режимы рендера переключаются, статус не залипает.

Запуск:  python tools/w2_ux_audit.py --out docs/implementation/w2-s1 [--sizes 1024x768,390x844]
Скрипт только измеряет и снимает кадры; приложение не меняет.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8153
SIZES = ["1920x1080", "1600x900", "1440x900", "1366x768", "1280x800", "1024x768", "768x1024", "430x932", "390x844", "360x800", "844x390"]

MEASURE = """() => {
  const box = (s) => { const e = document.querySelector(s); if (!e) return null;
    const b = e.getBoundingClientRect(), c = getComputedStyle(e);
    if (c.display === 'none' || b.width < 1) return null;
    return {x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height)}; };
  const d = document.documentElement;
  const clipped = [];
  document.querySelectorAll('.topbar button, .stage-bar button, .stage-bar select, .stage-bar .check, .seg-btn, .chip, .tab-btn span, .rail-lbl').forEach((e) => {
    const c = getComputedStyle(e); if (c.display === 'none' || e.getBoundingClientRect().width < 2) return;
    if (e.scrollWidth > e.clientWidth + 1 && c.overflow !== 'visible' && c.textOverflow !== 'ellipsis')
      clipped.push((e.id || e.className || e.tagName).toString().slice(0, 30) + ':' + (e.textContent || '').trim().slice(0, 16)); });
  const name = document.querySelector('#docName'), top = document.querySelector('.topbar');
  let nameOk = null;
  if (name && top) { const n = name.getBoundingClientRect(), t = top.getBoundingClientRect();
    nameOk = n.width < 1 ? null : (n.top >= t.top - 0.5 && n.bottom <= t.bottom + 0.5 && name.scrollHeight <= name.clientHeight + 1); }
  const seg = [...document.querySelectorAll('#modeSeg .seg-btn')].map((b) => {
    const r = b.getBoundingClientRect(); const c = getComputedStyle(b);
    return {mode: b.dataset.mode, pressed: b.getAttribute('aria-pressed'), visible: c.display !== 'none' && r.width > 4 && r.right <= innerWidth + 1 && r.left >= -1, w: Math.round(r.width)}; });
  const st = document.querySelector('#statusText');
  return {ovX: d.scrollWidth - innerWidth, ovY: d.scrollHeight - innerHeight,
    topbar: box('.topbar'), docName: box('#docName'), nameOk, nameTitle: name ? name.title : null,
    rail: box('#rail'), tabbar: box('#tabbar'), side: box('#inspector'), cins: box('#cinspector'),
    stage: box('.stage'), canvas: box('#canvas'), stageBar: box('.stage-bar'), seg, clipped: [...new Set(clipped)].slice(0, 10),
    status: st ? st.textContent : null}; }"""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="docs/implementation/w2-s1")
    ap.add_argument("--sizes", default=",".join(SIZES))
    ap.add_argument("--image", default="")
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--root", default=str(ROOT), help="каталог с docs/ и tools/serve_web.py (для прогона по эталонной копии)")
    args = ap.parse_args()
    out = (ROOT / args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    from PIL import Image
    img = Path(args.image) if args.image else out / "fixture_mandelbrot.png"
    if not img.exists():
        Image.effect_mandelbrot((600, 400), (-2.2, -1.2, 1.0, 1.2), 60).convert("RGB").save(img)

    srv = Popen([sys.executable, str(Path(args.root) / "tools" / "serve_web.py"), "--port", str(args.port)], stdout=DEVNULL, stderr=DEVNULL)
    time.sleep(2)
    result: dict = {}
    try:
        with sync_playwright() as p:
            try:
                browser = p.chromium.launch()
            except Exception:  # системный Edge, если Chromium Playwright не скачан
                browser = p.chromium.launch(channel="msedge")
            for size in args.sizes.split(","):
                w, h = (int(v) for v in size.split("x"))
                page = browser.new_page(viewport={"width": w, "height": h})
                errors: list = []
                dialogs: list = []
                page.on("pageerror", lambda e: errors.append(str(e)[:160]))
                page.on("console", lambda m: errors.append("console:" + m.text[:120]) if m.type == "error" else None)
                # Подтверждение «Открыть заново и сбросить N шагов?» — штатное поведение приложения;
                # без accept Playwright отменяет его, и демо-кадр остаётся (причина «test card»).
                def on_dialog(d):
                    dialogs.append(d.message[:80]); d.accept()
                page.on("dialog", on_dialog)
                r: dict = {"checks": {}}
                shot = lambda tag: page.screenshot(path=str(out / f"{w}_{tag}.png"))
                page.goto(f"http://127.0.0.1:{args.port}/app/?lang=ru"); page.wait_for_timeout(1500)
                shot("0start"); r["start"] = page.evaluate(MEASURE)

                page.set_input_files("#fileInput", str(img)); page.wait_for_timeout(2500)
                r["doc_after_upload"] = page.evaluate("() => [document.querySelector('#docName').textContent, document.querySelector('#docDims').textContent]")
                sb = page.query_selector("#ssEditorBtn")
                if sb and sb.is_visible():
                    sb.click(); page.wait_for_timeout(1200)
                shot("1loaded"); r["loaded"] = page.evaluate(MEASURE)

                rail_on = bool(r["loaded"]["rail"]); tab_on = bool(r["loaded"]["tabbar"])
                r["nav"] = "rail" if rail_on else ("tabbar" if tab_on else "none")

                def open_page(name):
                    if tab_on and name == "color":
                        page.click("#moreTabBtn"); page.wait_for_timeout(300)
                        cb = page.query_selector("#moreColorBtn")
                        if not cb or not cb.is_visible():
                            return False
                        cb.click(); page.wait_for_timeout(450); return True
                    sel = f'.rail-btn[data-page="{name}"]' if rail_on else f'.tab-btn[data-tab="{name}"]'
                    el = page.query_selector(sel)
                    if not el or not el.is_visible():
                        return False
                    el.click(); page.wait_for_timeout(500); return True

                def close_panel():
                    """Закрыть левую панель/лист способом, предусмотренным на этом размере."""
                    if tab_on:
                        hd = page.query_selector('[data-sheet-close="inspector"]')
                        if hd and hd.is_visible(): hd.click()
                    elif w < 1280:
                        page.keyboard.press("Escape")
                    else:
                        tg = page.query_selector("#sideToggleBtn")
                        if tg and tg.is_visible(): tg.click()
                    page.wait_for_timeout(500)

                # выбираем первый эффект, чтобы проверить Inspector с параметрами
                open_page("library")
                fx = page.query_selector(".library-item, .effect-btn")
                if fx and fx.is_visible():
                    fx.click(); page.wait_for_timeout(500)
                if w >= 1280 and w <= 1599:
                    r["checks"]["inspector_auto_opened"] = page.evaluate("() => !document.querySelector('#cinspector').hidden")
                r["checks"]["first_param_y_pct"] = page.evaluate("() => { const p = document.querySelector('#paramsPanel .prow, #paramsPanel input[type=\"range\"]'); if (!p) return null; const b = p.getBoundingClientRect(); return b.height ? Math.round(100 * b.top / innerHeight) : null; }")
                # проверка вторичной группы, infotip, Reset и Undo/Redo
                r["checks"]["int_without_dice"] = page.evaluate("() => { const nums = [...document.querySelectorAll('#paramsPanel .seed-row')]; return nums.every(n => !n.querySelector('button') || n.closest('[data-param]')?.dataset.param === 'seed'); }")
                sec_tog = page.query_selector("#paramsPanel .pgroup[data-open='0'] .pgroup-toggle")
                if sec_tog and sec_tog.is_visible():
                    sec_tog.click(); page.wait_for_timeout(200)
                    r["checks"]["secondary_group_opens"] = page.evaluate("() => document.querySelector('#paramsPanel .pgroup:nth-of-type(2)')?.dataset.open === '1'")
                tip_btn = page.query_selector("#paramsPanel .ds-infotip-btn")
                if tip_btn and tip_btn.is_visible():
                    tip_btn.scroll_into_view_if_needed(); tip_btn.click(); page.wait_for_timeout(150)
                    tip_open = page.evaluate("() => document.querySelector('#paramsPanel .ds-infotip-pop')?.hidden === false")
                    page.keyboard.press("Escape"); page.wait_for_timeout(150)
                    tip_closed = page.evaluate("() => document.querySelector('#paramsPanel .ds-infotip-pop')?.hidden === true")
                    r["checks"]["infotip_toggle_esc"] = bool(tip_open and tip_closed)
                rng = page.query_selector("#paramsPanel input[type='range']")
                if rng and rng.is_visible():
                    before_val = rng.input_value()
                    rng.fill(rng.get_attribute("min") or "0"); rng.dispatch_event("input"); rng.dispatch_event("change"); page.wait_for_timeout(200)
                    changed_val = rng.input_value()
                    rst = page.query_selector("#resetParamsBtn")
                    if rst and not rst.is_disabled():
                        rst.click(); page.wait_for_timeout(250)
                    after_reset = page.evaluate("() => document.querySelector('#paramsPanel input[type=\"range\"]')?.value")
                    undo = page.query_selector("#undoBtn")
                    if not tab_on and undo and undo.is_visible() and not undo.is_disabled():
                        undo.click(); page.wait_for_timeout(250)
                    else:
                        page.keyboard.press("Control+z"); page.wait_for_timeout(250)
                    after_undo = page.evaluate("() => document.querySelector('#paramsPanel input[type=\"range\"]')?.value")
                    r["checks"]["reset_undo_ok"] = bool(after_reset == before_val and after_undo == changed_val)
                for name, tag in (("library", "2library"), ("pipeline", "2pipeline"), ("mask", "2mask"), ("color", "5color"), ("params", "2inspector")):
                    ok = open_page(name)
                    if ok:
                        shot(tag); r[name] = page.evaluate(MEASURE)
                    else:
                        r[name] = None  # на этом размере у раздела нет отдельной кнопки (инспектор открыт колонкой)
                        if name == "params":
                            shot(tag); r[name] = page.evaluate(MEASURE)
                        r["checks"][f"nav_{name}"] = "inspector docked" if name == "params" else "missing"

                # открытие / закрытие левой панели и холст
                canvas_closed_before = None
                close_panel(); r["panel_closed"] = page.evaluate(MEASURE)
                open_page("library"); r["panel_open"] = page.evaluate(MEASURE)
                close_panel(); r["panel_closed2"] = page.evaluate(MEASURE)
                cw = [(r[k].get("canvas") or {}).get("w") for k in ("panel_closed", "panel_open", "panel_closed2")]
                r["checks"]["canvas_w_closed_open_closed"] = cw
                r["checks"]["panel_reopen_stable"] = bool(cw[0] and cw[2] and abs(cw[0] - cw[2]) <= 2)

                # режимы рендера: каждый переключается и становится нажатым
                modes = {}
                for m in ("full", "still", "live"):
                    btn = page.query_selector(f'#modeSeg .seg-btn[data-mode="{m}"]')
                    if not btn or not btn.is_visible():
                        modes[m] = "not-visible"; continue
                    btn.click(); page.wait_for_timeout(400)
                    modes[m] = page.evaluate("(m) => document.querySelector(`#modeSeg .seg-btn[data-mode=\"${m}\"]`).getAttribute('aria-pressed')", m)
                    if m == "still": shot("3mode_still")
                r["checks"]["modes_pressed"] = modes
                kb = page.query_selector('#modeSeg .seg-btn[data-mode="still"]')
                if kb and kb.is_visible():
                    kb.focus(); page.keyboard.press("Enter"); page.wait_for_timeout(300)
                    r["checks"]["mode_keyboard"] = page.evaluate("() => document.querySelector('#modeSeg .seg-btn[data-mode=\"still\"]').getAttribute('aria-pressed')")
                live = page.query_selector('#modeSeg .seg-btn[data-mode="live"]')
                if live and live.is_visible(): live.click(); page.wait_for_timeout(300)

                # Timeline
                tl = None
                if rail_on and page.query_selector("#timelineBtn") and page.is_visible("#timelineBtn"):
                    page.click("#timelineBtn"); tl = True
                elif tab_on:
                    page.click("#moreTabBtn"); page.wait_for_timeout(500)
                    b = page.query_selector("#moreBody .more-extras button:has-text('Timeline')")
                    if b: b.click(); tl = True
                page.wait_for_timeout(800)
                if tl:
                    shot("4timeline")
                    r["timeline"] = page.evaluate("""() => {
                      const d = document.querySelector('#timelineDialog');
                      if (!d) return null;
                      const b = d.getBoundingClientRect();
                      return {id: d.id, dock: d.classList.contains('tl-dock'), state: d.dataset.tlState, open: d.open, w: Math.round(b.width), h: Math.round(b.height)};
                    }""")
                    # проверяем 3 состояния: collapsed -> compact -> expanded, + кадры/keyframe/Motion/Audio
                    zoom_before = page.evaluate("() => document.querySelector('#zoomStatus')?.textContent")
                    col_btn = page.query_selector("#tlCollapseBtn")
                    if col_btn and col_btn.is_visible():
                        col_btn.click(); page.wait_for_timeout(200)
                        r["checks"]["tl_collapsed_h"] = page.evaluate("() => Math.round(document.querySelector('#timelineDialog').getBoundingClientRect().height)")
                        col_btn.click(); page.wait_for_timeout(200)
                    exp_btn = page.query_selector("#tlExpandBtn")
                    if exp_btn and exp_btn.is_visible():
                        exp_btn.click(); page.wait_for_timeout(250)
                        shot("4timeline_expanded")
                        r["checks"]["tl_expanded_h"] = page.evaluate("() => Math.round(document.querySelector('#timelineDialog').getBoundingClientRect().height)")
                        if tab_on:
                            r["checks"]["tl_expanded_hides_tabbar"] = page.evaluate("() => getComputedStyle(document.querySelector('#tabbar')).display === 'none'")
                    if tab_on:
                        # проверяем, что при открытии Inspector sheet Timeline не накладывается
                        # закрываем expanded, если скрыт tabbar, или проверяем через DSPRO.openSheet
                        page.evaluate("() => window.DSPRO && window.DSPRO.openSheet && window.DSPRO.openSheet('inspector')")
                        page.wait_for_timeout(200)
                        r["checks"]["sheet_closes_tl"] = page.evaluate("() => !document.querySelector('#timelineDialog')?.open && document.querySelector('#inspector')?.dataset.open === '1'")
                        page.keyboard.press("Escape"); page.wait_for_timeout(200)
                        r["checks"]["sheet_esc_closes"] = page.evaluate("() => document.querySelector('#inspector')?.dataset.open !== '1'")
                        # заново откроем Timeline для оставшихся проверок
                        page.evaluate("() => window.DSA_TIMELINE && window.DSA_TIMELINE.open()")
                        page.wait_for_timeout(250)
                    fc = page.query_selector("#tlFromCurrent")
                    if fc and fc.is_visible():
                        fc.click(); page.wait_for_timeout(500)
                    ak = page.query_selector("#tlAddKf")
                    if ak and ak.is_visible():
                        ak.click(); page.wait_for_timeout(250)
                        r["checks"]["tl_kf_added"] = page.evaluate("() => (document.querySelector('#tlKfList')?.textContent || '').includes('1')")
                    for det in ("#tlMotionPanel summary", "#tlAudioPanel summary"):
                        el = page.query_selector(det)
                        if el and el.is_visible(): el.click(); page.wait_for_timeout(150)
                    r["checks"]["tl_motion_audio_visible"] = page.evaluate("() => Boolean(document.querySelector('#tlProcType')?.offsetParent && document.querySelector('#tlAudioWave')?.offsetParent)")
                    zoom_after = page.evaluate("() => document.querySelector('#zoomStatus')?.textContent")
                    r["checks"]["tl_canvas_zoom_preserved"] = bool(zoom_before and zoom_before == zoom_after)
                    hc = page.query_selector("#tlHeadClose")
                    if hc and hc.is_visible(): hc.click(); page.wait_for_timeout(300)
                else:
                    r["timeline"] = "no-entry"

                # Color Management: теперь в разделе «Цвет» на рельсе/таббаре
                if open_page("color"):
                    r["color_block_visible"] = page.evaluate("() => { const e = document.querySelector('#colorManagementBlock'); if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }")
                    close_panel()
                if w >= 1280 and w <= 1599:
                    r["checks"]["inspector_default_hidden"] = page.evaluate("() => document.querySelector('#cinspector').hidden")
                    pin = page.query_selector("#inspectorPinBtn")
                    r["checks"]["pin_exists"] = bool(pin)

                # Export
                if page.is_visible("#exportBtn"):
                    page.click("#exportBtn"); page.wait_for_timeout(700); shot("6export")
                    page.keyboard.press("Escape"); page.wait_for_timeout(300)

                # статус после загрузки второго файла и после отказа в подтверждении
                page.set_input_files("#fileInput", str(img)); page.wait_for_timeout(2500)
                r["checks"]["status_after_reload"] = page.evaluate("() => document.querySelector('#statusText').textContent")
                page.remove_listener("dialog", on_dialog)
                page.once("dialog", lambda d: d.dismiss())
                page.set_input_files("#fileInput", str(img)); page.wait_for_timeout(2000)
                r["checks"]["status_after_cancel"] = page.evaluate("() => document.querySelector('#statusText').textContent")
                bad = out / "not_image.txt"; bad.write_text("not an image", encoding="utf-8")
                page.set_input_files("#fileInput", str(bad)); page.wait_for_timeout(800)
                r["checks"]["status_after_unsupported"] = page.evaluate("() => document.querySelector('#statusText').textContent")
                bad.unlink(missing_ok=True)

                r["dialogs"] = dialogs; r["errors"] = errors
                result[size] = r
                page.close()
            browser.close()
    finally:
        srv.terminate()
    (out / "metrics.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print("done", out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
