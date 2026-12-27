-- Role permission seeding
--
-- public.roles is shared by every Geiger app. The browser created a project's missing roles, which only an organization
-- owner or admin may do, and never added Forms permissions to roles another app had created first. A teammate who opened
-- a project before its owner got no role, and Admin, Manager, Member and Viewer roles from another app showed an empty Forms.
-- * The database now creates the roles when a person first joins (forms.rbac_ensure_membership calls forms.rbac_seed_roles).
-- * System roles without any Forms permission get the Forms defaults once; metadata.forms_seeded records it ('added', or
--   'kept' for a role that already had some), so permissions an admin removes later stay removed. Other products'
--   permissions are never changed.
--
-- Owns (new): forms.rbac_system_roles(), forms.rbac_add_role_permissions(uuid), forms.rbac_seed_roles(uuid).
-- Becomes the owner of: forms.rbac_ensure_membership(uuid, uuid), from 20261024205726_rbac_owner_grade_guard.
-- forms.rbac_system_roles() mirrors systemRoles in geiger-rbac.config.js; lib/rbac/system_roles.test.mjs fails when they differ.

-- @up

-- The Forms role catalog, generated from geiger-rbac.config.js.
create or replace function forms.rbac_system_roles()
returns table (key text, name text, description text, color text, sort integer, permissions text[])
language sql immutable set search_path = '' as $$
  values
    ('owner', 'Owner', 'Full access to everything, including billing.', 'violet', 0, array[
      '*'
    ]),
    ('admin', 'Admin', 'Manage the workspace, team and roles — no billing control.', 'blue', 1, array[
      'forms.overview.view', 'forms.forms.view', 'forms.responses.view', 'forms.analytics.view',
      'forms.templates.view', 'forms.folders.view', 'forms.shared.view', 'forms.archived.view',
      'forms.settings.view', 'forms.analytics_dropoff.view', 'forms.analytics_attribution.view',
      'forms.analytics_abtest.view', 'forms.analytics_reports.view', 'forms.responses_partial.view',
      'forms.responses_retention.view', 'forms.collab_roles.view', 'forms.collab_comments.view',
      'forms.collab_activity.view', 'forms.security_spam.view', 'forms.security_gdpr.view',
      'forms.security_access.view', 'forms.security_hipaa.view', 'forms.integ_api.view',
      'forms.integ_webhooks.view', 'forms.dev_hooks.view', 'forms.dev_headless.view', 'forms.dev_frontend.view',
      'forms.form.edit', 'forms.form.publish', 'forms.form.delete', 'forms.response.export',
      'forms.response.delete', 'forms.team.invite', 'forms.team.assign', 'forms.role.manage',
      'forms.settings.manage'
    ]),
    ('manager', 'Manager', 'Run forms and invite teammates; can''t edit roles or billing.', 'emerald', 2, array[
      'forms.overview.view', 'forms.forms.view', 'forms.responses.view', 'forms.analytics.view',
      'forms.templates.view', 'forms.folders.view', 'forms.shared.view', 'forms.archived.view',
      'forms.settings.view', 'forms.analytics_dropoff.view', 'forms.analytics_attribution.view',
      'forms.analytics_abtest.view', 'forms.analytics_reports.view', 'forms.responses_partial.view',
      'forms.responses_retention.view', 'forms.collab_roles.view', 'forms.collab_comments.view',
      'forms.collab_activity.view', 'forms.security_spam.view', 'forms.security_gdpr.view',
      'forms.security_access.view', 'forms.security_hipaa.view', 'forms.integ_api.view',
      'forms.integ_webhooks.view', 'forms.dev_hooks.view', 'forms.dev_headless.view', 'forms.dev_frontend.view',
      'forms.form.edit', 'forms.form.publish', 'forms.response.export', 'forms.team.invite', 'forms.team.assign'
    ]),
    ('member', 'Member', 'Day-to-day operational access to the workspace.', 'amber', 3, array[
      'forms.overview.view', 'forms.forms.view', 'forms.responses.view', 'forms.analytics.view',
      'forms.templates.view', 'forms.folders.view', 'forms.shared.view', 'forms.archived.view',
      'forms.analytics_dropoff.view', 'forms.analytics_attribution.view', 'forms.analytics_abtest.view',
      'forms.analytics_reports.view', 'forms.responses_partial.view', 'forms.collab_comments.view',
      'forms.collab_activity.view', 'forms.form.edit', 'forms.response.export'
    ]),
    ('viewer', 'Viewer', 'Read-only access to the overview and reports.', 'slate', 4, array[
      'forms.overview.view', 'forms.analytics.view', 'forms.analytics_dropoff.view',
      'forms.analytics_attribution.view', 'forms.analytics_abtest.view', 'forms.analytics_reports.view'
    ]);
$$;
revoke all on function forms.rbac_system_roles() from public, anon, authenticated;
grant execute on function forms.rbac_system_roles() to service_role;

-- Adds the Forms defaults to a project's system roles that never had them; returns how many roles it marked.
create or replace function forms.rbac_add_role_permissions(p_project_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.roles r
     set permissions = case when x.has_defaults then r.permissions
           else r.permissions || array(select p from unnest(d.permissions) with ordinality u(p, n) where not (p = any (r.permissions)) order by n) end,
         metadata = coalesce(r.metadata, '{}'::jsonb)
           || jsonb_build_object('forms_seeded', case when x.has_defaults then 'kept' else 'added' end)
    from forms.rbac_system_roles() d,
         lateral (
           select exists (
             select 1 from public.roles o, unnest(o.permissions) p
              where o.project_id = p_project_id and o.key = d.key and o.deleted_at is null
                and (p = '*' or p like 'forms.%')
           ) as has_defaults
         ) x
   where r.project_id = p_project_id
     and r.key = d.key
     and r.key <> 'owner'
     and r.is_system
     and r.deleted_at is null
     and not (coalesce(r.metadata, '{}'::jsonb) ? 'forms_seeded');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function forms.rbac_add_role_permissions(uuid) from public, anon, authenticated;
grant execute on function forms.rbac_add_role_permissions(uuid) to service_role;

-- Safe for any project member to call: nothing about the result is caller-controlled.
create or replace function forms.rbac_seed_roles(p_project_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_project_id is null or auth.uid() is null or forms.can_access_project(p_project_id) is not true then
    return false;
  end if;

  insert into public.roles (project_id, key, name, description, color, permissions, is_system, sort, created_by, metadata)
  select p_project_id, d.key, d.name, d.description, d.color, d.permissions, true, d.sort, auth.uid(),
         jsonb_build_object('key', d.key)
           || case when d.key = 'owner' then '{}'::jsonb else jsonb_build_object('forms_seeded', 'added') end
    from forms.rbac_system_roles() d
  on conflict (project_id, key) where key is not null and deleted_at is null do nothing;

  perform forms.rbac_add_role_permissions(p_project_id);
  return true;
end;
$$;
revoke all on function forms.rbac_seed_roles(uuid) from public, anon;
grant execute on function forms.rbac_seed_roles(uuid) to authenticated, service_role;

create or replace function forms.rbac_ensure_membership(p_project_id uuid, p_default_role uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role uuid;
begin
  if v_uid is null or p_project_id is null or not forms.can_access_project(p_project_id) then
    return false;
  end if;
  if exists (select 1 from forms.role_grants where project_id = p_project_id and user_id = v_uid and deleted_at is null) then
    return true;
  end if;
  -- A revoked grant is a decision, not a gap.
  if exists (select 1 from forms.role_grants where project_id = p_project_id and user_id = v_uid) then
    return false;
  end if;
  -- A new project has no roles yet, and roles another app created may hold no Forms permission.
  perform forms.rbac_seed_roles(p_project_id);
  if forms.is_project_owner(p_project_id) then
    select id into v_role from public.roles where project_id = p_project_id and key = 'owner' and deleted_at is null limit 1;
  end if;
  if v_role is null then
    select id into v_role from public.roles where project_id = p_project_id and key = 'member' and deleted_at is null limit 1;
  end if;
  if v_role is null then
    return false;
  end if;
  insert into forms.role_grants (project_id, user_id, role_id, granted_by)
  values (p_project_id, v_uid, v_role, v_uid)
  on conflict do nothing;
  return true;
end;
$$;

-- Existing projects.
select forms.rbac_add_role_permissions(p.project_id)
  from (select distinct r.project_id from public.roles r where r.project_id is not null and r.deleted_at is null) p;

-- @down

create or replace function forms.rbac_ensure_membership(p_project_id uuid, p_default_role uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role uuid;
begin
  if v_uid is null or p_project_id is null or not forms.can_access_project(p_project_id) then
    return false;
  end if;
  if exists (select 1 from forms.role_grants where project_id = p_project_id and user_id = v_uid and deleted_at is null) then
    return true;
  end if;
  -- A revoked grant is a decision, not a gap.
  if exists (select 1 from forms.role_grants where project_id = p_project_id and user_id = v_uid) then
    return false;
  end if;
  if forms.is_project_owner(p_project_id) then
    select id into v_role from public.roles where project_id = p_project_id and key = 'owner' and deleted_at is null limit 1;
  end if;
  if v_role is null then
    select id into v_role from public.roles where project_id = p_project_id and key = 'member' and deleted_at is null limit 1;
  end if;
  if v_role is null then
    return false;
  end if;
  insert into forms.role_grants (project_id, user_id, role_id, granted_by)
  values (p_project_id, v_uid, v_role, v_uid)
  on conflict do nothing;
  return true;
end;
$$;

drop function if exists forms.rbac_seed_roles(uuid);
drop function if exists forms.rbac_add_role_permissions(uuid);
drop function if exists forms.rbac_system_roles();

-- Takes back only what this file added; every other product's keys stay.
update public.roles r
   set permissions = case when r.metadata ->> 'forms_seeded' = 'added'
         then array(select p from unnest(r.permissions) with ordinality u(p, n) where p not like 'forms.%' order by n)
         else r.permissions end,
       metadata = r.metadata - 'forms_seeded'
 where r.metadata ? 'forms_seeded';
