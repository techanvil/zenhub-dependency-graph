import type { CodegenConfig } from "@graphql-codegen/cli";

// Each provider has its own schema, and its own generated `graphql()`, which
// only its own documents use.
const config: CodegenConfig = {
  ignoreNoDocuments: true, // for better experience with the watcher
  generates: {
    "./src/providers/zenhub/gql/": {
      preset: "client",
      // schema: "https://api.zenhub.com/public/graphql/",
      schema: "./zenhub-schema.graphql",
      documents: [
        "src/providers/zenhub/**/*.{ts,tsx}",
        "!src/providers/zenhub/gql/**",
      ],
    },
    "./src/providers/github/gql/": {
      preset: "client",
      // Fetched by script/fetch-github-schema.sh.
      schema: "./github-schema.graphql",
      documents: [
        "src/providers/github/**/*.{ts,tsx}",
        "!src/providers/github/gql/**",
      ],
      // GitHub's schema is large, so only generate the types that the
      // documents use.
      config: {
        onlyOperationTypes: true,
        enumsAsTypes: true,
      },
      presetConfig: {
        fragmentMasking: false,
      },
    },
  },
};

export default config;
