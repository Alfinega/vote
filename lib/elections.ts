import { makeCode, protectCode } from './codes'
import { one, rows, UserError } from './db'
import type { Actor } from './auth'

export type Status = 'draft' | 'submitted' | 'approved' | 'counted' | 'cancelled'
export type Phase = 'draft' | 'submitted' | 'waiting' | 'open' | 'closed' | 'counted' | 'cancelled'
export type Election = {
  id: number; title: string; description: string | null; status: Status; opens_at: Date | null; closes_at: Date | null
  hide_below: number; review_note: string | null; balanced: boolean | null; counted_at: Date | null; creator: string; phase: Phase
}
const SELECT = `select e.*, u.name creator, case when e.status <> 'approved' then e.status when now() < e.opens_at then 'waiting'
  when now() < e.closes_at then 'open' else 'closed' end phase from voting.elections e join voting."user" u on u.id = e.created_by`
export const PHASES: Record<Phase, string> = {
  draft: 'Draft', submitted: 'Waiting for approval', waiting: 'Approved, not open yet', open: 'Voting is open', closed: 'Closed, not counted', counted: 'Counted', cancelled: 'Cancelled',
}

export const listElections = () => rows<Election>(`${SELECT} order by e.created_at desc`)
export const getElection = (id: number) => one<Election>(`${SELECT} where e.id = $1`, [id])
export const school = async () => (await one<{ name: string; year: number }>('select * from voting.school'))!
export type SchoolClass = { id: number; level: string; name: string; students: number; chosen: boolean }
export const listClasses = (electionId: number) => rows<SchoolClass>(
  `select c.id, c.level, c.name, (select count(*) from voting.current_students s where s.class_id = c.id) students,
     exists (select 1 from voting.election_classes where election_id = $1 and class_id = c.id) chosen
   from voting.school_classes c order by c.level, c.stream`, [electionId])
export const listHouses = async () => (await rows<{ house: string }>('select min(house) house from voting.current_students where house is not null group by lower(house) order by 1')).map((r) => r.house)

export type Post = { id: number; title: string; seats: number; scope: string; scope_value: string | null; group_name: string; candidate_sex: 'M' | 'F' | null; candidate_level: string | null; voters: number }
export const listPosts = (electionId: number) => rows<Post>(
  `select p.*, case p.scope when 'school' then 'Everyone voting' when 'class' then c.name when 'level' then 'All of ' || p.scope_value else p.scope_value || ' house' end group_name,
     (select count(*) from voting.current_students s join voting.election_classes ec on ec.class_id = s.class_id and ec.election_id = p.election_id where voting.covers(p, s)) voters
   from voting.posts p left join voting.school_classes c on c.id = p.scope_class where p.election_id = $1 order by p.sort, p.id`, [electionId])

export type Candidate = { id: number; post_id: number; name: string | null; class_name: string | null; statement: string | null; current: boolean }
export const listCandidates = (electionId: number) => rows<Candidate>(
  `select k.id, k.post_id, coalesce(k.ballot_name, s.name) name, coalesce(k.ballot_class, s.class_name) class_name, k.statement, s.student_id is not null current
   from voting.candidates k left join voting.current_students s on s.student_id = k.student_id
   where k.election_id = $1 order by lower(coalesce(k.ballot_name, s.name)), k.id`, [electionId])

export type Found = { student_id: number; name: string; class_name: string; admission_no: string | null }
/** Only people who may stand for the post, straight from the learner records. */
export const findStudents = (postId: number, words: string) => rows<Found>(
  `select s.student_id, s.name, s.class_name, s.admission_no from voting.posts p
   join voting.current_students s on voting.covers(p, s)
   join voting.election_classes ec on ec.election_id = p.election_id and ec.class_id = s.class_id
   where p.id = $1 and (s.name ilike $2 or s.admission_no ilike $2)
     and (p.candidate_sex is null or p.candidate_sex = s.sex) and (p.candidate_level is null or p.candidate_level = s.level)
     and not exists (select 1 from voting.candidates k where k.election_id = p.election_id and k.student_id = s.student_id)
   order by lower(s.name) limit 25`, [postId, `%${words.replace(/[\\%_]/g, '\\$&')}%`])

export type DeskRow = { student_id: number; name: string; admission_no: string | null; state: 'none' | 'ready' | 'signed_in' | 'voted' }
export const deskList = (electionId: number, classId: number) => rows<DeskRow>('select * from voting.desk_list($1, $2)', [electionId, classId])
export type Turnout = { class_id: number; class_name: string; eligible: number; coded: number | null; voted: number }
export const turnout = (electionId: number) => rows<Turnout>('select * from voting.turnout($1)', [electionId])
export type Result = {
  post_id: number; post: string; seats: number; shown: 'full' | 'winner' | 'withheld'; ballots: number | null; blanks: number | null
  candidate_id: number; name: string; class_name: string; votes: number | null; outcome: 'elected' | 'tie' | 'no' | null
}
export const results = (electionId: number) => rows<Result>('select * from voting.results($1)', [electionId])

export type Slip = { name: string; admission_no: string | null; code: string }
/** Makes the codes here, hands the database only their protected form, and returns the codes to be shown once. */
export async function issueCodes(actor: Actor, electionId: number, students: { student_id: number; name: string; admission_no: string | null }[], reason: string | null): Promise<Slip[]> {
  if (!students.length) throw new UserError('Nobody here needs a code.')
  const slips = students.map((s) => ({ name: s.name, admission_no: s.admission_no, code: makeCode() }))
  await one('select voting.issue_codes($1, $2, $3, $4, $5)', [electionId, actor.id, students.map((s) => s.student_id), slips.map((s) => protectCode(s.code)), reason])
  return slips
}
export type LogRow = { id: number; at: Date; actor_name: string | null; action: string; election: string | null; student: string | null; detail: string | null }
export const listLog = (before: number | null, electionId: number | null) => rows<LogRow>(
  `select a.id, a.at, a.actor_name, a.action, e.title election, s.name student, a.detail from voting.audit_log a
   left join voting.elections e on e.id = a.election_id left join voting.current_students s on s.student_id = a.student_id
   where ($1::bigint is null or a.id < $1) and ($2::int is null or a.election_id = $2) order by a.id desc limit 100`, [before, electionId])
