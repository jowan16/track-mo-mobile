type QueryPage<Row, Failure> = {
  data: Row[] | null
  error: Failure | null
}

// Callers must order by a unique final column to keep page boundaries stable.
export async function queryPages<Row, Failure>(
  fetchPage: (from: number, to: number) => PromiseLike<QueryPage<Row, Failure>>,
): Promise<QueryPage<Row, Failure>> {
  const pageSize = 500
  const rows: Row[] = []

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1)
    if (error !== null) return { data: null, error }
    const page = data ?? []
    rows.push(...page)
    if (page.length < pageSize) return { data: rows, error: null }
  }
}
