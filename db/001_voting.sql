-- The voting system lives in its own schema inside the biodata database.
-- It adds nothing to, and changes nothing in, the biodata tables. Run it as the database owner.
do $$ begin
  if to_regclass('public.students') is null or to_regclass('public.enrolments') is null or to_regclass('public.settings') is null then
    raise exception 'This is not a biodata database at version 3. Bring biodata up to date first.';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'voting_app') then create role voting_app login; end if;
end $$;

create schema voting;
revoke all on schema voting from public;

-- ---------------------------------------------------------------- the only window onto the learner records

create view voting.school as
  select coalesce((select value->>'name' from public.settings where key = 'school'), 'Makindye Secondary School') as name,
         coalesce((select (value->>'year')::int from public.settings where key = 'current'),
                  extract(year from now() at time zone 'Africa/Kampala')::int) as year;

create view voting.school_classes as
  select id, level, stream, btrim(level || ' ' || stream) as name from public.classes;

-- A current student: marked active, and placed in a class for the school's current year.
-- Nothing about health, guardians, address, age or marks passes through here.
create view voting.current_students as
  select s.id as student_id, s.name, s.admission_no, s.sex, nullif(btrim(s.house), '') as house,
         c.id as class_id, c.level, c.name as class_name
  from public.students s
  join public.enrolments e on e.student_id = s.id and e.academic_year = (select year from voting.school)
  join voting.school_classes c on c.id = e.class_id
  where s.status = 'active';

-- ---------------------------------------------------------------- staff accounts (Better Auth), separate from biodata's

create table voting."user" (
  id text primary key, name text not null, email text not null unique, "emailVerified" boolean not null,
  image text, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  role text not null default 'teacher' check (role in ('admin', 'teacher', 'desk')),
  banned boolean, "banReason" text, "banExpires" timestamptz
);
create table voting.session (
  id text primary key, "expiresAt" timestamptz not null, token text not null unique,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null,
  "ipAddress" text, "userAgent" text, "userId" text not null references voting."user"(id) on delete cascade, "impersonatedBy" text
);
create table voting.account (
  id text primary key, "accountId" text not null, "providerId" text not null,
  "userId" text not null references voting."user"(id) on delete cascade,
  "accessToken" text, "refreshToken" text, "idToken" text,
  "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text, password text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null
);
create table voting.verification (
  id text primary key, identifier text not null, value text not null, "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now()
);
create table voting.staff (
  user_id text primary key references voting."user"(id) on delete cascade,
  must_change_password boolean not null default true
);

-- ---------------------------------------------------------------- elections

create table voting.elections (
  id integer generated always as identity primary key,
  title text not null check (length(btrim(title)) between 3 and 120),
  description text,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'counted', 'cancelled')),
  opens_at timestamptz, closes_at timestamptz,
  hide_below integer not null default 10 check (hide_below between 5 and 100),
  review_note text,
  created_by text not null references voting."user"(id), created_at timestamptz not null default now(),
  approved_by text references voting."user"(id), counted_at timestamptz, counted_by text references voting."user"(id),
  balanced boolean,
  check (closes_at is null or opens_at is null or closes_at > opens_at)
);
create table voting.election_classes (
  election_id integer not null references voting.elections(id) on delete cascade,
  class_id integer not null references public.classes(id) on delete restrict,
  primary key (election_id, class_id)
);
create table voting.posts (
  id integer generated always as identity primary key,
  election_id integer not null references voting.elections(id) on delete cascade,
  title text not null check (length(btrim(title)) between 2 and 80),
  sort integer not null default 0,
  scope text not null check (scope in ('school', 'level', 'class', 'house')),
  scope_value text, scope_class integer references public.classes(id) on delete restrict,
  seats integer not null default 1 check (seats between 1 and 10),
  candidate_sex text check (candidate_sex in ('M', 'F')),
  candidate_level text,
  unique (election_id, title),
  check ((scope = 'class') = (scope_class is not null)),
  check ((scope in ('level', 'house')) = (scope_value is not null))
);
create table voting.candidates (
  id integer generated always as identity primary key,
  election_id integer not null references voting.elections(id) on delete cascade,
  post_id integer not null references voting.posts(id) on delete cascade,
  student_id integer not null references public.students(id) on delete restrict,
  statement text check (length(statement) <= 160),
  ballot_name text, ballot_class text,   -- fixed when the election is approved
  unique (election_id, student_id)       -- a student stands for one post in an election
);

-- ---------------------------------------------------------------- codes, voters and totals

create table voting.codes (
  id uuid primary key default gen_random_uuid(),
  election_id integer not null references voting.elections(id) on delete restrict,
  student_id integer not null references public.students(id) on delete restrict,
  code_hmac bytea unique check (octet_length(code_hmac) = 32),  -- never the code itself; emptied when votes are counted
  issued_by text not null references voting."user"(id), issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  cancelled_at timestamptz, cancelled_by text references voting."user"(id), cancel_reason text,
  check ((cancelled_at is null) = (cancel_reason is null))
);
create unique index one_live_code on voting.codes (election_id, student_id) where cancelled_at is null;

create table voting.voter_sessions (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  code_id uuid not null unique references voting.codes(id) on delete cascade,  -- one sign-in per code, ever
  expires_at timestamptz not null
);

-- That a student voted, and nothing else: no time, no code, no choice.
create table voting.participation (
  election_id integer not null references voting.elections(id) on delete restrict,
  student_id integer not null references public.students(id) on delete restrict,
  class_id integer not null references public.classes(id) on delete restrict,
  primary key (election_id, student_id)
);
-- Running totals only. There is no row per ballot, because a row written in the same
-- transaction as participation could be matched to the student by its position or transaction number.
create table voting.tally (
  candidate_id integer primary key references voting.candidates(id) on delete cascade,
  election_id integer not null references voting.elections(id) on delete cascade,
  votes integer not null default 0 check (votes >= 0)
);
create table voting.post_counts (
  post_id integer primary key references voting.posts(id) on delete cascade,
  election_id integer not null references voting.elections(id) on delete cascade,
  ballots integer not null default 0, blanks integer not null default 0,
  check (blanks between 0 and ballots)
);
create table voting.turnout_final (
  election_id integer not null references voting.elections(id) on delete restrict,
  class_id integer not null, class_name text not null, eligible integer not null, voted integer not null,
  primary key (election_id, class_id)
);

create table voting.attempts (bucket text primary key, tries integer not null, window_start timestamptz not null);

create table voting.audit_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  actor_id text, actor_name text, action text not null, election_id integer, student_id integer, detail text
);
create index audit_at on voting.audit_log (at desc);
create index audit_election on voting.audit_log (election_id);

-- ---------------------------------------------------------------- rules that hold whatever the screens do

create function voting.append_only() returns trigger language plpgsql as $$
begin raise exception 'The activity log can only be added to'; end $$;
create trigger audit_no_change before update or delete on voting.audit_log for each row execute function voting.append_only();
create trigger audit_no_truncate before truncate on voting.audit_log for each statement execute function voting.append_only();

create function voting.log(p_actor text, p_action text, p_election integer, p_detail text default null, p_student integer default null)
returns void language sql security definer set search_path = voting, pg_temp as $$
  insert into audit_log (actor_id, actor_name, action, election_id, student_id, detail)
  values (p_actor, (select name from "user" where id = p_actor), p_action, p_election, p_student, p_detail) $$;

-- Errors meant for people start with "SAY:". The app shows what follows and nothing else.
create function voting.say(p text) returns void language plpgsql as $$ begin raise exception 'SAY:%', p; end $$;

create function voting.need_role(p_actor text, variadic p_roles text[]) returns void
language plpgsql stable security definer set search_path = voting, pg_temp as $$
begin
  if not exists (select 1 from "user" where id = p_actor and role = any(p_roles) and not coalesce(banned, false)) then
    perform say('Your account can’t do that.');
  end if;
end $$;

-- Classes, posts, candidates and wording are fixed from the moment an election leaves draft.
create function voting.only_in_draft() returns trigger language plpgsql security definer set search_path = voting, pg_temp as $$
declare s text; old_e integer; new_e integer;
begin
  if tg_op <> 'INSERT' then old_e := old.election_id; end if;
  if tg_op <> 'DELETE' then new_e := new.election_id; end if;
  if tg_op = 'UPDATE' and tg_table_name = 'candidates' then
    -- approval writes the ballot name and class; nothing else may change
    if (to_jsonb(new) - 'ballot_name' - 'ballot_class') = (to_jsonb(old) - 'ballot_name' - 'ballot_class') then return new; end if;
  end if;
  for s in select status from elections where id in (old_e, new_e) loop
    if s <> 'draft' then perform say('This election can’t be changed now. Send it back for changes first.'); end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger draft_only before insert or update or delete on voting.election_classes for each row execute function voting.only_in_draft();
create trigger draft_only before insert or update or delete on voting.posts for each row execute function voting.only_in_draft();
create trigger draft_only before insert or update or delete on voting.candidates for each row execute function voting.only_in_draft();

create function voting.election_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then perform voting.say('Only a draft can be deleted.'); end if;
    return old;
  end if;
  if old.status <> 'draft' and (new.title, new.description, new.opens_at, new.hide_below) is distinct from (old.title, old.description, old.opens_at, old.hide_below) then
    perform voting.say('This election can’t be changed now. Send it back for changes first.');
  end if;
  if old.status in ('counted', 'cancelled') then perform voting.say('This election is finished.'); end if;
  if current_user = 'voting_app' and old.status <> 'draft' then perform voting.say('This election can’t be changed now.'); end if;
  return new;
end $$;
create trigger guard before update or delete on voting.elections for each row execute function voting.election_guard();

-- Does this post belong to this student, as a voter?
create function voting.covers(p voting.posts, s voting.current_students) returns boolean language sql immutable as $$
  select coalesce(case p.scope when 'school' then true when 'level' then p.scope_value = s.level
    when 'class' then p.scope_class = s.class_id when 'house' then lower(btrim(p.scope_value)) = lower(s.house) end, false) $$;

-- The voters' roll, read live from the learner records: current, in a class that votes, with something to vote on.
create function voting.roll(p_election integer) returns setof voting.current_students
language sql stable security definer set search_path = voting, pg_temp as $$
  select s.* from current_students s
  where exists (select 1 from election_classes ec where ec.election_id = p_election and ec.class_id = s.class_id)
    and exists (select 1 from posts p where p.election_id = p_election and covers(p, s)) $$;

create function voting.check_candidate(p_post integer, p_student integer) returns voting.current_students
language plpgsql stable security definer set search_path = voting, pg_temp as $$
declare p posts; s current_students; full_name text;
begin
  select * into p from posts where id = p_post;
  select * into s from current_students where student_id = p_student;
  if s.student_id is null then
    select name into full_name from public.students where id = p_student;
    perform say(coalesce(full_name, 'That person') || ' isn’t a current student in the biodata records, so they can’t stand.');
  end if;
  if not exists (select 1 from election_classes where election_id = p.election_id and class_id = s.class_id) then
    perform say(s.name || ' is in ' || s.class_name || ', which isn’t one of the classes in this election.'); end if;
  if not covers(p, s) then perform say(s.name || ' isn’t in the group that ' || p.title || ' is for.'); end if;
  if p.candidate_sex <> s.sex then perform say(p.title || ' is only open to ' || case p.candidate_sex when 'F' then 'girls.' else 'boys.' end); end if;
  if p.candidate_level <> s.level then perform say(p.title || ' is only open to ' || p.candidate_level || '.'); end if;
  return s;
end $$;
create function voting.candidate_rule() returns trigger language plpgsql security definer set search_path = voting, pg_temp as $$
begin
  if not exists (select 1 from posts where id = new.post_id and election_id = new.election_id) then raise exception 'Post and election differ'; end if;
  if tg_op = 'INSERT' or (new.post_id, new.student_id) is distinct from (old.post_id, old.student_id) then perform check_candidate(new.post_id, new.student_id); end if;
  return new;
end $$;
create trigger must_be_student before insert or update on voting.candidates for each row execute function voting.candidate_rule();

create function voting.voter_rule() returns trigger language plpgsql security definer set search_path = voting, pg_temp as $$
begin
  if not exists (select 1 from roll(new.election_id) where student_id = new.student_id) then
    perform say('That person isn’t a current student on this election’s roll.');
  end if;
  return new;
end $$;
create trigger must_be_student before insert on voting.codes for each row execute function voting.voter_rule();
create trigger must_be_student before insert on voting.participation for each row execute function voting.voter_rule();

-- ---------------------------------------------------------------- running an election

create function voting.submit_election(p_election integer, p_actor text) returns void
language plpgsql security definer set search_path = voting, pg_temp as $$
begin
  perform need_role(p_actor, 'admin', 'teacher');
  perform check_ready(p_election);
  update elections set status = 'submitted', review_note = null where id = p_election and status = 'draft';
  if not found then perform say('Only a draft can be sent for approval.'); end if;
  perform log(p_actor, 'election.submit', p_election);
end $$;

create function voting.check_ready(p_election integer) returns void
language plpgsql stable security definer set search_path = voting, pg_temp as $$
declare e elections; p record; c record;
begin
  select * into e from elections where id = p_election;
  if e.opens_at is null or e.closes_at is null then perform say('Set when voting opens and closes.'); end if;
  if e.closes_at <= now() then perform say('The closing time has already passed.'); end if;
  if not exists (select 1 from election_classes where election_id = p_election) then perform say('Choose which classes vote.'); end if;
  if not exists (select 1 from posts where election_id = p_election) then perform say('Add at least one post.'); end if;
  for p in select title, seats, (select count(*) from candidates where post_id = posts.id) n from posts where election_id = p_election order by sort, id loop
    if p.n <= p.seats then perform say(p.title || ' has ' || p.n || case p.n when 1 then ' candidate' else ' candidates' end || ' for ' || p.seats || case p.seats when 1 then ' place' else ' places' end || ', so there is nothing to vote on. Add candidates, or remove the post.'); end if;
  end loop;
  for c in select post_id, student_id from candidates where election_id = p_election loop perform check_candidate(c.post_id, c.student_id); end loop;
end $$;

create function voting.approve_election(p_election integer, p_actor text) returns void
language plpgsql security definer set search_path = voting, pg_temp as $$
begin
  perform need_role(p_actor, 'admin');
  perform 1 from elections where id = p_election and status = 'submitted' for no key update;
  if not found then perform say('This election isn’t waiting for approval.'); end if;
  perform check_ready(p_election);
  update candidates c set ballot_name = s.name, ballot_class = s.class_name from current_students s where c.election_id = p_election and s.student_id = c.student_id;
  insert into tally (candidate_id, election_id) select id, election_id from candidates where election_id = p_election;
  insert into post_counts (post_id, election_id) select id, election_id from posts where election_id = p_election;
  update elections set status = 'approved', approved_by = p_actor where id = p_election;
  perform log(p_actor, 'election.approve', p_election);
end $$;

create function voting.return_election(p_election integer, p_actor text, p_note text) returns void
language plpgsql security definer set search_path = voting, pg_temp as $$
declare e elections;
begin
  perform need_role(p_actor, 'admin');
  if length(btrim(coalesce(p_note, ''))) < 3 then perform say('Say what needs changing.'); end if;
  select * into e from elections where id = p_election for no key update;
  if e.status not in ('submitted', 'approved') then perform say('This election can’t be sent back.'); end if;
  if e.status = 'approved' and e.opens_at <= clock_timestamp() then perform say('Voting has opened, so this election can’t be changed. You can cancel it.'); end if;
  update codes set cancelled_at = now(), cancelled_by = p_actor, cancel_reason = 'Election sent back for changes', code_hmac = null where election_id = p_election and cancelled_at is null;
  delete from tally where election_id = p_election;
  delete from post_counts where election_id = p_election;
  update elections set status = 'draft', review_note = btrim(p_note), approved_by = null where id = p_election;
  perform log(p_actor, 'election.return', p_election, btrim(p_note));
end $$;

create function voting.extend_election(p_election integer, p_actor text, p_closes timestamptz, p_reason text) returns void
language plpgsql security definer set search_path = voting, pg_temp as $$
declare e elections;
begin
  perform need_role(p_actor, 'admin');
  if length(btrim(coalesce(p_reason, ''))) < 3 then perform say('Give a reason. It goes in the activity log.'); end if;
  select * into e from elections where id = p_election for no key update;
  if e.status <> 'approved' or e.closes_at <= clock_timestamp() then perform say('Voting has closed, so the time can’t be extended.'); end if;
  if p_closes is null or p_closes <= e.closes_at then perform say('Choose a later closing time than the one set now.'); end if;
  update elections set closes_at = p_closes where id = p_election;
  update codes set expires_at = p_closes where election_id = p_election and cancelled_at is null;
  perform log(p_actor, 'election.extend', p_election, to_char(p_closes at time zone 'Africa/Kampala', 'DD Mon YYYY HH24:MI') || ': ' || btrim(p_reason));
end $$;

create function voting.cancel_election(p_election integer, p_actor text, p_reason text) returns void
language plpgsql security definer set search_path = voting, pg_temp as $$
begin
  perform need_role(p_actor, 'admin');
  if length(btrim(coalesce(p_reason, ''))) < 3 then perform say('Give a reason. It goes in the activity log.'); end if;
  perform 1 from elections where id = p_election and status in ('submitted', 'approved') for no key update;
  if not found then perform say('This election can’t be cancelled.'); end if;
  perform forget_codes(p_election);
  delete from tally where election_id = p_election;
  delete from post_counts where election_id = p_election;
  update elections set status = 'cancelled' where id = p_election;
  perform log(p_actor, 'election.cancel', p_election, btrim(p_reason));
end $$;

-- Once voting is over the codes and sign-ins have no further use, so what could be misused is removed.
create function voting.forget_codes(p_election integer) returns void language sql security definer set search_path = voting, pg_temp as $$
  delete from voter_sessions where code_id in (select id from codes where election_id = p_election);
  update codes set code_hmac = null, used_at = date_trunc('day', used_at) where election_id = p_election $$;

-- ---------------------------------------------------------------- codes

-- Issues or replaces codes. The app makes the codes and passes only their keyed hashes.
create function voting.issue_codes(p_election integer, p_actor text, p_students integer[], p_hmacs bytea[], p_reason text default null) returns integer
language plpgsql security definer set search_path = voting, pg_temp as $$
declare e elections; i integer; live codes; who text;
begin
  perform need_role(p_actor, 'admin', 'desk');
  if cardinality(p_students) is distinct from cardinality(p_hmacs) then raise exception 'Students and codes differ in number'; end if;
  select * into e from elections where id = p_election for no key update;
  if e.status is distinct from 'approved' then perform say('Codes can be made once the election is approved.'); end if;
  if e.closes_at <= clock_timestamp() then perform say('Voting has closed.'); end if;
  for i in 1 .. coalesce(cardinality(p_students), 0) loop
    if exists (select 1 from participation where election_id = p_election and student_id = p_students[i]) then
      select name into who from current_students where student_id = p_students[i];
      perform say(coalesce(who, 'That student') || ' has already voted, so no new code can be made.');
    end if;
    select * into live from codes where election_id = p_election and student_id = p_students[i] and cancelled_at is null for update;
    if found then
      if length(btrim(coalesce(p_reason, ''))) < 3 then perform say('Say why the old code is being replaced.'); end if;
      update codes set cancelled_at = clock_timestamp(), cancelled_by = p_actor, cancel_reason = btrim(p_reason) where id = live.id;
      delete from voter_sessions where code_id = live.id;
      perform log(p_actor, 'code.replace', p_election, case when live.used_at is null then 'Unused' else 'Signed in, not voted' end || ': ' || btrim(p_reason), p_students[i]);
    end if;
    insert into codes (election_id, student_id, code_hmac, issued_by, expires_at) values (p_election, p_students[i], p_hmacs[i], p_actor, e.closes_at);
  end loop;
  perform log(p_actor, 'code.issue', p_election, coalesce(cardinality(p_students), 0) || ' made');
  return coalesce(cardinality(p_students), 0);
end $$;

-- Counts the try first, then hands it back if the code was good, so many tries at once can't slip past.
create function voting.take_try(p_bucket text, p_limit integer, p_window interval) returns boolean
language sql security definer set search_path = voting, pg_temp as $$
  insert into attempts as a values (p_bucket, 1, clock_timestamp())
  on conflict (bucket) do update set
    tries = case when a.window_start < clock_timestamp() - p_window then 1 else least(a.tries + 1, p_limit + 1) end,
    window_start = case when a.window_start < clock_timestamp() - p_window then clock_timestamp() else a.window_start end
  returning tries <= p_limit $$;
create function voting.give_back(variadic p_buckets text[]) returns void language sql security definer set search_path = voting, pg_temp as $$
  update attempts set tries = greatest(tries - 1, 0) where bucket = any(p_buckets) $$;

create function voting.redeem_code(p_hmac bytea, p_token_hash bytea, p_device text, p_network text) returns text
language plpgsql security definer set search_path = voting, pg_temp as $$
declare c codes; e elections; d text := 'code:d:' || p_device; n text := 'code:n:' || p_network;
begin
  if not take_try(d, 6, interval '5 minutes') then return 'paused'; end if;
  if not take_try(n, 300, interval '15 minutes') then return 'paused'; end if;
  select * into c from codes where code_hmac = p_hmac for update;   -- two phones with one code: the second waits, then sees it used
  if not found then return 'unknown'; end if;
  if c.cancelled_at is not null then return 'cancelled'; end if;
  if c.used_at is not null then return 'used'; end if;
  perform give_back(d, n);
  select * into e from elections where id = c.election_id;
  if e.status <> 'approved' or least(c.expires_at, e.closes_at) <= clock_timestamp() then return 'closed'; end if;
  if e.opens_at > clock_timestamp() then return 'early'; end if;
  if not exists (select 1 from roll(e.id) where student_id = c.student_id) then return 'not_current'; end if;
  update codes set used_at = clock_timestamp() where id = c.id;
  insert into voter_sessions values (p_token_hash, c.id, least(clock_timestamp() + interval '20 minutes', e.closes_at));
  return 'ok';
end $$;

-- ---------------------------------------------------------------- voting

create function voting.voter(p_token_hash bytea)
returns table (state text, election_id integer, title text, name text, class_name text, expires_at timestamptz)
language sql stable security definer set search_path = voting, pg_temp as $$
  select case when exists (select 1 from participation p where p.election_id = e.id and p.student_id = c.student_id) then 'voted'
              when e.status <> 'approved' or e.closes_at <= clock_timestamp() then 'closed'
              when vs.expires_at <= clock_timestamp() then 'expired' else 'voting' end,
         e.id, e.title, s.name, s.class_name, vs.expires_at
  from voter_sessions vs join codes c on c.id = vs.code_id and c.cancelled_at is null
  join elections e on e.id = c.election_id left join current_students s on s.student_id = c.student_id
  where vs.token_hash = p_token_hash $$;

-- The ballot paper. Candidates come in a different order for each sign-in, so nobody gains from being first.
create function voting.ballot(p_token_hash bytea)
returns table (post_id integer, post text, seats integer, candidate_id integer, name text, class_name text, statement text)
language sql stable security definer set search_path = voting, pg_temp as $$
  select p.id, p.title, p.seats, k.id, k.ballot_name, k.ballot_class, k.statement
  from voter_sessions vs join codes c on c.id = vs.code_id and c.cancelled_at is null
  join current_students s on s.student_id = c.student_id
  join posts p on p.election_id = c.election_id and covers(p, s)
  join candidates k on k.post_id = p.id
  where vs.token_hash = p_token_hash and vs.expires_at > clock_timestamp()
  order by p.sort, p.id, md5(encode(vs.token_hash, 'hex') || k.id) $$;

-- p_choices: {"<post id>": [<candidate id>, ...]}. A post left out, or empty, counts as blank.
create function voting.cast_ballot(p_token_hash bytea, p_choices jsonb) returns text
language plpgsql security definer set search_path = voting, pg_temp as $$
declare c record; e elections; s current_students; mine integer[]; filled integer[] := '{}'; picks integer[] := '{}'; k text; v jsonb; one_post integer[]; p posts;
begin
  select cd.election_id into c from voter_sessions vs join codes cd on cd.id = vs.code_id where vs.token_hash = p_token_hash;
  if not found then return 'expired'; end if;
  select * into e from elections where id = c.election_id for no key update;   -- one ballot at a time, and never during the count
  select cd.student_id, vs.expires_at into c from voter_sessions vs join codes cd on cd.id = vs.code_id
    where vs.token_hash = p_token_hash and cd.cancelled_at is null;             -- read again: a new code may have been issued while waiting
  if not found then return 'expired'; end if;
  if exists (select 1 from participation where election_id = e.id and student_id = c.student_id) then return 'already'; end if;
  if e.status <> 'approved' or e.closes_at <= clock_timestamp() then return 'closed'; end if;
  if c.expires_at <= clock_timestamp() then return 'expired'; end if;
  select * into s from roll(e.id) r where r.student_id = c.student_id;
  if not found then return 'not_current'; end if;

  select array_agg(q.id) into mine from posts q where q.election_id = e.id and covers(q, s);
  if jsonb_typeof(p_choices) is distinct from 'object' then return 'invalid'; end if;
  for k, v in select * from jsonb_each(p_choices) loop
    if k !~ '^\d{1,9}$' or not k::integer = any(mine) or jsonb_typeof(v) <> 'array' then return 'invalid'; end if;
    if exists (select 1 from jsonb_array_elements_text(v) x where x !~ '^\d{1,9}$') then return 'invalid'; end if;
    select * into p from posts where id = k::integer;
    select coalesce(array_agg(x::integer), '{}') into one_post from jsonb_array_elements_text(v) x;
    if cardinality(one_post) > p.seats or cardinality(one_post) <> (select count(distinct x) from unnest(one_post) x)
      or exists (select 1 from unnest(one_post) x where not exists (select 1 from candidates where id = x and post_id = p.id)) then return 'invalid'; end if;
    if cardinality(one_post) > 0 then filled := filled || p.id; picks := picks || one_post; end if;
  end loop;

  insert into participation values (e.id, c.student_id, s.class_id);
  -- Every total in the election is rewritten, chosen or not, so the last row touched says nothing about the choice.
  update tally t set votes = t.votes + (t.candidate_id = any(picks))::integer where t.election_id = e.id;
  update post_counts pc set ballots = ballots + (pc.post_id = any(mine))::integer,
    blanks = blanks + (pc.post_id = any(mine) and not pc.post_id = any(filled))::integer where pc.election_id = e.id;
  return 'counted';
end $$;

-- ---------------------------------------------------------------- following and counting

create function voting.desk_list(p_election integer, p_class integer)
returns table (student_id integer, name text, admission_no text, state text)
language sql stable security definer set search_path = voting, pg_temp as $$
  select s.student_id, s.name, s.admission_no,
    case when exists (select 1 from participation p where p.election_id = p_election and p.student_id = s.student_id) then 'voted'
         when c.id is null then 'none' when c.used_at is null then 'ready' else 'signed_in' end
  from roll(p_election) s left join codes c on c.election_id = p_election and c.student_id = s.student_id and c.cancelled_at is null
  where s.class_id = p_class order by lower(s.name), s.student_id $$;

create function voting.turnout(p_election integer)
returns table (class_id integer, class_name text, eligible integer, coded integer, voted integer)
language sql stable security definer set search_path = voting, pg_temp as $$
  select f.class_id, f.class_name, f.eligible, null::integer, f.voted from turnout_final f where f.election_id = p_election
  union all
  select k.id, k.name,
    -- someone who voted and has since left still counts on both sides
    (select count(*)::integer from (select student_id from roll(p_election) r where r.class_id = k.id
        and not exists (select 1 from participation x where x.election_id = p_election and x.student_id = r.student_id and x.class_id <> k.id)
      union select student_id from participation p where p.election_id = p_election and p.class_id = k.id) u),
    (select count(*)::integer from codes c join roll(p_election) r on r.student_id = c.student_id where c.election_id = p_election and c.cancelled_at is null and r.class_id = k.id),
    (select count(*)::integer from participation p where p.election_id = p_election and p.class_id = k.id)
  from election_classes ec join school_classes k on k.id = ec.class_id
  where ec.election_id = p_election and not exists (select 1 from turnout_final where election_id = p_election)
  order by 2 $$;

create function voting.count_election(p_election integer, p_actor text, p_reason text default null) returns void
language plpgsql security definer set search_path = voting, pg_temp as $$
declare e elections; ok boolean;
begin
  perform need_role(p_actor, 'admin');
  select * into e from elections where id = p_election for no key update;   -- waits for any ballot being cast
  if e.status is distinct from 'approved' then perform say('This election isn’t ready to count.'); end if;
  if e.opens_at > clock_timestamp() then perform say('Voting hasn’t opened yet.'); end if;
  if e.closes_at > clock_timestamp() then
    if length(btrim(coalesce(p_reason, ''))) < 3 then perform say('Voting is still open. Give a reason for closing it early.'); end if;
    perform log(p_actor, 'election.close-early', p_election, btrim(p_reason));
    update elections set closes_at = clock_timestamp() where id = p_election;
  end if;
  select coalesce(bool_and(t.votes between pc.ballots - pc.blanks and (pc.ballots - pc.blanks) * p.seats
      and (p.scope <> 'school' or pc.ballots = (select count(*) from participation x where x.election_id = p_election))), false) into ok
    from posts p join post_counts pc on pc.post_id = p.id
    cross join lateral (select sum(ta.votes) votes from tally ta join candidates k on k.id = ta.candidate_id where k.post_id = p.id) t
    where p.election_id = p_election;
  insert into turnout_final select p_election, class_id, class_name, eligible, voted from turnout(p_election);
  perform forget_codes(p_election);
  update elections set status = 'counted', counted_at = clock_timestamp(), counted_by = p_actor, balanced = ok where id = p_election;
  perform log(p_actor, 'election.count', p_election, case when ok then 'Totals agree' else 'TOTALS DO NOT AGREE' end);
end $$;

-- Totals leave the database only here, and only after the count.
-- Under 5 ballots: nothing. Under the election's own limit: who won, without numbers. Otherwise: everything.
create function voting.results(p_election integer)
returns table (post_id integer, post text, seats integer, shown text, ballots integer, blanks integer,
               candidate_id integer, name text, class_name text, votes integer, outcome text)
language plpgsql stable security definer set search_path = voting, pg_temp as $$
declare e elections;
begin
  select * into e from elections where id = p_election;
  if e.status is distinct from 'counted' then perform say('Results are hidden until voting has closed and the votes are counted.'); end if;
  return query
  with r as (
    select p.id pid, p.title, p.sort, p.seats st, pc.ballots b, pc.blanks bl, k.id kid, k.ballot_name nm, k.ballot_class cl, t.votes v,
      case when pc.ballots < 5 then 'withheld' when pc.ballots < e.hide_below then 'winner' else 'full' end sh,
      (select count(*) from tally t2 join candidates k2 on k2.id = t2.candidate_id where k2.post_id = p.id and t2.votes > t.votes) above,
      (select count(*) from tally t2 join candidates k2 on k2.id = t2.candidate_id where k2.post_id = p.id and t2.votes >= t.votes) upto
    from posts p join post_counts pc on pc.post_id = p.id join candidates k on k.post_id = p.id join tally t on t.candidate_id = k.id
    where p.election_id = p_election),
  o as (select r.*, case when sh = 'withheld' then null when v = 0 then 'no' when upto <= st then 'elected' when above < st then 'tie' else 'no' end oc from r)
  select pid, title, st, sh, case sh when 'full' then b end, case sh when 'full' then bl end, kid, nm, cl, case sh when 'full' then v end, oc
  from o order by sort, pid, case when sh = 'full' then -v end, array_position(array['elected', 'tie', 'no'], oc), lower(nm);
end $$;

-- ---------------------------------------------------------------- what the app may touch

revoke all on all tables in schema voting from public;
revoke all on all functions in schema voting from public;
grant usage on schema voting to voting_app;
grant select on voting.school, voting.school_classes, voting.current_students to voting_app;
grant select, insert, update, delete on voting."user", voting.session, voting.account, voting.verification, voting.staff to voting_app;
grant select, delete on voting.elections to voting_app;
grant insert (title, description, opens_at, closes_at, hide_below, created_by) on voting.elections to voting_app;
grant update (title, description, opens_at, closes_at, hide_below) on voting.elections to voting_app;
grant select, insert, update, delete on voting.election_classes, voting.posts to voting_app;
grant select, delete on voting.candidates to voting_app;
grant insert (election_id, post_id, student_id, statement) on voting.candidates to voting_app;
grant update (statement) on voting.candidates to voting_app;
grant select (id, election_id, student_id, issued_by, issued_at, cancelled_at, cancelled_by, cancel_reason) on voting.codes to voting_app;
grant select on voting.audit_log to voting_app;
grant execute on function voting.log(text, text, integer, text, integer), voting.covers(voting.posts, voting.current_students), voting.roll(integer),
  voting.submit_election(integer, text), voting.approve_election(integer, text), voting.return_election(integer, text, text),
  voting.extend_election(integer, text, timestamptz, text), voting.cancel_election(integer, text, text),
  voting.issue_codes(integer, text, integer[], bytea[], text), voting.redeem_code(bytea, bytea, text, text),
  voting.take_try(text, integer, interval), voting.give_back(text[]),
  voting.voter(bytea), voting.ballot(bytea), voting.cast_ballot(bytea, jsonb), voting.desk_list(integer, integer),
  voting.turnout(integer), voting.count_election(integer, text, text), voting.results(integer) to voting_app;
grant execute on function voting.say(text) to voting_app;
alter role voting_app set search_path = voting;
