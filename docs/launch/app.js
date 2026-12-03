
(function () {
  'use strict';
  var frame = null, panes = [], tabs = [];

  function setRatio(ratio) {
    if (!frame) return;
    var clamped = Math.max(0, Math.min(100, ratio));
    var after = frame.querySelector('.ba-after');
    var handle = frame.querySelector('[data-handle]');
    after.style.clipPath = 'inset(0 0 0 ' + clamped + '%)';
    handle.style.left = clamped + '%';
    frame.setAttribute('aria-valuenow', String(Math.round(clamped)));
  }

  function ratioFromEvent(event) {
    var rect = frame.getBoundingClientRect();
    var x = (event.touches ? event.touches[0].clientX : event.clientX) - rect.left;
    return (x / rect.width) * 100;
  }

  function wireFrame(node) {
    frame = node;
    var dragging = false;
    function down(event) { dragging = true; setRatio(ratioFromEvent(event)); event.preventDefault(); }
    function move(event) { if (dragging) setRatio(ratioFromEvent(event)); }
    function up() { dragging = false; }
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    node.addEventListener('touchstart', down, { passive: false });
    node.addEventListener('touchmove', move, { passive: true });
    node.addEventListener('keydown', function (event) {
      var state = Number(node.getAttribute('aria-valuenow')) || 52;
      if (event.key === 'ArrowLeft') { setRatio(state - 4); event.preventDefault(); }
      if (event.key === 'ArrowRight') { setRatio(state + 4); event.preventDefault(); }
    });
    setRatio(52);
  }

  function activate(name) {
    panes.forEach(function (pane) {
      pane.classList.toggle('is-active', pane.getAttribute('data-pane') === name);
    });
    tabs.forEach(function (tab) {
      var on = tab.getAttribute('data-pair') === name;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var active = document.querySelector('.ba-pane.is-active [data-slider]');
    if (active) wireFrame(active);
  }

  document.addEventListener('DOMContentLoaded', function () {
    panes = Array.prototype.slice.call(document.querySelectorAll('.ba-pane'));
    tabs = Array.prototype.slice.call(document.querySelectorAll('.ba-tab'));
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { activate(tab.getAttribute('data-pair')); });
    });
    var first = document.querySelector('.ba-pane [data-slider]');
    if (first) wireFrame(first);
  });
})();
