(async function () {
  const { results, errors, pause, assert, frame, change } =
    BrowserTest.create();
  try {
    for (const width of [320, 390, 768, 959, 960, 1440]) {
      for (const page of [
        "index.html#view=week&date=2026-09-08",
        "notes.html",
        "evaluations.html#period=all",
      ]) {
        const f = await frame("classes/b3cya/" + page, width);
        const d = f.contentDocument,
          w = f.contentWindow;
        assert(
          d.documentElement.scrollWidth <= width,
          "No page overflow: " + page + " at " + width,
        );
        assert(
          d.body.classList.contains("js-ready"),
          "Deferred scripts initialized: " + page + " at " + width,
        );
        if (page.startsWith("calendar"))
          assert(
            d.querySelectorAll(".day-section").length === 5,
            "Five configured days: " + width,
          );
        if (width < 960) {
          const sidebar = d.getElementById("app-sidebar");
          d.querySelector(".nav-burger").click();
          assert(
            w.getComputedStyle(sidebar).display === "flex" &&
              !d.querySelector(".app-backdrop").hidden,
            "Mobile menu opens the navigation drawer: " + width,
          );
          d.querySelector(".nav-close").click();
          assert(
            w.getComputedStyle(sidebar).display === "none" &&
              d.querySelector(".app-backdrop").hidden,
            "Mobile menu closes the navigation drawer: " + width,
          );
          const filtersToggle = d.querySelector(".filters-toggle");
          if (filtersToggle) {
            const panel = d.getElementById(
              filtersToggle.getAttribute("aria-controls"),
            );
            filtersToggle.click();
            assert(
              w.getComputedStyle(panel).position === "fixed" &&
                d.documentElement.scrollWidth <= width,
              "Mobile filters open in a sheet: " + page + " at " + width,
            );
            panel.querySelector(".sheet-close").click();
            assert(
              w.getComputedStyle(panel).display === "none",
              "Mobile filter sheet closes: " + page + " at " + width,
            );
          }
        }
        if (page.startsWith("evaluations")) {
          const period = d.getElementById("filter-period");
          change(w, period, "upcoming");
          assert(
            Array.from(d.querySelectorAll(".month-card:not([hidden])")).every(
              (card) =>
                Number(card.querySelector(".data-box-meta").textContent) ===
                card.querySelectorAll(".eval-row:not([hidden])").length,
            ),
            "Month counters follow the filters: " + width,
          );
          change(w, period, "all");
        }
        assert(!w.injected, "Embedded event text is inert: " + page);
        f.remove();
      }
    }
    for (const [width, expected] of [
      [320, "day"],
      [960, "week"],
    ]) {
      sessionStorage.removeItem("calendar_settings");
      const cal = await frame("classes/b3cya/index.html", width);
      assert(
        cal.contentDocument.getElementById("cal-view-select").value ===
          expected,
        "Default calendar view per viewport: " + width,
      );
      cal.remove();
    }
    const notes = await frame("classes/b3cya/notes.html");
    const nd = notes.contentDocument,
      nw = notes.contentWindow;
    const input = nd.querySelector(".grade-input");
    input.value = "11";
    input.focus();
    input.dispatchEvent(
      new nw.KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    assert(
      nd.activeElement === input && input.value === "11",
      "Grade input ignores Enter during IME composition",
    );
    for (const key of ["Escape", "Enter"]) {
      input.focus();
      input.dispatchEvent(
        new nw.KeyboardEvent("keydown", {
          key,
          bubbles: true,
          cancelable: true,
        }),
      );
      assert(
        nd.activeElement !== input && input.value === "11",
        "Grade input releases focus on " + key,
      );
    }
    change(nw, input, "12,5", "input");
    assert(
      nd.getElementById("avg-s5").textContent === "12.50",
      "French decimals calculate correctly",
    );
    change(nw, input, "12abc", "input");
    assert(
      input.getAttribute("aria-invalid") === "true",
      "Trailing text is rejected",
    );
    change(nw, input, "", "input");
    assert(
      !input.hasAttribute("aria-invalid"),
      "Empty input clears invalid state",
    );
    change(nw, input, "14", "input");
    const fileInput = nd.getElementById("grades-import-file");
    async function importData(data) {
      const transfer = new nw.DataTransfer();
      transfer.items.add(
        new nw.File([JSON.stringify(data)], "grades.json", {
          type: "application/json",
        }),
      );
      fileInput.files = transfer.files;
      const Reader = nw.FileReader;
      await new Promise((resolve) => {
        nw.FileReader = class extends Reader {
          constructor() {
            super();
            this.addEventListener("loadend", resolve, { once: true });
          }
        };
        fileInput.dispatchEvent(new nw.Event("change", { bubbles: true }));
      });
      nw.FileReader = Reader;
    }
    let confirmations = 0;
    nw.confirm = () => {
      confirmations++;
      return true;
    };
    await importData({ format: "but3-grades", version: 1, class: "b3cya" });
    assert(
      input.value === "14" && confirmations === 0,
      "Malformed import preserves existing grades",
    );
    await importData({
      format: "but3-grades",
      version: 1,
      class: "b3cya",
      grades: { R501: "12abc" },
    });
    assert(input.value === "14", "Entirely invalid import preserves grades");
    nw.confirm = () => false;
    await importData({
      format: "but3-grades",
      version: 1,
      class: "b3cya",
      grades: { R501: "16,5" },
    });
    assert(input.value === "14", "Cancelled import preserves grades");
    nw.confirm = () => true;
    await importData({
      format: "but3-grades",
      version: 1,
      class: "b3cya",
      grades: { R501: "16,5" },
    });
    assert(
      input.value === "16.5",
      "Confirmed import accepts French decimals: " +
        input.value +
        " / " +
        nd.getElementById("grades-message").textContent,
    );
    change(nw, input, "10", "input");
    change(nw, nd.querySelector('[data-module="R502"]'), "20", "input");
    assert(
      nd.getElementById("avg-s5").textContent === "15.28",
      "Semester weighted averages are preserved",
    );
    assert(
      nd.getElementById("synth-annual-ue1").textContent === "",
      "A unit annual average waits for both semesters",
    );
    const gaugeRow = nd.getElementById("synth-annual-ue1").parentElement;
    assert(
      gaugeRow.classList.contains("has-gauge") &&
        !gaugeRow.classList.contains("is-below") &&
        Math.abs(
          Number(gaugeRow.style.getPropertyValue("--gauge")) * 20 -
            Number(nd.getElementById("synth-s5-ue1").textContent),
        ) < 0.01 &&
        nw.getComputedStyle(gaugeRow).backgroundImage.includes("gradient") &&
        !nd
          .getElementById("avg-s5")
          .parentElement.classList.contains("has-gauge"),
      "Each unit draws its average so far as a gauge against the pass mark",
    );
    let exportedBlob;
    nw.URL.createObjectURL = (blob) => {
      exportedBlob = blob;
      return "blob:test";
    };
    nw.URL.revokeObjectURL = () => {};
    nw.HTMLAnchorElement.prototype.click = function () {};
    nd.getElementById("grades-export-btn").click();
    const exported = JSON.parse(await exportedBlob.text());
    assert(
      exported.format === "but3-grades" &&
        exported.version === 2 &&
        exported.detail === undefined &&
        exported.grades.R501 === 10 &&
        exported.grades.R502 === 20,
      "Export stays compatible with existing files",
    );
    change(nw, input, "16.5", "input");
    const semester = nd.querySelector(".semester-toggle-btn");
    semester.click();
    assert(
      nd.querySelector("#semester-section-s5 .table-card").hidden &&
        /^\d+\.\d{2}$/.test(nd.getElementById("avg-s5").textContent),
      "Collapsed semester keeps its average in the summary",
    );
    const gradesStoragePrototype = nw.Storage.prototype;
    const originalGradeSetItem = gradesStoragePrototype.setItem;
    const originalGradeRemoveItem = gradesStoragePrototype.removeItem;
    gradesStoragePrototype.setItem = function () {
      throw new Error("unavailable");
    };
    await importData({
      format: "but3-grades",
      version: 1,
      class: "b3cya",
      grades: { R501: 18 },
    });
    gradesStoragePrototype.setItem = originalGradeSetItem;
    assert(
      input.value === "16.5" &&
        nd.getElementById("grades-message").getAttribute("role") === "alert",
      "Grade import storage failure preserves displayed notes",
    );
    gradesStoragePrototype.removeItem = function () {
      throw new Error("unavailable");
    };
    nd.getElementById("grades-reset-btn").click();
    gradesStoragePrototype.removeItem = originalGradeRemoveItem;
    assert(
      input.value === "16.5" &&
        nd.getElementById("grades-message").getAttribute("role") === "alert",
      "Grade clear storage failure preserves displayed notes",
    );
    notes.remove();
    const restored = await frame("classes/b3cya/notes.html");
    assert(
      restored.contentDocument.querySelector(".grade-input").value === "16.5",
      "Existing storage key restores grades",
    );
    restored.remove();
    localStorage.setItem("grades_b3cya", "{broken");
    const brokenGrades = await frame("classes/b3cya/notes.html");
    assert(
      brokenGrades.contentDocument
        .getElementById("grades-message")
        .textContent.includes("illisibles") &&
        localStorage.getItem("grades_b3cya") === "{broken",
      "Unreadable stored grades remain available for explicit recovery",
    );
    change(
      brokenGrades.contentWindow,
      brokenGrades.contentDocument.querySelector(".grade-input"),
      "14",
      "input",
    );
    assert(
      localStorage.getItem("grades_b3cya") === "{broken",
      "Typing cannot overwrite corrupt grade storage",
    );
    brokenGrades.contentWindow.confirm = () => true;
    brokenGrades.contentDocument.getElementById("grades-reset-btn").click();
    assert(
      localStorage.getItem("grades_b3cya") === null,
      "Explicit reset recovers corrupt grade storage",
    );
    brokenGrades.remove();
    const partiallyInvalid = JSON.stringify({ R501: 16.5, R502: "bad" });
    localStorage.setItem("grades_b3cya", partiallyInvalid);
    const partialRestore = await frame("classes/b3cya/notes.html");
    assert(
      partialRestore.contentDocument.querySelector(".grade-input").value ===
        "16.5",
      "Readable grades remain visible when another stored field is invalid",
    );
    change(
      partialRestore.contentWindow,
      partialRestore.contentDocument.querySelector(".grade-input"),
      "18",
      "input",
    );
    assert(
      localStorage.getItem("grades_b3cya") === partiallyInvalid,
      "Partially invalid grade storage cannot be silently normalized and overwritten",
    );
    partialRestore.remove();
    localStorage.removeItem("grades_b3cya");
    const writer = await frame("classes/b3cya/notes.html");
    const observer = await frame("classes/b3cya/notes.html");
    const writerInput = writer.contentDocument.querySelector(".grade-input");
    change(writer.contentWindow, writerInput, "13", "input");
    const saved = localStorage.getItem("grades_b3cya");
    change(
      observer.contentWindow,
      observer.contentDocument.querySelector(".grade-input"),
      "18",
      "input",
    );
    observer.contentWindow.confirm = () => true;
    observer.contentDocument.getElementById("grades-reset-btn").click();
    assert(
      localStorage.getItem("grades_b3cya") === saved,
      "A second editor cannot overwrite or clear the active editor's grades",
    );
    const secondInput =
      writer.contentDocument.querySelectorAll(".grade-input")[1];
    change(writer.contentWindow, writerInput, "13abc", "input");
    change(writer.contentWindow, secondInput, "17", "input");
    const partial = JSON.parse(localStorage.getItem("grades_b3cya"));
    assert(
      partial[writerInput.dataset.module] === 13 &&
        partial[secondInput.dataset.module] === 17,
      "Valid grades persist while an invalid field retains its last saved value",
    );
    writer.remove();
    observer.remove();
    const nextWriter = await frame("classes/b3cya/notes.html");
    change(
      nextWriter.contentWindow,
      nextWriter.contentDocument.querySelector(".grade-input"),
      "19",
      "input",
    );
    assert(
      JSON.parse(localStorage.getItem("grades_b3cya"))[
        writerInput.dataset.module
      ] === 19,
      "Closing the active editor releases its write access",
    );
    nextWriter.remove();
    localStorage.setItem("grades_b3cya", JSON.stringify({ R501: 16.5 }));

    const calendar = await frame(
      "classes/b3cya/index.html#view=week&date=2026-09-08&now=2026-09-08T09:00",
    );
    const cd = calendar.contentDocument,
      cw = calendar.contentWindow;
    assert(
      cd
        .querySelector(".has-filter-bar")
        .classList.contains("is-layout-ready") &&
        cw.getComputedStyle(cd.querySelector(".section-main")).visibility ===
          "visible",
      "Calendar layout is revealed only after initialization",
    );
    assert(
      cd.querySelector(".current-time-text").textContent === "09:00",
      "Simulated time marker works",
    );
    const nowMarker = cd.getElementById("current-time-marker");
    nowMarker.classList.add("is-spotlit");
    assert(
      [nowMarker, nowMarker.querySelector(".current-time-line")].every(
        (part) => cw.getComputedStyle(part).transform === "none",
      ),
      "The time marker is drawn on whole pixels, even when highlighted",
    );
    nowMarker.classList.remove("is-spotlit");
    assert(
      cd
        .querySelector("#day-section-2026-09-08")
        .classList.contains("is-today"),
      "Current day is identified in week view",
    );
    const offWeek = await frame(
      "classes/b3cya/index.html#view=week&layout=grid&now=2026-09-06T09:00",
      1440,
    );
    const od = offWeek.contentDocument;
    const gridGap = () =>
      Math.abs(
        od.querySelector(".calendar-hours").getBoundingClientRect().top +
          offWeek.contentWindow.scrollY -
          parseFloat(
            od
              .getElementById("calendar-view-container")
              .style.getPropertyValue("--calendar-grid-top"),
          ),
      );
    od.getElementById("cal-today-btn").click();
    assert(
      od.querySelector(".current-time-marker.is-off-view") && gridGap() < 1,
      "The time grid is fitted after the marker above it is placed",
    );
    offWeek.remove();
    const nowWeek = await frame(
      "classes/b3cya/index.html#view=week&layout=grid&date=2026-09-08&now=2026-09-08T09:00",
      1440,
    );
    const wk = nowWeek.contentDocument;
    const gridNow = wk.getElementById("current-time-marker");
    const nowText = gridNow.querySelector(".current-time-text");
    assert(
      gridNow.classList.contains("is-grid-line") &&
        nowText.textContent === "09:00" &&
        nowText.getBoundingClientRect().width > 20 &&
        nowText.getBoundingClientRect().right <=
          wk.querySelector(".calendar-hours").getBoundingClientRect().right +
            1 &&
        gridNow.getBoundingClientRect().right >=
          wk.getElementById("calendar-view-container").getBoundingClientRect()
            .right -
            1,
      "In the grid, the time marker shows its time beside the hours and crosses the whole week",
    );
    const toolbarEdge = wk.querySelector(".filter-bar").getBoundingClientRect();
    assert(
      toolbarEdge.right -
        wk.querySelector(".display-menu").getBoundingClientRect().right <
        toolbarEdge.width / 10 &&
        nowWeek.contentWindow.getComputedStyle(
          wk.getElementById("cal-results-count"),
        ).display === "none",
      "Without a filter, the timetable tools stay at the right end of their bar",
    );
    nowWeek.remove();
    const phoneDay = await frame(
      "classes/b3cya/index.html#view=day&date=2026-09-08&now=2026-09-08T09:00",
      390,
    );
    const pdoc = phoneDay.contentDocument,
      pwin = phoneDay.contentWindow;
    const stripDays = () => [...pdoc.querySelectorAll(".week-strip-day")];
    const shownDay = () =>
      pdoc
        .getElementById("calendar-view-container")
        .getAttribute("data-range-start");
    const pinnedDay = () =>
      new URLSearchParams(pwin.location.hash.slice(1)).get("date");
    assert(
      stripDays().length === 5 &&
        stripDays()[1].getAttribute("aria-pressed") === "true" &&
        stripDays()[1].getAttribute("aria-current") === "date" &&
        stripDays()[1].classList.contains("has-evaluation") &&
        shownDay() === "2026-09-08",
      "On a phone, the day view lists the days of the week and marks the shown day, today and evaluations",
    );
    assert(
      pinnedDay() === null,
      "The address does not pin the day while it is the one the site opens on",
    );
    stripDays()[3].click();
    assert(
      shownDay() === "2026-09-10" &&
        pinnedDay() === "2026-09-10" &&
        stripDays()[3].getAttribute("aria-pressed") === "true",
      "A day of the strip opens that day and the address keeps it",
    );
    if ("Touch" in pwin) {
      const list = pdoc.getElementById("calendar-view-container");
      const touch = (type, x, y) =>
        list.dispatchEvent(
          new pwin.TouchEvent(type, {
            bubbles: true,
            [type === "touchend" ? "changedTouches" : "touches"]: [
              new pwin.Touch({
                identifier: 1,
                target: list,
                clientX: x,
                clientY: y,
              }),
            ],
          }),
        );
      touch("touchstart", 300, 300);
      touch("touchend", 290, 500);
      const afterScroll = shownDay();
      touch("touchstart", 300, 300);
      touch("touchend", 100, 310);
      assert(
        afterScroll === "2026-09-10" && shownDay() === "2026-09-11",
        "A horizontal swipe moves to the next day, a vertical one does not",
      );
    }
    phoneDay.remove();
    const openDay = await frame(
      "classes/b3cya/index.html#view=day&now=2026-09-08T09:00",
      390,
    );
    const odoc = openDay.contentDocument,
      owin = openDay.contentWindow;
    const comeBack = (now) => {
      owin.history.replaceState(null, "", "#view=day&now=" + now);
      odoc.dispatchEvent(new owin.Event("visibilitychange"));
    };
    const openShown = () =>
      odoc
        .getElementById("calendar-view-container")
        .getAttribute("data-range-start");
    const openMarker = () =>
      odoc.querySelector("#current-time-marker .current-time-text").textContent;
    assert(
      openShown() === "2026-09-08" && openMarker() === "09:00",
      "Without a chosen date the day view opens on today",
    );
    comeBack("2026-09-08T09:07");
    assert(
      openShown() === "2026-09-08" && openMarker() === "09:07",
      "The time marker follows the clock without reloading",
    );
    comeBack("2026-09-09T07:30");
    assert(
      openShown() === "2026-09-09" &&
        odoc
          .querySelectorAll(".week-strip-day")[2]
          .getAttribute("aria-current") === "date",
      "A page left open moves to the new day",
    );
    odoc.querySelectorAll(".week-strip-day")[0].click();
    comeBack("2026-09-10T07:30");
    assert(
      openShown() === "2026-09-07",
      "A day chosen by hand stays when the day changes",
    );
    openDay.remove();
    const evening = await frame(
      "classes/b3cya/index.html#view=day&now=2026-09-08T16:00",
      390,
    );
    const edoc = evening.contentDocument,
      ewin = evening.contentWindow;
    const eveningShown = () =>
      edoc
        .getElementById("calendar-view-container")
        .getAttribute("data-range-start");
    const later = (now) => {
      ewin.history.replaceState(null, "", "#view=day&now=" + now);
      edoc.dispatchEvent(new ewin.Event("visibilitychange"));
    };
    assert(
      eveningShown() === "2026-09-09" &&
        !ewin.location.hash.includes("date=") &&
        edoc
          .querySelectorAll(".week-strip-day")[1]
          .getAttribute("aria-current") === "date",
      "Once the last course has ended, the timetable opens on the next day",
    );
    edoc.getElementById("cal-today-btn").click();
    assert(
      eveningShown() === "2026-09-08",
      "Today still leads to the real day in the evening",
    );
    later("2026-09-09T19:00");
    assert(
      eveningShown() === "2026-09-09",
      "After Today, the page moves on with the day, and a day without courses stays shown",
    );
    evening.remove();
    change(cw, cd.getElementById("cal-view-select"), "year");
    assert(
      cd.querySelectorAll(".calendar-event-item").length === 0 &&
        cd.querySelectorAll("a.year-day").length > 0,
      "Annual view shows the year as days without listing courses",
    );
    assert(
      cd.querySelector("a.year-day.is-today").textContent === "8" &&
        /load-[1-9]/.test(cd.querySelector("a.year-day.is-today").className),
      "Current day is identified and weighted in year view",
    );
    const evalsOnly = cd.getElementById("cal-evals-only");
    evalsOnly.checked = true;
    evalsOnly.dispatchEvent(new cw.Event("change", { bubbles: true }));
    assert(
      cd.querySelectorAll(".year-results .calendar-event-item").length ===
        Number(cd.querySelector(".year-results .data-box-meta").textContent) &&
        cd.querySelectorAll("a.year-day").length ===
          cd.querySelectorAll(".year-results .day-section").length,
      "Filtered annual view lists the matching courses beside their days",
    );
    evalsOnly.checked = false;
    evalsOnly.dispatchEvent(new cw.Event("change", { bubbles: true }));
    cd.querySelector("a.year-day.is-today").click();
    await pause();
    assert(
      cd.getElementById("cal-view-select").value === "day" &&
        cd.querySelector("#day-section-2026-09-08") !== null,
      "A day of the annual view opens that day",
    );
    change(cw, cd.getElementById("cal-view-select"), "day");
    assert(
      !cd
        .querySelector("#day-section-2026-09-08")
        .classList.contains("is-today"),
      "Current day is not highlighted in day view",
    );
    calendar.remove();
    const dayGrid = await frame(
      "classes/b3cya/index.html#view=day&layout=grid&date=2026-09-08&now=2026-09-08T06:00",
      1280,
    );
    const gridItems = Array.from(
      dayGrid.contentDocument.querySelectorAll(".is-grid .calendar-event-item"),
    );
    const earlyMarker = dayGrid.contentDocument.getElementById(
      "current-time-marker",
    );
    assert(
      earlyMarker.classList.contains("is-early") &&
        earlyMarker.textContent === "06:00" &&
        earlyMarker.getBoundingClientRect().bottom <=
          gridItems[0].getBoundingClientRect().top,
      "Before the first hour, the time marker sits above the grid with its time",
    );
    assert(
      gridItems.length > 0 &&
        gridItems.every(
          (item) =>
            item.querySelector(".event-summary") &&
            item.querySelector(".event-card"),
        ),
      "Day grid shows course blocks with their detail card",
    );
    gridItems[0].click();
    const pinnedCard = gridItems[0]
      .querySelector(".event-card")
      .getBoundingClientRect();
    const pinnedBlock = gridItems[0].getBoundingClientRect();
    assert(
      gridItems[0].classList.contains("is-pinned") &&
        pinnedCard.width > 100 &&
        pinnedCard.left >= pinnedBlock.right &&
        pinnedCard.right <= dayGrid.contentWindow.innerWidth &&
        pinnedBlock.width < dayGrid.contentWindow.innerWidth / 2,
      "The day grid keeps a readable column and opens the detail card beside the block",
    );
    dayGrid.remove();
    const malformed = await frame("classes/b3cya/index.html#search=%");
    assert(
      malformed.contentDocument.getElementById("cal-results-count").textContent
        .length > 0,
      "Malformed hash still initializes calendar",
    );
    malformed.remove();
    sessionStorage.removeItem("calendar_settings");
    const custom = await frame(
      "custom/classes/b3cya/index.html#date=2026-09-08",
    );
    const ud = custom.contentDocument,
      uw = custom.contentWindow;
    assert(
      ud.getElementById("cal-view-select").value === "day",
      "Configured default view is used",
    );
    change(uw, ud.getElementById("cal-view-select"), "week");
    assert(
      ud.querySelectorAll(".day-section").length === 7,
      "Configured weekend days are rendered",
    );
    custom.remove();
    const nojs = await frame("classes/b3cya/no-js.html");
    assert(
      nojs.contentWindow.getComputedStyle(
        nojs.contentDocument.querySelector(".nav-menu"),
      ).display !== "none",
      "Mobile navigation remains visible without JavaScript",
    );
    assert(
      nojs.contentWindow.getComputedStyle(
        nojs.contentDocument.querySelector(".section-main"),
      ).visibility === "visible",
      "Calendar content remains visible without JavaScript",
    );
    nojs.remove();
    const filters = await frame("classes/b3cya/evaluations.html#period=all");
    const fd = filters.contentDocument,
      fw = filters.contentWindow;
    assert(
      fd
        .querySelector(".has-filter-bar")
        .classList.contains("is-layout-ready") &&
        fw.getComputedStyle(fd.querySelector(".section-main")).visibility ===
          "visible",
      "Evaluation layout is revealed only after initialization",
    );
    const row = fd.querySelector(".eval-row");
    const delayShown = (item) =>
      fw.getComputedStyle(item.querySelector(".eval-delay")).display !== "none";
    row.dataset.endTimestamp = String((Date.now() + 86400000) / 1000);
    fd.dispatchEvent(new fw.Event("visibilitychange"));
    assert(
      row.classList.contains("is-next") &&
        Array.from(fd.querySelectorAll(".eval-row")).every(
          (item) => delayShown(item) === (item === row),
        ),
      "Only the next evaluation shows its delay",
    );
    row.dataset.endTimestamp = String((Date.now() - 1000) / 1000);
    fd.dispatchEvent(new fw.Event("visibilitychange"));
    assert(
      row.dataset.past === "true" && !delayShown(row),
      "Past status updates without rebuilding",
    );
    filters.remove();
    const dated = await frame(
      "classes/b3cya/index.html#view=week&date=2026-09-08",
      1440,
    );
    const pd = dated.contentDocument;
    const period = pd.getElementById("cal-period");
    const pickedCell = () => pd.querySelector(".date-picker [aria-current]");
    period.querySelector("summary").click();
    await pause();
    assert(
      period.open &&
        pickedCell().textContent === "37" &&
        pd.activeElement === pickedCell(),
      "The date picker opens on the displayed week",
    );
    assert(
      dated.contentWindow.getComputedStyle(
        pd.getElementById("calendar-view-container"),
      ).pointerEvents === "none",
      "Courses do not react to the pointer while the date picker is open",
    );
    const displayMenu = pd.querySelector(".display-menu");
    displayMenu.open = true;
    period.open = false;
    assert(
      dated.contentWindow.getComputedStyle(
        pd.getElementById("calendar-view-container"),
      ).pointerEvents === "none",
      "Courses do not react to the pointer while the display menu is open",
    );
    displayMenu.open = false;
    assert(
      dated.contentWindow.getComputedStyle(
        pd.getElementById("calendar-view-container"),
      ).pointerEvents === "auto",
      "Courses react to the pointer again once the menus are closed",
    );
    period.open = true;
    await pause();
    const pickerTitle = pd.querySelector(".date-picker-title").textContent;
    pd.querySelector(".date-picker [data-step='1']").click();
    const laterWeek = pd.querySelector(".date-picker .year-week");
    assert(
      pd.querySelector(".date-picker-title").textContent !== pickerTitle &&
        !pickedCell() &&
        pd.querySelector(".date-picker [data-step='-1']").disabled === false,
      "The date picker moves to the next month",
    );
    laterWeek.focus();
    laterWeek.dispatchEvent(
      new dated.contentWindow.KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    const chosenWeek = pd.activeElement;
    assert(
      chosenWeek !== laterWeek && chosenWeek.classList.contains("year-week"),
      "Arrow keys move inside the date picker",
    );
    chosenWeek.click();
    await pause();
    assert(
      !period.open &&
        dated.contentWindow.location.hash.includes("view=week") &&
        pd
          .getElementById("cal-period-heading")
          .textContent.includes(chosenWeek.textContent),
      "Choosing a week shows it and closes the date picker",
    );
    dated.contentWindow.location.hash = "#view=day&date=2026-09-08";
    await pause();
    period.querySelector("summary").click();
    await pause();
    assert(
      pickedCell().classList.contains("year-day") &&
        pickedCell().textContent === "8",
      "In day view the date picker marks the displayed day",
    );
    dated.contentWindow.location.hash = "#view=year";
    await pause();
    period.querySelector("summary").click();
    await pause();
    assert(!period.open, "The year view has no date picker");
    dated.remove();
    const pocket = await frame(
      "classes/b3cya/index.html#view=week&date=2026-09-08",
      390,
    );
    const pocketDoc = pocket.contentDocument;
    pocketDoc.querySelector("#cal-period summary").click();
    await pause();
    assert(
      !pocketDoc.getElementById("cal-period").open &&
        pocketDoc.getElementById("cal-date-picker").parentNode.id ===
          "cal-date-slot" &&
        pocketDoc.querySelector(".date-picker [aria-current]"),
      "On a phone the date picker lives in the filter sheet",
    );
    pocket.remove();
    const wide = await frame(
      "classes/b3cya/index.html#view=week&date=2026-09-08",
      1440,
    );
    const wd = wide.contentDocument,
      ww = wide.contentWindow;
    const shownIn = (view, element) =>
      view.getComputedStyle(element).display !== "none";
    const togglerOf = (panel) =>
      panel.ownerDocument.querySelector(`[aria-controls="${panel.id}"]`);
    const sidebarEdge = wd
      .getElementById("app-sidebar")
      .getBoundingClientRect().right;
    const flyoutLinks = wd.getElementById("app-nav-links");
    const flyoutToggle = togglerOf(flyoutLinks);
    const classPanel = wd.getElementById("app-nav-classes");
    const classToggle = togglerOf(classPanel);
    assert(
      shownIn(ww, flyoutToggle) &&
        !shownIn(ww, flyoutLinks) &&
        wd.querySelector(".app-nav-foot").getBoundingClientRect().bottom <=
          ww.innerHeight,
      "The sidebar keeps its foot in view and folds the external links",
    );
    assert(
      shownIn(ww, classToggle) &&
        classToggle.textContent.includes("B3cyA") &&
        !shownIn(ww, classPanel),
      "The sidebar shows the current class only",
    );
    const classFlyout = classToggle.closest("[data-flyout]");
    const pointer = (type) =>
      classFlyout.dispatchEvent(new ww.MouseEvent(type));
    pointer("mouseenter");
    pointer("mouseleave");
    const panelBox = classPanel.getBoundingClientRect();
    const rowEdge = classFlyout.getBoundingClientRect().right;
    assert(
      shownIn(ww, classPanel) &&
        panelBox.left > rowEdge &&
        classFlyout.contains(
          wd.elementFromPoint(
            (rowEdge + panelBox.left) / 2,
            panelBox.top + panelBox.height / 2,
          ),
        ) &&
        ww.getComputedStyle(classPanel).boxShadow === "none" &&
        ww.getComputedStyle(wd.getElementById("calendar-view-container"))
          .pointerEvents === "none",
      "The panel of classes floats beside its row without a dead zone or a shadow, waits before closing and silences the courses",
    );
    classToggle.click();
    pointer("mouseleave");
    assert(
      classToggle.getAttribute("aria-expanded") === "true" &&
        shownIn(ww, classPanel) &&
        classPanel.getBoundingClientRect().left >= sidebarEdge - 1 &&
        classPanel.querySelectorAll("a").length > 1 &&
        classPanel.querySelectorAll('a[aria-current="page"]').length === 1,
      "A click keeps the panel of classes open beside the sidebar",
    );
    wd.dispatchEvent(
      new ww.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    assert(!shownIn(ww, classPanel), "Escape closes the panel of classes");
    classToggle.click();
    flyoutToggle.click();
    assert(
      flyoutToggle.getAttribute("aria-expanded") === "true" &&
        shownIn(ww, flyoutLinks) &&
        !shownIn(ww, classPanel) &&
        flyoutLinks.getBoundingClientRect().left >= sidebarEdge - 1 &&
        flyoutLinks.getBoundingClientRect().bottom <= ww.innerHeight,
      "External links open in a panel beside the sidebar",
    );
    wd.querySelector(".site-main").click();
    assert(
      flyoutToggle.getAttribute("aria-expanded") === "false" &&
        !shownIn(ww, flyoutLinks),
      "A click elsewhere closes the panel of external links",
    );
    wide.remove();
    const drawer = await frame(
      "classes/b3cya/index.html#view=week&date=2026-09-08",
      390,
    );
    const dd = drawer.contentDocument,
      dw = drawer.contentWindow;
    const drawerLinks = dd.getElementById("app-nav-links");
    const drawerClasses = dd.getElementById("app-nav-classes");
    dd.querySelector(".nav-burger").click();
    assert(
      shownIn(dw, drawerLinks) && !shownIn(dw, togglerOf(drawerLinks)),
      "The drawer lists the external links without a panel",
    );
    assert(
      shownIn(dw, togglerOf(drawerClasses)) && !shownIn(dw, drawerClasses),
      "The drawer shows the current class only",
    );
    togglerOf(drawerClasses).click();
    assert(
      shownIn(dw, drawerClasses) &&
        drawerClasses.getBoundingClientRect().right <=
          dd.getElementById("app-sidebar").getBoundingClientRect().right,
      "The drawer unfolds the other classes in place",
    );
    togglerOf(drawerClasses).click();
    assert(!shownIn(dw, drawerClasses), "The drawer folds the classes again");
    drawer.remove();
    const settings = await frame("classes/b3cya/reglages.html", 1440);
    const sd = settings.contentDocument;
    const themed = (doc) => doc.documentElement.dataset.theme || "";
    const pressed = () =>
      sd.querySelector("[data-theme-choice] [aria-pressed='true']");
    const [automaticChoice, classicChoice, ...themeChoices] =
      sd.querySelectorAll("[data-theme-choice] [data-value]");
    const scheduledTheme = themed(sd);
    const chosenTheme = themeChoices[themeChoices.length - 1];
    assert(pressed() === automaticChoice, "Theme is automatic by default");
    chosenTheme.click();
    assert(
      pressed() === chosenTheme && themed(sd) === chosenTheme.dataset.value,
      "Choosing a theme applies it at once",
    );
    const highlightOf = (page) =>
      page.contentWindow
        .getComputedStyle(page.contentDocument.documentElement)
        .getPropertyValue("--color-highlight");
    const chosenHighlight = highlightOf(settings);
    const elsewhere = await frame("classes/b3cya/a-savoir.html", 1440);
    assert(
      themed(elsewhere.contentDocument) === chosenTheme.dataset.value &&
        highlightOf(elsewhere) === chosenHighlight,
      "The chosen theme is applied on the other pages",
    );
    elsewhere.remove();
    classicChoice.click();
    const sidebarCover = () =>
      settings.contentWindow.getComputedStyle(
        sd.getElementById("app-sidebar"),
        "::before",
      ).content;
    assert(
      pressed() === classicChoice &&
        themed(sd) === "" &&
        sidebarCover() === "none" &&
        highlightOf(settings) !== chosenHighlight,
      "The classic choice removes every theme",
    );
    const accentRow = sd.querySelector(".accent-setting");
    const accentChoices = Array.from(
      sd.querySelectorAll("[data-accent-choice] [data-value]"),
    );
    const highlight = () =>
      settings.contentWindow
        .getComputedStyle(sd.documentElement)
        .getPropertyValue("--color-highlight");
    const defaultHighlight = highlight();
    accentChoices[1].click();
    assert(
      settings.contentWindow.getComputedStyle(accentRow).display !== "none" &&
        sd.documentElement.dataset.accent === accentChoices[1].dataset.value &&
        accentChoices[1].getAttribute("aria-pressed") === "true" &&
        highlight() !== defaultHighlight,
      "Choosing a colour changes the accent of the classic theme",
    );
    chosenTheme.click();
    assert(
      settings.contentWindow.getComputedStyle(accentRow).display === "none",
      "The colour choice is hidden while a theme is applied",
    );
    accentChoices[0].click();
    assert(
      !("accent" in sd.documentElement.dataset),
      "The default colour leaves no mark",
    );
    automaticChoice.click();
    assert(
      pressed() === automaticChoice && themed(sd) === scheduledTheme,
      "The automatic choice restores the scheduled theme",
    );
    const installButton = sd.querySelector("[data-install-button]");
    const offered = installButton.hidden;
    let prompts = 0;
    const offer = new settings.contentWindow.Event("beforeinstallprompt", {
      cancelable: true,
    });
    offer.prompt = () => prompts++;
    settings.contentWindow.dispatchEvent(offer);
    const shown = !installButton.hidden && offer.defaultPrevented;
    installButton.click();
    assert(
      offered && shown && prompts === 1 && installButton.hidden,
      "The install button appears only when the browser offers it, and asks once",
    );
    settings.contentWindow.dispatchEvent(
      new settings.contentWindow.Event("appinstalled"),
    );
    assert(
      sd.querySelector("[data-install-help]").textContent ===
        sd.querySelector("[data-install-help]").dataset.installed,
      "Once installed, the settings say so",
    );
    settings.remove();
    const installed = await frame(
      "classes/b3cya/index.html#view=week&date=2026-09-08",
      1280,
    );
    const iw = installed.contentWindow;
    if ("serviceWorker" in iw.navigator) {
      const registration = await iw.navigator.serviceWorker.ready;
      const kept = async (path) =>
        Boolean(await iw.caches.match(new URL(path, registration.scope).href));
      const expected = [
        "hors-ligne.html",
        "static/css/style.css",
        "classes/b3cya/index.html",
        "classes/b3cya/notes.html",
      ];
      const missing = async () => {
        const states = await Promise.all(expected.map(kept));
        return expected.filter((path, index) => !states[index]);
      };
      const cacheDeadline = Date.now() + 15000;
      while ((await missing()).length && Date.now() < cacheDeadline)
        await pause();
      assert(
        (await missing()).length === 0 &&
          new URL(
            installed.contentDocument.querySelector('link[rel="manifest"]')
              .href,
          ).pathname === new URL("manifest.json", registration.scope).pathname,
        "The site installs and keeps its shell, the page and its neighbours for offline use",
      );
    }
    installed.remove();
    assert(errors.length === 0, "No browser errors: " + errors.join(", "));
    document.body.textContent = JSON.stringify({
      checks: results.length,
      results,
    });
    document.documentElement.dataset.testResult = "passed";
  } catch (error) {
    document.body.textContent = JSON.stringify({
      error: error.stack,
      results,
      errors,
    });
    document.documentElement.dataset.testResult = "failed";
  }
})();
