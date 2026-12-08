export interface TreeDocNode {
  id: string
  type: 'doc'
  name: string
  collection: string
  isEmpty?: boolean
}

export interface TreeFolderNode {
  id: string
  type: 'folder'
  name: string
  displayName: string
  collection: string
  count: number
  children: TreeNode[]
}

export type TreeNode = TreeFolderNode | TreeDocNode

export interface LibraryPreviewDoc {
  id: string
  title: string
}

export interface LibraryCard {
  id: string
  title: string
  collection: string
  collectionLabel: string
  group: 'original' | 'submodule'
  description?: string
  count: number
  previewDocs: LibraryPreviewDoc[]
}

export interface CatalogData {
  generatedAt: string
  totalDocs: number
  emptyDocs: number
  totalWords: number
  totalBooklets: number
  collectionCounts: Record<string, number>
  tree: TreeNode[]
  libraryCards: LibraryCard[]
}

export interface TocItem {
  id: string
  text: string
  level: number
}

export interface DocNavLink {
  id: string
  title: string
}

export interface DocDetail {
  id: string
  title: string
  path: string
  breadcrumbs: string[]
  collection: string
  collectionLabel: string
  group: 'original' | 'submodule'
  words: number
  readMinutes: number
  isEmpty: boolean
  sourceUrl: string
  toc: TocItem[]
  html: string
  prev: DocNavLink | null
  next: DocNavLink | null
}

/**
 * Compact search index tuple:
 * [0] id, [1] title, [2] pathLabel, [3] collection, [4] group, [5] headings, [6] excerpt
 */
export type SearchRow = [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
]

export interface HistoryItem {
  id: string
  title: string
  collectionLabel: string
  breadcrumb: string
  visitedAt: number
}
