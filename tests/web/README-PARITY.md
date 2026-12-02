# Фикстуры паритета desktop ↔ web

`desktop-effects.json` и `desktop-presets.json` — снимок Python-движка:

- `EFFECTS` — ключи, вид параметра, значение по умолчанию, границы и варианты
  выбора для всех 32 эффектов Windows-сборки;
- `BUILTIN_PRESETS` — названия и шаги всех 20 пресетов.

`parity.test.cjs` сравнивает с ними `docs/app/algorithms.js` и блок `PRESETS`
из `docs/app/app.js`. Если параметр переименован, удалён или изменён его
диапазон, тест падает — это защита от того, что `.dstudio`, записанный в
браузере, перестанет открываться в Windows-версии.

Обновлять фикстуры **только после осознанного изменения desktop-модели**:
сначала меняются `ditherstudio/core/effects.py` / `presets.py`, затем
фикстуры, затем web-код. Команда из корня репозитория:

```powershell
.\.venv\Scripts\python.exe -c @"
import json
from pathlib import Path
from ditherstudio.core.effects import EFFECTS
from ditherstudio.core.presets import BUILTIN_PRESETS

effects = {}
for key, effect in EFFECTS.items():
    effects[key] = {
        'params': [
            {
                'key': param.key,
                'kind': param.kind,
                'default': param.default,
                'minimum': param.minimum,
                'maximum': param.maximum,
                'choices': [choice[0] for choice in param.choices],
            }
            for param in effect.params
        ]
    }

presets = {
    preset.key: {
        'name': preset.name,
        'steps': [
            {'effect': step['effect'], 'params': step.get('params', {})}
            for step in preset.steps
        ],
    }
    for preset in BUILTIN_PRESETS
}

Path('tests/web/desktop-effects.json').write_text(
    json.dumps(effects, ensure_ascii=False, indent=1), encoding='utf-8'
)
Path('tests/web/desktop-presets.json').write_text(
    json.dumps(presets, ensure_ascii=False, indent=1), encoding='utf-8'
)
"@
```

## Эффекты только для веба

Веб-версия может опережать desktop. Такой эффект обязан:

1. иметь `webOnly: true` в `docs/app/algorithms.js`;
2. быть вписан в `tests/web/web-only-effects.json` — это контракт, а не «забыли»;
3. получить метку «веб» в интерфейсе и предупреждение при сохранении проекта.

`parity.test.cjs` проверяет три вещи: каждый эффект desktop есть в web; список
web-only совпадает с фактическим набором лишних эффектов; все они помечены.
Сейчас в списке два эффекта: `pattern.chars` («Печать символами») и
`pattern.crosshatch` («Штриховка»).

Тест:

```powershell
node tests\web\parity.test.cjs
node tests\web\pattern.test.cjs
```

Фикстуры не содержат секретов и изображений — только схему параметров.
