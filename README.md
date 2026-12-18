# Epigraph

The epic dependency graph: shows which issues block which, for a Zenhub epic or a GitHub parent issue. Formerly ZDG, the Zenhub Dependency Graph.

https://techanvil.github.io/zenhub-dependency-graph/

For the Epigraph integration with Gemini, see https://github.com/techanvil/chrysalis/

## Sources

Choose where issues come from with the selector in the header.

- **Zenhub**: graphs an epic's issues in a workspace, coloured by pipeline. Needs a Zenhub API key.
- **GitHub Projects**: graphs a parent issue's sub-issues, using GitHub's issue dependencies ("blocked by" / "blocking"), coloured by the project's Status field. A project's iteration field (e.g. "Sprint") outlines the issues in the chosen iteration, and a number field named Estimate, Story points, Points or Size gives their estimates. Needs a GitHub token (see below). Projects can be entered as `owner/number` or by URL, and parent issues as `owner/repo#number`, `repo#number` or by URL.

### GitHub token permissions

The token is kept in your browser's local storage, so it's best to make one just for this app, with no more access than it needs.

A **classic token** is simplest, and works across all your projects and organisations:

| Scope | Why |
| --- | --- |
| `read:project` | Reads projects: their fields, statuses, iterations and items. (`project` works too, but also allows writing to projects, which the app doesn't do.) |
| `repo` | Reads issues in private repositories, and applies dependency changes. If all the issues are in public repositories, `public_repo` is enough. |
| `read:org` (optional) | Lists the projects of organisations whose membership you've kept private. Without it, enter those projects as `owner/number`. |

For organisations that use SAML single sign-on, the token must also be authorised for the organisation.

A **fine-grained token** can be narrower, but only covers one account or organisation, so use a classic token if your projects or issues span several. Give it:

- **Repository access**: every repository with issues in the graph, including those of issues outside the parent issue that block (or are blocked by) its sub-issues.
- **Repository permissions**: Issues: Read and write (or Read-only to only view graphs). Metadata: Read is added automatically.
- **Organization permissions**: Projects: Read, for organisation projects.

Fine-grained tokens may not reach projects owned by a user rather than an organisation, and may not list your organisations' projects; enter those as `owner/number`, or use a classic token.

---

# Getting Started

This project is built with [Vite](https://vitejs.dev/) and React, providing fast development and optimized production builds.

## Prerequisites

- Node.js (version 22 or higher)
- npm

## Available Scripts

In the project directory, you can run:

### `npm run dev`

Runs the app in development mode with hot module replacement.\
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload automatically when you make edits.\
You will also see any lint errors in the console.

This command also runs GraphQL code generation in watch mode to automatically update generated types when the schema changes.

### `npm run build`

Builds the app for production to the `build` folder.\
The build is optimized for the best performance with minification and tree-shaking.

The build is minified and the filenames include content hashes for optimal caching.\
Your app is ready to be deployed!

### `npm run preview`

Serves the production build locally for testing.\
This allows you to test the production build before deploying.

### `npm run generate`

Generates TypeScript types from each provider's GraphQL schema (`zenhub-schema.graphql` and `github-schema.graphql`).\
This command is automatically run before development and build.

To update GitHub's schema, run `script/fetch-github-schema.sh`.

### `npm run lint:js-fix`

Formats JavaScript and TypeScript files using Prettier.\
This helps maintain consistent code style across the project.

## Development

The project uses:

- **Vite** for fast development and building
- **React 18** with TypeScript
- **GraphQL** with code generation for type safety
- **Chakra UI** for component styling
- **D3.js** for data visualization
- **Jotai** for state management

## Learn More

- [Vite Documentation](https://vitejs.dev/)
- [React Documentation](https://reactjs.org/)
- [GraphQL Code Generator](https://the-guild.dev/graphql/codegen)
