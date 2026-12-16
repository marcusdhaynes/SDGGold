-- SDGGold account progress sync. Confined to app_sdggold.
create table if not exists app_sdggold.progress_documents (
  owner_id uuid not null,
  course_key text not null,
  snapshot jsonb not null,
  client_updated bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (owner_id, course_key)
);
alter table app_sdggold.progress_documents enable row level security;
revoke all on app_sdggold.progress_documents from anon, authenticated;
