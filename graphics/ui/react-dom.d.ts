// react-dom ships no types here, and the app only uses these calls from it (flushSync and unmount: the Resolve titles).
declare module "react-dom" {
  export const createPortal: (children: import("react").ReactNode, container: Element | DocumentFragment) => import("react").ReactPortal;
  export const flushSync: (fn: () => void) => void;
}
declare module "react-dom/client" {
  export type Root = { render: (children: import("react").ReactNode) => void; unmount: () => void };
  export const createRoot: (container: Element) => Root;
}
