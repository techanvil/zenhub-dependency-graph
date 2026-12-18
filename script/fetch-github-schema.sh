#!/bin/sh

# Fetches GitHub's public GraphQL schema, for the GitHub provider's codegen.

repo_root=$( cd "$( dirname "$0" )"/.. && pwd )

curl -sSfL https://docs.github.com/public/fpt/schema.docs.graphql > "$repo_root/github-schema.graphql"
