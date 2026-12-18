/**
 * How the GitHub provider's scope is written in the URL and shown: a project
 * as "owner/number", and a root issue as "owner/repo#number".
 */

export interface ProjectRef {
  /** The organisation or user that owns the project. */
  owner: string;
  number: number;
}

export interface IssueRef {
  owner: string;
  repo: string;
  number: number;
}

// GitHub logins and repository names.
const NAME = "[A-Za-z0-9_.-]+";

export function formatProjectRef({ owner, number }: ProjectRef) {
  return `${owner}/${number}`;
}

/**
 * The project, from "owner/number", or its URL, e.g.
 * https://github.com/orgs/owner/projects/1.
 */
export function parseProjectRef(input: string): ProjectRef | null {
  const trimmed = input.trim();

  const match =
    trimmed.match(new RegExp(`^(${NAME})/(\\d+)$`)) ??
    trimmed.match(
      new RegExp(
        `^(?:https?://)?github\\.com/(?:orgs|users)/(${NAME})/projects/(\\d+)(?:[/?#].*)?$`,
      ),
    );

  if (!match) {
    return null;
  }

  return { owner: match[1], number: parseInt(match[2], 10) };
}

export function formatIssueRef({ owner, repo, number }: IssueRef) {
  return `${owner}/${repo}#${number}`;
}

/**
 * The issue, from "owner/repo#number", its URL, or "repo#number" when a
 * default owner is given.
 */
export function parseIssueRef(
  input: string,
  defaultOwner?: string,
): IssueRef | null {
  const trimmed = input.trim();

  const match =
    trimmed.match(new RegExp(`^(${NAME})/(${NAME})#(\\d+)$`)) ??
    trimmed.match(
      new RegExp(
        `^(?:https?://)?github\\.com/(${NAME})/(${NAME})/issues/(\\d+)(?:[/?#].*)?$`,
      ),
    );

  if (match) {
    return {
      owner: match[1],
      repo: match[2],
      number: parseInt(match[3], 10),
    };
  }

  const repoMatch = trimmed.match(new RegExp(`^(${NAME})#(\\d+)$`));

  if (repoMatch && defaultOwner) {
    return {
      owner: defaultOwner,
      repo: repoMatch[1],
      number: parseInt(repoMatch[2], 10),
    };
  }

  return null;
}

/**
 * How an issue is shown: its number alone if it's in the root issue's
 * repository, else with its repository's name, and its owner too if that's
 * not the root issue's owner.
 */
export function getDisplayId(
  { owner, repo, number }: IssueRef,
  root: Pick<IssueRef, "owner" | "repo">,
) {
  if (owner !== root.owner) {
    return `${owner}/${repo}#${number}`;
  }

  if (repo !== root.repo) {
    return `${repo}#${number}`;
  }

  return `${number}`;
}
