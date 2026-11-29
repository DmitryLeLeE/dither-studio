/* Landing page interactions: mobile menu and before/after sliders. */
(() => {
  "use strict";

  const mobile = document.querySelector(".nav-mobile");
  if (mobile) {
    document.addEventListener("click", (event) => {
      if (mobile.open && !mobile.contains(event.target)) {
        mobile.open = false;
      }
    });
    mobile.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mobile.open = false;
      });
    });
  }

  document.querySelectorAll(".ba-frame").forEach((frame) => {
    const range = frame.querySelector(".ba-range");
    if (!range) return;
    const update = () => {
      const value = Number(range.value);
      const safe = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 50;
      frame.style.setProperty("--ba", `${safe}%`);
      range.setAttribute("aria-valuetext", `${Math.round(safe)}% результата`);
    };
    range.addEventListener("input", update);
    range.addEventListener("change", update);
    update();
  });
})();
