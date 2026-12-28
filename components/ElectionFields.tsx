import type { Election, SchoolClass } from '@/lib/elections'
import { Field, localValue } from './ui'

export function ElectionFields({ e, classes }: { e?: Election; classes: SchoolClass[] }) {
  return (
    <>
      <Field label="Name" name="title" value={e?.title} required max={120} />
      <Field label="Note for staff, if any" name="description" value={e?.description} max={400} />
      <div className="grid2">
        <Field label="Voting opens" name="opens_at" type="datetime-local" value={localValue(e?.opens_at ?? null)} hint="Kampala time" />
        <Field label="Voting closes" name="closes_at" type="datetime-local" value={localValue(e?.closes_at ?? null)} hint="No ballot is accepted after this" />
      </div>
      <fieldset><legend>Which classes vote?</legend><div className="ticks">
        {classes.map((c) => <label key={c.id}><input type="checkbox" name="class" value={c.id} defaultChecked={e ? c.chosen : c.students > 0} />{c.name} <span className="none">{c.students}</span></label>)}
      </div></fieldset>
      <Field label="Hide the numbers when fewer students than this vote for a post" name="hide_below" type="number" min={5} max={100} value={e?.hide_below ?? 10}
        hint="In a small group, exact numbers can show how someone voted. Below this only the winner is shown, and below 5 nothing is." />
    </>
  )
}
