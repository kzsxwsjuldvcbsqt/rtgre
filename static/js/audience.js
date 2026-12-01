window.Audience = (function () {
  const STORAGE_KEY = "audience_opt_out";
  const TRACKER_KEY = "umami.disabled";
  const source = document.currentScript;
  const VISITOR_KEY = source.dataset.visitorKey;
  const VISITOR_MONTHS = Number(source.dataset.visitorMonths);

  function randomId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }

  function expired(since, now) {
    const end = new Date(since);
    end.setMonth(end.getMonth() + VISITOR_MONTHS);
    return !(since <= now && now < end.getTime());
  }

  function visitor(now) {
    try {
      const stored = JSON.parse(localStorage.getItem(VISITOR_KEY));
      if (
        stored &&
        typeof stored.id === "string" &&
        typeof stored.since === "number" &&
        !expired(stored.since, now)
      )
        return stored.id;
      const fresh = { id: randomId(), since: now };
      localStorage.setItem(VISITOR_KEY, JSON.stringify(fresh));
      return fresh.id;
    } catch (error) {
      return null;
    }
  }

  function refused() {
    try {
      return localStorage.getItem(STORAGE_KEY) === "1";
    } catch (error) {
      return false;
    }
  }

  function choose(counted) {
    try {
      if (counted) {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(TRACKER_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, "1");
        localStorage.setItem(TRACKER_KEY, "1");
        localStorage.removeItem(VISITOR_KEY);
      }
    } catch (error) {
      return;
    }
  }

  function measured(hostname) {
    return !refused() && hostname === source.dataset.domain;
  }

  if (measured(window.location.hostname)) {
    const tracker = document.createElement("script");
    tracker.defer = true;
    tracker.src = source.dataset.tracker;
    tracker.dataset.websiteId = source.dataset.websiteId;
    tracker.dataset.excludeHash = "true";
    const id = visitor(Date.now());
    if (id) tracker.dataset.distinctId = id;
    document.head.appendChild(tracker);
  }

  return { refused: refused, choose: choose, measured: measured };
})();

AppUtils.onDOMReady(function () {
  document.querySelectorAll("[data-audience-choice]").forEach(function (group) {
    const options = Array.from(group.querySelectorAll("[data-value]"));

    function sync() {
      const choice = Audience.refused() ? "refused" : "counted";
      options.forEach(function (option) {
        option.setAttribute(
          "aria-pressed",
          option.dataset.value === choice ? "true" : "false",
        );
      });
    }

    group.addEventListener("click", function (event) {
      const option = event.target.closest("[data-value]");
      if (!option) return;
      Audience.choose(option.dataset.value === "counted");
      sync();
    });
    sync();
  });
});
