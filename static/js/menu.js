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
  const flyouts = [];
  document.querySelectorAll("[data-flyout]").forEach((flyout) => {
    const toggle = flyout.querySelector("[aria-controls]");
    const panel = document.getElementById(toggle.getAttribute("aria-controls"));
    const closeDelay = parseInt(flyout.dataset.closeDelay, 10);
    let pinned = false;
    let closing = null;

    const floating = () => getComputedStyle(panel).position === "fixed";
    const opened = () => flyout.classList.contains("is-open");

    function show(pin) {
      clearTimeout(closing);
      pinned = pinned || pin;
      if (floating())
        flyouts.forEach((other) => {
          if (other !== hide) other();
        });
      flyout.classList.add("is-open");
      toggle.setAttribute("aria-expanded", "true");
      panel.style.removeProperty("--flyout-shift");
      if (!floating()) return;
      const overflow =
        panel.getBoundingClientRect().bottom - window.innerHeight;
      if (overflow > 0)
        panel.style.setProperty("--flyout-shift", overflow + "px");
    }

    function hide() {
      clearTimeout(closing);
      pinned = false;
      flyout.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
    }

    flyouts.push(hide);
    flyout.addEventListener("mouseenter", () => {
      if (floating()) show(false);
    });
    flyout.addEventListener("mouseleave", () => {
      if (!floating() || pinned) return;
      clearTimeout(closing);
      closing = setTimeout(hide, closeDelay);
    });
    toggle.addEventListener("click", () => {
      if (floating()) show(true);
      else if (opened()) hide();
      else show(false);
    });
    flyout.addEventListener("focusout", (event) => {
      if (
        floating() &&
        event.relatedTarget &&
        !flyout.contains(event.relatedTarget)
      )
        hide();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !opened()) return;
      const focused = flyout.contains(document.activeElement);
      hide();
      if (focused) toggle.focus();
    });
    document.addEventListener("click", (event) => {
      if (floating() && !flyout.contains(event.target)) hide();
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
