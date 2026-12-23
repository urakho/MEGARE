# MEGARE agent instructions

**KEEP IT SIMPLE, STUPID (KISS).** Simplicity is the overriding engineering priority for this project, including its documentation and agent workflows.

## Engineering principles

- Choose the simplest solution that satisfies actual requirements. Prefer plain JavaScript and existing browser APIs when sufficient.
- Avoid speculative abstractions, unnecessary architectural patterns, dependencies, files, layers, and indirection. Add a technology or dependency only with a demonstrated need and clear justification.
- Keep changes small, focused, safe, and understandable to a beginner programmer. Use clear variable and function names and reuse existing functions where practical.
- Preserve working functionality, established gameplay, and balance unless the task explicitly requests a change. Prefer incremental refactoring over rewrites; do not rewrite large areas without an explicit request.

## Project overview and navigation

MEGARE is a browser game about tank and mech combat against bots. It uses Canvas 2D, DOM UI, browser audio and localStorage. Classic scripts share mutable state. This migration branch uses Vite. Run `npm ci`, `npm run dev`, `npm test`, then `npm run build` and `npm run preview` for local checks. Vue owns the SPA shell and dialogs. Vue Router uses hash history. Use `npm run build:beta` to include developer tools in a local preview.

The public game is hosted on [GitHub Pages](https://urakho.github.io/MEGARE/) from `main`; pushing updates to `main` publishes them without a separate manual deployment step. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for publishing details. The approved migration target is a Render Static Site at `https://megare.epicvales.online` (EpicVales Studio); see the [Vue specification](plans/VUE_MIGRATION_SPEC.md) and [plan](plans/VUE_MIGRATION_PLAN.md).

Read the relevant documents before substantial changes:

| Need | Source |
| --- | --- |
| Purpose, features, technology, repository layout | [docs/PROJECT.md](docs/PROJECT.md) |
| Current architecture, entry points, state, dependencies, limitations | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Existing gameplay rules and progression | [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) |
| Running, testing, conventions, assets | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| External materials, authors, and licenses for credits | [docs/ASSET_SOURCES.md](docs/ASSET_SOURCES.md) |
| Confirmed direction and open technical decisions | [docs/ROADMAP.md](docs/ROADMAP.md) |
| Known non-blocking technical debt and follow-ups | [docs/TECH_DEBT.md](docs/TECH_DEBT.md) |
| Approved Vue SPA and PWA migration rationale, save transfer, hosting and installation | [docs/VUE_MIGRATION.md](docs/VUE_MIGRATION.md) |
| Reusable project skills, when available | [.agents/skills/](.agents/skills/) |
| Active implementation plans: Vue 3 SPA and PWA migration | [spec](plans/VUE_MIGRATION_SPEC.md), [plan](plans/VUE_MIGRATION_PLAN.md) |

Reusable development workflows are available in `.agents/skills/`; choose the relevant skill below. The `plans/` directory is reserved for concrete plans; a tracking placeholder is not an approved plan.

## Development rules

- Use LF line endings in tracked text files on every platform. Follow `.gitattributes` and `.editorconfig`. Run the regression suite once without a separate CRLF checkout.
- Use CodeGraph to search and explore game code and its relationships when available; verify relevant source and use other search tools when needed.
- Inspect the actual code and Git status before editing. Preserve pre-existing modifications, untracked work, and test artifacts; avoid unrelated changes.
- Follow existing conventions unless there is a concrete reason to improve them. Understand script order, shared state, callers, and subsystem dependencies before refactoring.
- Check implementations and tests before documenting behavior. Distinguish implemented functionality, known limitations, and future goals. Filenames, UI descriptions, and old chat assessments are not sufficient evidence by themselves.
- Verify changes with appropriate existing tests and, when relevant, browser checks; see [development instructions](docs/DEVELOPMENT.md). Never claim tests passed unless they were executed, and report verification limits accurately.
- Write new or changed code comments in English. Keep them concise and useful, explaining the behavior or a non-obvious reason. Keep technical documentation in English and preserve existing identifiers and game terminology.
- Register every new external resource in [docs/ASSET_SOURCES.md](docs/ASSET_SOURCES.md) in the same change. Record the local file or usage, original source URL, site, author, and license or usage terms. Note edits and any required credit wording. Keep applicable license notices with the files.
- Plan and implement only work an agent can do locally on this computer: code, tests, local builds and `npm run preview` checks. Do not add plan tasks, checkboxes or acceptance items for remote hosting, DNS, deployment accounts, release authorization or checks on physical devices. When such an owner action is a real prerequisite for the code work, mention it in the relevant document as an owner's step outside the plan, in one sentence.

## Responses

These rules apply to both Codex and GitHub Copilot:

- Write the main response in the language of the user's request. Keep explanations short, practical, and focused. Provide code first when the user requests code.
- **End every response with exactly one short English sentence on its own final line, in commit-message style, describing the work actually performed.** This is an explicit exception to the main-response language rule. Use only a few words where practical.
- Describe documentation, planning, or inspection accurately when no code was changed. Never imply an edit or successful check that did not happen.

## Documentation maintenance

For every user request, assess whether the work affects documented information. When it does, update all relevant documentation as part of the same task before considering the request complete. This includes README files when present, the relevant files in `docs/`, and any other affected repository documentation. Keep descriptions, instructions, examples, and links accurate and up to date with the resulting implementation and confirmed decisions.

Documentation updates are required when changing architecture, important public interfaces or subsystem boundaries, game mechanics, development or build workflows, supported platforms or technologies, or important architectural decisions. Edit only the documents and sections that need changes; a trivial change requires no documentation edit if existing documentation remains accurate. Do not create a README or another document solely to record that a task was completed.

Keep rules here, detailed project facts in the linked documents, and concrete task plans in `plans/` when needed. Avoid redundant documents and copying source code or full documentation into this file. Keep current implementation separate from the goals in the roadmap.

## Skills and knowledge across conversations

Reusable project skills belong in `.agents/skills/`. Recommend a skill only when practical experience reveals a genuinely useful, repeatable workflow. Do not automatically create skills, placeholder `SKILL.md` files, registries, or loaders for individual tasks.

| Request | Skill |
| --- | --- |
| Improve artwork, animation, materials, effects, containers, or visual UI consistency | [game-visuals](.agents/skills/game-visuals/SKILL.md) |
| Change weapons, balance, abilities, control effects, AI combat, or obstacle interactions | [tank-mechanics](.agents/skills/tank-mechanics/SKILL.md) |
| Diagnose and fix broken behavior or a regression | [bugfix-regression](.agents/skills/bugfix-regression/SKILL.md) |
| Diagnose lag or optimize measured rendering, AI, physics, storage, or animation work | [performance-profiling](.agents/skills/performance-profiling/SKILL.md) |

For defects, start with `bugfix-regression`; for lag, start with `performance-profiling`. Read relevant subsystem guidance as needed. Each skill links detailed references; load only the sections relevant to the task. Historical examples explain failure modes, while current source/tests and the user's request determine the required behavior.

Repository files are the persistent source of project knowledge. Previous conversation history must not be required to understand the project. Preserve important verified knowledge in the appropriate repository document so a new conversation can continue using the repository alone. Do not rely on automatic memory as the only source of important information.

GitHub Copilot enters through [.github/copilot-instructions.md](.github/copilot-instructions.md), which delegates to this file. Maintain shared rules here so both agents receive consistent guidance.
