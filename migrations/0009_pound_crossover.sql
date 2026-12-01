-- Pound crossover is a fourth target drill: two right, cross, two left, cross.
alter table dribble_sessions drop constraint if exists dribble_sessions_drill_chk;

alter table dribble_sessions
  add constraint dribble_sessions_drill_chk check (
    drill in (
      'right-pound',
      'left-pound',
      'crossover',
      'pound-crossover',
      'challenge'
    )
  );
