import type { ReportDefinition } from "./definition.js";

const block = (
  title: string,
  rest: Partial<ReportDefinition["blocks"][number]>,
): ReportDefinition["blocks"][number] => ({
  title,
  visual: "TABLE",
  rows: [],
  column: null,
  measures: ["pointages"],
  calculations: [],
  ...rest,
});

/** Modèles à copier puis ajuster. */
export const REPORT_TEMPLATES: Array<{
  key: string;
  name: string;
  description: string;
  definition: ReportDefinition;
}> = [
  {
    key: "production",
    name: "Production par site et activité",
    description: "Quantités et personnes de la semaine en cours.",
    definition: {
      period: { kind: "WEEK" },
      filters: {},
      blocks: [
        block("Production", { rows: ["site", "activity"], measures: ["quantity", "people"] }),
      ],
    },
  },
  {
    key: "cost",
    name: "Coût par famille d'activité",
    description: "Coût saisi et coût payable, mois par mois sur l'année.",
    definition: {
      period: { kind: "YEAR" },
      filters: {},
      blocks: [
        block("Évolution du coût", {
          visual: "LINE",
          rows: ["month"],
          measures: ["cost", "payable"],
        }),
        block("Détail par famille", { rows: ["category"], column: "month", measures: ["cost"] }),
      ],
    },
  },
  {
    key: "teams",
    name: "Activité par équipe",
    description: "Personnes, jours travaillés et jours par personne sur le mois.",
    definition: {
      period: { kind: "MONTH" },
      filters: {},
      blocks: [
        block("Équipes", {
          rows: ["site", "team"],
          measures: ["people", "days"],
          calculations: [
            { label: "Jours par personne", left: "days", operator: "/", right: "people" },
          ],
        }),
      ],
    },
  },
  {
    key: "quality",
    name: "Qualité de saisie",
    description: "Taux de rejet par site et par équipe sur les 30 derniers jours.",
    definition: {
      period: { kind: "LAST_30" },
      filters: {},
      blocks: [
        block("Taux de rejet par site", {
          visual: "BAR",
          rows: ["site"],
          measures: ["rejectRate"],
        }),
        block("Détail par équipe", {
          rows: ["site", "team"],
          measures: ["pointages", "rejectRate"],
        }),
      ],
    },
  },
];
