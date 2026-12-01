(function () {
  const scriptEl = document.currentScript;

  document.addEventListener("DOMContentLoaded", async function () {
    const actionsEl = document.getElementById("grades-actions");
    const classId = scriptEl.getAttribute("data-class-id");
    const minVal = parseFloat(scriptEl.getAttribute("data-min"));
    const maxVal = parseFloat(scriptEl.getAttribute("data-max"));
    const decimals = parseInt(scriptEl.getAttribute("data-decimals"), 10);
    const passMark = parseFloat(scriptEl.getAttribute("data-pass-mark"));
    const messageDuration = parseInt(
      scriptEl.getAttribute("data-message-duration"),
      10,
    );
    let messageTimer = null;
    const storagePrefix = scriptEl.getAttribute("data-storage-prefix");
    const formatVersion = parseInt(
      scriptEl.getAttribute("data-format-version"),
      10,
    );
    const exportFormat = scriptEl.getAttribute("data-export-format");
    const exportFilename = scriptEl.getAttribute("data-export-filename");
    const maxImportBytes = parseInt(
      scriptEl.getAttribute("data-max-import-bytes"),
      10,
    );
    const maxEntries = parseInt(scriptEl.getAttribute("data-max-entries"), 10);
    const importReplaceConfirm = scriptEl.getAttribute(
      "data-import-replace-confirm",
    );
    const errEmptyImport = scriptEl.getAttribute("data-err-empty-import");
    const errStorage = scriptEl.getAttribute("data-err-storage");
    const errRestore = scriptEl.getAttribute("data-err-restore");
    const errFileSize = scriptEl.getAttribute("data-err-file-size");
    const messageEl = document.getElementById("grades-message");
    const resetConfirmMsg = scriptEl.getAttribute("data-reset-confirm");
    const confirmOtherClassMsg = scriptEl.getAttribute(
      "data-confirm-other-class",
    );
    const errInvalidJson = scriptEl.getAttribute("data-err-invalid-json");
    const errBadFormat = scriptEl.getAttribute("data-err-bad-format");
    const errNewerVersion = scriptEl.getAttribute("data-err-newer-version");
    const backupErrors = {
      invalid_json: errInvalidJson,
      bad_format: errBadFormat,
      newer_version: errNewerVersion,
    };
    const importSuccessMsg = scriptEl.getAttribute("data-import-success");
    const entriesIgnoredMsg = scriptEl.getAttribute("data-entries-ignored");

    const rawConfigData = scriptEl.getAttribute("data-grades-config");
    const gradesConfig = JSON.parse(rawConfigData);

    const storageKey = storagePrefix + "_" + classId;
    const errConflict = scriptEl.getAttribute("data-err-conflict");
    let gradesBaseline;
    let restoreFailed = false;
    const writeAccess = await WriteAccess.acquire(storageKey);
    let lastValidByCode = {};

    const inputs = Array.prototype.slice.call(
      document.querySelectorAll(".grade-input[data-module]"),
    );
    const inputsByCode = {};
    inputs.forEach(function (input) {
      const code = input.getAttribute("data-module");
      inputsByCode[code] = input;
    });

    const hasDetails = gradesConfig.has_details === true;
    const detailKey =
      scriptEl.getAttribute("data-detail-storage-prefix") + "_" + classId;
    const detailToggle = document.getElementById("grades-detail-toggle");
    const evaluationInputs = Array.prototype.slice.call(
      document.querySelectorAll(".grade-input[data-evaluation]"),
    );
    const evaluationRows = Array.prototype.slice.call(
      document.querySelectorAll(".evaluation-row"),
    );
    const computedOutputs = Array.prototype.slice.call(
      document.querySelectorAll(".grade-computed"),
    );
    const detailLimits = {
      minimum: minVal,
      maximum: maxVal,
      maxEntries: maxEntries,
    };
    let detailEnabled = false;
    let detailBaseline;
    let lastValidDetail = {};

    function currentEvaluations() {
      const evaluations = {};
      evaluationInputs.forEach(function (input) {
        const grade = getValidGrade(input);
        if (grade === null) return;
        const code = input.getAttribute("data-evaluation-module");
        evaluations[code] = evaluations[code] || {};
        evaluations[code][input.getAttribute("data-evaluation")] = grade;
      });
      return evaluations;
    }

    function currentDetail() {
      return { enabled: detailEnabled, evaluations: currentEvaluations() };
    }

    function countEvaluations(evaluations) {
      return Object.keys(evaluations).reduce(function (total, code) {
        return total + Object.keys(evaluations[code]).length;
      }, 0);
    }

    function applyMode() {
      if (detailToggle) detailToggle.checked = detailEnabled;
      evaluationRows.forEach(function (row) {
        row.hidden = !detailEnabled;
      });
      computedOutputs.forEach(function (output) {
        output.hidden = !detailEnabled;
        const input = inputsByCode[output.getAttribute("data-computed-module")];
        if (input) input.hidden = detailEnabled;
      });
    }

    function getValidGrade(input) {
      const valStr = input.value.trim();
      if (valStr === "") {
        input.removeAttribute("aria-invalid");
        return null;
      }
      const num = AppUtils.parseGrade(valStr, minVal, maxVal);
      if (num === null) {
        input.setAttribute("aria-invalid", "true");
        return null;
      }
      input.removeAttribute("aria-invalid");
      return num;
    }

    function currentGrades() {
      const gradesByCode = {};
      inputs.forEach(function (input) {
        const code = input.getAttribute("data-module");
        const g = getValidGrade(input);
        if (g !== null) {
          gradesByCode[code] = g;
        }
      });
      return gradesByCode;
    }

    function markResult(element, value) {
      const known = value !== null && value !== undefined;
      element.classList.toggle("is-pass", known && value >= passMark);
      element.classList.toggle("is-fail", known && value < passMark);
    }

    function showAverage(element, value) {
      if (!element) return;
      element.textContent =
        value !== null && value !== undefined ? value.toFixed(decimals) : "";
      markResult(element, value);
    }

    function showGauge(row, value) {
      const known = value !== null && value !== undefined;
      row.classList.toggle("has-gauge", known);
      row.classList.toggle("is-below", known && value < passMark);
      if (known) row.style.setProperty("--gauge", (value / maxVal).toFixed(4));
      else row.style.removeProperty("--gauge");
    }

    function showNeeds(needs) {
      const list = document.getElementById("grades-needs");
      const head = document.getElementById("grades-needs-head");
      if (!list || !head) return;
      const rows = needs.map(function (need) {
        const semester = gradesConfig.semesters.find(function (item) {
          return item.id === need.semester;
        });
        const unit = semester.units.find(function (item) {
          return item.id === need.unit;
        });
        let text = scriptEl.getAttribute(
          need.remaining === 1 ? "data-needs-one" : "data-needs-many",
        );
        if (need.needed <= minVal) {
          text = scriptEl.getAttribute("data-needs-secured");
        } else if (need.needed > maxVal) {
          text = scriptEl.getAttribute("data-needs-unreachable");
        }
        const row = document.createElement("li");
        row.className = "box-row";
        const scope = document.createElement("span");
        scope.className = "needs-scope";
        scope.textContent = AppUtils.formatText(
          scriptEl.getAttribute("data-needs-scope"),
          { unit: unit.short_label, semester: semester.short_label },
        );
        const value = document.createElement("span");
        value.className = "box-row-main needs-value";
        value.textContent = AppUtils.formatText(text, {
          grade: need.needed.toFixed(decimals),
          count: need.remaining,
        });
        row.appendChild(scope);
        row.appendChild(value);
        return row;
      });
      list.replaceChildren.apply(list, rows);
      list.hidden = rows.length === 0;
      head.hidden = rows.length === 0;
    }

    function showComputed(detail) {
      const computed = GradesModel.moduleGradesFromDetail(
        detail.evaluations,
        gradesConfig,
      );
      computedOutputs.forEach(function (output) {
        const code = output.getAttribute("data-computed-module");
        const value = computed[code];
        markResult(output, value);
        output.textContent = value === undefined ? "" : value.toFixed(decimals);
      });
    }

    function calculate() {
      const detail = currentDetail();
      showComputed(detail);
      const effective = GradesModel.effectiveGrades(
        currentGrades(),
        detail,
        gradesConfig,
      );
      const averages = GradesModel.calculate(effective, gradesConfig);
      showNeeds(GradesModel.requirements(effective, gradesConfig, passMark));
      inputs.concat(evaluationInputs).forEach(function (input) {
        markResult(input, getValidGrade(input));
      });
      gradesConfig.semesters.forEach(function (sem) {
        showAverage(
          document.getElementById("avg-" + sem.id),
          averages.semesters[sem.id],
        );
      });
      const panelTable = document.getElementById("grades-panel-body");
      const panelEmpty = document.getElementById("grades-panel-empty");
      if (panelTable && panelEmpty) {
        const hasAverage = Object.keys(averages.units).some(function (id) {
          return averages.units[id] !== null;
        });
        panelTable.hidden = !hasAverage;
        panelTable.style.setProperty("--gauge-mark", passMark / maxVal);
        panelEmpty.hidden = hasAverage;
        const panelToggle = document.getElementById("grades-panel-toggle");
        if (panelToggle) panelToggle.hidden = !hasAverage;
      }
      gradesConfig.annual_units.forEach(function (au) {
        gradesConfig.semesters.forEach(function (sem) {
          showAverage(
            document.getElementById("synth-" + sem.id + "-" + au.id),
            averages.units[au.units[sem.id]],
          );
        });
        const complete = gradesConfig.semesters.every(function (sem) {
          const unitId = au.units[sem.id];
          return !unitId || averages.units[unitId] !== null;
        });
        const annual = document.getElementById("synth-annual-" + au.id);
        showAverage(annual, complete ? averages.annualUnits[au.id] : null);
        showGauge(
          annual.parentElement,
          complete
            ? averages.annualUnits[au.id]
            : gradesConfig.semesters
                .map(function (sem) {
                  return averages.units[au.units[sem.id]];
                })
                .find(function (value) {
                  return value !== null && value !== undefined;
                }),
        );
      });
    }

    function writeGrades(grades) {
      writeAccess.assertWritable();
      const current = localStorage.getItem(storageKey);
      if (gradesBaseline !== undefined && current !== gradesBaseline) {
        throw new Error("conflict");
      }
      const serialized = JSON.stringify(grades);
      localStorage.setItem(storageKey, serialized);
      gradesBaseline = serialized;
    }

    function assertDetailUnchanged() {
      if (!hasDetails) return;
      const current = localStorage.getItem(detailKey);
      if (detailBaseline !== undefined && current !== detailBaseline) {
        throw new Error("conflict");
      }
    }

    function writeDetail(detail) {
      if (!hasDetails) return;
      writeAccess.assertWritable();
      assertDetailUnchanged();
      if (!detail.enabled && countEvaluations(detail.evaluations) === 0) {
        localStorage.removeItem(detailKey);
        detailBaseline = null;
        return;
      }
      const serialized = JSON.stringify(detail);
      localStorage.setItem(detailKey, serialized);
      detailBaseline = serialized;
    }

    function applyDetail(detail) {
      evaluationInputs.forEach(function (input) {
        const values =
          detail.evaluations[input.getAttribute("data-evaluation-module")] ||
          {};
        const id = input.getAttribute("data-evaluation");
        input.value = Object.prototype.hasOwnProperty.call(values, id)
          ? String(values[id])
          : "";
        input.removeAttribute("aria-invalid");
      });
      detailEnabled = detail.enabled;
      applyMode();
      calculate();
    }

    function applyGrades(grades) {
      inputs.forEach(function (input) {
        const code = input.getAttribute("data-module");
        input.value = Object.prototype.hasOwnProperty.call(grades, code)
          ? String(grades[code])
          : "";
        input.removeAttribute("aria-invalid");
      });
      calculate();
    }

    function saveToStorage() {
      if (restoreFailed) {
        showMessage(errRestore, true);
        return false;
      }
      inputs.forEach(function (input) {
        const code = input.getAttribute("data-module");
        const g = getValidGrade(input);
        if (g !== null) {
          lastValidByCode[code] = g;
        } else if (input.getAttribute("aria-invalid") !== "true") {
          delete lastValidByCode[code];
        }
      });
      evaluationInputs.forEach(function (input) {
        const code = input.getAttribute("data-evaluation-module");
        const id = input.getAttribute("data-evaluation");
        const g = getValidGrade(input);
        if (g !== null) {
          lastValidDetail[code] = lastValidDetail[code] || {};
          lastValidDetail[code][id] = g;
        } else if (
          input.getAttribute("aria-invalid") !== "true" &&
          lastValidDetail[code]
        ) {
          delete lastValidDetail[code][id];
          if (Object.keys(lastValidDetail[code]).length === 0) {
            delete lastValidDetail[code];
          }
        }
      });
      try {
        assertDetailUnchanged();
        writeGrades(lastValidByCode);
        writeDetail({ enabled: detailEnabled, evaluations: lastValidDetail });
        return true;
      } catch (e) {
        showMessage(e.message === "conflict" ? errConflict : errStorage, true);
        return false;
      }
    }

    function restoreFromStorage() {
      try {
        const raw = localStorage.getItem(storageKey);
        gradesBaseline = raw;
        if (!raw) return;
        const restored = GradesModel.normalizeGrades(
          JSON.parse(raw),
          Object.keys(inputsByCode),
          {
            minimum: minVal,
            maximum: maxVal,
            maxEntries: maxEntries,
          },
        );
        lastValidByCode = Object.assign({}, restored.grades);
        applyGrades(restored.grades);
        if (restored.ignored) {
          restoreFailed = true;
          showMessage(errRestore, true);
        }
      } catch (error) {
        restoreFailed = true;
        showMessage(
          error instanceof SyntaxError || error.message === "format"
            ? errRestore
            : errStorage,
          true,
        );
      }
    }

    function restoreDetail() {
      if (!hasDetails) return;
      try {
        const raw = localStorage.getItem(detailKey);
        detailBaseline = raw;
        if (!raw) return;
        const restored = GradesModel.normalizeDetail(
          JSON.parse(raw),
          gradesConfig,
          detailLimits,
        );
        lastValidDetail = JSON.parse(
          JSON.stringify(restored.detail.evaluations),
        );
        applyDetail(restored.detail);
        if (restored.ignored) {
          restoreFailed = true;
          showMessage(errRestore, true);
        }
      } catch (error) {
        restoreFailed = true;
        showMessage(
          error instanceof SyntaxError || error.message === "format"
            ? errRestore
            : errStorage,
          true,
        );
      }
    }

    inputs.concat(evaluationInputs).forEach(function (input) {
      input.addEventListener("input", function () {
        calculate();
        saveToStorage();
        updateActionState();
      });
    });

    AppUtils.bindBlurKeys(inputs.concat(evaluationInputs));

    restoreFromStorage();
    restoreDetail();
    applyMode();
    calculate();

    if (detailToggle) {
      detailToggle.addEventListener("change", function () {
        detailEnabled = detailToggle.checked;
        applyMode();
        calculate();
        saveToStorage();
      });
    }
    if (!writeAccess.writable) showMessage(errConflict, true);
    document.documentElement.dataset.storageReady = "true";

    const exportBtn = document.getElementById("grades-export-btn");
    if (exportBtn) {
      exportBtn.addEventListener("click", function () {
        const exportedGrades = {};
        inputs.forEach(function (input) {
          const val = input.value.trim();
          if (val !== "") {
            const num = AppUtils.parseGrade(val, minVal, maxVal);
            if (num !== null) {
              exportedGrades[input.getAttribute("data-module")] = num;
            }
          }
        });

        const exportObject = {
          format: exportFormat,
          version: formatVersion,
          class: classId,
          exported_at: new Date().toISOString(),
          grades: exportedGrades,
        };
        if (hasDetails) exportObject.detail = currentDetail();

        const blob = new Blob([JSON.stringify(exportObject, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const dateStr = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = AppUtils.formatText(exportFilename, {
          class: classId,
          date: dateStr,
        });
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }

    const resetBtn = document.getElementById("grades-reset-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (window.confirm(resetConfirmMsg)) {
          try {
            writeAccess.assertWritable();
            if (localStorage.getItem(storageKey) !== gradesBaseline)
              throw new Error("conflict");
            assertDetailUnchanged();
            localStorage.removeItem(storageKey);
            gradesBaseline = null;
            writeDetail({ enabled: detailEnabled, evaluations: {} });
            restoreFailed = false;
          } catch (error) {
            showMessage(
              error.message === "conflict" ? errConflict : errStorage,
              true,
            );
            return;
          }
          lastValidByCode = {};
          lastValidDetail = {};
          applyGrades({});
          applyDetail({ enabled: detailEnabled, evaluations: {} });
          updateActionState();
          showMessage("");
        }
      });
    }

    function updateActionState() {
      const isEmpty =
        Object.keys(lastValidByCode).length === 0 &&
        Object.keys(lastValidDetail).length === 0;
      if (exportBtn) exportBtn.disabled = isEmpty;
      if (resetBtn) resetBtn.disabled = isEmpty && !restoreFailed;
    }
    updateActionState();
    if (actionsEl) actionsEl.hidden = false;

    const importBtn = document.getElementById("grades-import-btn");
    const importFile = document.getElementById("grades-import-file");

    function showMessage(msg, isError, isPending) {
      if (!messageEl) return;
      clearTimeout(messageTimer);
      if (!msg) {
        messageEl.hidden = true;
        messageEl.textContent = "";
        return;
      }
      messageEl.hidden = false;
      messageEl.setAttribute("role", isError ? "alert" : "status");
      messageEl.classList.toggle("is-pending", isPending === true);
      messageEl.textContent = msg;
      if (isPending !== true) {
        messageTimer = setTimeout(function () {
          showMessage("", false);
        }, messageDuration);
      }
    }

    const bulletinBtn = document.getElementById("grades-bulletin-btn");
    const bulletinFile = document.getElementById("grades-bulletin-file");
    const bulletinConfig = JSON.parse(
      scriptEl.getAttribute("data-bulletin-config"),
    );

    function bulletinText(name) {
      return scriptEl.getAttribute("data-" + name);
    }

    function fillTemplate(template, values) {
      return Object.keys(values).reduce(function (text, key) {
        return text.split("{" + key + "}").join(String(values[key]));
      }, template);
    }

    async function readBulletinPages(file) {
      const pdfjs = await import(
        new URL(scriptEl.getAttribute("data-pdfjs"), document.baseURI).href
      );
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        scriptEl.getAttribute("data-pdfjs-worker"),
        document.baseURI,
      ).href;
      const task = pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        isEvalSupported: false,
        disableFontFace: true,
        enableXfa: false,
        verbosity: 0,
      });
      const doc = await task.promise;
      try {
        if (doc.numPages > bulletinConfig.max_pages) {
          throw new Error("not_recognized");
        }
        const info = (await doc.getMetadata()).info || {};
        const pages = [];
        for (let number = 1; number <= doc.numPages; number++) {
          const page = await doc.getPage(number);
          const content = await page.getTextContent();
          pages.push(
            content.items.map(function (item) {
              return {
                x: item.transform[4],
                y: item.transform[5],
                text: item.str,
              };
            }),
          );
        }
        return { info: info, pages: pages };
      } finally {
        await task.destroy();
      }
    }

    async function importBulletin(file) {
      if (file.size > bulletinConfig.max_bytes) {
        showMessage(errFileSize, true);
        return;
      }
      if (restoreFailed) {
        showMessage(errRestore, true);
        return;
      }
      showMessage(bulletinText("bulletin-reading"), false, true);
      let result;
      try {
        const source = await readBulletinPages(file);
        const parsed = BulletinModel.read(
          source.pages,
          source.info,
          bulletinConfig,
        );
        result = BulletinModel.match(parsed, gradesConfig, bulletinConfig);
      } catch (error) {
        showMessage(
          bulletinText(
            error && error.message === "not_recognized"
              ? "err-bulletin-not-recognized"
              : "err-bulletin-unreadable",
          ),
          true,
        );
        return;
      }
      if (result.known === 0) {
        showMessage(bulletinText("err-bulletin-modules"), true);
        return;
      }
      if (
        result.tracks.length !== 1 ||
        result.tracks[0] !== gradesConfig.track
      ) {
        showMessage(bulletinText("err-bulletin-track"), true);
        return;
      }
      if (
        result.statuses.length !== 1 ||
        result.statuses[0] !== gradesConfig.status
      ) {
        showMessage(bulletinText("err-bulletin-status"), true);
        return;
      }
      if (
        Object.keys(result.grades).length +
          countEvaluations(result.evaluations) ===
        0
      ) {
        showMessage(bulletinText("err-bulletin-empty"), true);
        return;
      }
      const merged = BulletinModel.merge(
        { grades: lastValidByCode, evaluations: lastValidDetail },
        result,
      );
      if (
        merged.counts.replaced > 0 &&
        !window.confirm(
          fillTemplate(bulletinText("bulletin-replace-confirm"), {
            count: merged.counts.replaced,
          }),
        )
      ) {
        showMessage("", false);
        return;
      }
      const detail = {
        enabled: detailEnabled,
        evaluations: merged.evaluations,
      };
      try {
        assertDetailUnchanged();
        writeGrades(merged.grades);
        writeDetail(detail);
      } catch (error) {
        showMessage(
          error.message === "conflict" ? errConflict : errStorage,
          true,
        );
        return;
      }
      lastValidByCode = Object.assign({}, merged.grades);
      lastValidDetail = JSON.parse(JSON.stringify(merged.evaluations));
      applyGrades(merged.grades);
      applyDetail(detail);
      updateActionState();
      let message = fillTemplate(
        bulletinText("bulletin-success"),
        merged.counts,
      );
      if (result.ignored > 0) {
        message += " (" + result.ignored + " " + entriesIgnoredMsg + ")";
      }
      showMessage(message, false);
    }

    if (bulletinBtn && bulletinFile) {
      bulletinBtn.addEventListener("click", function () {
        bulletinFile.value = "";
        bulletinFile.click();
      });
      bulletinFile.addEventListener("change", function (evt) {
        const file = evt.target.files[0];
        if (file) importBulletin(file);
      });
    }

    if (importBtn && importFile) {
      importBtn.addEventListener("click", function () {
        importFile.value = "";
        importFile.click();
      });

      importFile.addEventListener("change", function (evt) {
        const file = evt.target.files[0];
        if (!file) return;
        if (file.size > maxImportBytes) {
          showMessage(errFileSize, true);
          return;
        }

        const reader = new FileReader();
        reader.onload = function (e) {
          const backup = GradesModel.parseBackup(
            e.target.result,
            exportFormat,
            formatVersion,
          );
          if (backup.error) {
            showMessage(backupErrors[backup.error], true);
            return;
          }
          const data = backup.data;
          try {
            if (data.class !== classId) {
              if (!window.confirm(confirmOtherClassMsg)) {
                return;
              }
            }

            const normalized = GradesModel.normalizeGrades(
              data.grades,
              Object.keys(inputsByCode),
              {
                minimum: minVal,
                maximum: maxVal,
                maxEntries: maxEntries,
              },
            );
            const importedGrades = data.grades;
            let ignoredCount = normalized.ignored;
            const newValues = normalized.grades;
            let newDetail = { enabled: false, evaluations: {} };
            let detailEntries = 0;
            if (data.detail !== undefined) {
              const normalizedDetail = GradesModel.normalizeDetail(
                data.detail,
                gradesConfig,
                detailLimits,
              );
              newDetail = normalizedDetail.detail;
              detailEntries = normalizedDetail.entries;
              ignoredCount += normalizedDetail.ignored;
            }

            if (
              Object.keys(importedGrades).length + detailEntries > 0 &&
              Object.keys(newValues).length +
                countEvaluations(newDetail.evaluations) ===
                0
            ) {
              showMessage(errEmptyImport, true);
              return;
            }
            if (
              inputs.concat(evaluationInputs).some(function (input) {
                return input.value.trim() !== "";
              }) &&
              !window.confirm(importReplaceConfirm)
            )
              return;

            try {
              assertDetailUnchanged();
              writeGrades(newValues);
              writeDetail(newDetail);
            } catch (error) {
              showMessage(
                error.message === "conflict" ? errConflict : errStorage,
                true,
              );
              return;
            }
            restoreFailed = false;
            lastValidByCode = Object.assign({}, newValues);
            lastValidDetail = JSON.parse(JSON.stringify(newDetail.evaluations));
            applyGrades(newValues);
            applyDetail(newDetail);
            updateActionState();

            let statusMsg = importSuccessMsg;
            if (ignoredCount > 0) {
              statusMsg += " (" + ignoredCount + " " + entriesIgnoredMsg + ")";
            }
            showMessage(statusMsg, false);
          } catch (error) {
            showMessage(errBadFormat, true);
          }
        };
        reader.onerror = function () {
          showMessage(errInvalidJson, true);
        };
        reader.readAsText(file);
      });
    }
  });
})();
