import type React from "react";

import type { Session, SignInFunction, SignOutFunction } from "./auth-types";
import type { GraphData } from "./graph/types";

// These are provided for the chrysalis/Gemini integration,
// See https://github.com/techanvil/chrysalis

export interface AppAuthentication {
  // TODO: Provide abstractions around these types from @auth/core.
  session: Session | null;
  signIn: () => ReturnType<SignInFunction<"email">>;
  signInLabel: string;
  signOutLabel?: string;
  signOut: SignOutFunction;
}

export interface AppPanel {
  buttonTitle: string;
  PanelComponent: ({
    graphData,
  }: {
    graphData: GraphData | undefined;
  }) => React.ReactNode;
}
