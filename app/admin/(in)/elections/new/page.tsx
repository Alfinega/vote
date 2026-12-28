import { createElection } from '@/app/admin/actions'
import { ElectionFields } from '@/components/ElectionFields'
import { ActionForm } from '@/components/form'
import { requireActor } from '@/lib/auth'
import { listClasses } from '@/lib/elections'

export default async function NewElection() {
  await requireActor('admin', 'teacher')
  return <><p><a href="/admin">Elections</a></p><h1>New election</h1><div className="card pad"><ActionForm action={createElection} submit="Save and add posts"><ElectionFields classes={await listClasses(0)} /></ActionForm></div></>
}
