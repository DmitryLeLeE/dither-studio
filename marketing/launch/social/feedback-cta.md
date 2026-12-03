# CTA В«РћР±СЂР°С‚РЅР°СЏ СЃРІСЏР·СЊВ» вЂ” РіРѕС‚РѕРІС‹Рµ Р±Р»РѕРєРё РґР»СЏ СЃС‚СЂР°РЅРёС†С‹ РїСЂРѕРґСѓРєС‚Р° Рё README

Р”Р°С‚Р°: 03.12.2026. РљР°РЅР°Р» РѕРґРёРЅ вЂ” GitHub Issues Рё Discussions. Р’С‘СЂСЃС‚РєР° РёСЃРїРѕР»СЊР·СѓРµС‚ С‚РѕРєРµРЅС‹ РІРµР±-РїСЂРёР»РѕР¶РµРЅРёСЏ
(`docs/app/design.css`): СЂРѕР·Р° `#A62B58`, С‡РµСЂРЅРёР»Р° `#1F1519`, Р±СѓРјР°РіР° `#FCFAFB`, РїРѕР»Рµ `#F3EFF1`,
Р»РёРЅРёСЏ `#DCD1D6`, СЂР°РґРёСѓСЃ 9 px, С€СЂРёС„С‚ Segoe UI. Р’РЅРµС€РЅРёС… РєР°СЂС‚РёРЅРѕРє, С€СЂРёС„С‚РѕРІ Рё СЃРєСЂРёРїС‚РѕРІ РЅРµС‚.

РЎСЃС‹Р»РєРё СѓР¶Рµ РіРѕС‚РѕРІС‹ (С„РѕСЂРјС‹ Р»РµР¶Р°С‚ РІ `.github/ISSUE_TEMPLATE/`):

| РљСѓРґР° | URL |
|---|---|
| РѕС€РёР±РєР° | `https://github.com/DmitryLeLeE/dither-studio/issues/new?template=bug_report.yml` |
| РёРґРµСЏ | `https://github.com/DmitryLeLeE/dither-studio/issues/new?template=feature_request.yml` |
| РІРїРµС‡Р°С‚Р»РµРЅРёРµ | `https://github.com/DmitryLeLeE/dither-studio/issues/new?template=general_feedback.yml` |
| РёРЅС‚РµСЂС„РµР№СЃ | `https://github.com/DmitryLeLeE/dither-studio/issues/new?template=ux_suggestion.yml` |
| РІСЃРµ С„РѕСЂРјС‹ | `https://github.com/DmitryLeLeE/dither-studio/issues/new/choose` |

> **Р’Р°Р¶РЅРѕ:** `README.md` Рё `docs/index.html` РІ СЌС‚РѕР№ Р·Р°РґР°С‡Рµ РЅРµ РїСЂР°РІСЏС‚СЃСЏ. Р‘Р»РѕРєРё РЅРёР¶Рµ вЂ” Р·Р°РіРѕС‚РѕРІРєРё,
> РёС… РІСЃС‚Р°РІР»СЏРµС‚ РІР»Р°РґРµР»РµС† СЌС‚РёС… С„Р°Р№Р»РѕРІ.

---

## 1. HTML-Р±Р»РѕРє РґР»СЏ СЃС‚СЂР°РЅРёС†С‹ РїСЂРѕРґСѓРєС‚Р°

Р’СЃС‚Р°РІР»СЏС‚СЊ РІ `docs/index.html` РїРµСЂРµРґ С„СѓС‚РµСЂРѕРј. РЎС‚РёР»Рё РІРЅСѓС‚СЂРё Р±Р»РѕРєР° СЃ РїСЂРµС„РёРєСЃРѕРј `dsf-`, РїРѕСЌС‚РѕРјСѓ РЅРёС‡РµРіРѕ
РІ СЃСѓС‰РµСЃС‚РІСѓСЋС‰РµР№ РІС‘СЂСЃС‚РєРµ РЅРµ Р»РѕРјР°СЋС‚; РїСЂРё Р¶РµР»Р°РЅРёРё `<style>` РјРѕР¶РЅРѕ РїРµСЂРµРЅРµСЃС‚Рё РІ РѕР±С‰РёР№ CSS.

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
  <h2 id="dsf-title">Р Р°СЃСЃРєР°Р¶РёС‚Рµ, С‡С‚Рѕ РїРѕР»СѓС‡РёР»РѕСЃСЊ Рё С‡С‚Рѕ РјРµС€Р°РµС‚</h2>
  <p class="dsf-lead">РћР±СЂР°С‚РЅР°СЏ СЃРІСЏР·СЊ РёРґС‘С‚ РІ GitHub Issues вЂ” Р±РµР· С„РѕСЂРј СЃ РїРѕС‡С‚РѕР№ Рё Р±РµР· С‚СЂРµРєРµСЂРѕРІ.
    РќСѓР¶РµРЅ С‚РѕР»СЊРєРѕ Р°РєРєР°СѓРЅС‚ GitHub. РџРёС€РёС‚Рµ РїРѕ-СЂСѓСЃСЃРєРё РёР»Рё РїРѕ-Р°РЅРіР»РёР№СЃРєРё.</p>
  <ul>
    <li>
      <a class="dsf-btn dsf-btn--primary" href="https://github.com/DmitryLeLeE/dither-studio/issues/new?template=bug_report.yml">РЎРѕРѕР±С‰РёС‚СЊ РѕР± РѕС€РёР±РєРµ</a>
      <span class="dsf-hint">РЁР°РіРё, РІРµСЂСЃРёСЏ, С‡С‚Рѕ РѕР¶РёРґР°Р»Рё Рё С‡С‚Рѕ РІС‹С€Р»Рѕ</span>
    </li>
    <li>
      <a class="dsf-btn" href="https://github.com/DmitryLeLeE/dither-studio/issues/new?template=ux_suggestion.yml">Р—Р°РјРµС‡Р°РЅРёРµ РїРѕ РёРЅС‚РµСЂС„РµР№СЃСѓ</a>
      <span class="dsf-hint">Р“РґРµ РЅРµСѓРґРѕР±РЅРѕ Рё РєР°Рє РІС‹ РѕР¶РёРґР°Р»Рё</span>
    </li>
    <li>
      <a class="dsf-btn" href="https://github.com/DmitryLeLeE/dither-studio/issues/new?template=feature_request.yml">РРґРµСЏ РёР»Рё РІРѕР·РјРѕР¶РЅРѕСЃС‚СЊ</a>
      <span class="dsf-hint">РљР°РєСѓСЋ Р·Р°РґР°С‡Сѓ СЌС‚Рѕ СЂРµС€Р°РµС‚</span>
    </li>
    <li>
      <a class="dsf-btn" href="https://github.com/DmitryLeLeE/dither-studio/issues/new?template=general_feedback.yml">РџСЂРѕСЃС‚Рѕ РІРїРµС‡Р°С‚Р»РµРЅРёРµ</a>
      <span class="dsf-hint">РџРµСЂРІРѕРµ РІРїРµС‡Р°С‚Р»РµРЅРёРµ, С‡С‚Рѕ РїРѕРЅСЂР°РІРёР»РѕСЃСЊ, С‡С‚Рѕ РЅРµС‚</span>
    </li>
  </ul>
  <p class="dsf-note">РРјСЏ, РїРѕС‡С‚Р° Рё С‚РµР»РµС„РѕРЅ РЅРµ РЅСѓР¶РЅС‹ вЂ” РѕС‚РІРµС‚ РїРѕСЏРІРёС‚СЃСЏ РІ СЃР°РјРѕРј issue.
    РќРµ РїСЂРёРєР»Р°РґС‹РІР°Р№С‚Рµ С‡СѓР¶РёРµ Рё РєРѕРЅС„РёРґРµРЅС†РёР°Р»СЊРЅС‹Рµ РёР·РѕР±СЂР°Р¶РµРЅРёСЏ: РІР°С€Рё С„Р°Р№Р»С‹ Рё С‚Р°Рє РЅРµ РїРѕРєРёРґР°СЋС‚ Р±СЂР°СѓР·РµСЂ.</p>
</section>
```

**РђРЅРіР»РёР№СЃРєР°СЏ РІРµСЂСЃРёСЏ Р±Р»РѕРєР°** вЂ” С‚РѕС‚ Р¶Рµ РєРѕРґ, Р·Р°РјРµРЅРёС‚СЊ С‚РµРєСЃС‚С‹:

- `h2`: `Tell us what worked and what got in the way`
- `p.dsf-lead`: `Feedback goes to GitHub Issues вЂ” no email forms, no trackers. A GitHub account is
  the only thing you need. Russian and English are both fine.`
- РєРЅРѕРїРєРё: `Report a bug` В· `Interface feedback` В· `Feature idea` В· `General feedback`
- РїРѕРґРїРёСЃРё: `Steps, version, expected and actual` В· `Where it felt wrong and what you expected` В·
  `What problem it solves` В· `First impression, what you liked and what you did not`
- `p.dsf-note`: `No name, email or phone needed вЂ” the reply stays in the issue. Please do not attach
  other people's or confidential images: your files never leave the browser anyway.`

---

## 2. Р’Р°СЂРёР°РЅС‚ РґР»СЏ README (markdown)

Р’СЃС‚Р°РІР»СЏС‚СЊ РІ `README.md` РѕС‚РґРµР»СЊРЅС‹Рј СЂР°Р·РґРµР»РѕРј РїРѕСЃР»Рµ В«РЎРєР°С‡Р°С‚СЊВ». РќРѕР»СЊ РєР°СЂС‚РёРЅРѕРє, СЃСЃС‹Р»РєРё РїСЂСЏРјС‹Рµ.

```markdown
## РћР±СЂР°С‚РЅР°СЏ СЃРІСЏР·СЊ / Feedback

РћС€РёР±РєРё, РёРґРµРё Рё Р·Р°РјРµС‡Р°РЅРёСЏ РїРѕ РёРЅС‚РµСЂС„РµР№СЃСѓ вЂ” РІ Issues. РќСѓР¶РµРЅ С‚РѕР»СЊРєРѕ Р°РєРєР°СѓРЅС‚ GitHub; РїРѕС‡С‚Сѓ Рё С‚РµР»РµС„РѕРЅ
РЅРµ СЃРїСЂР°С€РёРІР°РµРј, С„Р°Р№Р»С‹ РѕСЃС‚Р°СЋС‚СЃСЏ РІ Р±СЂР°СѓР·РµСЂРµ.

- [РЎРѕРѕР±С‰РёС‚СЊ РѕР± РѕС€РёР±РєРµ](https://github.com/DmitryLeLeE/dither-studio/issues/new?template=bug_report.yml)
- [Р—Р°РјРµС‡Р°РЅРёРµ РїРѕ РёРЅС‚РµСЂС„РµР№СЃСѓ](https://github.com/DmitryLeLeE/dither-studio/issues/new?template=ux_suggestion.yml)
- [РРґРµСЏ РёР»Рё РІРѕР·РјРѕР¶РЅРѕСЃС‚СЊ](https://github.com/DmitryLeLeE/dither-studio/issues/new?template=feature_request.yml)
- [РћР±С‰РµРµ РІРїРµС‡Р°С‚Р»РµРЅРёРµ](https://github.com/DmitryLeLeE/dither-studio/issues/new?template=general_feedback.yml)

Bugs and ideas go to Issues вЂ” a GitHub account is the only requirement. No email forms, no trackers.
```

РћРґРЅРѕСЃС‚СЂРѕС‡РЅС‹Р№ РІР°СЂРёР°РЅС‚ РґР»СЏ С€Р°РїРєРё README (РµСЃР»Рё СЂР°Р·РґРµР» РЅРµ РЅСѓР¶РµРЅ):

```markdown
**РћР±СЂР°С‚РЅР°СЏ СЃРІСЏР·СЊ:** [issues](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose) В·
**Feedback:** [GitHub Issues](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose)
```

---

## 3. РўРµРєСЃС‚С‹ RU/EN РґР»СЏ РїРѕРІС‚РѕСЂРЅРѕРіРѕ РёСЃРїРѕР»СЊР·РѕРІР°РЅРёСЏ

РљРѕСЂРѕС‚РєРёРµ С„РѕСЂРјСѓР»РёСЂРѕРІРєРё Р±РµР· РѕР±РµС‰Р°РЅРёР№ СЃСЂРѕРєРѕРІ, Р±РµР· В«open sourceВ» Рё Р±РµР· С‡РёСЃРµР» РїСЂРѕРёР·РІРѕРґРёС‚РµР»СЊРЅРѕСЃС‚Рё.

| РњРµСЃС‚Рѕ | RU | EN |
|---|---|---|
| Р—Р°РіРѕР»РѕРІРѕРє | Р Р°СЃСЃРєР°Р¶РёС‚Рµ, С‡С‚Рѕ РїРѕР»СѓС‡РёР»РѕСЃСЊ Рё С‡С‚Рѕ РјРµС€Р°РµС‚ | Tell us what worked and what got in the way |
| Р›РёРґ | РћР±СЂР°С‚РЅР°СЏ СЃРІСЏР·СЊ РёРґС‘С‚ РІ GitHub Issues: Р±РµР· С„РѕСЂРј СЃ РїРѕС‡С‚РѕР№, Р±РµР· С‚СЂРµРєРµСЂРѕРІ, РЅСѓР¶РµРЅ С‚РѕР»СЊРєРѕ Р°РєРєР°СѓРЅС‚ GitHub | Feedback goes to GitHub Issues: no email forms, no trackers, only a GitHub account |
| РљРЅРѕРїРєР° В«РѕС€РёР±РєР°В» | РЎРѕРѕР±С‰РёС‚СЊ РѕР± РѕС€РёР±РєРµ | Report a bug |
| РљРЅРѕРїРєР° В«РёРґРµСЏВ» | РРґРµСЏ РёР»Рё РІРѕР·РјРѕР¶РЅРѕСЃС‚СЊ | Feature idea |
| РљРЅРѕРїРєР° В«РІРїРµС‡Р°С‚Р»РµРЅРёРµВ» | РџСЂРѕСЃС‚Рѕ РІРїРµС‡Р°С‚Р»РµРЅРёРµ | General feedback |
| РљРЅРѕРїРєР° В«РёРЅС‚РµСЂС„РµР№СЃВ» | Р—Р°РјРµС‡Р°РЅРёРµ РїРѕ РёРЅС‚РµСЂС„РµР№СЃСѓ | Interface feedback |
| РџРѕРґРїРёСЃСЊ | РРјСЏ, РїРѕС‡С‚Р° Рё С‚РµР»РµС„РѕРЅ РЅРµ РЅСѓР¶РЅС‹ вЂ” РѕС‚РІРµС‚ РїРѕСЏРІРёС‚СЃСЏ РІ СЃР°РјРѕРј issue | No name, email or phone needed вЂ” the reply stays in the issue |
| РћРіСЂР°РЅРёС‡РµРЅРёРµ | РќРµ РїСЂРёРєР»Р°РґС‹РІР°Р№С‚Рµ С‡СѓР¶РёРµ Рё РєРѕРЅС„РёРґРµРЅС†РёР°Р»СЊРЅС‹Рµ РёР·РѕР±СЂР°Р¶РµРЅРёСЏ | Please do not attach other people's or confidential images |

Р”Р»СЏ РїРѕСЃС‚Р° РёР»Рё РїРёСЃСЊРјР° (РѕРґРЅР°-РґРІРµ СЃС‚СЂРѕРєРё, Р±РµР· СЃСЃС‹Р»РєРё РЅР° РґР°С‚С‹ СЂРµР»РёР·Р°):

- RU: В«РќР°С€Р»Рё РѕС€РёР±РєСѓ РёР»Рё РЅРµ С…РІР°С‚Р°РµС‚ С„СѓРЅРєС†РёРё вЂ” РЅР°РїРёС€РёС‚Рµ РІ Issues: РґРІРµ РјРёРЅСѓС‚С‹, Р±РµР· РїРѕС‡С‚С‹ Рё СЂРµРіРёСЃС‚СЂР°С†РёР№
  РїРѕРјРёРјРѕ GitHub. Р’РµСЂСЃРёРё: РІРµР± 2.0.0, Windows 1.1.0.В»
- EN: "Found a bug or missing a feature? Open an issue вЂ” two minutes, no email required, just GitHub.
  Web 2.0.0 and Windows 1.1.0."

Р”Р»СЏ РѕРїРёСЃР°РЅРёСЏ СЂРµР»РёР·Р°:

- RU: В«Р§С‚Рѕ РЅРµ СЂР°Р±РѕС‚Р°РµС‚ РёР»Рё С‡РµРіРѕ РЅРµ С…РІР°С‚Р°РµС‚ вЂ” [Issues](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose).
  РџСЂРёР»РѕР¶РёС‚Рµ РІРµСЂСЃРёСЋ (РІРµР± 2.0.0 / Windows 1.1.0) Рё С€Р°РіРё.В»
- EN: "Something broken or missing? [Open an issue](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose)
  with the version (web 2.0.0 / Windows 1.1.0) and steps."

---

## 4. РџСЂР°РІРёР»Р° РґР»СЏ СЌС‚РѕРіРѕ Р±Р»РѕРєР°

- РќРµ РѕР±РµС‰Р°С‚СЊ СЃСЂРѕРєРё Рё РІРµСЂСЃРёРё, РєРѕС‚РѕСЂС‹С… РЅРµС‚ РІ СЂРµРїРѕР·РёС‚РѕСЂРёРё: `2.0.1` вЂ” РЅРµ СЂРµР»РёР·.
- РќРµ РїРёСЃР°С‚СЊ В«open sourceВ»: Р»РёС†РµРЅР·РёСЏ РїСЂРѕРїСЂРёРµС‚Р°СЂРЅР°СЏ, С„РѕСЂРјСѓР»РёСЂРѕРІРєР° вЂ” В«source-availableВ».
- РќРµ РґРѕР±Р°РІР»СЏС‚СЊ РїРѕР»СЏ СЃ РїРѕС‡С‚РѕР№, РёРјРµРЅРµРј, С‚РµР»РµС„РѕРЅРѕРј Рё РЅРµ РїРѕРґРєР»СЋС‡Р°С‚СЊ СЃС‚РѕСЂРѕРЅРЅРёРµ С„РѕСЂРјС‹ Рё Р°РЅР°Р»РёС‚РёРєСѓ.
- РќРµ РѕР±РµС‰Р°С‚СЊ В«РѕС‚РІРµС‚РёРј Р·Р° С‡Р°СЃВ»: СЃСЂРѕРєРё Р¶РёРІСѓС‚ РІ `FEEDBACK_TRACKER.md` РєР°Рє РѕСЂРёРµРЅС‚РёСЂ РґР»СЏ РІР»Р°РґРµР»СЊС†Р°.
- РљРЅРѕРїРєРё вЂ” СЃСЃС‹Р»РєРё РЅР° РіРѕС‚РѕРІС‹Рµ С„РѕСЂРјС‹; РЅРµ РІРµСЃС‚Рё РЅР° РїСѓСЃС‚РѕР№ `issues/new` Р±РµР· С€Р°Р±Р»РѕРЅР°.
- РўР°Рї-С‚Р°СЂРіРµС‚ в‰Ґ 44 px РїРѕ РІС‹СЃРѕС‚Рµ, С„РѕРєСѓСЃ РІРёРґРёРјС‹Р№, РєРѕРЅС‚СЂР°СЃС‚ С‚РµРєСЃС‚Р° в‰Ґ 4.5:1 вЂ” РІ СЃРЅРёРїРїРµС‚Рµ СЌС‚Рѕ СѓР¶Рµ С‚Р°Рє.

## 5. Р§РµРє-Р»РёСЃС‚ РІРЅРµРґСЂРµРЅРёСЏ (РІР»Р°РґРµР»СЊС†Сѓ)

1. Р’СЃС‚Р°РІРёС‚СЊ Р±Р»РѕРє РёР· В§1 РІ `docs/index.html` РїРµСЂРµРґ С„СѓС‚РµСЂРѕРј, РїСЂРѕРІРµСЂРёС‚СЊ РЅР° 390 px Рё РЅР° РґРµСЃРєС‚РѕРїРµ.
2. Р”РѕР±Р°РІРёС‚СЊ СЂР°Р·РґРµР» РёР· В§2 РІ `README.md`.
3. РЎРѕР·РґР°С‚СЊ РјРµС‚РєРё РёР· `FEEDBACK_TRACKER.md` В§6 (`needs-triage`, `feedback`, `ux`, `web`, `windows`,
   `priority-p0вЂ¦p3`).
4. Р’РєР»СЋС‡РёС‚СЊ Discussions: Settings в†’ General в†’ Features в†’ **Discussions** (Р±РµР· СЌС‚РѕРіРѕ СЃСЃС‹Р»РєР° РёР·
   `config.yml` РІРµРґС‘С‚ РЅР° 404).
5. РћС‚РєСЂС‹С‚СЊ `issues/new/choose` Рё РїСЂРѕРІРµСЂРёС‚СЊ, С‡С‚Рѕ РІРёРґРЅС‹ С‡РµС‚С‹СЂРµ С„РѕСЂРјС‹ Рё С‚СЂРё РєРѕРЅС‚Р°РєС‚РЅС‹Рµ СЃСЃС‹Р»РєРё.

