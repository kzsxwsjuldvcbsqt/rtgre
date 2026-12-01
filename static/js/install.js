(function () {
  let offer = null;
  let show = function () {};

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    offer = event;
    show();
  });

  AppUtils.onDOMReady(function () {
    const row = document.querySelector("[data-install]");
    if (!row) return;
    const button = row.querySelector("[data-install-button]");
    const help = row.querySelector("[data-install-help]");

    function installed() {
      offer = null;
      button.hidden = true;
      help.textContent = help.dataset.installed;
    }

    show = function () {
      button.hidden = offer === null;
    };

    button.addEventListener("click", function () {
      if (!offer) return;
      const asked = offer;
      offer = null;
      show();
      asked.prompt();
    });
    window.addEventListener("appinstalled", installed);

    if (
      window.matchMedia(row.dataset.installedQuery).matches ||
      navigator.standalone === true
    )
      installed();
    else show();
  });
})();
