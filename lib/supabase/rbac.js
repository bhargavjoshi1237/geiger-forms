import { createClient, isSupabaseConfigured } from "./client";
import { schemaClient } from "@/supabase/components/forms-client";
import rbacConfig from "@/geiger-rbac.config";

// Data-access layer for authorization. Mirrors geiger-events/lib/supabase/rbac.js.
// Roles are SHARED suite-wide (public.roles); grants are per-product
// (forms.role_grants) so adopting Forms never changes access in another app.
// Pure: validate, console.error on failure, return null/false/[] — never throw.

const ROLES_TABLE = "roles";
const GRANTS_TABLE = "role_grants";

function publicClient() {
  return createClient().schema("public");
}

function grantsClient() {
  return schemaClient();
}

export function normalizeRole(row) {
  if (!row) return null;
  const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  return {
    id: row.id,
    projectId: row.project_id ?? null,
    key: row.key ?? meta.key ?? null,
    name: row.name ?? "",
    description: row.description ?? "",
    color: row.color ?? "slate",
    permissions: Array.isArray(row.permissions) ? row.permissions : [],
    isSystem: row.is_system ?? false,
    sort: row.sort ?? 0,
    createdBy: row.created_by ?? null,
    createdAt: row.created_at ?? null,
    ...meta,
  };
}

export function normalizeGrant(row) {
  if (!row) return null;
  const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  return {
    id: row.id,
    projectId: row.project_id ?? null,
    userId: row.user_id ?? null,
    roleId: row.role_id ?? null,
    scope: row.scope && typeof row.scope === "object" ? row.scope : {},
    status: row.status ?? "active",
    grantedBy: row.granted_by ?? null,
    createdAt: row.created_at ?? null,
    deletedAt: row.deleted_at ?? null,
    ...meta,
  };
}

function roleToRow(input) {
  const row = {};
  const map = {
    projectId: "project_id",
    key: "key",
    name: "name",
    description: "description",
    color: "color",
    isSystem: "is_system",
    sort: "sort",
    createdBy: "created_by",
  };
  for (const [key, col] of Object.entries(map)) {
    if (key in input) row[col] = input[key];
  }
  if ("permissions" in input) {
    row.permissions = Array.isArray(input.permissions) ? input.permissions : [];
  }
  return row;
}

export async function listRoles(projectId) {
  if (!projectId || !isSupabaseConfigured()) return null;
  try {
    const { data, error } = await publicClient()
      .from(ROLES_TABLE)
      .select("*")
      .eq("project_id", projectId)
      .is("deleted_at", null)
      .order("is_system", { ascending: false })
      .order("sort", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) {
      console.error("[rbac.listRoles]", error.message);
      return null;
    }
    return (data || []).map(normalizeRole);
  } catch (e) {
    console.error("[rbac.listRoles]", e);
    return null;
  }
}

export async function createRole(input) {
  if (!isSupabaseConfigured()) return null;
  try {
    const payload = roleToRow(input);
    if (input.id) payload.id = input.id;
    const { data, error } = await publicClient()
      .from(ROLES_TABLE)
      .insert(payload)
      .select("*")
      .single();
    if (error) {
      console.error("[rbac.createRole]", error.message);
      return null;
    }
    return normalizeRole(data);
  } catch (e) {
    console.error("[rbac.createRole]", e);
    return null;
  }
}

export async function updateRole(id, patch) {
  if (!id || !isSupabaseConfigured()) return null;
  try {
    const { data, error } = await publicClient()
      .from(ROLES_TABLE)
      .update(roleToRow(patch))
      .eq("id", id)
      .select("*")
      .single();
    if (error) {
      console.error("[rbac.updateRole]", error.message);
      return null;
    }
    return normalizeRole(data);
  } catch (e) {
    console.error("[rbac.updateRole]", e);
    return null;
  }
}

export async function softDeleteRole(id) {
  if (!id || !isSupabaseConfigured()) return false;
  try {
    const { error } = await publicClient()
      .from(ROLES_TABLE)
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      console.error("[rbac.softDeleteRole]", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error("[rbac.softDeleteRole]", e);
    return false;
  }
}

// System roles (Owner aside, it holds "*") that are missing, or that another Geiger app created without any Forms permission.
export function rolesNeedSeeding(roles) {
  const byKey = new Map((roles || []).filter((r) => r.key).map((r) => [r.key, r]));
  return rbacConfig.systemRoles.some(({ key }) => {
    const role = byKey.get(key);
    if (!role) return true;
    if (key === "owner" || !role.isSystem || role.forms_seeded) return false;
    return !role.permissions.some((p) => p === "*" || p.startsWith("forms."));
  });
}

// Creates a project's missing system roles and gives shared ones their Forms defaults, once, through forms.rbac_seed_roles.
// The database does it because public.roles is writable only by org owners and admins, and a teammate may arrive first.
export async function ensureSystemRoles(projectId) {
  if (!projectId || !isSupabaseConfigured()) return [];
  const existing = await listRoles(projectId);
  if (existing === null) return [];
  if (!rolesNeedSeeding(existing)) return existing;
  try {
    const { error } = await grantsClient().rpc("rbac_seed_roles", { p_project_id: projectId });
    if (error) {
      console.error("[rbac.ensureSystemRoles]", error.message);
      return existing;
    }
    return (await listRoles(projectId)) ?? existing;
  } catch (e) {
    console.error("[rbac.ensureSystemRoles]", e);
    return existing;
  }
}

export async function listGrants(projectId) {
  if (!projectId || !isSupabaseConfigured()) return null;
  try {
    const { data, error } = await grantsClient()
      .from(GRANTS_TABLE)
      .select("*")
      .eq("project_id", projectId)
      .is("deleted_at", null);
    if (error) {
      console.error("[rbac.listGrants]", error.message);
      return null;
    }
    return (data || []).map(normalizeGrant);
  } catch (e) {
    console.error("[rbac.listGrants]", e);
    return null;
  }
}

export async function listUserGrants(projectId, userId) {
  if (!projectId || !userId || !isSupabaseConfigured()) return null;
  try {
    const { data, error } = await grantsClient()
      .from(GRANTS_TABLE)
      .select("*")
      .eq("project_id", projectId)
      .eq("user_id", userId)
      .is("deleted_at", null);
    if (error) {
      console.error("[rbac.listUserGrants]", error.message);
      return null;
    }
    return (data || []).map(normalizeGrant);
  } catch (e) {
    console.error("[rbac.listUserGrants]", e);
    return null;
  }
}

export function memberInitials(name) {
  const parts = String(name || "").trim().split(/[\s@._-]+/).filter(Boolean);
  return ((parts.length >= 2 ? parts[0][0] + parts[1][0] : parts[0]?.slice(0, 2)) || "?").toUpperCase();
}

function normalizeMember(row) {
  if (!row) return null;
  const name = row.name || row.email?.split("@")[0] || "Member";
  return {
    id: row.user_id,
    name,
    email: row.email ?? "",
    avatarUrl: row.avatar_url ?? null,
    initials: memberInitials(name),
    roleId: row.role_id ?? null,
    roleKey: row.role_key ?? null,
    roleName: row.role_name ?? "",
  };
}

// Active project members with display info (forms.rbac_list_members; identity comes from auth.users).
export async function listMembers(projectId) {
  if (!projectId || !isSupabaseConfigured()) return null;
  try {
    const { data, error } = await grantsClient().rpc("rbac_list_members", { p_project_id: projectId });
    if (error) {
      console.error("[rbac.listMembers]", error.message);
      return null;
    }
    return (data || []).map(normalizeMember);
  } catch (e) {
    console.error("[rbac.listMembers]", e);
    return null;
  }
}

export async function ensureMembership(projectId, defaultRoleId = null) {
  if (!projectId || !isSupabaseConfigured()) return null;
  try {
    const { data, error } = await grantsClient().rpc("rbac_ensure_membership", {
      p_project_id: projectId,
      p_default_role: defaultRoleId ?? null,
    });
    if (error) {
      console.error("[rbac.ensureMembership]", error.message);
      return null;
    }
    return data ?? null;
  } catch (e) {
    console.error("[rbac.ensureMembership]", e);
    return null;
  }
}

export async function grantRole({ id, projectId, userId, roleId, scope = {}, grantedBy = null }) {
  if (!projectId || !userId || !roleId || !isSupabaseConfigured()) return null;
  try {
    const sb = grantsClient();
    const { data: existing } = await sb
      .from(GRANTS_TABLE)
      .select("id")
      .eq("project_id", projectId)
      .eq("user_id", userId)
      .eq("role_id", roleId)
      .limit(1)
      .maybeSingle();
    const payload = {
      project_id: projectId,
      user_id: userId,
      role_id: roleId,
      scope: scope || {},
      status: "active",
      granted_by: grantedBy,
      deleted_at: null,
    };
    const query = existing?.id
      ? sb.from(GRANTS_TABLE).update(payload).eq("id", existing.id)
      : sb.from(GRANTS_TABLE).insert(id ? { ...payload, id } : payload);
    const { data, error } = await query.select("*").single();
    if (error) {
      console.error("[rbac.grantRole]", error.message);
      return null;
    }
    return normalizeGrant(data);
  } catch (e) {
    console.error("[rbac.grantRole]", e);
    return null;
  }
}

export async function updateGrantScope(id, scope) {
  if (!id || !isSupabaseConfigured()) return null;
  try {
    const { data, error } = await grantsClient()
      .from(GRANTS_TABLE)
      .update({ scope: scope || {} })
      .eq("id", id)
      .select("*")
      .single();
    if (error) {
      console.error("[rbac.updateGrantScope]", error.message);
      return null;
    }
    return normalizeGrant(data);
  } catch (e) {
    console.error("[rbac.updateGrantScope]", e);
    return null;
  }
}

export async function revokeGrant(id) {
  if (!id || !isSupabaseConfigured()) return false;
  try {
    const { data, error } = await grantsClient()
      .from(GRANTS_TABLE)
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) {
      console.error("[rbac.revokeGrant]", error.message);
      return false;
    }
    // RLS refuses a guarded grant by matching no rows, not with an error.
    return (data || []).length > 0;
  } catch (e) {
    console.error("[rbac.revokeGrant]", e);
    return false;
  }
}

export async function setMemberRole({ projectId, userId, roleId, scope, grantedBy = null, currentGrants = [] }) {
  if (!projectId || !userId || !roleId) return null;
  const mine = currentGrants.filter((g) => g.userId === userId);
  const inherited = scope ?? mine.find((g) => g.scope)?.scope ?? {};
  // Grant first so a refused change never leaves the member without a role; undo it if an old grant can't be revoked.
  const saved = await grantRole({ projectId, userId, roleId, scope: inherited, grantedBy });
  if (!saved) return null;
  const revoked = await Promise.all(mine.filter((g) => g.roleId !== roleId).map((g) => revokeGrant(g.id)));
  if (revoked.some((ok) => !ok)) {
    if (!mine.some((g) => g.roleId === roleId)) await revokeGrant(saved.id);
    return null;
  }
  return saved;
}
