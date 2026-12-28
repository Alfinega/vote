-- A small stand-in for the biodata database, with only what voting depends on and a few private
-- columns to prove voting can't reach them. The real tables belong to the biodata system.
-- To test against its own files instead, set BIODATA_SQL_DIR to its db/migrations folder.
create table classes (id integer generated always as identity primary key, level text not null, stream text not null default '', unique (level, stream));
create table students (
  id integer generated always as identity primary key, admission_no text unique, name text not null,
  sex text not null check (sex in ('M','F')), house text, address text, health_problem text,
  status text not null default 'active' check (status in ('active','transferred','completed','withdrawn'))
);
create table enrolments (
  id integer generated always as identity primary key,
  student_id integer not null references students(id) on delete restrict,
  class_id integer not null references classes(id) on delete restrict,
  academic_year integer not null, unique (student_id, academic_year)
);
create table guardians (id integer generated always as identity primary key, student_id integer not null references students(id), name text not null, phone text);
create table settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into classes (level) values ('S1'),('S2'),('S3'),('S4');
