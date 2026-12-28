import writeExcelFile from 'write-excel-file/node'
import type { Election, Result, Turnout } from './elections'

const OUTCOME = { elected: 'Elected', tie: 'Tied', no: '' }
/** Two sheets: results and turnout. Anything hidden on screen is hidden here too, because both read the same totals. */
export async function resultsWorkbook(e: Election, school: string, results: Result[], turnout: Turnout[]): Promise<Buffer> {
  const head = (names: string[]) => names.map((value) => ({ value, fontWeight: 'bold' as const }))
  const title = [[{ value: `${school}: ${e.title}`, fontWeight: 'bold' as const }], [e.balanced ? 'Totals agree with the number of voters.' : 'TOTALS DO NOT AGREE. Do not announce.'], []]
  const NOTE = { full: '', winner: 'Few voters, so numbers are private', withheld: 'Fewer than 5 voters, so no result is shown' }
  const sum = (k: 'eligible' | 'voted') => turnout.reduce((n, t) => n + t[k], 0)
  return writeExcelFile([
    { sheet: 'Results', columns: [28, 30, 12, 10, 12, 10, 10, 36].map((width) => ({ width })), data: [...title,
      head(['Post', 'Candidate', 'Class', 'Votes', 'Result', 'Ballots', 'Blank', 'Note']),
      ...results.map((r) => [r.post, r.name, r.class_name, r.votes, r.outcome ? OUTCOME[r.outcome] : '', r.ballots, r.blanks, NOTE[r.shown]])] },
    { sheet: 'Turnout', columns: [20, 12, 12, 12].map((width) => ({ width })), data: [...title,
      head(['Class', 'On the roll', 'Voted', 'Turnout']),
      ...[...turnout, { class_name: 'Everyone', eligible: sum('eligible'), voted: sum('voted') }].map((t) => [t.class_name, t.eligible, t.voted, { value: t.eligible ? t.voted / t.eligible : 0, format: '0%' }])] },
  ]).toBuffer()
}
