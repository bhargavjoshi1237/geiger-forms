"use client";

import { createContext, useCallback, useContext } from "react";
import { useRouter, useParams, usePathname, useSearchParams } from "next/navigation";
import { DEFAULT_VIEW, slugToView, viewToSlug } from "@/lib/workspace/views";
import { withPrefix } from "@/lib/workspace/base-path";

// URL model for the project workspace, mirroring geiger-events:
//   /project/<id>            → Overview
//   /project/<id>/<view>     → workspace view (slugified sidebar id)
// The legacy /forms?view=<id> entry point keeps working unscoped.
export const WorkspaceUrlContext = createContext(null);

export function useWorkspaceUrl() {
  const override = useContext(WorkspaceUrlContext);
  const router = useRouter();
  const params = useParams();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const projectId = params?.projectId || null;
  // The view comes from the pathname (/forms/project/… behind the hub): view changes use pushState, which useParams doesn't follow.
  const parts = pathname.split("/").filter(Boolean);
  const at = parts.indexOf("project");
  const viewSlug = at === -1 ? null : parts[at + 2];
  const view = (viewSlug && slugToView(viewSlug)) || DEFAULT_VIEW;
  const category = searchParams.get("category") || null;
  const section = searchParams.get("section") || "overview";
  const formParam = searchParams.get("form") || null;

  const buildUrl = useCallback(
    (next = {}) => {
      const pid = next.project !== undefined ? next.project : projectId;
      const qp = new URLSearchParams(searchParams.toString());
      qp.delete("view");
      for (const k of ["category", "form", "section"]) {
        if (next[k] !== undefined) {
          if (next[k]) qp.set(k, next[k]);
          else qp.delete(k);
        }
      }
      if (!pid) {
        const v = next.view !== undefined ? next.view : view;
        qp.set("view", v);
        return withPrefix(`/forms?${qp.toString()}`);
      }
      const nextView = next.view !== undefined ? next.view : view;
      const slug = nextView && nextView !== DEFAULT_VIEW ? viewToSlug(nextView) : "";
      let path = `/project/${pid}`;
      if (slug) path += `/${slug}`;
      const qs = qp.toString();
      return withPrefix(qs ? `${path}?${qs}` : path);
    },
    [projectId, view, searchParams],
  );

  const apply = useCallback(
    (next, { replace = false } = {}) => {
      const url = buildUrl(next);
      if (next.project !== undefined || !projectId) {
        if (replace) router.replace(url, { scroll: false });
        else router.push(url, { scroll: false });
        return;
      }
      // Every view is already in the browser and loads its own data, so moving within a project skips the server.
      const { pathname: path, search } = window.location;
      if (url === `${path}${search}`) return;
      if (replace) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [router, buildUrl, projectId],
  );

  const setProject = useCallback(
    (id) => apply({ project: id, category: null, form: null }),
    [apply],
  );
  const setView = useCallback(
    (next) => apply({ view: next, category: null, form: null }),
    [apply],
  );
  const setSection = useCallback(
    (next) => apply({ section: next }, { replace: true }),
    [apply],
  );
  // Opens a form's editor (optionally at a section) from any view; null closes it.
  const openForm = useCallback(
    (id, nextSection) => apply({ view: "Forms", form: id || null, section: id ? nextSection || "overview" : null }),
    [apply],
  );

  if (override) return override;

  return {
    projectId,
    view,
    category,
    section,
    form: formParam,
    buildUrl,
    setProject,
    setView,
    setSection,
    openForm,
  };
}
