# CTA «Обратная связь» — готовые блоки для страницы продукта и README

Дата: 03.12.2026. Канал один — GitHub Issues и Discussions. Вёрстка использует токены веб-приложения
(`docs/app/design.css`): роза `#A62B58`, чернила `#1F1519`, бумага `#FCFAFB`, поле `#F3EFF1`,
линия `#DCD1D6`, радиус 9 px, шрифт Segoe UI. Внешних картинок, шрифтов и скриптов нет.

Ссылки уже готовы (формы лежат в `.github/ISSUE_TEMPLATE/`):

| РљСѓРґР° | URL |
|---|---|
| РѕС€РёР±РєР° | `https://github.com/DmitryLeLeE/dither-studio/issues/new?template=bug_report.yml` |
| РёРґРµСЏ | `https://github.com/DmitryLeLeE/dither-studio/issues/new?template=feature_request.yml` |
| РІРїРµС‡Р°С‚Р»РµРЅРёРµ | `https://github.com/DmitryLeLeE/dither-studio/issues/new?template=general_feedback.yml` |
| интерфейс | `https://github.com/DmitryLeLeE/dither-studio/issues/new?template=ux_suggestion.yml` |
| все формы | `https://github.com/DmitryLeLeE/dither-studio/issues/new/choose` |

> **Важно:** `README.md` и `docs/index.html` в этой задаче не правятся. Блоки ниже — заготовки,
> их вставляет владелец этих файлов.

---

## 1. HTML-блок для страницы продукта

Вставлять в `docs/index.html` перед футером. Стили внутри блока с префиксом `dsf-`, поэтому ничего
в существующей вёрстке не ломают; при желании `<style>` можно перенести в общий CSS.

```html
<section class="dsf" aria-labelledby="dsf-title">
  <style>
    .dsf{--dsf-rose:#A62B58;--dsf-rose-hover:#B93A68;--dsf-ink:#1F1519;--dsf-paper:#FCFAFB;
      --dsf-field:#F3EFF1;--dsf-line:#DCD1D6;--dsf-muted:#5F4E56;
      font-family:"Segoe UI",system-ui,-apple-system,"Helvetica Neue",sans-serif;
      color:var(--dsf-ink);background:var(--dsf-paper);border:1px solid var(--dsf-line);
      border-radius:9px;padding:24px;max-width:760px;margin:40px auto;box-sizing:border-box}
    .dsf *{box-sizing:border-box}
    .dsf h2{margin:0 0 8px;font-size:18px;line-height:1.25;font-weight:600}
    .dsf p{margin:0 0 16px;font-size:14px;line-height:1.45}
    .dsf .dsf-lead{color:var(--dsf-muted)}
    .dsf ul{list-style:none;margin:0 0 16px;padding:0;display:grid;gap:10px}
    @media (min-width:640px){.dsf ul{grid-template-columns:1fr 1fr}}
    .dsf li{display:flex;flex-direction:column;gap:4px}
    .dsf a.dsf-btn{display:inline-block;padding:10px 14px;border-radius:9px;font-size:14px;
      font-weight:600;text-decoration:none;text-align:center;border:1px solid var(--dsf-line);
      background:var(--dsf-field);color:var(--dsf-ink);min-height:44px;line-height:22px}
    .dsf a.dsf-btn:hover{background:#EAE2E6}
    .dsf a.dsf-btn--primary{background:var(--dsf-rose);border-color:var(--dsf-rose);color:#fff}
    .dsf a.dsf-btn--primary:hover{background:var(--dsf-rose-hover);border-color:var(--dsf-rose-hover)}
    .dsf a.dsf-btn:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsf-paper),0 0 0 4px var(--dsf-rose)}
    .dsf .dsf-hint{font-size:12.5px;color:var(--dsf-muted);line-height:1.4}
    .dsf .dsf-note{font-size:12.5px;color:var(--dsf-muted);margin:0;line-height:1.45}
  </style>
  <h2 id="dsf-title">Расскажите, что получилось и что мешает</h2>
  <p class="dsf-lead">Обратная связь идёт в GitHub Issues — без форм с почтой и без трекеров.
    Нужен только аккаунт GitHub. Пишите по-русски или по-английски.</p>
  <ul>
    <li>
      <a class="dsf-btn dsf-btn--primary" href="https://github.com/DmitryLeLeE/dither-studio/issues/new?template=bug_report.yml">РЎРѕРѕР±С‰РёС‚СЊ РѕР± РѕС€РёР±РєРµ</a>
      <span class="dsf-hint">Шаги, версия, что ожидали и что вышло</span>
    </li>
    <li>
      <a class="dsf-btn" href="https://github.com/DmitryLeLeE/dither-studio/issues/new?template=ux_suggestion.yml">Замечание по интерфейсу</a>
      <span class="dsf-hint">Р“РґРµ РЅРµСѓРґРѕР±РЅРѕ Рё РєР°Рє РІС‹ РѕР¶РёРґР°Р»Рё</span>
    </li>
    <li>
      <a class="dsf-btn" href="https://github.com/DmitryLeLeE/dither-studio/issues/new?template=feature_request.yml">Идея или возможность</a>
      <span class="dsf-hint">Какую задачу это решает</span>
    </li>
    <li>
      <a class="dsf-btn" href="https://github.com/DmitryLeLeE/dither-studio/issues/new?template=general_feedback.yml">Просто впечатление</a>
      <span class="dsf-hint">Первое впечатление, что понравилось, что нет</span>
    </li>
  </ul>
  <p class="dsf-note">Имя, почта и телефон не нужны — ответ появится в самом issue.
    Не прикладывайте чужие и конфиденциальные изображения: ваши файлы и так не покидают браузер.</p>
</section>
```

**Английская версия блока** — тот же код, заменить тексты:

- `h2`: `Tell us what worked and what got in the way`
- `p.dsf-lead`: `Feedback goes to GitHub Issues — no email forms, no trackers. A GitHub account is
  the only thing you need. Russian and English are both fine.`
- РєРЅРѕРїРєРё: `Report a bug` В· `Interface feedback` В· `Feature idea` В· `General feedback`
- подписи: `Steps, version, expected and actual` · `Where it felt wrong and what you expected` ·
  `What problem it solves` В· `First impression, what you liked and what you did not`
- `p.dsf-note`: `No name, email or phone needed — the reply stays in the issue. Please do not attach
  other people's or confidential images: your files never leave the browser anyway.`

---

## 2. Вариант для README (markdown)

Вставлять в `README.md` отдельным разделом после «Скачать». Ноль картинок, ссылки прямые.

```markdown
## Обратная связь / Feedback

Ошибки, идеи и замечания по интерфейсу — в Issues. Нужен только аккаунт GitHub; почту и телефон
не спрашиваем, файлы остаются в браузере.

- [РЎРѕРѕР±С‰РёС‚СЊ РѕР± РѕС€РёР±РєРµ](https://github.com/DmitryLeLeE/dither-studio/issues/new?template=bug_report.yml)
- [Замечание по интерфейсу](https://github.com/DmitryLeLeE/dither-studio/issues/new?template=ux_suggestion.yml)
- [Идея или возможность](https://github.com/DmitryLeLeE/dither-studio/issues/new?template=feature_request.yml)
- [РћР±С‰РµРµ РІРїРµС‡Р°С‚Р»РµРЅРёРµ](https://github.com/DmitryLeLeE/dither-studio/issues/new?template=general_feedback.yml)

Bugs and ideas go to Issues — a GitHub account is the only requirement. No email forms, no trackers.
```

Однострочный вариант для шапки README (если раздел не нужен):

```markdown
**Обратная связь:** [issues](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose) ·
**Feedback:** [GitHub Issues](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose)
```

---

## 3. Тексты RU/EN для повторного использования

Короткие формулировки без обещаний сроков, без «open source» и без чисел производительности.

| Место | RU | EN |
|---|---|---|
| Заголовок | Расскажите, что получилось и что мешает | Tell us what worked and what got in the way |
| Лид | Обратная связь идёт в GitHub Issues: без форм с почтой, без трекеров, нужен только аккаунт GitHub | Feedback goes to GitHub Issues: no email forms, no trackers, only a GitHub account |
| РљРЅРѕРїРєР° В«РѕС€РёР±РєР°В» | РЎРѕРѕР±С‰РёС‚СЊ РѕР± РѕС€РёР±РєРµ | Report a bug |
| Кнопка «идея» | Идея или возможность | Feature idea |
| Кнопка «впечатление» | Просто впечатление | General feedback |
| Кнопка «интерфейс» | Замечание по интерфейсу | Interface feedback |
| Подпись | Имя, почта и телефон не нужны — ответ появится в самом issue | No name, email or phone needed — the reply stays in the issue |
| Ограничение | Не прикладывайте чужие и конфиденциальные изображения | Please do not attach other people's or confidential images |

Для поста или письма (одна-две строки, без ссылки на даты релиза):

- RU: «Нашли ошибку или не хватает функции — напишите в Issues: две минуты, без почты и регистраций
  помимо GitHub. Версии: веб 2.0.0, Windows 1.1.0.»
- EN: "Found a bug or missing a feature? Open an issue — two minutes, no email required, just GitHub.
  Web 2.0.0 and Windows 1.1.0."

Для описания релиза:

- RU: «Что не работает или чего не хватает — [Issues](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose).
  Приложите версию (веб 2.0.0 / Windows 1.1.0) и шаги.»
- EN: "Something broken or missing? [Open an issue](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose)
  with the version (web 2.0.0 / Windows 1.1.0) and steps."

---

## 4. Правила для этого блока

- Не обещать сроки и версии, которых нет в репозитории: `2.0.1` — не релиз.
- Не писать «open source»: лицензия проприетарная, формулировка — «source-available».
- Не добавлять поля с почтой, именем, телефоном и не подключать сторонние формы и аналитику.
- Не обещать «ответим за час»: сроки живут в `FEEDBACK_TRACKER.md` как ориентир для владельца.
- Кнопки — ссылки на готовые формы; не вести на пустой `issues/new` без шаблона.
- Тап-таргет ≥ 44 px по высоте, фокус видимый, контраст текста ≥ 4.5:1 — в сниппете это уже так.

## 5. Чек-лист внедрения (владельцу)

1. Вставить блок из §1 в `docs/index.html` перед футером, проверить на 390 px и на десктопе.
2. Добавить раздел из §2 в `README.md`.
3. РЎРѕР·РґР°С‚СЊ РјРµС‚РєРё РёР· `FEEDBACK_TRACKER.md` В§6 (`needs-triage`, `feedback`, `ux`, `web`, `windows`,
   `priority-p0…p3`).
4. Включить Discussions: Settings → General → Features → **Discussions** (без этого ссылка из
   `config.yml` РІРµРґС‘С‚ РЅР° 404).
5. Открыть `issues/new/choose` и проверить, что видны четыре формы и три контактные ссылки.

