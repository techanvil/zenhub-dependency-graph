# Epigraph

The epic dependency graph: shows which issues block which, for a Zenhub epic, or a GitHub parent issue and its sub-issues. Formerly ZDG, the Zenhub Dependency Graph.

**Try it at https://techanvil.github.io/epigraph/**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/graph-dark.png">
  <img alt="A dependency graph of a parent issue's sub-issues, coloured by status, with the current sprint's issues outlined." src="docs/screenshots/graph-light.png">
</picture>

## Features

- **See what blocks what.** Issues are laid out in dependency order, so the work that can start now is at the top, and arrows show what each issue unblocks.
- **Status at a glance.** Issues are coloured by their Zenhub pipeline or GitHub project status. The legend lets you pick each status's colour, and hide statuses you don't need to see.
- **Iterations and estimates.** Choose a sprint (or other iteration) to outline its issues. Cards can show assignees, estimates and iterations too.
- **Issues outside the epic.** Issues elsewhere that block the epic's issues are shown and marked as external, optionally with those its issues block in turn.
- **Issue previews.** Hover over an issue and click its info icon to read its description, without leaving the graph.
- **Arrange it your way.** Drag issues around, or lasso several and move them together. Layouts are saved for each epic, and `Ctrl`+`Z` / `Ctrl`+`Shift`+`Z` undo and redo moves.
- **Edit dependencies.** Hold `Ctrl` to drag a new dependency from one issue to another, move an arrow's end to another issue, or delete an arrow. Changes are queued up, then applied to Zenhub or GitHub together.
- **Find, zoom and export.** Find an issue with `Ctrl`+`F`, zoom and fit to view, and download the graph as SVG or copy it as a PNG.
- **Shareable links.** The URL carries the epic, sprint, status colours and settings, so a link shows others the same graph.
- **Light and dark themes.**

<p>
  <img alt="An issue's preview, showing its assignees, estimate, status and description." src="docs/screenshots/issue-preview.png" width="49%">
  <img alt="The legend, with a colour and an on/off switch for each status." src="docs/screenshots/legend.png" width="49%">
</p>

## Sources

Choose where issues come from with the selector in the header.

- **Zenhub**: graphs an epic's issues in a workspace, coloured by pipeline. Needs a Zenhub API key.
- **GitHub Projects**: graphs a parent issue's sub-issues, using GitHub's issue dependencies ("blocked by" / "blocking"), coloured by the project's Status field. A project's iteration field (e.g. "Sprint") outlines the issues in the chosen iteration, and a number field named Estimate, Story points, Points or Size gives their estimates. Needs a GitHub token (see below). Projects can be entered as `owner/number` or by URL, and parent issues as `owner/repo#number`, `repo#number` or by URL.

### GitHub token permissions

The token is kept in your browser's local storage, so it's best to make one just for this app, with no more access than it needs.

A **classic token** is simplest, and works across all your projects and organisations:

| Scope                 | Why                                                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read:project`        | Reads projects: their fields, statuses, iterations and items. (`project` works too, but also allows writing to projects, which the app doesn't do.) |
| `repo`                | Reads issues in private repositories, and applies dependency changes. If all the issues are in public repositories, `public_repo` is enough.        |
| `read:org` (optional) | Lists the projects of organisations whose membership you've kept private. Without it, enter those projects as `owner/number`.                       |

For organisations that use SAML single sign-on, the token must also be authorised for the organisation.

A **fine-grained token** can be narrower, but only covers one account or organisation, so use a classic token if your projects or issues span several. Give it:

- **Repository access**: every repository with issues in the graph, including those of issues outside the parent issue that block (or are blocked by) its sub-issues.
- **Repository permissions**: Issues: Read and write (or Read-only to only view graphs). Metadata: Read is added automatically.
- **Organization permissions**: Projects: Read, for organisation projects.

Fine-grained tokens may not reach projects owned by a user rather than an organisation, and may not list your organisations' projects; enter those as `owner/number`, or use a classic token.

## Settings

Open **Menu → Settings** to set your API key or token, and to choose what the graph shows: issues outside the epic, issues with no dependencies, card details, the grid, related-issue highlighting, animations and more.

<img alt="The settings' Display tab." src="docs/screenshots/settings.png" width="420">

## Development

Epigraph is a React app, built with [Vite](https://vitejs.dev/), using [Chakra UI](https://chakra-ui.com/), [D3](https://d3js.org/) and [d3-dag](https://github.com/erikbrinkman/d3-dag) for the graph, [Jotai](https://jotai.org/) for state, and [urql](https://commerce.nearform.com/open-source/urql/) with [GraphQL Code Generator](https://the-guild.dev/graphql/codegen) for typed API queries.

It needs Node.js 22 or later (see `.nvmrc`).

| Command               | What it does                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`         | Runs the app at http://localhost:3000, regenerating GraphQL types as queries change.                                                                 |
| `npm test`            | Runs the tests, with [Vitest](https://vitest.dev/).                                                                                                  |
| `npm run build`       | Builds the app to `build/`.                                                                                                                          |
| `npm run preview`     | Serves the build locally.                                                                                                                            |
| `npm run generate`    | Generates TypeScript types from each provider's GraphQL schema (`zenhub-schema.graphql` and `github-schema.graphql`). Runs before `dev` and `build`. |
| `npm run lint:js-fix` | Formats the code with Prettier.                                                                                                                      |
| `npm run screenshots` | Retakes the screenshots in `docs/screenshots/`.                                                                                                      |

To update GitHub's schema, run `script/fetch-github-schema.sh`. To publish the app to https://techanvil.github.io/epigraph/, run `script/publish.sh`.

### Screenshots

The README's screenshots show made-up data: `script/screenshots.mjs` runs the dev server in a headless browser, and answers the app's GitHub requests with the fictional project in `script/screenshot-fixtures.mjs`, so no token is needed. It uses Playwright's Chromium if installed (`npx playwright install chromium`), or else your Chrome.

## Related

For the Epigraph integration with Gemini, see [Chrysalis](https://github.com/techanvil/chrysalis/).
