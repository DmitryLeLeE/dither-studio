# Индекс документации `docs/implementation/`

Навигация по архитектурной карте, отчётам редизайна W2 и этапам очистки W4.

## 1. Актуальная архитектура и план очистки (W4)

- [`W4_ARCHITECTURE_MAP.md`](W4_ARCHITECTURE_MAP.md) — карта фактической архитектуры Web и Desktop, границ каталогов и источников истины.
- [`W4_LEGACY_AUDIT.md`](W4_LEGACY_AUDIT.md) — аудит legacy-кода, дублей, CSS-конфликтов и техдолга (P0–P3).
- [`W4_CLEANUP_PLAN.md`](W4_CLEANUP_PLAN.md) — пошаговый план консолидации W4-B со статусами выполнения.

## 2. Отчёты этапов очистки W4-B

- [`W4_B1_REPORT.md`](W4_B1_REPORT.md) — исправление теста пресетов (P0), первые правки CSS-конфликтов, сравнение редакторов палитр, дедупликация скриншотов (−46.87 МБ) и архивация.
- [`W4_B2_REPORT.md`](W4_B2_REPORT.md) — очистка compatibility API и DOM (`timeline.js`, `pro.js`, `index.html`), разбор 21 конфликта i18n.
- [`W4_B3_REPORT.md`](W4_B3_REPORT.md) — консолидация CSS-каскада (556 → 19 конфликтов), аудит 11 разрешений, 9 unit-тестов Undo/Redo.
- [`W4_B4_REPORT.md`](W4_B4_REPORT.md) — консолидация `tools/` (`wait_for_server`), `package.json`, CI-фильтров и создание `DEVELOPMENT.md`.
- [`W4_B5_REPORT.md`](W4_B5_REPORT.md) — финальная карта репозитория, гигиена Git, проверка ссылок и итоговая приёмка.
- [`W4_FINAL_ACCEPTANCE.md`](W4_FINAL_ACCEPTANCE.md) — итоговый акт приёмки W4-C (результаты всех проверок, список коммитов, статус готовности).

## 3. История UX/UI редизайна W2 (S0–S8)

- [`W2_UX_UI_ARCHITECTURE.md`](W2_UX_UI_ARCHITECTURE.md) — итоговая архитектура UX/UI редизайна W2.
- Этапные отчёты: [`W2_S0_REPORT.md`](W2_S0_REPORT.md), [`W2_S1_REPORT.md`](W2_S1_REPORT.md), [`W2_S2_REPORT.md`](W2_S2_REPORT.md), [`W2_S3_REPORT.md`](W2_S3_REPORT.md), [`W2_S4_REPORT.md`](W2_S4_REPORT.md), [`W2_S5_REPORT.md`](W2_S5_REPORT.md), [`W2_S6_REPORT.md`](W2_S6_REPORT.md), [`W2_S7_REPORT.md`](W2_S7_REPORT.md), [`W2_S8_REPORT.md`](W2_S8_REPORT.md).

## 4. Итоговые документы релизов и спецификации

- [`DECISIONS.md`](DECISIONS.md) — зафиксированные проектные решения.
- [`FINAL_RELEASE_READINESS.md`](FINAL_RELEASE_READINESS.md), [`FINAL_RELEASE_READINESS_REPORT.md`](FINAL_RELEASE_READINESS_REPORT.md), [`RELEASE_2_6_0_FINAL_CHECKLIST.md`](RELEASE_2_6_0_FINAL_CHECKLIST.md), [`WEB_RELEASE_READINESS.md`](WEB_RELEASE_READINESS.md).
- [`VIDEO_STUDIO_2_0.md`](VIDEO_STUDIO_2_0.md), [`PROFESSIONAL_COLOR_AUDIT.md`](PROFESSIONAL_COLOR_AUDIT.md).
