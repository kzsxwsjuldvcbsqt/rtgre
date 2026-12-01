const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const MONTHS = 13;

function load(hostname, stored, now) {
  const storage = new Map(Object.entries(stored || {}));
  const appended = [];
  let drawn = 0;
  const context = {
    Date: class extends Date {
      static now() {
        return now === undefined ? Date.now() : now;
      }
    },
    crypto: { randomUUID: () => "visitor-" + ++drawn },
    AppUtils: { onDOMReady() {} },
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    document: {
      currentScript: {
        dataset: {
          tracker: "/mesure.js",
          websiteId: "00000000-0000-4000-8000-000000000000",
          domain: "example.org",
          visitorKey: "audience_visitor",
          visitorMonths: String(MONTHS),
        },
      },
      createElement: () => ({ dataset: {} }),
      head: { appendChild: (element) => appended.push(element) },
    },
  };
  context.window = context;
  context.location = { hostname };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync("static/js/audience.js", "utf8"), context);
  return { audience: context.Audience, appended, storage };
}

test("loads the tracker on the production domain only", () => {
  const production = load("example.org");
  assert.equal(production.appended.length, 1);
  assert.equal(production.appended[0].src, "/mesure.js");
  assert.equal(
    production.appended[0].dataset.websiteId,
    "00000000-0000-4000-8000-000000000000",
  );
  assert.equal(load("localhost").appended.length, 0);
  assert.equal(load("test.example.org").appended.length, 0);
});

test("does not load the tracker for a visitor who refused", () => {
  const refused = load("example.org", { audience_opt_out: "1" });
  assert.equal(refused.appended.length, 0);
  assert.equal(refused.audience.refused(), true);
});

test("remembers the choice and tells the tracker to stop at once", () => {
  const { audience, storage } = load("example.org");
  audience.choose(false);
  assert.equal(audience.refused(), true);
  assert.equal(storage.get("umami.disabled"), "1");
  audience.choose(true);
  assert.equal(audience.refused(), false);
  assert.equal(storage.has("umami.disabled"), false);
});

test("gives the tracker the same random visitor id on every visit", () => {
  const first = load("example.org", {}, 1000);
  const id = first.appended[0].dataset.distinctId;
  assert.equal(id, "visitor-1");
  assert.equal(first.appended[0].dataset.excludeHash, "true");
  const again = load("example.org", Object.fromEntries(first.storage), 5000);
  assert.equal(again.appended[0].dataset.distinctId, id);
});

test("replaces the visitor id once its lifetime is over", () => {
  const since = Date.UTC(2026, 0, 15);
  const stored = {
    audience_visitor: JSON.stringify({ id: "old", since }),
  };
  const end = new Date(since);
  end.setMonth(end.getMonth() + MONTHS);
  assert.equal(
    load("example.org", stored, end.getTime() - 1).appended[0].dataset
      .distinctId,
    "old",
  );
  assert.equal(
    load("example.org", stored, end.getTime()).appended[0].dataset.distinctId,
    "visitor-1",
  );
});

test("creates no visitor id for a refusal or outside production", () => {
  assert.equal(
    load("example.org", { audience_opt_out: "1" }).storage.has(
      "audience_visitor",
    ),
    false,
  );
  assert.equal(load("localhost").storage.has("audience_visitor"), false);
  const { audience, storage } = load("example.org");
  assert.equal(storage.has("audience_visitor"), true);
  audience.choose(false);
  assert.equal(storage.has("audience_visitor"), false);
});
