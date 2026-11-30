# -*- coding: utf-8 -*-
"""Синхронизация двух копий параметров: инспектор и раскрытый слой."""
import io

path = r'E:\WORK\Studio\docs\app\app.js'
text = io.open(path, encoding='utf-8').read()

old = """  function commitParam() {
    pushHistory();
    refreshPresetState();
    scheduleRender('commit');
  }"""

new = """  function commitParam() {
    pushHistory();
    refreshPresetState();
    // Параметры одного шага видны в двух местах: в инспекторе и в раскрытом
    // слое списка. После правки обновляем вторую копию, чтобы числа не врали.
    syncParamCopies();
    scheduleRender('commit');
  }

  function syncParamCopies() {
    if (state.inspectorMode && !state.syncingParams) {
      state.syncingParams = true;
      try {
        renderParams();
      } finally {
        state.syncingParams = false;
      }
    }
    if (state.expandedStep && !state.syncingParams) {
      state.syncingParams = true;
      try {
        renderPipelineList();
      } finally {
        state.syncingParams = false;
      }
    }
  }"""

assert text.count(old) == 1
io.open(path, 'w', encoding='utf-8', newline='\n').write(text.replace(old, new))
print('синхронизация копий параметров добавлена')
