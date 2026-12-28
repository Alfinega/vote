import { currentActor } from '@/lib/auth'
import { getElection, results, school, turnout } from '@/lib/elections'
import { one } from '@/lib/db'
import { resultsWorkbook } from '@/lib/workbook'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor(), id = Number((await params).id)
  const e = actor && !actor.mustChangePassword && Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await getElection(id) : null
  if (!actor || !e || e.status !== 'counted') return new Response('Not found', { status: 404 })
  const file = await resultsWorkbook(e, (await school()).name, await results(id), await turnout(id))
  await one('select voting.log($1, $2, $3)', [actor.id, 'results.export', id])
  return new Response(new Uint8Array(file), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="election-${id}-results.xlsx"` } })
}
