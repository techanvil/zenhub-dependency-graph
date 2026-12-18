/**
 * The services the app can graph issues from, e.g. Zenhub, each implemented
 * as a provider. The rest of the app only talks to the services through
 * these interfaces.
 */
import type { ComponentType } from "react";

import type { GraphData, GraphNodeData } from "../graph/types";

export type ProviderId = "zenhub" | "github";

/**
 * What the provider calls things, in lower case, for the UI to use, e.g.
 * "epic" for Zenhub where another service might say "parent issue".
 */
export interface ProviderTerms {
  /** Where issues are organised, e.g. a Zenhub workspace. */
  container: string;
  containers: string;
  /** The issue whose graph is shown, e.g. a Zenhub epic. */
  root: string;
  roots: string;
  /** An issue's workflow status, e.g. a Zenhub pipeline. */
  status: string;
  statuses: string;
  /** A time-box issues are planned into, e.g. a Zenhub sprint. */
  iteration: string;
  iterations: string;
}

/**
 * What can be known about a provider without loading its client, so the
 * store can use it without importing the provider's queries and components.
 */
export interface ProviderMeta {
  id: ProviderId;
  /** The service's name, e.g. "Zenhub". */
  name: string;
  terms: ProviderTerms;
  auth: {
    /** Where the API key is kept in local storage. */
    storageKey: string;
    /** E.g. "Zenhub API key". */
    label: string;
    /** Where the user can make an API key. */
    helpUrl: string;
    /** The link text for `helpUrl`. */
    helpLabel: string;
  };
  /** Colours for statuses the user hasn't chosen a colour for. */
  defaultStatusColors: Readonly<Record<string, string>>;
  /** Abbreviations for statuses, which are otherwise shown as initials. */
  statusAbbreviations: Readonly<Record<string, string>>;
  /** The status the provider gives closed issues. */
  closedStatus: string;
  /**
   * Where the saved positions of the root issue's graph are kept in local
   * storage. They can't be moved once saved, so a provider must keep this
   * the same.
   */
  getLayoutStorageKey(root: string): string;
}

/** Which graph to show, as the user chose it in the provider's picker. */
export interface GraphScope {
  /** E.g. a Zenhub workspace name. */
  container: string;
  /** E.g. a Zenhub epic's issue number. */
  root: string;
  /** E.g. a Zenhub sprint name. Issues in it are outlined. */
  iteration: string;
}

export interface GraphDataOptions {
  /**
   * Whether to include issues outside the root issue that are blocked by
   * its issues, as well as those blocking them.
   */
  includeBlockedExternalIssues: boolean;
}

/** A status a container's issues can have, in the container's order. */
export interface ContainerStatus {
  name: string;
  /** The colour the service gives the status, if it does. */
  color?: string;
}

/** Applies dependency edits to the service. */
export interface DependencyWriter {
  addDependency(
    blocking: GraphNodeData,
    blocked: GraphNodeData,
    signal?: AbortSignal,
  ): Promise<void>;
  removeDependency(
    blocking: GraphNodeData,
    blocked: GraphNodeData,
    signal?: AbortSignal,
  ): Promise<void>;
}

/**
 * The controls for choosing what to graph. They're the provider's own, as
 * services organise issues differently (e.g. Zenhub organisations and
 * workspaces). They save the choice to the scope atoms (see
 * src/store/atoms.ts), and the root issue's title to `rootIssueTitleAtom`.
 */
export type ScopePicker = ComponentType;

export interface Provider extends ProviderMeta {
  ScopePicker: ScopePicker;

  getGraphData(
    scope: GraphScope,
    options: GraphDataOptions,
    signal: AbortSignal,
  ): Promise<GraphData>;

  /** The container's statuses, in order, for the legend. */
  getStatuses(
    container: string,
    signal: AbortSignal,
  ): Promise<readonly ContainerStatus[]>;

  dependencies: DependencyWriter;

  /** Clears any cached responses, so the next requests are made afresh. */
  clearCache(): Promise<void>;
}
