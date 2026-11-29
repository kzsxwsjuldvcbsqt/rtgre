(function () {
  function closeExcept(current) {
    document.querySelectorAll("details.menu[open]").forEach((menu) => {
      if (menu !== current) menu.open = false;
    });
  }
  document.addEventListener("click", (event) => {
    const item = event.target.closest(".menu-list button, .menu-list a");
    if (item) {
      const owner = item.closest("details.menu");
      if (owner) owner.open = false;
      return;
    }
    closeExcept(event.target.closest("details.menu"));
  });
  document.querySelectorAll("[data-flyout]").forEach((flyout) => {
    const toggle = flyout.querySelector("[aria-controls]");
    const panel = document.getElementById(toggle.getAttribute("aria-controls"));

    function set(open) {
      flyout.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      panel.style.removeProperty("--flyout-shift");
      if (!open) return;
      const overflow =
        panel.getBoundingClientRect().bottom - window.innerHeight;
      if (overflow > 0)
        panel.style.setProperty("--flyout-shift", overflow + "px");
    }

    flyout.addEventListener("mouseenter", () => set(true));
    flyout.addEventListener("mouseleave", () => set(false));
    toggle.addEventListener("click", () => set(true));
    flyout.addEventListener("focusout", (event) => {
      if (!flyout.contains(event.relatedTarget)) set(false);
    });
    flyout.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      set(false);
      toggle.focus();
    });
    document.addEventListener("click", (event) => {
      if (!flyout.contains(event.target)) set(false);
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const open = document.querySelector("details.menu[open]");
    if (!open) return;
    open.open = false;
    const summary = open.querySelector("summary");
    if (summary) summary.focus();
  });
})();
