import { useMemo, useSyncExternalStore } from "react";
import type { ComponentProps } from "react";

// Hash-based routing for the dashboard: the route is everything after "#", such as "/applications?status=APPLIED".
type RouteState = { route: string; revision: number };

const events = new EventTarget();
let state: RouteState = { route: routeFromHash(), revision: 0 };

function routeFromHash() {
  const fragment = location.hash.slice(1);
  return fragment.startsWith("/") && !fragment.startsWith("//") ? fragment : "/";
}

function publish(route: string) {
  state = { route, revision: state.revision + 1 };
  events.dispatchEvent(new Event("change"));
}

window.addEventListener("popstate", () => {
  if (state.route !== routeFromHash()) publish(routeFromHash());
});
window.addEventListener("hashchange", () => {
  if (state.route !== routeFromHash()) publish(routeFromHash());
});

function subscribe(callback: () => void) {
  events.addEventListener("change", callback);
  return () => events.removeEventListener("change", callback);
}

export const refresh = () => publish(state.route);
export const useRoute = () => useSyncExternalStore(subscribe, () => state);

function go(route: string, replace: boolean) {
  if (state.route === route) return;
  history[replace ? "replaceState" : "pushState"](null, "", "#" + route);
  publish(route);
  window.scrollTo(0, 0);
}

const router = {
  push: (route: string) => go(route, false),
  replace: (route: string) => go(route, true),
  back: () => history.back(),
  refresh,
};
export const useRouter = () => router;
export function usePathname() {
  return useRoute().route.split("?", 1)[0];
}
export function useSearchParams() {
  const { route } = useRoute();
  return useMemo(() => new URLSearchParams(route.split("?")[1] ?? ""), [route]);
}
export function notFound(): never {
  throw new Error("APPLYTRACK_NOT_FOUND");
}

export default function Link({ href, onClick, target, ...props }: ComponentProps<"a">) {
  const local = typeof href === "string" && href.startsWith("/") && !href.startsWith("//");
  return (
    <a
      {...props}
      href={local ? "#" + href : href}
      target={target}
      onClick={(event) => {
        onClick?.(event);
        if (
          !local ||
          event.defaultPrevented ||
          target ||
          event.button !== 0 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return;
        event.preventDefault();
        router.push(href as string);
      }}
    />
  );
}
