"""Общие помощники браузерных проверок Dither Studio Web.

Модуль появился в 2.6.0: приложение при загрузке показывает стартовый экран
(«Создать / Открыть / Проекты / В редактор»), который перекрывает редактор и
перехватывает клики. Проверки 2.5 писались до него, поэтому после каждой
навигации экран нужно закрыть — иначе проверка падает не из-за регрессии, а
из-за нового первого экрана.
"""

from __future__ import annotations


def dismiss_start_screen(page, timeout_ms: int = 4000) -> bool:
    """Закрывает стартовый экран 2.6, если он показан.

    Экран появляется не мгновенно (boot приложения + отложенный показ), поэтому
    ждём появления и закрываем; ошибки навигации/закрытия не пробрасываем —
    для проверок, где экрана нет (лендинг, file://), вызов должен быть no-op.
    """
    script = """() => {
      if (window.DSA_START && window.DSA_START.isVisible && window.DSA_START.isVisible()) {
        window.DSA_START.hide(true);
        return true;
      }
      return false;
    }"""
    try:
        waited = 0
        while waited <= timeout_ms:
            if page.evaluate(script):
                # Возвращаем окну фокус: после закрытия модального первого экрана
                # keyboard-проверки должны попадать в это окно, а не в браузер.
                try:
                    page.bring_to_front()
                except Exception:
                    pass
                page.wait_for_timeout(250)
                return True
            page.wait_for_timeout(150)
            waited += 150
    except Exception:
        return False
    return False
