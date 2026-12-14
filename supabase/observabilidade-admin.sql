-- Monitoramento enxuto do site, com leitura exclusiva da conta proprietária.
-- Aplicar uma vez no SQL Editor do Supabase antes de abrir a aba no admin.
begin;

create or replace function private.admin_e_dono_observabilidade()
returns boolean
language sql stable security definer set search_path = ''
as $function$
  select coalesce(auth.uid() = 'ab664aec-d0a6-4bd5-a1eb-87928ec3342e'::uuid, false)
    and exists (
      select 1 from public.admin_usuarios a
      where a.user_id = auth.uid() and a.ativo is true and a.is_superadmin is true
    );
$function$;
revoke all on function private.admin_e_dono_observabilidade() from public, anon, authenticated;
grant execute on function private.admin_e_dono_observabilidade() to authenticated;

create table if not exists public.site_sessoes_monitoramento (
  session_id uuid primary key,
  tipo text not null check (tipo in ('publico', 'admin')),
  pagina text not null default '/',
  atualizado_em timestamptz not null default now()
);
create index if not exists site_sessoes_monitoramento_atualizado_idx
  on public.site_sessoes_monitoramento (atualizado_em desc);
alter table public.site_sessoes_monitoramento enable row level security;
revoke all on public.site_sessoes_monitoramento from public, anon, authenticated;

create table if not exists public.site_erros_monitoramento (
  id bigint generated always as identity primary key,
  session_id uuid,
  fingerprint text not null default '',
  categoria text not null,
  mensagem text not null,
  contexto text not null default '',
  status_http integer,
  pagina text not null default '/',
  ocorrido_em timestamptz not null default now()
);
alter table public.site_erros_monitoramento add column if not exists fingerprint text not null default '';
create index if not exists site_erros_monitoramento_ocorrido_idx
  on public.site_erros_monitoramento (ocorrido_em desc);
create index if not exists site_erros_monitoramento_sessao_ocorrido_idx
  on public.site_erros_monitoramento (session_id, ocorrido_em desc);
alter table public.site_erros_monitoramento enable row level security;
revoke all on public.site_erros_monitoramento from public, anon, authenticated;
revoke all on sequence public.site_erros_monitoramento_id_seq from public, anon, authenticated;
drop policy if exists site_erros_monitoramento_owner_select on public.site_erros_monitoramento;
create policy site_erros_monitoramento_owner_select on public.site_erros_monitoramento
  for select to authenticated using (private.admin_e_dono_observabilidade());
drop policy if exists site_erros_monitoramento_owner_delete on public.site_erros_monitoramento;
create policy site_erros_monitoramento_owner_delete on public.site_erros_monitoramento
  for delete to authenticated using (private.admin_e_dono_observabilidade());

create table if not exists public.site_acessos_monitoramento (
  id bigint generated always as identity primary key,
  session_id uuid not null,
  tipo text not null check (tipo in ('rank_view', 'admin_login')),
  pagina text not null default '/',
  ocorrido_em timestamptz not null default now()
);
create index if not exists site_acessos_monitoramento_ocorrido_idx
  on public.site_acessos_monitoramento (ocorrido_em desc);
create index if not exists site_acessos_monitoramento_session_ocorrido_idx
  on public.site_acessos_monitoramento (session_id, ocorrido_em desc);
alter table public.site_acessos_monitoramento enable row level security;
revoke all on public.site_acessos_monitoramento from public, anon, authenticated;
revoke all on sequence public.site_acessos_monitoramento_id_seq from public, anon, authenticated;

create or replace function public.registrar_sessao_monitoramento(
  p_session_id uuid, p_tipo text, p_pagina text
)
returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  if p_session_id is null or p_tipo not in ('publico', 'admin') then
    raise exception 'Sessão de monitoramento inválida';
  end if;
  if p_tipo = 'admin' and not exists (
    select 1 from public.admin_usuarios a
    where a.user_id = auth.uid() and a.ativo is true
  ) then
    raise exception 'Sessão administrativa não autorizada';
  end if;
  insert into public.site_sessoes_monitoramento (session_id, tipo, pagina, atualizado_em)
  values (p_session_id, p_tipo, left(coalesce(p_pagina, '/'), 180), now())
  on conflict (session_id) do update
    set tipo = excluded.tipo, pagina = excluded.pagina, atualizado_em = now();
  delete from public.site_sessoes_monitoramento where atualizado_em < now() - interval '1 day';
end;
$function$;
revoke all on function public.registrar_sessao_monitoramento(uuid, text, text) from public;
grant execute on function public.registrar_sessao_monitoramento(uuid, text, text) to anon, authenticated;

create or replace function public.registrar_erro_monitoramento(
  p_session_id uuid,
  p_fingerprint text,
  p_categoria text,
  p_mensagem text,
  p_contexto text,
  p_status_http integer,
  p_pagina text
)
returns boolean
language plpgsql security definer set search_path = ''
as $function$
begin
  if p_session_id is null or nullif(trim(p_mensagem), '') is null then return false; end if;
  if (select count(*) from public.site_erros_monitoramento e
      where e.session_id = p_session_id and e.ocorrido_em > now() - interval '1 hour') >= 80 then
    return false;
  end if;
  insert into public.site_erros_monitoramento
    (session_id, fingerprint, categoria, mensagem, contexto, status_http, pagina, ocorrido_em)
  values (
    p_session_id,
    left(coalesce(p_fingerprint, ''), 32),
    left(coalesce(nullif(p_categoria, ''), 'JAVASCRIPT'), 60),
    left(p_mensagem, 500), left(coalesce(p_contexto, ''), 1200),
    case when p_status_http between 100 and 599 then p_status_http else null end,
    left(coalesce(p_pagina, '/'), 180), now()
  );
  delete from public.site_erros_monitoramento where ocorrido_em < now() - interval '90 days';
  return true;
end;
$function$;
revoke all on function public.registrar_erro_monitoramento(uuid, text, text, text, text, integer, text) from public;
grant execute on function public.registrar_erro_monitoramento(uuid, text, text, text, text, integer, text) to anon, authenticated;

create or replace function public.registrar_acesso_monitoramento(
  p_session_id uuid, p_tipo text, p_pagina text
)
returns boolean
language plpgsql security definer set search_path = ''
as $function$
begin
  if p_session_id is null or p_tipo not in ('rank_view', 'admin_login') then return false; end if;
  if p_tipo = 'admin_login' and not exists (
    select 1 from public.admin_usuarios a
    where a.user_id = auth.uid() and a.ativo is true
  ) then
    return false;
  end if;
  if p_tipo = 'rank_view' and (
    select count(*) from public.site_acessos_monitoramento a
    where a.session_id = p_session_id and a.tipo = 'rank_view'
      and a.ocorrido_em > now() - interval '1 hour'
  ) >= 120 then
    return false;
  end if;
  insert into public.site_acessos_monitoramento (session_id, tipo, pagina, ocorrido_em)
  values (p_session_id, p_tipo, left(coalesce(p_pagina, '/'), 180), now());
  delete from public.site_acessos_monitoramento where ocorrido_em < now() - interval '90 days';
  return true;
end;
$function$;
revoke all on function public.registrar_acesso_monitoramento(uuid, text, text) from public;
grant execute on function public.registrar_acesso_monitoramento(uuid, text, text) to anon, authenticated;

create or replace function public.obter_metricas_observabilidade()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_banco_bytes bigint;
  v_tabelas_publicas_bytes bigint;
  v_storage_bytes bigint := 0;
  v_erros_24h bigint;
  v_erros_7d bigint;
  v_sessoes_publicas bigint;
  v_sessoes_admin bigint;
  v_erros_recentes jsonb;
  v_visitas_ranking_24h bigint;
  v_visitas_ranking_7d bigint;
  v_visitas_ranking_30d bigint;
  v_logins_admin_24h bigint;
  v_logins_admin_7d bigint;
  v_logins_admin_30d bigint;
  v_acessos_recentes jsonb;
begin
  if not private.admin_e_dono_observabilidade() then
    raise exception 'Acesso exclusivo da conta proprietária';
  end if;

  select count(*) filter (where s.tipo = 'publico'), count(*) filter (where s.tipo = 'admin')
    into v_sessoes_publicas, v_sessoes_admin
    from public.site_sessoes_monitoramento s
    where s.atualizado_em > now() - interval '3 minutes';

  v_banco_bytes := pg_catalog.pg_database_size(pg_catalog.current_database());
  select coalesce(sum(pg_catalog.pg_total_relation_size(c.oid)), 0)::bigint
    into v_tabelas_publicas_bytes
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'm', 'p');

  if pg_catalog.to_regclass('storage.objects') is not null then
    execute $sql$
      select coalesce(sum(case
        when (o.metadata ->> 'size') ~ '^[0-9]+$' then (o.metadata ->> 'size')::bigint
        else 0 end), 0)::bigint
      from storage.objects o
    $sql$ into v_storage_bytes;
  end if;

  select count(*) into v_erros_24h from public.site_erros_monitoramento e
    where e.ocorrido_em >= now() - interval '24 hours';
  select count(*) into v_erros_7d from public.site_erros_monitoramento e
    where e.ocorrido_em >= now() - interval '7 days';
  select coalesce(jsonb_agg(to_jsonb(recentes)), '[]'::jsonb) into v_erros_recentes
    from (
      select e.id, e.categoria, e.mensagem, e.contexto, e.status_http, e.pagina, e.ocorrido_em
      from public.site_erros_monitoramento e order by e.ocorrido_em desc limit 50
    ) recentes;

  select count(*) filter (where a.tipo = 'rank_view' and a.ocorrido_em >= now() - interval '24 hours'),
         count(*) filter (where a.tipo = 'rank_view' and a.ocorrido_em >= now() - interval '7 days'),
         count(*) filter (where a.tipo = 'rank_view' and a.ocorrido_em >= now() - interval '30 days'),
         count(*) filter (where a.tipo = 'admin_login' and a.ocorrido_em >= now() - interval '24 hours'),
         count(*) filter (where a.tipo = 'admin_login' and a.ocorrido_em >= now() - interval '7 days'),
         count(*) filter (where a.tipo = 'admin_login' and a.ocorrido_em >= now() - interval '30 days')
    into v_visitas_ranking_24h, v_visitas_ranking_7d, v_visitas_ranking_30d,
         v_logins_admin_24h, v_logins_admin_7d, v_logins_admin_30d
    from public.site_acessos_monitoramento a;
  select coalesce(jsonb_agg(to_jsonb(recentes)), '[]'::jsonb) into v_acessos_recentes
    from (
      select a.tipo, a.pagina, a.ocorrido_em
      from public.site_acessos_monitoramento a
      order by a.ocorrido_em desc limit 50
    ) recentes;

  return jsonb_build_object(
    'sessoes_publicas_ativas', v_sessoes_publicas,
    'sessoes_admin_ativas', v_sessoes_admin,
    'banco_bytes', v_banco_bytes,
    'tabelas_publicas_bytes', v_tabelas_publicas_bytes,
    'storage_bytes', v_storage_bytes,
    'erros_24h', v_erros_24h,
    'erros_7d', v_erros_7d,
    'erros_recentes', v_erros_recentes,
    'visitas_ranking_24h', v_visitas_ranking_24h,
    'visitas_ranking_7d', v_visitas_ranking_7d,
    'visitas_ranking_30d', v_visitas_ranking_30d,
    'logins_admin_24h', v_logins_admin_24h,
    'logins_admin_7d', v_logins_admin_7d,
    'logins_admin_30d', v_logins_admin_30d,
    'acessos_recentes', v_acessos_recentes
  );
end;
$function$;
revoke all on function public.obter_metricas_observabilidade() from public, anon;
grant execute on function public.obter_metricas_observabilidade() to authenticated;

create or replace function public.limpar_erros_monitoramento()
returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  if not private.admin_e_dono_observabilidade() then
    raise exception 'Acesso exclusivo da conta proprietária';
  end if;
  delete from public.site_erros_monitoramento;
end;
$function$;
revoke all on function public.limpar_erros_monitoramento() from public, anon;
grant execute on function public.limpar_erros_monitoramento() to authenticated;

commit;
