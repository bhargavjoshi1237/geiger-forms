-- Agent changes
--
-- What the AI assistant changed on a form, one row per change, so each can be shown and undone.
-- forms.agent_save writes a form and its change row together, and only when the values the change was built from are still there.
-- Owns (new): forms.agent_changes, forms.agent_save(uuid, jsonb, jsonb, jsonb, uuid[]).

-- @up
create extension if not exists pgcrypto;
create schema if not exists forms;

create table if not exists forms.agent_changes (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references forms.forms (id) on delete cascade,
  session_id uuid not null,
  turn uuid not null,
  call_id text not null,
  input_mark text not null default '',
  user_id uuid not null default auth.uid(),
  target text not null,
  title text not null,
  details jsonb not null default '[]'::jsonb,
  section text,
  before jsonb not null,
  after jsonb not null,
  content text not null default '',
  undone_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  -- A call sent twice is one change.
  unique (form_id, session_id, call_id)
);
create index if not exists agent_changes_session_idx on forms.agent_changes (session_id, created_at);

alter table forms.agent_changes enable row level security;
revoke all on forms.agent_changes from public, anon, authenticated;
grant select, insert on forms.agent_changes to authenticated;
grant update (undone_at) on forms.agent_changes to authenticated;
grant all on forms.agent_changes to service_role;

drop policy if exists agent_changes_read on forms.agent_changes;
create policy agent_changes_read on forms.agent_changes
  for select to authenticated
  using (forms.can_form(form_id, 'forms.form.edit'));

drop policy if exists agent_changes_add on forms.agent_changes;
create policy agent_changes_add on forms.agent_changes
  for insert to authenticated
  with check (user_id = auth.uid() and forms.can_form(form_id, 'forms.form.edit'));

drop policy if exists agent_changes_undo on forms.agent_changes;
create policy agent_changes_undo on forms.agent_changes
  for update to authenticated
  using (forms.can_form(form_id, 'forms.form.edit'))
  with check (forms.can_form(form_id, 'forms.form.edit'));

-- p_seen and p_next are {"columns": {}, "settings": {}}; a null in p_next.settings removes that key.
-- Runs as the person, so the form's own access rules decide what they may change. Only the title, description, questions and
-- the settings listed here can be written: never the status, access, payments, notifications, webhooks or sharing.
create or replace function forms.agent_save(
  p_form uuid, p_seen jsonb, p_next jsonb, p_change jsonb default null, p_undone uuid[] default '{}'
)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_row forms.forms;
  v_change forms.agent_changes;
  v_columns jsonb := coalesce(p_next -> 'columns', '{}'::jsonb);
  v_patch jsonb := coalesce(p_next -> 'settings', '{}'::jsonb);
  v_stray text;
  c_settings constant text[] := array[
    'theme', 'coverStyle', 'coverUrl', 'coverGradient', 'showIcon', 'logoUrl', 'logoAlt', 'branding',
    'pageLayout', 'sidePosition', 'sideImageUrl', 'sideImageAlt', 'sideEyebrow', 'sideHeadline', 'sideTags', 'sideCredit',
    'layout', 'progressBar', 'locale', 'welcome', 'submitAnother', 'openDate', 'closeDate', 'closedMessage',
    'responseLimit', 'showResponseLimit', 'thankYouType', 'thankYouTitle', 'thankYouText', 'thankYouUrl', 'showScore',
    'saveResume', 'scoringEnabled', 'highThreshold', 'mediumThreshold', 'branchingEnabled', 'branches', 'quiz'
  ];
begin
  select k into v_stray from jsonb_object_keys(v_columns) k where k <> all (array['title', 'description', 'schema']) limit 1;
  if v_stray is null then
    select k into v_stray from jsonb_object_keys(v_patch) k where k <> all (c_settings) limit 1;
  end if;
  if v_stray is not null then
    raise exception 'The assistant can''t change %', v_stray using errcode = '42501';
  end if;

  select * into v_row from forms.forms where id = p_form and deleted_at is null for update;
  if not found then
    return jsonb_build_object('missing', true);
  end if;

  if exists (
    select 1 from jsonb_each(coalesce(p_seen -> 'columns', '{}'::jsonb)) s
    where s.value is distinct from coalesce(to_jsonb(v_row) -> s.key, 'null'::jsonb)
  ) or exists (
    select 1 from jsonb_each(coalesce(p_seen -> 'settings', '{}'::jsonb)) s
    where s.value is distinct from coalesce(v_row.settings -> s.key, 'null'::jsonb)
  ) then
    return jsonb_build_object('conflict', true);
  end if;

  update forms.forms set
    title = case when v_columns ? 'title' then v_columns ->> 'title' else title end,
    description = case when v_columns ? 'description' then v_columns ->> 'description' else description end,
    schema = case when v_columns ? 'schema' then v_columns -> 'schema' else schema end,
    settings = (coalesce(settings, '{}'::jsonb) || v_patch) - array(select p.key from jsonb_each(v_patch) p where p.value = 'null'::jsonb)
  where id = p_form
  returning * into v_row;
  -- Someone who may read the form but not edit it updates nothing.
  if not found then
    raise exception 'Not allowed to edit this form' using errcode = '42501';
  end if;

  if p_change is not null then
    insert into forms.agent_changes (form_id, session_id, turn, call_id, input_mark, target, title, details, section, before, after, content)
    select p_form, c.session_id, c.turn, c.call_id, coalesce(c.input_mark, ''), c.target, c.title, c.details, c.section, c.before, c.after, c.content
      from jsonb_populate_record(null::forms.agent_changes, p_change) c
    returning * into v_change;
  end if;

  update forms.agent_changes set undone_at = clock_timestamp()
   where id = any (p_undone) and form_id = p_form and undone_at is null;

  return jsonb_build_object('row', to_jsonb(v_row), 'change', case when p_change is not null then to_jsonb(v_change) end);
end;
$$;
revoke all on function forms.agent_save(uuid, jsonb, jsonb, jsonb, uuid[]) from public, anon;
grant execute on function forms.agent_save(uuid, jsonb, jsonb, jsonb, uuid[]) to authenticated, service_role;

-- @down
drop function if exists forms.agent_save(uuid, jsonb, jsonb, jsonb, uuid[]);
drop table if exists forms.agent_changes;
