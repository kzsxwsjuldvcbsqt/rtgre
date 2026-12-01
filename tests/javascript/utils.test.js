const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const context = {
  URLSearchParams,
  Intl,
  document: { readyState: "loading", addEventListener() {} },
};
vm.createContext(context);
vm.runInContext(fs.readFileSync("static/js/utils.js", "utf8"), context);
const utils = context.AppUtils;

test("French and decimal grades are parsed completely", () => {
  for (const [input, expected] of [
    ["12,5", 12.5],
    ["12.5", 12.5],
    ["0", 0],
    ["20", 20],
    ["12abc", null],
    ["12,5,6", null],
    ["21", null],
    ["", null],
    [" ", null],
    [true, null],
    [[], null],
    [Infinity, null],
  ]) {
    assert.equal(utils.parseGrade(input, 0, 20), expected, String(input));
  }
  assert.equal(utils.parseGrade("75,5", 0, 100), 75.5);
});

test("malformed fragments cannot interrupt initialization", () => {
  assert.equal(utils.parseHash("#search=%").search, "%");
  assert.equal(utils.parseHash("#search=a%3Db").search, "a=b");
  assert.equal(
    utils.parseHash("#search=cours+communs").search,
    "cours communs",
  );
  assert.equal(Object.getPrototypeOf(utils.parseHash("#__proto__=x")), null);
});

test("fragments and configurable labels round trip", () => {
  const state = { view: "week", search: "réseau & cloud = test" };
  assert.equal(utils.parseHash(utils.buildHash(state)).search, state.search);
  assert.equal(
    utils.formatText("Note / {maximum}", { maximum: 100 }),
    "Note / 100",
  );
});

const limits = { daysMax: 13, weeksMax: 8 };

function relative(date, today) {
  const result = utils.relativeDay(date, today, limits);
  return [result.value, result.unit];
}

test("delays switch from days to weeks to months", () => {
  assert.deepEqual(relative("2026-11-15", "2026-11-15"), [0, "day"]);
  assert.deepEqual(relative("2026-11-16", "2026-11-15"), [1, "day"]);
  assert.deepEqual(relative("2026-11-28", "2026-11-15"), [13, "day"]);
  assert.deepEqual(relative("2026-11-29", "2026-11-15"), [2, "week"]);
  assert.deepEqual(relative("2027-01-10", "2026-11-15"), [8, "week"]);
  assert.deepEqual(relative("2027-02-01", "2026-11-15"), [3, "month"]);
  assert.deepEqual(relative("2026-11-10", "2026-11-15"), [-5, "day"]);
});

test("delays cross month and year boundaries by calendar day", () => {
  assert.deepEqual(relative("2026-12-01", "2026-11-30"), [1, "day"]);
  assert.deepEqual(relative("2027-01-01", "2026-12-31"), [1, "day"]);
});

test("delays are worded in the site language", () => {
  assert.equal(
    utils.formatRelativeDay({ value: 1, unit: "day" }, "fr"),
    "demain",
  );
  assert.equal(
    utils.formatRelativeDay({ value: 10, unit: "day" }, "fr"),
    "dans 10 jours",
  );
  assert.equal(
    utils.formatRelativeDay({ value: 3, unit: "week" }, "fr"),
    "dans 3 semaines",
  );
  assert.equal(
    utils.formatRelativeDay({ value: -2, unit: "day" }, "fr"),
    "avant-hier",
  );
});

test("search text ignores case, accents and extra spaces", () => {
  assert.equal(utils.normalizeSearch("  SAÉ501   Projet "), "sae501 projet");
  assert.equal(utils.normalizeSearch(""), "");
});

test("data age is counted in whole hours", () => {
  const built = "2026-11-18T08:00:00+01:00";
  assert.equal(
    utils.hoursSince(built, Date.parse("2026-11-18T08:59:59+01:00")),
    0,
  );
  assert.equal(
    utils.hoursSince(built, Date.parse("2026-11-18T20:00:00+01:00")),
    12,
  );
  assert.equal(
    utils.hoursSince(built, Date.parse("2026-11-19T09:30:00+01:00")),
    25,
  );
});

test("a pressed control must be usable", () => {
  let clicks = 0;
  const button = { disabled: false, hidden: false, click: () => clicks++ };
  assert.equal(utils.press(button), true);
  assert.equal(utils.press({ ...button, disabled: true }), false);
  assert.equal(utils.press({ ...button, hidden: true }), false);
  assert.equal(utils.press(null), false);
  assert.equal(clicks, 1);
});

test("data freshness is worded in minutes, then in hours", () => {
  const built = "2026-11-18T08:00:00+01:00";
  const at = (time) => Date.parse("2026-11-18T" + time + "+01:00");
  assert.equal(utils.age(built, at("08:00:59")), null);
  assert.deepEqual(
    { ...utils.age(built, at("08:04:10")) },
    {
      value: 4,
      unit: "minute",
    },
  );
  assert.deepEqual(
    { ...utils.age(built, at("08:59:59")) },
    {
      value: 59,
      unit: "minute",
    },
  );
  assert.deepEqual(
    { ...utils.age(built, at("10:30:00")) },
    {
      value: 2,
      unit: "hour",
    },
  );
});

function runningPage(start) {
  const page = {
    handlers: {},
    timers: [],
    now: start,
    line: null,
    published: null,
    requests: [],
    reloads: 0,
    focused: null,
    opened: null,
    session: new Map(),
  };
  const line = { dataset: {}, textContent: "" };
  line.dataset.fresh = new Date(start).toISOString();
  line.dataset.label = "Données à jour {delay}";
  line.dataset.labelNow = "Données à jour à l'instant";
  page.line = line;
  const sandbox = {
    URLSearchParams,
    Intl,
    Event: class {},
    Date: class extends Date {
      static now() {
        return page.now;
      }
    },
    setTimeout: (callback, delay) => page.timers.push({ callback, delay }),
    clearTimeout() {},
    addEventListener: (type, handler) => (page.handlers[type] = handler),
    location: { reload: () => page.reloads++ },
    sessionStorage: {
      getItem: (key) => (page.session.has(key) ? page.session.get(key) : null),
      setItem: (key, value) => page.session.set(key, value),
    },
    fetch: (address, options) => {
      page.requests.push([address, options.cache]);
      return Promise.resolve({
        ok: page.published !== null,
        json: () => ({ generated: page.published }),
      });
    },
    document: {
      readyState: "complete",
      hidden: false,
      get activeElement() {
        return page.focused;
      },
      currentScript: {
        dataset: {
          language: "fr",
          timezone: "Europe/Paris",
          generated: new Date(start).toISOString(),
          version: "../../version.json",
          versionCheckMinutes: "5",
        },
      },
      body: { classList: { add() {} } },
      addEventListener: (type, handler) => (page.handlers[type] = handler),
      dispatchEvent() {},
      querySelector: (selector) =>
        selector === "[data-fresh]"
          ? line
          : selector.startsWith(".is-overlay-open")
            ? page.opened
            : null,
      querySelectorAll: () => [],
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync("static/js/utils.js", "utf8"), sandbox);
  page.document = sandbox.document;
  page.utils = sandbox.AppUtils;
  return page;
}

test("displayed times follow the clock without any action", () => {
  const page = runningPage(Date.parse("2026-11-18T08:00:20+01:00"));
  const ticks = [];
  const shown = () => page.line.textContent.replace(/\s/g, " ");
  page.utils.onClock((resumed) => ticks.push(resumed));
  assert.equal(page.line.textContent, "Données à jour à l'instant");
  assert.equal(page.timers.at(-1).delay, 40000);

  page.now += 40000 + 3 * 60000;
  page.timers.at(-1).callback();
  assert.equal(shown(), "Données à jour il y a 3 min");
  assert.deepEqual(ticks, [false]);
  assert.equal(page.timers.at(-1).delay, 60000);

  const scheduled = page.timers.length;
  page.document.hidden = true;
  page.handlers.visibilitychange();
  assert.equal(page.timers.length, scheduled);
  page.now += 2 * 3600000;
  page.document.hidden = false;
  page.handlers.visibilitychange();
  assert.equal(shown(), "Données à jour il y a 2 h");
  assert.deepEqual(ticks, [false, true]);
  assert.equal(page.timers.length, scheduled + 1);
});

test("an open page reloads once for a newer generation, never mid-action", async () => {
  const start = Date.parse("2026-11-18T08:00:00+01:00");
  const page = runningPage(start);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const tick = async (minutes) => {
    page.now += minutes * 60000;
    page.timers.at(-1).callback();
    await settle();
  };
  const newer = new Date(start + 3600000).toISOString();

  await tick(4);
  assert.equal(page.requests.length, 0);
  await tick(1);
  assert.deepEqual(page.requests, [["../../version.json", "no-store"]]);
  assert.equal(page.reloads, 0);

  page.published = new Date(start).toISOString();
  await tick(5);
  assert.equal(page.reloads, 0);

  page.published = newer;
  page.focused = { matches: () => true };
  await tick(5);
  page.focused = { matches: () => false };
  page.opened = {};
  await tick(5);
  assert.equal(page.requests.length, 2);
  assert.equal(page.reloads, 0);

  page.opened = null;
  await tick(1);
  assert.equal(page.reloads, 1);
  await tick(5);
  assert.equal(page.reloads, 1);

  assert.equal(page.utils.supersedes(newer, newer, null), false);
  assert.equal(page.utils.supersedes("unreadable", newer, null), false);
});
