export const providers = [
  { name: 'Google Scholar', url: 'https://scholar.google.com/scholar', param: 'q' },
  { name: 'PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov/', param: 'term' },
  { name: 'arXiv', url: 'https://arxiv.org/search/?searchtype=all', param: 'query' },
  { name: 'Google', url: 'https://www.google.com/search', param: 'q' },
]

export function searchUrl(provider: typeof providers[number], keyword: string) {
  if (!keyword.trim()) return null
  const url = new URL(provider.url)
  url.searchParams.set(provider.param, keyword.trim())
  return url.href
}
