import { graphql } from "./gql";

// The project's fields are found by `getProject`, and asked for by name. The
// `with*` variables leave out those the project doesn't have.
export const issueFragment = graphql(`
  fragment GitHubIssue on Issue {
    id
    number
    title
    body
    url
    state
    repository {
      name
      owner {
        login
      }
    }
    assignees(first: 10) {
      nodes {
        login
      }
    }
    blockedBy(first: 50) {
      nodes {
        id
      }
    }
    blocking(first: 50) {
      nodes {
        id
      }
    }
    projectItems(first: 20) {
      nodes {
        project {
          id
        }
        status: fieldValueByName(name: $statusField) @include(if: $withStatus) {
          ... on ProjectV2ItemFieldSingleSelectValue {
            name
          }
        }
        iteration: fieldValueByName(name: $iterationField)
          @include(if: $withIteration) {
          ... on ProjectV2ItemFieldIterationValue {
            title
          }
        }
        estimate: fieldValueByName(name: $estimateField)
          @include(if: $withEstimate) {
          ... on ProjectV2ItemFieldNumberValue {
            number
          }
        }
      }
    }
  }
`);

export const getRootIssueQueryDocument = graphql(`
  query GetGitHubRootIssue(
    $owner: String!
    $repo: String!
    $number: Int!
    $after: String
    $statusField: String!
    $withStatus: Boolean!
    $iterationField: String!
    $withIteration: Boolean!
    $estimateField: String!
    $withEstimate: Boolean!
  ) {
    repository(owner: $owner, name: $repo) {
      id
      issue(number: $number) {
        id
        title
        subIssues(first: 50, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            ...GitHubIssue
          }
        }
      }
    }
  }
`);

export const getIssuesByIdQueryDocument = graphql(`
  query GetGitHubIssuesById(
    $ids: [ID!]!
    $statusField: String!
    $withStatus: Boolean!
    $iterationField: String!
    $withIteration: Boolean!
    $estimateField: String!
    $withEstimate: Boolean!
  ) {
    nodes(ids: $ids) {
      ... on Issue {
        ...GitHubIssue
      }
    }
  }
`);

export const getIssueTitleQueryDocument = graphql(`
  query GetGitHubIssueTitle($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) {
      id
      issue(number: $number) {
        id
        title
      }
    }
  }
`);

export const getProjectQueryDocument = graphql(`
  query GetGitHubProject($owner: String!, $number: Int!) {
    repositoryOwner(login: $owner) {
      id
      ... on ProjectV2Owner {
        projectV2(number: $number) {
          id
          title
          fields(first: 50) {
            nodes {
              ... on ProjectV2Field {
                id
                name
                dataType
              }
              ... on ProjectV2SingleSelectField {
                id
                name
                dataType
                options {
                  id
                  name
                  color
                }
              }
              ... on ProjectV2IterationField {
                id
                name
                dataType
                configuration {
                  iterations {
                    id
                    title
                    startDate
                    duration
                  }
                  completedIterations {
                    id
                    title
                    startDate
                    duration
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`);

export const getProjectsQueryDocument = graphql(`
  query GetGitHubProjects {
    viewer {
      id
      login
      projectsV2(first: 50, orderBy: { field: UPDATED_AT, direction: DESC }) {
        nodes {
          id
          number
          title
          closed
        }
      }
      organizations(first: 50) {
        nodes {
          id
          login
          projectsV2(
            first: 50
            orderBy: { field: UPDATED_AT, direction: DESC }
          ) {
            nodes {
              id
              number
              title
              closed
            }
          }
        }
      }
    }
  }
`);

export const getProjectParentIssuesQueryDocument = graphql(`
  query GetGitHubProjectParentIssues($projectId: ID!, $after: String) {
    node(id: $projectId) {
      id
      ... on ProjectV2 {
        items(first: 100, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            content {
              ... on Issue {
                id
                number
                title
                state
                repository {
                  name
                  owner {
                    login
                  }
                }
                subIssuesSummary {
                  total
                }
              }
            }
          }
        }
      }
    }
  }
`);

export const addBlockedByMutationDocument = graphql(`
  mutation AddGitHubBlockedBy($issueId: ID!, $blockingIssueId: ID!) {
    addBlockedBy(
      input: { issueId: $issueId, blockingIssueId: $blockingIssueId }
    ) {
      issue {
        id
      }
      blockingIssue {
        id
      }
    }
  }
`);

export const removeBlockedByMutationDocument = graphql(`
  mutation RemoveGitHubBlockedBy($issueId: ID!, $blockingIssueId: ID!) {
    removeBlockedBy(
      input: { issueId: $issueId, blockingIssueId: $blockingIssueId }
    ) {
      issue {
        id
      }
      blockingIssue {
        id
      }
    }
  }
`);
