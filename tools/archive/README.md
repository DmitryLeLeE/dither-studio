# Архив исторических и одноразовых скриптов (`tools/archive/`)

Здесь хранятся одноразовые приёмочные, миграционные и устаревшие QA-скрипты прошлых этапов (`2.3`, `2.5`, `2.6`, `W2`, `D1.x`, `E1`). Они не участвуют в `.github/workflows/ci.yml` и `package.json`, но сохранены как часть доказательной базы прошлых релизов.

## Состав архива

- **Одноразовые этапы Node/CDP:** `browser_d1_3_check.cjs`, `browser_d1_4_qa.cjs`, `browser_e1_qa.cjs`, `browser_launch_qa.cjs`.
- **Этапные приёмки 2.5 / 2.6 / UX:** `web_2_5_check.py`, `web_2_5_gallery.py`, `web_2_5_gate.py`, `web_2_6_final_look_palette.py`, `web_2_6_final_mask_project.py`, `web_2_6_final_ui.py`, `web_2_6_gate.py`, `web_ux3_check.py`, `web_ux_final_check.py`.
- **Аудит 11 разрешений (используется по требованию):** `w2_ux_audit.py`.
- **Устаревшие / дублирующие:** `web_visual_states.py`, `web_qa_sweep.py`, `web_cache_check.py`.

## Где находятся актуальные инструменты

- Активные скрипты сборки, CI и браузерного QA: [`../`](../)
- Ежедневные команды разработчика: [`../../package.json`](../../package.json) и [`../../DEVELOPMENT.md`](../../DEVELOPMENT.md)
- Полный браузерный прогон: `npm run test:browser:full` ([`../run_browser_suite.py`](../run_browser_suite.py))
