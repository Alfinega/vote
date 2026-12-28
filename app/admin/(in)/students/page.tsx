import { first, int, type Search } from '@/components/ui'
import { requireActor } from '@/lib/auth'
import { rows } from '@/lib/db'
import { listClasses, school } from '@/lib/elections'

export default async function Students({ searchParams }: { searchParams: Search }) {
  await requireActor()
  const q = await searchParams, cls = int(q.class) ?? null, find = first(q.find).trim()
  const [classes, place] = await Promise.all([listClasses(0), school()])
  const list = cls || find.length > 1 ? await rows<{ student_id: number; name: string; admission_no: string | null; class_name: string; house: string | null }>(
    `select * from voting.current_students where ($1::int is null or class_id = $1) and ($2 = '' or name ilike $3 or admission_no ilike $3) order by level, class_name, lower(name) limit 300`, [cls, find, `%${find.replace(/[\\%_]/g, '\\$&')}%`]) : null
  return (
    <>
      <h1>Students</h1>
      <p>This is biodata’s own list of active students placed in a class for {place.year}. There is no second list to keep. To add, move or remove someone, change them in biodata and it shows here straight away.</p>
      <form className="card pad row"><label className="field" style={{ flex: '1 1 14rem' }}><span>Name or admission number</span><input className="input" name="find" defaultValue={find} /></label>
        <label className="field"><span>Class</span><select className="input" name="class" defaultValue={cls ?? ''}><option value="">All classes</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.students})</option>)}</select></label>
        <button className="btn-primary" style={{ alignSelf: 'flex-end' }}>Show</button></form>
      {list && (list.length === 0 ? <p className="note">No current student matches. They may be marked as left, or not placed in a class for {place.year}.</p> : (
        <div className="card tablewrap"><table><thead><tr><th>Student</th><th>Class</th><th>House</th><th>Admission no.</th></tr></thead>
          <tbody>{list.map((s) => <tr key={s.student_id}><td>{s.name}</td><td>{s.class_name}</td><td>{s.house}</td><td>{s.admission_no}</td></tr>)}</tbody></table></div>))}
    </>
  )
}
