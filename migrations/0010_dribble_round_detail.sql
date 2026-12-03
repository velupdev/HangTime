-- Extra detail on a saved round. Existing rows stay valid: every new column is nullable.
alter table dribble_sessions add column if not exists height_tier text;
alter table dribble_sessions add column if not exists pound_count smallint;
alter table dribble_sessions add column if not exists hold_ms integer;

alter table dribble_sessions drop constraint if exists dribble_sessions_drill_chk;
alter table dribble_sessions
  add constraint dribble_sessions_drill_chk check (
    drill in (
      'right-pound',
      'left-pound',
      'crossover',
      'pound-crossover',
      'air-stall',
      'challenge'
    )
  );

alter table dribble_sessions drop constraint if exists dribble_sessions_height_tier_chk;
alter table dribble_sessions
  add constraint dribble_sessions_height_tier_chk check (
    height_tier is null or height_tier in ('low', 'mid', 'high')
  );

alter table dribble_sessions drop constraint if exists dribble_sessions_pound_count_chk;
alter table dribble_sessions
  add constraint dribble_sessions_pound_count_chk check (
    pound_count is null or pound_count between 1 and 3
  );

alter table dribble_sessions drop constraint if exists dribble_sessions_hold_ms_chk;
alter table dribble_sessions
  add constraint dribble_sessions_hold_ms_chk check (
    hold_ms is null or hold_ms in (1000, 2000, 3000)
  );
