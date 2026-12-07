// Creates data/library.json and a starter version from a fictional sample resume.
// Replace the sample with your own content in the app (Library tab) or by editing this file
// before running it. Refuses to overwrite existing data. Run with: npx tsx scripts/seed.ts
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { nanoid } from "nanoid";
import { LibrarySchema, VersionSchema, type Library, type Point } from "../src/types";
import { buildDefaultVersion } from "../src/lib/defaultVersion";

const LIB = "data/library.json";
const VERSION_ID = "sample-data-analyst-intern";
if (existsSync(LIB)) {
  console.error(`${LIB} already exists; not overwriting.`);
  process.exit(1);
}

const now = new Date().toISOString();
const id = () => nanoid(10);
/** A point with one or more wordings: pt(label, [text, tags], [text, tags], ...). */
const pt = (label: string, ...variants: [string, string[]][]): Point => ({
  id: id(),
  label,
  variants: variants.map(([text, tags]) => ({ id: id(), text, tags, createdAt: now, updatedAt: now })),
});
const items = (...texts: string[]) => texts.map((text) => ({ id: id(), text, tags: [] }));

const library: Library = {
  header: {
    name: "Alex Morgan",
    contacts: [
      { label: "Location", value: "Chicago, IL" },
      { label: "Phone", value: "(555) 010-0199", url: "tel:+15550100199" },
      { label: "Email", value: "alex.morgan@example.com", url: "mailto:alex.morgan@example.com" },
    ],
  },
  sections: [
    {
      id: id(),
      title: "Profile",
      kind: "paragraph",
      entries: [],
      points: [
        pt(
          "Who I am",
          [
            "Third-year Statistics and Economics student at Lakeshore University (3.8/4.0 GPA) who enjoys turning messy data into clear answers.",
            ["intro"],
          ],
          [
            "Statistics and Economics student (3.8/4.0 GPA) with hands-on experience in Python, SQL and regression modelling.",
            ["intro", "technical"],
          ],
        ),
        pt("Analysis cycle", [
          "Experienced across the analysis cycle: collecting and cleaning data, building and testing models, and explaining results to non-technical audiences.",
          ["analysis", "communication"],
        ]),
        pt("Interests", [
          "Interested in risk management and data-driven decision making in financial services.",
          ["risk-management", "finance"],
        ]),
      ],
    },
    {
      id: id(),
      title: "Education",
      kind: "entries",
      entryLayout: "education",
      points: [],
      entries: [
        {
          id: id(),
          org: "Lakeshore University",
          title: "B.Sc. Statistics and Economics",
          location: "Chicago, IL",
          dateLabel: "Expected May 2028",
          points: [
            pt("GPA & Dean's List", ["**GPA:** 3.8/4.0; Dean's List, 2025 and 2026.", ["gpa", "awards"]]),
            pt("Relevant coursework", [
              "**Relevant coursework:** Probability, Mathematical Statistics, Linear Regression, Econometrics, Financial Markets, Introduction to Programming (Python), Linear Algebra.",
              ["coursework", "quant", "statistics"],
            ]),
            pt("In-progress courses", [
              "**In progress (Fall 2026):** Time Series Analysis, Machine Learning, Corporate Finance.",
              ["coursework", "machine-learning"],
            ]),
          ],
        },
      ],
    },
    {
      id: id(),
      title: "Research & Data Projects",
      kind: "entries",
      entryLayout: "project",
      points: [],
      entries: [
        {
          id: id(),
          org: "Portfolio Risk Dashboard",
          title: "Personal project",
          subtitle: "Python, SQL, DuckDB",
          dateLabel: "Ongoing",
          points: [
            pt("DuckDB database", [
              "Built a DuckDB database of about 25,000 daily prices for eight ETFs (2010 to present) with automated loading and data-quality checks.",
              ["sql", "data-engineering", "data-quality"],
            ]),
            pt("VaR / ES estimators", [
              "Implemented historical, parametric and GARCH-based Value-at-Risk and expected-shortfall estimators in Python and SQL, checked with Kupiec coverage backtests.",
              ["risk", "python", "sql", "quant"],
            ]),
            pt("Stress-period analysis", [
              "Comparing model accuracy across calm and stressed markets (2008, 2020, 2022) and summarizing the results in a short report.",
              ["risk", "research", "writing"],
            ]),
          ],
        },
        {
          id: id(),
          org: "House Price Regression Study",
          title: "Applied Regression (course project)",
          subtitle: "R",
          start: "2026-04",
          points: [
            pt(
              "Regression models",
              [
                "Built multiple regression models of house prices on 2,900 sales, checking assumptions and comparing specifications with cross-validation.",
                ["regression", "r", "statistics"],
              ],
              [
                "Modelled house prices for 2,900 sales with multiple regression in **R**, validating assumptions and choosing the final model by cross-validation.",
                ["regression", "r", "statistics", "quant"],
              ],
            ),
            pt("Written report", [
              "Wrote a 10-page report explaining the results and their limitations for non-technical readers.",
              ["writing", "communication"],
            ]),
          ],
        },
        {
          id: id(),
          org: "Customer Churn Analysis",
          title: "Statistics Club case competition",
          subtitle: "Python, Tableau",
          start: "2025-11",
          points: [
            pt("Churn model", [
              "Built a logistic regression model to predict customer churn and presented the findings to a panel of judges, placing 2nd of 18 teams.",
              ["python", "classification", "presentation"],
            ]),
          ],
        },
      ],
    },
    {
      id: id(),
      title: "Experience & Leadership",
      kind: "entries",
      entryLayout: "role",
      points: [],
      entries: [
        {
          id: id(),
          org: "Northwind Analytics",
          title: "Data Analyst Intern",
          start: "2026-05",
          end: "2026-08",
          points: [
            pt(
              "Report automation",
              [
                "Automated a weekly sales report in Python and SQL, cutting preparation time from 4 hours to 30 minutes.",
                ["python", "sql", "automation"],
              ],
              [
                "Replaced a manual weekly sales report with an automated **Python** pipeline, saving the team about 3.5 hours a week.",
                ["python", "automation", "client-facing"],
              ],
            ),
            pt("Retention analysis", [
              "Analyzed retention data for 12,000 customer accounts and presented three recommendations to the marketing team.",
              ["analysis", "communication", "client-facing"],
            ]),
          ],
        },
        {
          id: id(),
          org: "Lakeshore University",
          title: "Teaching Assistant, Introductory Statistics",
          start: "2025-09",
          end: "present",
          points: [
            pt(
              "Tutorials and grading",
              ["Run weekly tutorials for 40 students and grade assignments under tight turnaround times.", ["teaching", "attention-to-detail"]],
              [
                "Explain statistical concepts to 40 first-year students in weekly tutorials and hold office hours before each exam.",
                ["teaching", "communication"],
              ],
            ),
          ],
        },
        {
          id: id(),
          org: "Student Investment Club",
          title: "Treasurer",
          start: "2025-04",
          end: "present",
          points: [
            pt("Budget management", [
              "Manage a $15,000 annual budget, track expenses and present monthly budget-to-actual reports to the executive team.",
              ["leadership", "budgeting", "finance"],
            ]),
          ],
        },
      ],
    },
    { id: id(), title: "Skills", kind: "skills", entries: [], points: [] },
  ],
  skills: [
    {
      id: id(),
      label: "Data & analysis",
      items: items("Python (pandas)", "R", "SQL", "Excel (PivotTables, XLOOKUP)", "regression", "hypothesis testing", "data visualization"),
    },
    { id: id(), label: "Tools", items: items("Tableau", "Power BI", "Bloomberg", "Git", "DuckDB") },
    { id: id(), label: "Languages", items: items("English", "Spanish (conversational)") },
  ],
};

const version = buildDefaultVersion(library, { id: VERSION_ID, name: "Sample – Data Analyst Intern", now });
version.company = "Example Corp";
version.role = "Data Analyst Intern";

mkdirSync("data/versions", { recursive: true });
writeFileSync(LIB, JSON.stringify(LibrarySchema.parse(library), null, 2) + "\n");
writeFileSync(`data/versions/${VERSION_ID}.json`, JSON.stringify(VersionSchema.parse(version), null, 2) + "\n");
console.log("Seeded", LIB, "and", `data/versions/${VERSION_ID}.json`);
