// Just enough of the Supabase query builder for these tests.
import type { SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, unknown>
type Op = 'select' | 'insert' | 'update' | 'delete'

export function fakeDb({ matches = [], fail }: { matches?: Row[]; fail?: (table: string, op: Op) => boolean } = {}) {
  const tables: Record<string, Row[]> = { matches: structuredClone(matches) }
  const log: { table: string; op: Op; values?: Row }[] = []
  let ids = 0

  function from(table: string) {
    let op: Op = 'select', values: Row | undefined, single = false
    const filters: ((r: Row) => boolean)[] = []
    const run = () => {
      if (op !== 'select') log.push({ table, op, values })
      if (fail?.(table, op)) return { data: null, error: new Error(`${op} ${table} failed`) }
      const rows = (tables[table] ??= [])
      const hit = rows.filter(r => filters.every(f => f(r)))
      let data: Row[] = hit
      if (op === 'insert') { data = [{ id: `new${++ids}`, ...values }]; rows.push(...data) }
      if (op === 'update') hit.forEach(r => Object.assign(r, values))
      if (op === 'delete') tables[table] = rows.filter(r => !hit.includes(r))
      return { data: structuredClone(single ? data[0] : data), error: null } // copies, like a real response
    }
    const q = {
      select: () => q,
      insert: (v: Row) => { op = 'insert'; values = v; return q },
      update: (v: Row) => { op = 'update'; values = v; return q },
      delete: () => { op = 'delete'; return q },
      eq: (k: string, v: unknown) => { filters.push(r => r[k] === v); return q },
      is: (k: string, v: unknown) => { filters.push(r => (r[k] ?? null) === v); return q },
      in: (k: string, v: unknown[]) => { filters.push(r => v.includes(r[k])); return q },
      not: (k: string, _in: string, list: string) => { filters.push(r => !list.slice(1, -1).split(',').includes(r[k] as string)); return q },
      single: () => { single = true; return q },
      then: (ok: (v: ReturnType<typeof run>) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    }
    return q
  }

  return {
    client: { from } as unknown as SupabaseClient,
    rows: (table: string) => tables[table] ?? [],
    writes: (table: string, op?: Op) => log.filter(l => l.table === table && (!op || l.op === op)),
  }
}
