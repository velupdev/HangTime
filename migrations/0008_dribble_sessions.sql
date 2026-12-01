-- Dribble Lab rounds saved to a roster player. Video never leaves the phone.
create table if not exists dribble_sessions (
  id serial primary key,
  user_id text not null,
  player_id integer not null references players (id) on delete cascade,
  drill text not null,
  hits integer not null,
  average_split_ms double precision,
  fastest_split_ms double precision,
  duration_ms integer not null,
  created_at timestamptz not null default now(),
  constraint dribble_sessions_drill_chk check (
    drill in ('right-pound', 'left-pound', 'crossover', 'challenge')
  ),
  constraint dribble_sessions_hits_chk check (hits >= 0 and hits <= 400),
  constraint dribble_sessions_duration_chk check (duration_ms >= 1000 and duration_ms <= 120000)
);

create index if not exists dribble_sessions_player_created_idx
  on dribble_sessions (player_id, created_at desc);
