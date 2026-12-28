import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { actor, approve, makeElection, setUp, students, val } from './helpers'

const { owner, app } = await setUp('voting_test_election')
const { issueCodes, results, turnout, deskList } = await import('../lib/elections')
const { ALPHABET, hashToken, makeCode, newToken, protectCode, readCode } = await import('../lib/codes')

let device = 0
const signIn = async (code: string, dev = `d${device++}`, net = 'school') => {
  const token = hashToken(newToken())
  return { token, outcome: await val(app, 'select voting.redeem_code($1,$2,$3,$4)', [protectCode(code), token, dev, net]) as string }
}
const cast = (token: Buffer, choices: object) => val(app, 'select voting.cast_ballot($1,$2)', [token, JSON.stringify(choices)]) as Promise<string>
const says = (re: RegExp) => (e: Error) => { assert.match(e.message, re); return true }

const s1 = await students(owner, 'S1'), s2 = await students(owner, 'S2'), s3 = await students(owner, 'S3')
const E = await makeElection(app, owner)

describe('one source of students', () => {
  it('reads students through a view that leaves out health, guardians, address and age', async () => {
    const cols = (await owner.query(`select column_name c from information_schema.columns where table_schema = 'voting' and table_name = 'current_students'`)).rows.map((r) => r.c).sort()
    assert.deepEqual(cols, ['admission_no', 'class_id', 'class_name', 'house', 'level', 'name', 'sex', 'student_id'])
  })
  it('gives the app no way to read or write any biodata table', async () => {
    const tables = (await owner.query(`select tablename t from pg_tables where schemaname = 'public'`)).rows.map((r) => r.t)
    assert.ok(tables.length >= 5)
    for (const t of tables) for (const p of ['select', 'insert', 'update', 'delete'])
      assert.equal(await val(owner, `select has_table_privilege('voting_app', format('public.%I', $1::text), $2)`, [t, p]), false, `${p} on ${t}`)
    assert.equal(await val(owner, `select bool_or(has_any_column_privilege('voting_app', format('public.%I', tablename), 'select')) from pg_tables where schemaname = 'public'`), false)
  })
  it('changes no biodata table: the only additions are the database’s own reference checks', async () => {
    assert.equal(await val(owner, `select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('students','enrolments','classes') and not t.tgisinternal`), 0)
  })
  it('refuses a candidate who isn’t a student, has left, or is outside the post', async () => {
    const add = (post: number, student: number) => app.query('insert into voting.candidates (election_id, post_id, student_id) values ($1,$2,$3)', [E.election, post, student])
    await assert.rejects(add(E.headGirl, 999999), says(/isn’t a current student/))
    const leaver = s1.at(-1)!
    await owner.query(`update students set status = 'transferred' where id = $1`, [leaver.student_id])
    await assert.rejects(add(E.headGirl, leaver.student_id), says(/isn’t a current student/))
    await owner.query(`update students set status = 'active' where id = $1`, [leaver.student_id])
    await owner.query('update enrolments set academic_year = 2025 where student_id = $1', [leaver.student_id])
    await assert.rejects(add(E.headGirl, leaver.student_id), says(/isn’t a current student/))
    await owner.query('update enrolments set academic_year = 2026 where student_id = $1', [leaver.student_id])
    const s2boy = (await students(owner, 'S2', 'M'))[1]!
    await assert.rejects(add(E.headGirl, s2boy.student_id), says(/only open to girls/))
    await assert.rejects(add(E.prefect, s2boy.student_id), says(/isn’t in the group/))
    await assert.rejects(add(E.headGirl, s3[1]!.student_id), says(/isn’t one of the classes/))
  })
  it('refuses the same rules when the owner writes straight to the table', async () => {
    await assert.rejects(owner.query('insert into voting.candidates (election_id, post_id, student_id) values ($1,$2,999999)', [E.election, E.headGirl]), says(/isn’t a current student/))
    await assert.rejects(owner.query('insert into voting.participation values ($1,$2,$3)', [E.election, s3[0]!.student_id, s3[0]!.class_id]), says(/isn’t a current student on/))
  })
})

describe('approval', () => {
  it('no codes before approval, and only a returning officer approves', async () => {
    await assert.rejects(issueCodes(actor('desk'), E.election, s1, null), says(/once the election is approved/))
    await app.query('select voting.submit_election($1,$2)', [E.election, 'teacher'])
    await assert.rejects(app.query('select voting.approve_election($1,$2)', [E.election, 'teacher']), says(/can’t do that/))
    await app.query('select voting.approve_election($1,$2)', [E.election, 'ro'])
  })
  it('fixes posts, candidates, classes and wording once approved, even for the app’s own login', async () => {
    await assert.rejects(app.query('delete from voting.candidates where id = $1', [E.k.girls[0]]), says(/can’t be changed now/))
    await assert.rejects(app.query('update voting.posts set seats = 2 where id = $1', [E.headGirl]), says(/can’t be changed now/))
    await assert.rejects(app.query('insert into voting.election_classes select $1, id from voting.school_classes where level = $2', [E.election, 'S4']), says(/can’t be changed now/))
    await assert.rejects(app.query(`update voting.elections set closes_at = now() + interval '9 hours' where id = $1`, [E.election]), says(/can’t be changed now/))
    await assert.rejects(app.query(`update voting.elections set status = 'counted' where id = $1`, [E.election]), /permission denied/)
  })
  it('won’t approve a post with nothing to vote on', async () => {
    const id = await val(app, `insert into voting.elections (title, created_by, opens_at, closes_at) values ('Thin', 'teacher', now(), now() + interval '1 hour') returning id`)
    await assert.rejects(app.query('select voting.submit_election($1,$2)', [id, 'teacher']), says(/Choose which classes/))
    await app.query('insert into voting.election_classes select $1, id from voting.school_classes where level = $2', [id, 'S1'])
    const p = await val(app, `insert into voting.posts (election_id, title, scope) values ($1, 'Librarian', 'school') returning id`, [id])
    await app.query('insert into voting.candidates (election_id, post_id, student_id) values ($1,$2,$3)', [id, p, s1[0]!.student_id])
    await assert.rejects(app.query('select voting.submit_election($1,$2)', [id, 'teacher']), says(/Librarian has 1 candidate for 1 place/))
  })
})

describe('codes', () => {
  it('are 8 characters, mix letters and digits, and avoid look-alikes', () => {
    const many = Array.from({ length: 20000 }, makeCode)
    for (const c of many) assert.match(c, /^(?=.*[A-Z])(?=.*\d)[A-HJKMNP-Z2-9]{8}$/)
    assert.equal(new Set(many).size, many.length)
    const seen = new Set(many.join(''))
    assert.equal(seen.size, ALPHABET.length)
    assert.equal(readCode(' abcd-2345 '), 'ABCD2345')
    assert.equal(readCode('ABCD 234O'), null)
  })
  it('are stored only in a protected form, and never logged', async () => {
    const [slip] = await issueCodes(actor('desk'), E.election, [s1[0]!], null)
    const dump = JSON.stringify([(await owner.query('select c.*, encode(code_hmac, $1) h from voting.codes c', ['hex'])).rows, (await owner.query('select * from voting.audit_log')).rows])
    assert.ok(!dump.includes(slip!.code))
    await assert.rejects(app.query('select code_hmac from voting.codes'), /permission denied/)
    await assert.rejects(app.query('update voting.codes set used_at = null'), /permission denied/)
  })
  it('can’t be made by a teacher, for someone off the roll, or twice without a reason', async () => {
    await assert.rejects(issueCodes(actor('teacher'), E.election, [s1[1]!], null), says(/can’t do that/))
    await assert.rejects(issueCodes(actor('desk'), E.election, [s3[0]!], null), says(/isn’t a current student on/))
    await assert.rejects(issueCodes(actor('desk'), E.election, [s1[0]!], null), says(/why the old code/))
  })
  it('work once: the second try is refused, on any phone', async () => {
    const [slip] = await issueCodes(actor('desk'), E.election, [s1[1]!], null)
    assert.equal((await signIn(slip!.code)).outcome, 'ok')
    assert.equal((await signIn(slip!.code)).outcome, 'used')
  })
  it('work once even when ten phones try at the same moment', async () => {
    const [slip] = await issueCodes(actor('desk'), E.election, [s1[2]!], null)
    const tries = await Promise.all(Array.from({ length: 10 }, () => signIn(slip!.code)))
    assert.equal(tries.filter((t) => t.outcome === 'ok').length, 1)
    assert.equal(tries.filter((t) => t.outcome === 'used').length, 9)
  })
  it('stop working if the student leaves the school', async () => {
    const [slip] = await issueCodes(actor('desk'), E.election, [s1[3]!], null)
    await owner.query(`update students set status = 'withdrawn' where id = $1`, [s1[3]!.student_id])
    assert.equal((await signIn(slip!.code)).outcome, 'not_current')
    await owner.query(`update students set status = 'active' where id = $1`, [s1[3]!.student_id])
    assert.equal((await signIn(slip!.code)).outcome, 'ok', 'the refused try didn’t spend the code')
  })
  it('pause a device after 6 wrong tries, without stopping the next device', async () => {
    const [slip] = await issueCodes(actor('desk'), E.election, [s1[4]!], null)
    for (let i = 0; i < 6; i++) assert.equal((await signIn(makeCode(), 'bad', 'elsewhere')).outcome, 'unknown')
    assert.equal((await signIn(slip!.code, 'bad', 'elsewhere')).outcome, 'paused')
    assert.equal((await signIn(slip!.code, 'good', 'elsewhere')).outcome, 'ok')
  })
  it('stop 400 guesses at once from one network at 300', async () => {
    const out = await Promise.all(Array.from({ length: 400 }, (_, i) => signIn(makeCode(), `g${i}`, 'attacker')))
    assert.equal(out.filter((o) => o.outcome === 'unknown').length, 300)
    assert.equal(out.filter((o) => o.outcome === 'paused').length, 100)
  })
})

describe('when the phone or network drops', () => {
  it('a new code cancels the old code and its sign-in, and the reason is logged', async () => {
    const me = s1[5]!, [first] = await issueCodes(actor('desk'), E.election, [me], null)
    const dropped = await signIn(first!.code)
    const [second] = await issueCodes(actor('desk'), E.election, [me], 'Phone battery died')
    assert.equal(await cast(dropped.token, {}), 'expired')
    assert.equal((await signIn(first!.code)).outcome, 'cancelled')
    const again = await signIn(second!.code)
    assert.equal(await cast(again.token, { [E.headGirl]: [E.k.girls[0]] }), 'counted')
    const log = (await owner.query(`select * from voting.audit_log where action = 'code.replace' and student_id = $1`, [me.student_id])).rows
    assert.equal(log.length, 1)
    assert.match(log[0].detail, /Signed in, not voted: Phone battery died/)
  })
  it('sending the same ballot again after a lost reply doesn’t count twice', async () => {
    const [slip] = await issueCodes(actor('desk'), E.election, [s1[6]!], null)
    const v = await signIn(slip!.code)
    assert.equal(await cast(v.token, { [E.headGirl]: [E.k.girls[1]] }), 'counted')
    assert.equal(await cast(v.token, { [E.headGirl]: [E.k.girls[0]] }), 'already')
  })
  it('no new code once the student has voted', async () => {
    await assert.rejects(issueCodes(actor('ro'), E.election, [s1[6]!], 'Asked again'), says(/has already voted/))
  })
  it('a sign-in ends after 20 minutes', async () => {
    const [slip] = await issueCodes(actor('desk'), E.election, [s1[7]!], null)
    const v = await signIn(slip!.code)
    const mins = await val(owner, 'select round(extract(epoch from expires_at - now()) / 60) from voting.voter_sessions where token_hash = $1', [v.token])
    assert.equal(Number(mins), 20)
    await owner.query(`update voting.voter_sessions set expires_at = now() - interval '1 second' where token_hash = $1`, [v.token])
    assert.equal(await cast(v.token, {}), 'expired')
    assert.equal((await app.query('select * from voting.ballot($1)', [v.token])).rowCount, 0)
  })
})

describe('one student, one ballot', () => {
  it('counts once when the same ballot is sent twenty times at the same moment', async () => {
    const [slip] = await issueCodes(actor('desk'), E.election, [s1[8]!], null)
    const v = await signIn(slip!.code)
    const before = await val(owner, 'select sum(votes) from voting.tally where election_id = $1', [E.election])
    const out = await Promise.all(Array.from({ length: 20 }, () => cast(v.token, { [E.headGirl]: [E.k.girls[0]] })))
    assert.equal(out.filter((o) => o === 'counted').length, 1)
    assert.equal(out.filter((o) => o === 'already').length, 19)
    assert.equal(Number(await val(owner, 'select sum(votes) from voting.tally where election_id = $1', [E.election])), Number(before) + 1)
  })
  it('a reissue and a ballot at the same moment end in exactly one outcome', async () => {
    for (const me of s2.slice(0, 8)) {
      const [slip] = await issueCodes(actor('desk'), E.election, [me], null), v = await signIn(slip!.code)
      const [ballot, reissue] = await Promise.allSettled([cast(v.token, {}), issueCodes(actor('desk'), E.election, [me], 'Race')])
      const counted = ballot.status === 'fulfilled' && ballot.value === 'counted'
      assert.notEqual(counted, reissue.status === 'fulfilled', 'both or neither happened')
    }
  })
  it('refuses choices that aren’t on the student’s own ballot', async () => {
    const me = s2[9]!, [slip] = await issueCodes(actor('desk'), E.election, [me], null), v = await signIn(slip!.code)
    const posts = new Set((await app.query('select post_id from voting.ballot($1)', [v.token])).rows.map((r) => r.post_id))
    assert.ok(posts.has(E.headGirl) && !posts.has(E.prefect))
    for (const bad of [{ [E.prefect]: [E.k.prefects[0]] }, { [E.headGirl]: E.k.girls }, { [E.headGirl]: [E.k.prefects[0]] }, { [E.headGirl]: [E.k.girls[0], E.k.girls[0]] }, { x: [] }, { [E.headGirl]: 'a' }, { [E.headGirl]: ['1;'] }, []])
      assert.equal(await cast(v.token, bad), 'invalid', JSON.stringify(bad))
    assert.equal(await cast(v.token, { [E.headGirl]: [E.k.girls[1]] }), 'counted')
  })
})

describe('ballot secrecy', () => {
  it('stores no time, code or choice beside the student', async () => {
    const cols = (await owner.query(`select column_name c from information_schema.columns where table_schema = 'voting' and table_name = 'participation'`)).rows.map((r) => r.c).sort()
    assert.deepEqual(cols, ['class_id', 'election_id', 'student_id'])
  })
  it('has no table that ties a candidate to a voter, a code or a sign-in', async () => {
    const t = (await owner.query(`select table_name t, array_agg(column_name::text) c from information_schema.columns where table_schema = 'voting' group by 1`)).rows
    const choice = t.filter((x) => x.c.includes('candidate_id')).map((x) => [x.t, [...x.c].sort()])
    assert.deepEqual(choice, [['tally', ['candidate_id', 'election_id', 'votes']]])
  })
  it('leaves the same transaction mark on every total, so the last voter’s choice can’t be read from it', async () => {
    const n = await val(owner, 'select count(distinct xmin::text) from voting.tally where election_id = $1', [E.election])
    assert.equal(Number(n), 1)
  })
  it('keeps running totals from the app, and results from everyone, until the count', async () => {
    await assert.rejects(app.query('select * from voting.tally'), /permission denied/)
    await assert.rejects(app.query('select * from voting.post_counts'), /permission denied/)
    await assert.rejects(results(E.election), says(/hidden until voting has closed/))
    const log = JSON.stringify((await owner.query('select * from voting.audit_log')).rows)
    assert.ok(!/cast|ballot|voted for/i.test(log.replace(/not voted/g, '')))
  })
})

describe('the count', () => {
  it('needs a returning officer, and a reason if voting is still open', async () => {
    await assert.rejects(app.query('select voting.count_election($1,$2)', [E.election, 'desk']), says(/can’t do that/))
    await assert.rejects(app.query('select voting.count_election($1,$2)', [E.election, 'ro']), says(/still open/))
    await app.query('select voting.count_election($1,$2,$3)', [E.election, 'ro', 'Everyone present has voted'])
  })
  it('gives the right totals and turnout, and says they agree', async () => {
    const voted = Number(await val(owner, 'select count(*) from voting.participation where election_id = $1', [E.election]))
    const r = await results(E.election), girls = r.filter((x) => x.post_id === E.headGirl)
    assert.equal(girls[0]!.ballots, voted)
    assert.equal(girls.find((x) => x.candidate_id === E.k.girls[0])!.votes, 2)
    assert.equal(girls.find((x) => x.candidate_id === E.k.girls[1])!.votes, 2)
    assert.deepEqual(girls.map((x) => x.outcome), ['tie', 'tie'])
    assert.equal(girls[0]!.blanks, voted - 4)
    assert.equal(await val(owner, 'select balanced from voting.elections where id = $1', [E.election]), true)
    const t = await turnout(E.election)
    assert.equal(t.reduce((n, x) => n + x.voted, 0), voted)
    assert.deepEqual(t.map((x) => x.eligible), [12, 12])
  })
  it('removes the codes’ protected form, the sign-ins and the times', async () => {
    assert.equal(Number(await val(owner, 'select count(*) from voting.codes where election_id = $1 and code_hmac is not null', [E.election])), 0)
    assert.equal(Number(await val(owner, 'select count(*) from voting.voter_sessions')), 0)
    assert.equal(Number(await val(owner, `select count(*) from voting.codes where used_at <> date_trunc('day', used_at)`)), 0)
  })
  it('can’t be reopened, recounted or cancelled', async () => {
    for (const q of [`select voting.count_election($1,'ro','again')`, `select voting.cancel_election($1,'ro','again')`, `select voting.return_election($1,'ro','again')`, `select voting.extend_election($1,'ro',now() + interval '1 day','again')`])
      await assert.rejects(app.query(q, [E.election]), /SAY:/)
  })
})

describe('few voters', () => {
  it('shows only the winner under the limit, and nothing under 5', async () => {
    const F = await makeElection(app, owner, { levels: ['S1'] })
    await approve(app, F.election)
    const reds = s1.filter((s) => s.house === 'Red'), others = s1.filter((s) => s.house !== 'Red')
    for (const me of [...reds, ...others].slice(0, 7)) {
      const [slip] = await issueCodes(actor('desk'), F.election, [me], null), v = await signIn(slip!.code)
      const c: Record<string, number[]> = { [F.headGirl]: [F.k.girls[0]!], [F.prefect]: [F.k.prefects[1]!] }
      if (me.house === 'Red') c[F.captain] = [F.k.captains[0]!]
      assert.equal(await cast(v.token, c), 'counted')
    }
    await app.query('select voting.count_election($1,$2,$3)', [F.election, 'ro', 'Test'])
    const r = await results(F.election)
    const girl = r.filter((x) => x.post_id === F.headGirl), cap = r.filter((x) => x.post_id === F.captain)
    assert.deepEqual([girl[0]!.shown, girl[0]!.outcome, girl[0]!.votes, girl[0]!.ballots, girl[0]!.blanks], ['winner', 'elected', null, null, null])
    assert.equal(girl[0]!.candidate_id, F.k.girls[0])
    assert.ok(cap.every((x) => x.shown === 'withheld' && x.outcome === null && x.votes === null))
  })
})

describe('times', () => {
  it('a code used too early isn’t spent, and one used after closing doesn’t work', async () => {
    const G = await makeElection(app, owner, { opens: '1 hour', closes: '3 hours' })
    await approve(app, G.election)
    const [slip] = await issueCodes(actor('desk'), G.election, [s2[0]!], null)
    assert.equal((await signIn(slip!.code)).outcome, 'early')
    await owner.query(`update voting.elections set opens_at = opens_at where id = $1`, [G.election])
    await owner.query('alter table voting.elections disable trigger guard')
    await owner.query(`update voting.elections set opens_at = now() - interval '1 hour' where id = $1`, [G.election])
    const v = await signIn(slip!.code)
    assert.equal(v.outcome, 'ok')
    await app.query(`select voting.extend_election($1,'ro',now() + interval '4 hours','Power cut')`, [G.election])
    const [late] = await issueCodes(actor('desk'), G.election, [s2[1]!], null)
    await owner.query(`update voting.elections set closes_at = now() - interval '1 second' where id = $1`, [G.election])
    await owner.query('alter table voting.elections enable trigger guard')
    assert.equal(await cast(v.token, {}), 'closed')
    assert.equal((await signIn(late!.code)).outcome, 'closed')
    await assert.rejects(issueCodes(actor('desk'), G.election, [s2[2]!], null), says(/Voting has closed/))
  })
  it('sending an approved election back cancels its codes', async () => {
    const H = await makeElection(app, owner, { opens: '1 hour', closes: '3 hours' })
    await approve(app, H.election)
    const [slip] = await issueCodes(actor('desk'), H.election, [s2[0]!], null)
    await app.query(`select voting.return_election($1,'ro','Wrong class')`, [H.election])
    assert.equal((await signIn(slip!.code)).outcome, 'unknown')
    assert.equal(await val(app, 'select status from voting.elections where id = $1', [H.election]), 'draft')
    await approve(app, H.election)
    assert.equal((await deskList(H.election, s2[0]!.class_id)).find((x) => x.student_id === s2[0]!.student_id)!.state, 'none')
  })
})

describe('the activity log', () => {
  it('can’t be edited or emptied', async () => {
    await assert.rejects(owner.query(`update voting.audit_log set detail = 'x'`), /only be added to/)
    await assert.rejects(owner.query('delete from voting.audit_log'), /only be added to/)
    await assert.rejects(app.query('truncate voting.audit_log'), /permission denied|only be added to/)
  })
})
