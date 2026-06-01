type ColDef<T> = { header: string; value: (row: T) => string }

export function exportToCsv<T>(rows: T[], columns: ColDef<T>[], filename: string): void {
  const escape = (s: string) => `"${s.replace(/"/g, '""')}"`
  const header = columns.map(c => escape(c.header)).join(',')
  const body   = rows.map(row =>
    columns.map(c => escape(c.value(row))).join(',')
  ).join('\n')

  const blob = new Blob([header + '\n' + body], { type: 'text/csv;charset=utf-8;' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
