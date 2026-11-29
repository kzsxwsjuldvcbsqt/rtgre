const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const AUTOMATIC = "auto";
const CLASSIC = "classic";
const ACCENTS = ["yellow", "blue", "grey"];
const BASE = "https://example.org/static/themes/";

function load(options) {
  const storage = new Map(Object.entries(options.stored || {}));
  const root = {
    classList: { add() {}, toggle() {} },
    dataset: options.scheduled ? { theme: options.scheduled } : {},
  };
  const links = options.themes.map((id) => ({
    href: BASE + id + "/theme.css",
    dataset: { themeId: id, preloadImages: JSON.stringify(["cover.webp"]) },
  }));
  const preloads = [];
  const chrome = { content: "" };
  const context = {
    getComputedStyle: (element) => ({
      getPropertyValue: (name) =>
        " " + name + ":" + (element.dataset.theme || CLASSIC) + " ",
    }),
    URL,
    scrollY: 0,
    addEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    document: {
      documentElement: root,
      currentScript: {
        dataset: {
          themeAutomatic: AUTOMATIC,
          themeClassic: CLASSIC,
          accents: ACCENTS.join(" "),
        },
      },
      querySelectorAll: (selector) =>
        selector === "link[data-theme-id]" ? links : [],
      querySelector: (selector) =>
        selector === 'meta[name="theme-color"]' ? chrome : null,
      createElement: () => ({}),
      head: { appendChild: (element) => preloads.push(element.href) },
    },
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync("static/js/boot.js", "utf8"), context);
  return {
    theme: context.Theme,
    accent: context.Accent,
    root,
    storage,
    preloads,
    chrome,
  };
}

test("the browser chrome takes the colour of the navigation bar", () => {
  const page = load({ themes: ["vice", "hiver"], scheduled: "hiver" });
  assert.equal(page.chrome.content, "--color-navbar:hiver");
  page.theme.choose(CLASSIC);
  assert.equal(page.chrome.content, "--color-navbar:" + CLASSIC);
});

test("follows the scheduled theme until a choice is stored", () => {
  const page = load({ themes: ["vice", "hiver"], scheduled: "hiver" });
  assert.equal(page.theme.choice(), AUTOMATIC);
  assert.equal(page.root.dataset.theme, "hiver");
  assert.deepEqual(page.preloads, [BASE + "hiver/cover.webp"]);
});

test("applies a stored theme outside its period", () => {
  const page = load({ themes: ["vice", "hiver"], stored: { theme: "vice" } });
  assert.equal(page.theme.choice(), "vice");
  assert.equal(page.root.dataset.theme, "vice");
  assert.deepEqual(page.preloads, [BASE + "vice/cover.webp"]);
});

test("the classic choice removes the scheduled theme", () => {
  const page = load({
    themes: ["hiver"],
    scheduled: "hiver",
    stored: { theme: CLASSIC },
  });
  assert.equal(page.theme.choice(), CLASSIC);
  assert.equal("theme" in page.root.dataset, false);
  assert.deepEqual(page.preloads, []);
});

test("a stored theme that no longer exists falls back to the scheduled one", () => {
  for (const stored of ["retired", "constructor", ""]) {
    const page = load({
      themes: ["hiver"],
      scheduled: "hiver",
      stored: { theme: stored },
    });
    assert.equal(page.theme.choice(), AUTOMATIC);
    assert.equal(page.root.dataset.theme, "hiver");
  }
});

test("choosing a theme stores it and applies it at once", () => {
  const page = load({ themes: ["vice", "hiver"], scheduled: "hiver" });
  page.theme.choose("vice");
  assert.equal(page.storage.get("theme"), "vice");
  assert.equal(page.root.dataset.theme, "vice");
  page.theme.choose(CLASSIC);
  assert.equal("theme" in page.root.dataset, false);
  page.theme.choose(AUTOMATIC);
  assert.equal(page.storage.has("theme"), false);
  assert.equal(page.root.dataset.theme, "hiver");
});

test("the first accent is the default and leaves no mark", () => {
  const page = load({ themes: [] });
  assert.equal(page.accent.choice(), ACCENTS[0]);
  assert.equal("accent" in page.root.dataset, false);
});

test("a stored accent is applied, an unknown one is ignored", () => {
  const stored = load({ themes: [], stored: { accent: "blue" } });
  assert.equal(stored.accent.choice(), "blue");
  assert.equal(stored.root.dataset.accent, "blue");
  const unknown = load({ themes: [], stored: { accent: "red" } });
  assert.equal(unknown.accent.choice(), ACCENTS[0]);
  assert.equal("accent" in unknown.root.dataset, false);
});

test("choosing the default accent forgets the stored one", () => {
  const page = load({ themes: [] });
  page.accent.choose("grey");
  assert.equal(page.storage.get("accent"), "grey");
  assert.equal(page.root.dataset.accent, "grey");
  page.accent.choose(ACCENTS[0]);
  assert.equal(page.storage.has("accent"), false);
  assert.equal("accent" in page.root.dataset, false);
});
