const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("../../static/js/calendar-model.js");

function event(overrides = {}) {
  return {
    occurrence_id: "one",
    start: "2026-09-08T08:00:00+02:00",
    end: "2026-09-08T10:00:00+02:00",
    title: "R501",
    slug: "r501",
    module: "R501",
    category: null,
    rooms: [],
    teachers: [],
    staff_markers: [],
    groups: [],
    flags: [],
    ...overrides,
  };
}

test("calendar civil dates and simulated instants are validated exactly", () => {
  assert.ok(model.parseCivilDate("2026-09-08"));
  assert.equal(model.parseCivilDate("2026-02-30"), null);
  assert.equal(model.parseCivilDate("08-09-2026"), null);
  assert.equal(model.validSiteDateTime("2026-09-08T10:30"), true);
  assert.equal(model.validSiteDateTime("2026-09-08T25:30"), false);
  assert.equal(model.validInstant("2026-09-08T10:30:00+02:00"), true);
  assert.equal(model.validInstant("tomorrow"), false);
});

test("calendar events are canonicalized before rendering", () => {
  const source = event({ unknown: "discarded", title: "<img onerror=x>" });
  const normalized = model.normalizeEnvelope(
    { class: "b3cya", events: [source] },
    "b3cya",
  );
  assert.equal(normalized[0].title, "<img onerror=x>");
  assert.equal(normalized[0].unknown, undefined);
  assert.throws(
    () =>
      model.normalizeEnvelope(
        { class: "b3cya", events: [event({ start: "invalid" })] },
        "b3cya",
      ),
    /format/,
  );
  assert.throws(
    () =>
      model.normalizeEnvelope({ class: "b3cyb", events: [event()] }, "b3cya"),
    /format/,
  );
});

test("break boundaries are replaced by the real start and end times", () => {
  const events = [
    event({
      start: "2026-09-08T08:00:00+02:00",
      end: "2026-09-08T10:00:00+02:00",
    }),
    event({
      start: "2026-09-08T10:00:00+02:00",
      end: "2026-09-08T12:00:00+02:00",
    }),
  ];
  model.applyBreaks(events, [
    { boundary: "10:00", before: "09:50", after: "10:10" },
  ]);
  assert.equal(events[0].end, "2026-09-08T09:50:00+02:00");
  assert.equal(events[1].start, "2026-09-08T10:10:00+02:00");
  assert.equal(events[0].start, "2026-09-08T08:00:00+02:00");
});

test("an instant is converted to the wall clock of the site timezone", () => {
  const local = model.inSiteTimezone(
    new Date("2026-09-08T06:30:00Z"),
    "Europe/Paris",
  );
  assert.equal(local.getHours(), 8);
  assert.equal(local.getMinutes(), 30);
});

test("search text holds the title as displayed and as published", () => {
  const events = model.normalizeEnvelope(
    {
      class: "b3cya",
      events: [
        event({
          title: "SAE501-Projet",
          code: "SAE501",
          session: "Projet",
          rooms: ["012"],
          teachers: ["Alain M."],
          groups: ["B3cy1"],
        }),
      ],
    },
    "b3cya",
  );
  const text = model.searchText(events[0], "Concevoir une solution");

  for (const wanted of [
    "SAE501 Projet",
    "SAE501-Projet",
    "Concevoir une solution",
    "012",
    "Alain M.",
    "B3cy1",
  ]) {
    assert.ok(text.includes(wanted), wanted);
  }
});

test("a day's load counts occupied time once and maps to levels", () => {
  const morning = event();
  const parallel = event({
    occurrence_id: "two",
    start: "2026-09-08T09:00:00+02:00",
    end: "2026-09-08T11:00:00+02:00",
  });
  const afternoon = event({
    occurrence_id: "three",
    start: "2026-09-08T13:30:00+02:00",
    end: "2026-09-08T15:30:00+02:00",
  });
  assert.equal(model.occupiedMinutes([]), 0);
  assert.equal(model.occupiedMinutes([morning]), 120);
  assert.equal(model.occupiedMinutes([parallel, morning]), 180);
  assert.equal(model.occupiedMinutes([afternoon, morning, parallel]), 300);

  const steps = [2, 4, 6];
  assert.equal(model.loadLevel(0, steps), 0);
  assert.equal(model.loadLevel(120, steps), 1);
  assert.equal(model.loadLevel(121, steps), 2);
  assert.equal(model.loadLevel(300, steps), 3);
  assert.equal(model.loadLevel(450, steps), 4);
});

test("a day is over once its last course has ended, never without a course", () => {
  const day = [
    event(),
    event({
      occurrence_id: "two",
      start: "2026-09-08T13:30:00+02:00",
      end: "2026-09-08T15:20:00+02:00",
    }),
  ];
  assert.equal(model.dayIsOver(day, "2026-09-08", "10:00"), false);
  assert.equal(model.dayIsOver(day, "2026-09-08", "15:19"), false);
  assert.equal(model.dayIsOver(day, "2026-09-08", "15:20"), true);
  assert.equal(model.dayIsOver(day, "2026-09-09", "23:00"), false);
  assert.equal(model.dayIsOver([], "2026-09-08", "23:00"), false);
});
