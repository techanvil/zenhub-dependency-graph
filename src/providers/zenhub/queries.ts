import { graphql } from "./gql";

export const getWorkspaceQueryDocument = graphql(`
  query GetWorkSpace($workspaceName: String!) {
    viewer {
      id
      searchWorkspaces(query: $workspaceName) {
        nodes {
          id
          name
          zenhubOrganization {
            id
            name
          }
          activeSprint {
            id
            name
          }
          sprints(filters: { state: { eq: OPEN } }) {
            nodes {
              id
              name
            }
          }
        }
      }
    }
  }
`);

export const getRepoAndPipelinesQueryDocument = graphql(`
  query GetRepoAndPipelines($workspaceId: ID!) {
    workspace(id: $workspaceId) {
      id
      defaultRepository {
        id
        ghId
      }
      pipelinesConnection {
        nodes {
          id
          name
        }
      }
    }
  }
`);

/*
export const EpicIssue_IssueFragment = graphql(`
  fragment EpicIssue_IssueFragment on Issue {
    number
    title
    htmlUrl
    state
    assignees {
      nodes {
        login
        # name
      }
    }
    blockingIssues {
      nodes {
        number
      }
    }
    blockedIssues {
      nodes {
        number
      }
    }
    pipelineIssue(workspaceId: $workspaceId) {
      pipeline {
        name
      }
    }
    estimate {
      value
    }
    sprints {
      nodes {
        # id
        name
      }
    }
  }
`);
*/

// TODO: Check whether the pipeline filter is relevant for the new `GetEpicChildIssues` query, otherwise remove this document.
// export const getEpicLinkedIssuesQueryDocument = graphql(`
//   query GetEpicLinkedIssues(
//     $workspaceId: ID!
//     $repositoryId: ID!
//     $repositoryGhId: Int!
//     $epicIssueNumber: Int!
//     $pipelineIds: [ID!]!
//   ) {
//     linkedIssues: searchIssues(
//       workspaceId: $workspaceId
//       epicIssueByInfo: {
//         repositoryGhId: $repositoryGhId
//         issueNumber: $epicIssueNumber
//       }
//       includeClosed: true
//       filters: { repositoryIds: [$repositoryId], pipelineIds: $pipelineIds }
//     ) {
//       nodes {
//         # ...EpicIssue_IssueFragment
//         id
//         number
//         title
//         body
//         htmlUrl
//         state
//         assignees {
//           nodes {
//             id
//             login
//             # name
//           }
//         }
//         blockingIssues {
//           nodes {
//             id
//             number
//           }
//         }
//         blockedIssues {
//           nodes {
//             id
//             number
//           }
//         }
//         pipelineIssue(workspaceId: $workspaceId) {
//           id
//           pipeline {
//             id
//             name
//           }
//         }
//         estimate {
//           value
//         }
//         sprints {
//           nodes {
//             id
//             name
//           }
//         }
//       }
//     }
//   }
// `);

export const getEpicChildIssuesQueryDocument = graphql(`
  query GetEpicChildIssues(
    $workspaceId: ID!
    $repositoryGhId: Int!
    $epicIssueNumber: Int!
  ) {
    issueByInfo(
      issueNumber: $epicIssueNumber
      repositoryGhId: $repositoryGhId
    ) {
      githubChildIssues {
        nodes {
          id
          number
          title
          body
          htmlUrl
          state
          assignees {
            nodes {
              id
              login
              # name
            }
          }
          blockingIssues {
            nodes {
              id
              number
            }
          }
          blockedIssues {
            nodes {
              id
              number
            }
          }
          pipelineIssue(workspaceId: $workspaceId) {
            id
            pipeline {
              id
              name
            }
          }
          estimate {
            value
          }
          sprints {
            nodes {
              id
              name
            }
          }
        }
      }
    }
  }
`);

export const getIssueByNumberQueryDocument = graphql(`
  query GetIssueByNumber(
    $workspaceId: ID!
    $repositoryGhId: Int!
    $issueNumber: Int!
  ) {
    issueByInfo(issueNumber: $issueNumber, repositoryGhId: $repositoryGhId) {
      id
      number
      title
      body
      htmlUrl
      state
      assignees {
        nodes {
          id
          login
          # name
        }
      }
      pipelineIssue(workspaceId: $workspaceId) {
        id
        pipeline {
          id
          name
        }
      }
      blockingIssues {
        nodes {
          id
          number
        }
      }
      blockedIssues {
        nodes {
          id
          number
        }
      }
      sprints {
        nodes {
          id
          name
        }
      }
      estimate {
        value
      }
    }
  }
`);

export const getSimpleIssueByNumberQueryDocument = graphql(`
  query GetSimpleIssueByNumber($repositoryGhId: Int!, $issueNumber: Int!) {
    issueByInfo(issueNumber: $issueNumber, repositoryGhId: $repositoryGhId) {
      id
      number
      title
    }
  }
`);

export const getAllOrganizationsQueryDocument = graphql(`
  query GetAllOrganizations {
    viewer {
      id
      zenhubOrganizations {
        nodes {
          id
          name
          workspaces {
            nodes {
              id
              name
            }
          }
        }
      }
    }
  }
`);

export const getAllEpicsBySearchQueryDocument = graphql(`
  query GetAllEpicsBySearch(
    $zenhubOrganizationId: ID!
    $workspaceId: ID!
    $after: String
  ) {
    node(id: $zenhubOrganizationId) {
      id
      ... on ZenhubOrganization {
        searchStrategicIssues(
          workspaceId: $workspaceId
          states: [OPEN, CLOSED]
          order: { field: CREATED_AT, direction: DESC }
          first: 100
          after: $after
        ) {
          nodes {
            id
            issue {
              id
              number
              title
              closedAt
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    }
  }
`);

export const createBlockageMutationDocument = graphql(`
  mutation CreateBlockage($blockingId: ID!, $blockedId: ID!) {
    createBlockage(
      input: {
        blocking: { id: $blockingId, type: ISSUE }
        blocked: { id: $blockedId, type: ISSUE }
      }
    ) {
      blockage {
        id
      }
    }
  }
`);

export const deleteIssueDependencyMutationDocument = graphql(`
  mutation DeleteIssueDependency(
    $repositoryGhId: Int!
    $blockingIssueNumber: Int!
    $blockedIssueNumber: Int!
  ) {
    deleteIssueDependency(
      input: {
        blockingIssue: {
          repositoryGhId: $repositoryGhId
          issueNumber: $blockingIssueNumber
        }
        blockedIssue: {
          repositoryGhId: $repositoryGhId
          issueNumber: $blockedIssueNumber
        }
      }
    ) {
      issueDependency {
        id
      }
    }
  }
`);
