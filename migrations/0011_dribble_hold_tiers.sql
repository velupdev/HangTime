-- Air-stall holds are Quick 0.3s, Medium 0.6s, and Long 1s.
-- Older 2s and 3s rows stay valid.
alter table dribble_sessions drop constraint if exists dribble_sessions_hold_ms_chk;
alter table dribble_sessions
  add constraint dribble_sessions_hold_ms_chk check (
    hold_ms is null or hold_ms in (300, 600, 1000, 2000, 3000)
  );
