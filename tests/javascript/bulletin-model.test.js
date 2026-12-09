const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("../../static/js/bulletin-model.js");

const config = {
  producer_marker: "ScoDoc",
  title_marker: "RELEVÉ DE NOTES",
  formation_marker: "Formation:",
  program_marker: "Réseaux et Télécommunications",
  ue_section: "Unités d'enseignement",
  evaluation_sections: [
    "Ressources",
    "Situations d'apprentissage et d'évaluation",
  ],
  note_header: "Note/20",
  footer_marker: "Édité par ScoDoc",
  missing_grade: "~",
  ignored_texts: ["Provisoire"],
  module_prefixes: ["SAE", "R"],
  status_markers: { fi: "FI", fa: "FAP" },
  code_suffixes: { fa: "A" },
  row_tolerance: 3,
  column_tolerance: 5,
  wrap_gap: 12,
};

const info = {
  Title: "Bulletin BUT Réseaux et Télécommunications 2023 semestre 5 FI",
  Author: "ScoDoc 9",
};

function row(y, cells) {
  return cells.map(function (cell) {
    return { x: cell[0], y: y, text: cell[1] };
  });
}

const pages = [
  [].concat(
    row(765, [[223, "RELEVÉ DE NOTES"]]),
    row(726, [
      [34, "Formation: BUT Réseaux et Télécommunications 2023 semestre 5"],
    ]),
    row(683, [
      [40, "Unités d'enseignement"],
      [473, "Coef."],
      [519, "Note/20"],
    ]),
    row(645, [
      [40, "UE5.1 - Compétence 1"],
      [530, "14.00"],
    ]),
    row(597, [
      [40, "R5.01 Wifi - Wifi avancé"],
      [484, "6.0"],
      [530, "14.00"],
    ]),
    row(579, [
      [40, "R5.dc.09 DevOps - Outils"],
      [484, "8.0"],
      [549, "~"],
    ]),
    row(561, [
      [40, "R5.99 Inconnu - Module absent"],
      [484, "2.0"],
      [530, "11.00"],
    ]),
    row(558, [[132, "Provisoire"]]),
    row(18, [[57, "Édité par ScoDoc le 22/10/2026"]]),
  ),
  [].concat(
    row(390, [
      [40, "Ressources"],
      [474, "Coef."],
      [510, "Note/20"],
    ]),
    row(356, [[40, "R5.01 - Wifi - Wifi avancé"]]),
    row(338, [
      [294, "1.0"],
      [478, "03.00"],
    ]),
    row(336, [
      [40, "1 - DS Wifi"],
      [530, "14.00"],
    ]),
    row(318, [
      [40, "Réalisation technique (travail rendu et"],
      [549, "~"],
    ]),
    row(308, [[40, "intéressement)"]]),
    row(290, [
      [40, "Évaluation non prévue"],
      [530, "09.50"],
    ]),
    row(250, [[34, "3 demi-journées d'absences"]]),
  ),
];

const gradesConfig = {
  track: "dc",
  status: "fi",
  track_ids: ["cy", "dc"],
  status_ids: ["fi", "fa"],
  has_details: true,
  semesters: [
    {
      id: "s5",
      subjects: [
        {
          code: "R501",
          evaluations: [
            { id: "ds-wifi", label: "DS Wifi" },
            {
              id: "realisation",
              label: "Réalisation technique (travail rendu et intéressement)",
            },
          ],
        },
        { code: "R5dc09", evaluations: [] },
      ],
    },
  ],
};

test("bulletin rows are grouped by line and watermark is dropped", () => {
  const parsed = model.read(pages, info, config);
  assert.deepEqual(parsed.modules, {
    "R5.01": 14,
    "R5.dc.09": null,
    "R5.99": 11,
  });
  assert.deepEqual(
    parsed.evaluations.map((evaluation) => evaluation.label),
    [
      "1 - DS Wifi",
      "Réalisation technique (travail rendu et intéressement)",
      "Évaluation non prévue",
    ],
  );
});

test("bulletin grades are matched to site modules and evaluations", () => {
  const result = model.match(
    model.read(pages, info, config),
    gradesConfig,
    config,
  );
  assert.deepEqual(result.tracks, ["dc"]);
  assert.deepEqual(result.statuses, ["fi"]);
  assert.equal(result.known, 2);
  assert.deepEqual(result.grades, { R501: 14 });
  assert.deepEqual(result.evaluations, { R501: { "ds-wifi": 14 } });
  assert.equal(result.ignored, 2);
});

test("apprenticeship bulletins are matched without their code suffix", () => {
  const apprenticeInfo = {
    Title:
      "Bulletin BUT Réseaux et Télécommunications 2023 semestre 5 FAP (Août 2026 - Fév 2027)",
    Author: "ScoDoc 9",
  };
  const apprenticePages = [
    [].concat(
      row(765, [[223, "RELEVÉ DE NOTES"]]),
      row(726, [
        [34, "Formation: BUT Réseaux et Télécommunications 2023 semestre 5"],
      ]),
      row(683, [
        [40, "Unités d'enseignement"],
        [473, "Coef."],
        [519, "Note/20"],
      ]),
      row(597, [
        [40, "R5.01A Wifi - Wifi avancé"],
        [484, "5.0"],
        [530, "13.00"],
      ]),
      row(579, [
        [40, "SAE5.EntrepriseA Alternance en entreprise (Parcours ALT)"],
        [484, "22.0"],
        [530, "16.00"],
      ]),
      row(561, [
        [40, "R5.dc.09A DevOps - Outils"],
        [484, "8.0"],
        [549, "~"],
      ]),
      row(390, [
        [40, "Situations d'apprentissage et d'évaluation"],
        [474, "Coef."],
        [510, "Note/20"],
      ]),
      row(370, [
        [40, "SAE5.EntrepriseA - Alternance en entreprise (Parcours ALT)"],
      ]),
      row(352, [
        [40, "CR1"],
        [478, "01.00"],
        [530, "16.00"],
      ]),
    ),
  ];
  const apprenticeConfig = {
    track: "dc",
    status: "fa",
    track_ids: ["cy", "dc"],
    status_ids: ["fi", "fa"],
    has_details: true,
    semesters: [
      {
        id: "s5",
        subjects: [
          { code: "R501", evaluations: [] },
          { code: "R5dc09", evaluations: [] },
          {
            code: "SAE5Entreprise",
            evaluations: [{ id: "cr1", label: "CR1" }],
          },
        ],
      },
    ],
  };
  const parsed = model.read(apprenticePages, apprenticeInfo, config);

  const result = model.match(parsed, apprenticeConfig, config);
  assert.deepEqual(result.tracks, ["dc"]);
  assert.deepEqual(result.statuses, ["fa"]);
  assert.equal(result.known, 3);
  assert.deepEqual(result.grades, { R501: 13, SAE5Entreprise: 16 });
  assert.deepEqual(result.evaluations, { SAE5Entreprise: { cr1: 16 } });
  assert.equal(result.ignored, 0);

  const elsewhere = model.match(parsed, gradesConfig, config);
  assert.deepEqual(elsewhere.statuses, ["fa"]);
  assert.equal(elsewhere.known, 2);
});

test("documents that are not a ScoDoc bulletin are rejected", () => {
  assert.throws(
    () => model.read(pages, { Title: "Facture", Author: "Autre" }, config),
    /not_recognized/,
  );
  assert.throws(
    () => model.read([row(100, [[20, "Facture EDF"]])], info, config),
    /not_recognized/,
  );
});

test("bulletin grades are merged over existing ones and counted", () => {
  const current = {
    grades: { R501: 12, R502: 9 },
    evaluations: { R503: { ds: 8, tp: 14 } },
  };
  const merged = model.merge(current, {
    grades: { R501: 12, R502: 11, R504: 15 },
    evaluations: { R503: { ds: 10 }, R505: { oral: 13 } },
  });

  assert.deepEqual(merged.grades, { R501: 12, R502: 11, R504: 15 });
  assert.deepEqual(merged.evaluations, {
    R503: { ds: 10, tp: 14 },
    R505: { oral: 13 },
  });
  assert.deepEqual(merged.counts, { added: 2, replaced: 2, unchanged: 1 });
  assert.deepEqual(current, {
    grades: { R501: 12, R502: 9 },
    evaluations: { R503: { ds: 8, tp: 14 } },
  });
});

test("cybersecurity bulletins fill the detailed grades of their classes", () => {
  const site = require("../../config/site.json");
  const curriculum = require("../../config/curriculum.json");
  const details = curriculum.evaluation_details.cy.fi;
  const cyberInfo = {
    Title:
      "Bulletin BUT Réseaux et Télécommunications 2023 semestre 5 FI (Août 2026 - Fév 2027)",
    Author: "ScoDoc 9",
  };
  const header = [
    [288, "UE5."],
    [322, "UE5."],
    [356, "UE5."],
    [386, "UE5.c"],
    [420, "UE5.c"],
    [474, "Coef."],
    [510, "Note/20"],
  ];
  const cyberPages = [
    [].concat(
      row(765, [[223, "RELEVÉ DE NOTES"]]),
      row(726, [
        [34, "Formation: BUT Réseaux et Télécommunications 2023 semestre 5"],
      ]),
      row(683, [
        [40, "Unités d'enseignement"],
        [326, "Promotion"],
        [473, "Coef."],
        [519, "Note/20"],
      ]),
      row(645, [
        [40, "UE5.cy.4 - Cyber 1 - Sécuriser"],
        [530, "15.10"],
      ]),
      row(615, [
        [40, "Rang: 3 / 9"],
        [326, "04.00"],
        [369, "11.00"],
        [411, "18.00"],
        [503, "ECTS: 0 / 7"],
      ]),
      row(597, [
        [40, "R5.cy.09 ArchiSec - Architectures sécurisées"],
        [479, "14.0"],
        [530, "15.50"],
      ]),
      row(579, [
        [40, "R5.cy.12 Normes - Normes, standards et analyse de risque"],
        [132, "Provisoire"],
        [479, "10.0"],
        [549, "~"],
      ]),
      row(561, [
        [40, "SAE5.cy.03 SecureSI - Assurer la sécurisation et la"],
        [479, "28.0"],
        [549, "~"],
      ]),
      row(551, [[40, "supervision avancées d'un système d'information"]]),
      row(390, [[40, "Ressources"]].concat(header)),
      row(378, [
        [301, "1"],
        [335, "2"],
        [369, "3"],
        [397, "y.4"],
        [431, "y.5"],
      ]),
      row(354, [[40, "R5.cy.09 - ArchiSec - Architectures sécurisées"]]),
      row(336, [
        [40, "Avancement de TPs (802.1X, WatchGuard)"],
        [396, "1.0"],
        [430, "1.0"],
        [478, "01.00"],
        [530, "15.50"],
      ]),
      row(316, [[40, "R5.cy.10 - Audits - Audits de sécurité"]]),
      row(298, [
        [40, "Suivi de TPs (Audit Linux, Audit windows,"],
        [396, "1.0"],
        [430, "1.0"],
        [478, "01.00"],
        [530, "12.00"],
      ]),
      row(286, [[40, "Hardening windows)"]]),
      row(270, [
        [40, "R5.cy.12 - Normes - Normes, standards et analyse de risque"],
        [132, "Provisoire"],
      ]),
      row(252, [
        [40, "Exam R5.cy.12 Normes"],
        [396, "1.0"],
        [430, "1.0"],
        [478, "02.00"],
        [530, "09.75"],
      ]),
      row(234, [
        [40, "Etude de cas"],
        [396, "1.0"],
        [430, "1.0"],
        [478, "01.00"],
        [549, "~"],
      ]),
      row(214, [
        [40, "R5.14 - (Optionnel) Mathématiques pour les poursuites d'études"],
      ]),
      row(18, [
        [57, "Édité par ScoDoc le 19/10/2026 à 09h09"],
        [539, "Page 1"],
      ]),
    ),
    [].concat(
      row(
        811,
        [[40, "Situations d'apprentissage et d'évaluation"]].concat(header),
      ),
      row(130, [[40, "SAE5.Portfolio - Portfolio"]]),
      row(110, [
        [
          40,
          "SAE5.cy.03 - SecureSI - Assurer la sécurisation et la supervision avancées d'un système",
        ],
      ]),
      row(100, [[40, "d'information"]]),
      row(82, [
        [40, "Soutenance Initiale"],
        [396, "1.0"],
        [430, "1.0"],
        [478, "01.00"],
        [530, "16.00"],
      ]),
      row(18, [
        [57, "Édité par ScoDoc le 19/10/2026 à 09h09"],
        [539, "Page 2"],
      ]),
    ),
    [].concat(
      row(
        811,
        [[40, "Situations d'apprentissage et d'évaluation"]].concat(header),
      ),
      row(777, [
        [40, "Rapport d'Audit"],
        [396, "1.0"],
        [430, "1.0"],
        [478, "01.00"],
        [530, "14.00"],
      ]),
      row(736, [[34, "Pas d'absences signalées."]]),
    ),
  ];
  const cyberConfig = {
    track: "cy",
    status: "fi",
    track_ids: ["cy", "dc"],
    status_ids: ["fi", "fa"],
    has_details: true,
    semesters: [
      {
        id: "s5",
        subjects: ["R5cy09", "R5cy10", "R5cy12", "SAE5cy03"].map((code) => ({
          code: code,
          evaluations: details[code],
        })),
      },
    ],
  };

  assert.ok(site.grades.bulletin.classes.includes("b3cy1"));
  assert.ok(site.grades.bulletin.classes.includes("b3cy2"));

  const parsed = model.read(cyberPages, cyberInfo, site.grades.bulletin);
  assert.deepEqual(parsed.modules, {
    "R5.cy.09": 15.5,
    "R5.cy.12": null,
    "SAE5.cy.03": null,
  });
  assert.deepEqual(
    parsed.evaluations.map((evaluation) => [
      evaluation.module,
      evaluation.label,
    ]),
    [
      ["R5.cy.09", "Avancement de TPs (802.1X, WatchGuard)"],
      [
        "R5.cy.10",
        "Suivi de TPs (Audit Linux, Audit windows, Hardening windows)",
      ],
      ["R5.cy.12", "Exam R5.cy.12 Normes"],
      ["R5.cy.12", "Etude de cas"],
      ["SAE5.cy.03", "Soutenance Initiale"],
      ["SAE5.cy.03", "Rapport d'Audit"],
    ],
  );

  const result = model.match(parsed, cyberConfig, site.grades.bulletin);
  assert.deepEqual(result.tracks, ["cy"]);
  assert.deepEqual(result.statuses, ["fi"]);
  assert.equal(result.known, 3);
  assert.deepEqual(result.grades, { R5cy09: 15.5 });
  assert.deepEqual(result.evaluations, {
    R5cy09: { "tp-8021x-watchguard": 15.5 },
    R5cy10: { "tp-audits": 12 },
    R5cy12: { "exam-normes": 9.75 },
    SAE5cy03: { "soutenance-initiale": 16, "rapport-audit": 14 },
  });
  assert.equal(result.ignored, 0);

  const devCloud = model.match(parsed, gradesConfig, site.grades.bulletin);
  assert.deepEqual(devCloud.tracks, ["cy"]);
});

test("cybersecurity apprentice bulletins fill module grades only", () => {
  const site = require("../../config/site.json");
  const curriculum = require("../../config/curriculum.json");
  const apprenticeInfo = {
    Title:
      "Bulletin BUT Réseaux et Télécommunications 2023 semestre 5 FAP (Août 2026 - Fév 2027)",
    Author: "ScoDoc 9",
  };
  const apprenticePages = [
    [].concat(
      row(765, [[223, "RELEVÉ DE NOTES"]]),
      row(726, [
        [34, "Formation: BUT Réseaux et Télécommunications 2023 semestre 5"],
      ]),
      row(683, [
        [40, "Unités d'enseignement"],
        [473, "Coef."],
        [519, "Note/20"],
      ]),
      row(645, [
        [40, "UE5.cy.4 - Cyber 1 - Sécuriser"],
        [530, "14.20"],
      ]),
      row(597, [
        [40, "R5.cy.09A ArchiSec - Architectures sécurisées"],
        [479, "14.0"],
        [530, "15.00"],
      ]),
      row(579, [
        [40, "R5.cy.12A Normes - Normes, standards et analyse de risque"],
        [479, "10.0"],
        [549, "~"],
      ]),
      row(561, [
        [40, "SAE5.EntrepriseA Alternance en entreprise (Parcours ALT)"],
        [479, "10.0"],
        [530, "16.00"],
      ]),
      row(390, [
        [40, "Ressources"],
        [474, "Coef."],
        [510, "Note/20"],
      ]),
      row(370, [[40, "R5.cy.09A - ArchiSec - Architectures sécurisées"]]),
      row(352, [
        [40, "Avancement de TPs"],
        [478, "01.00"],
        [530, "15.00"],
      ]),
    ),
  ];
  const apprenticeConfig = {
    track: "cy",
    status: "fa",
    track_ids: ["cy", "dc"],
    status_ids: ["fi", "fa"],
    has_details: false,
    semesters: [
      {
        id: "s5",
        subjects: ["R5cy09", "R5cy12", "SAE5Entreprise"].map((code) => ({
          code: code,
          evaluations: [],
        })),
      },
    ],
  };

  assert.ok(site.grades.bulletin.classes.includes("b3cya"));
  assert.ok(site.grades.bulletin.classes.includes("b3cyb"));
  assert.equal(curriculum.evaluation_details.cy.fa, undefined);

  const result = model.match(
    model.read(apprenticePages, apprenticeInfo, site.grades.bulletin),
    apprenticeConfig,
    site.grades.bulletin,
  );
  assert.deepEqual(result.tracks, ["cy"]);
  assert.deepEqual(result.statuses, ["fa"]);
  assert.equal(result.known, 3);
  assert.deepEqual(result.grades, { R5cy09: 15, SAE5Entreprise: 16 });
  assert.deepEqual(result.evaluations, {});
  assert.equal(result.ignored, 0);
});
