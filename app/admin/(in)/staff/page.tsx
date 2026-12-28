import { addStaff, changeStaff, resetStaff } from '@/app/admin/actions'
import { ActionForm } from '@/components/form'
import { Field, Select } from '@/components/ui'
import { requireActor } from '@/lib/auth'
import { ROLE_NAMES, ROLES } from '@/lib/roles'
import { listStaff } from '@/lib/staff'

export default async function Staff() {
  const actor = await requireActor('admin'), list = await listStaff()
  return (
    <>
      <h1>Staff</h1>
      <div className="card pad"><dl className="stack">
        <div><dt><strong>Returning officer</strong></dt><dd>Approves elections, makes codes, closes, counts, and looks after staff.</dd></div>
        <div><dt><strong>Election teacher</strong></dt><dd>Sets up posts and candidates and sends them for approval. Can’t see or make codes.</dd></div>
        <div><dt><strong>Code desk</strong></dt><dd>Makes, prints and replaces codes. Can’t change an election.</dd></div>
      </dl></div>
      {list.map((s) => (
        <section key={s.id} className="card pad stack"><div><strong>{s.name}</strong> <span className="none">{s.email}</span><br /><span className="soft">{s.banned ? 'Switched off' : ROLE_NAMES[s.role]}{s.must_change_password && !s.banned && ', hasn’t chosen a password yet'}</span></div>
          {s.id !== actor.id && <div className="row">
            <ActionForm action={changeStaff.bind(null, s.id)} submit="Change" look="btn-ghost btn-outline small" className="row"><select className="input" name="role" style={{ width: 'auto' }} defaultValue={s.role} aria-label={`What ${s.name} does`}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}<option value={s.banned ? 'on' : 'off'}>{s.banned ? 'Switch account on' : 'Switch account off'}</option></select></ActionForm>
            <ActionForm action={resetStaff.bind(null, s.id)} submit="New starting password" look="btn-ghost small" className="row" confirm={`Reset ${s.name}’s password? They’ll be signed out.`} /></div>}
        </section>
      ))}
      <section className="card pad"><ActionForm action={addStaff} submit="Make account" reset><h2>Add someone</h2><div className="grid2"><Field label="Name" name="name" required max={120} /><Field label="Email" name="email" type="email" required /><Select label="What they do" name="role" value="teacher">{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}</Select></div></ActionForm></section>
    </>
  )
}
