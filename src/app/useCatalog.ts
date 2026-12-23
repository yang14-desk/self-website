import { useEffect, useState } from 'react'
import { parseCatalog, type Catalog } from '../../shared/bookmarks.ts'

export function useCatalog() {
  const [data, setData] = useState<Catalog>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const request = new AbortController()
    setFailed(false)
    fetch(import.meta.env.BASE_URL + 'data/bookmarks.json', { cache: 'no-cache', signal: request.signal })
      .then(r => r.json()).then(parseCatalog).then(setData)
      .catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => request.abort()
  }, [retry])
  return { data, failed, load: () => setRetry(n=>n+1) }
}
