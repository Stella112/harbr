// Minimal type for react-dom's createPortal (used by app/connect.tsx). react-dom 19.3.1 ships no types and
// @types/react-dom is not a dependency here; this declares only the one function the app uses.
declare module "react-dom" {
  import type { ReactNode, ReactPortal } from "react";
  export function createPortal(children: ReactNode, container: Element | DocumentFragment, key?: string | null): ReactPortal;
}
