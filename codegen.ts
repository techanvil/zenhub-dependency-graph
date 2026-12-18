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
  },
};

export default config;
