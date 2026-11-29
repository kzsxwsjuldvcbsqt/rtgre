(function () {
  if (!("serviceWorker" in navigator)) return;
  const worker = document.currentScript.dataset.worker;

  function withoutHash(address) {
    return address.split("#")[0];
  }

  navigator.serviceWorker
    .register(worker)
    .then(function () {
      return navigator.serviceWorker.ready;
    })
    .then(function (registration) {
      const pages = Array.from(
        document.querySelectorAll(".nav-menu a[href], .app-nav-foot a[href]"),
        function (link) {
          return withoutHash(link.href);
        },
      );
      pages.push(withoutHash(location.href));
      registration.active.postMessage({ warm: Array.from(new Set(pages)) });
    })
    .catch(function () {});
})();
