import './styles/tokens.css'
import './styles/layout.css'
import './styles/prose.css'
import { icons } from './icons'
import type {
  CatalogData,
  DocDetail,
  HistoryItem,
  LibraryCard,
  SearchRow,
  TreeFolderNode,
  TreeNode,
} from './types'

const BASE = import.meta.env.BASE_URL
const HISTORY_KEY = 'asoul-reading-history'
const THEME_KEY = 'asoul-theme'
const WIDE_KEY = 'asoul-wide-reader'

interface AppState {
  catalog: CatalogData | null
  searchIndex: SearchRow[] | null
  searchLoading: boolean
  docCache: Map<string, DocDetail>
  activeDocId: string | null
  activeDoc: DocDetail | null
  docLoading: boolean
  docError: string | null
  expandedFolders: Set<string>
  sidebarFilter: string
  mobileSidebarOpen: boolean
  homeTab: string
  homeFilter: string
  wideMode: boolean
  theme: 'light' | 'dark'
  searchOpen: boolean
  searchQuery: string
  searchScope: string
  searchSelectedIdx: number
  history: HistoryItem[]
}

const state: AppState = {
  catalog: null,
  searchIndex: null,
  searchLoading: false,
  docCache: new Map(),
  activeDocId: null,
  activeDoc: null,
  docLoading: false,
  docError: null,
  expandedFolders: new Set(),
  sidebarFilter: '',
  mobileSidebarOpen: false,
  homeTab: 'all',
  homeFilter: '',
  wideMode: localStorage.getItem(WIDE_KEY) === '1',
  theme:
    (document.documentElement.getAttribute('data-theme') as 'light' | 'dark') ||
    'light',
  searchOpen: false,
  searchQuery: '',
  searchScope: 'all',
  searchSelectedIdx: 0,
  history: loadHistory(),
}

// Fast lookup maps populated once catalog loads
const docAncestors = new Map<string, string[]>()
const allDocIds: string[] = []

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.slice(0, 6) : []
  } catch {
    return []
  }
}

function pushHistory(doc: DocDetail) {
  const entry: HistoryItem = {
    id: doc.id,
    title: doc.title,
    collectionLabel: doc.collectionLabel,
    breadcrumb: doc.breadcrumbs.slice(-1)[0] || doc.collectionLabel,
    visitedAt: Date.now(),
  }
  state.history = [
    entry,
    ...state.history.filter((item) => item.id !== doc.id),
  ].slice(0, 6)
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history))
  } catch {
    // ignore storage quota errors
  }
}

function clearHistory() {
  state.history = []
  try {
    localStorage.removeItem(HISTORY_KEY)
  } catch {
    // ignore
  }
  renderMain()
}

function formatNumber(n: number): string {
  if (n >= 10000) {
    return `${(n / 10000).toFixed(1)}w`
  }
  return n.toLocaleString('zh-CN')
}

function indexTree(nodes: TreeNode[], parents: string[] = []) {
  for (const node of nodes) {
    if (node.type === 'doc') {
      docAncestors.set(node.id, parents)
      if (!node.isEmpty) {
        allDocIds.push(node.id)
      }
    } else {
      indexTree(node.children, [...parents, node.id])
    }
  }
}

function parseRoute(): { docId: string | null; headingId: string | null } {
  const rawHash = window.location.hash || '#/'
  const cleaned = rawHash.replace(/^#/, '')
  const [pathPart, queryPart] = cleaned.split('?')
  const match = pathPart.match(/^\/doc\/([a-zA-Z0-9_-]+)/)
  if (!match) {
    return { docId: null, headingId: null }
  }
  let headingId: string | null = null
  if (queryPart) {
    const params = new URLSearchParams(queryPart)
    headingId = params.get('h')
  }
  return { docId: match[1], headingId }
}

function navigateToHome() {
  window.location.hash = '#/'
}

function navigateToDoc(docId: string, expandFolderId?: string) {
  if (expandFolderId) {
    state.expandedFolders.add(expandFolderId)
  }
  state.mobileSidebarOpen = false
  syncMobileSidebar()
  const targetHash = `#/doc/${docId}`
  if (window.location.hash === targetHash) {
    void handleRouteChange()
  } else {
    window.location.hash = targetHash
  }
}

function setTheme(next: 'light' | 'dark') {
  state.theme = next
  document.documentElement.setAttribute('data-theme', next)
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    // ignore
  }
  const btn = document.getElementById('theme-toggle-btn')
  if (btn) {
    btn.innerHTML = next === 'dark' ? icons.sun : icons.moon
    btn.title = next === 'dark' ? '切换浅色模式' : '切换深色模式'
  }
}

function toggleWideMode() {
  state.wideMode = !state.wideMode
  try {
    localStorage.setItem(WIDE_KEY, state.wideMode ? '1' : '0')
  } catch {
    // ignore
  }
  const btn = document.getElementById('wide-toggle-btn')
  if (btn) {
    btn.classList.toggle('active', state.wideMode)
  }
  const layout = document.querySelector('.reader-layout')
  if (layout) {
    layout.classList.toggle('wide', state.wideMode)
  }
}

function syncMobileSidebar() {
  const sidebar = document.getElementById('sidebar')
  const backdrop = document.getElementById('sidebar-backdrop')
  if (sidebar) sidebar.classList.toggle('open', state.mobileSidebarOpen)
  if (backdrop) backdrop.classList.toggle('open', state.mobileSidebarOpen)
}

function updateTopbar() {
  const crumbEl = document.getElementById('topbar-breadcrumb')
  const wideBtn = document.getElementById('wide-toggle-btn')
  const dividerEl = document.getElementById('topbar-divider')
  const homeNavBtn = document.getElementById('sidebar-home-btn')

  if (homeNavBtn) {
    homeNavBtn.classList.toggle('active', !state.activeDocId)
  }

  if (wideBtn) {
    wideBtn.style.display = state.activeDocId ? 'inline-flex' : 'none'
    wideBtn.classList.toggle('active', state.wideMode)
  }

  if (!crumbEl || !dividerEl) return

  if (state.activeDoc) {
    dividerEl.style.display = 'block'
    const parts = [
      ...state.activeDoc.breadcrumbs.slice(0, 2),
      state.activeDoc.title,
    ]
    crumbEl.innerHTML = parts
      .map((part, idx) => {
        const isLast = idx === parts.length - 1
        return (
          (idx > 0 ? '<span class="topbar-breadcrumb-sep">/</span>' : '') +
          `<span class="topbar-breadcrumb-item ${isLast ? 'current' : ''}" title="${escapeHtml(part)}">${escapeHtml(part)}</span>`
        )
      })
      .join('')
  } else {
    dividerEl.style.display = 'none'
    crumbEl.innerHTML = ''
  }
}

function filterTreeNodes(nodes: TreeNode[], query: string): TreeNode[] {
  const q = query.trim().toLowerCase()
  if (!q) return nodes

  const result: TreeNode[] = []
  for (const node of nodes) {
    if (node.type === 'doc') {
      if (node.name.toLowerCase().includes(q)) {
        result.push(node)
      }
    } else {
      const folderMatch =
        node.displayName.toLowerCase().includes(q) ||
        node.name.toLowerCase().includes(q)
      if (folderMatch) {
        result.push(node)
      } else {
        const matchedChildren = filterTreeNodes(node.children, q)
        if (matchedChildren.length > 0) {
          result.push({
            ...node,
            children: matchedChildren,
            count: matchedChildren.reduce(
              (s, c) => s + (c.type === 'folder' ? c.count : 1),
              0
            ),
          })
        }
      }
    }
  }
  return result
}

function renderTreeHtml(
  nodes: TreeNode[],
  forceOpen: boolean,
  depth = 0
): string {
  let html = ''
  for (const node of nodes) {
    if (node.type === 'folder') {
      const isOpen = forceOpen || state.expandedFolders.has(node.id)
      html += `
        <div class="tree-folder ${isOpen ? 'open' : ''}" data-folder-id="${node.id}">
          <button type="button" class="tree-folder-btn" data-toggle-folder="${node.id}" title="${escapeHtml(node.displayName)}">
            <span class="tree-chevron">${icons.chevronRight}</span>
            <span class="tree-folder-name">${escapeHtml(node.displayName)}</span>
            <span class="tree-count">${node.count}</span>
          </button>
          <div class="tree-children">
            ${isOpen ? renderTreeHtml(node.children, forceOpen, depth + 1) : ''}
          </div>
        </div>
      `
    } else {
      const isActive = node.id === state.activeDocId
      html += `
        <a href="#/doc/${node.id}" class="tree-doc-link ${isActive ? 'active' : ''}" data-doc-id="${node.id}" title="${escapeHtml(node.name)}">
          <span class="tree-doc-name">${escapeHtml(node.name)}</span>
          ${node.isEmpty ? '<span class="tree-empty-dot" title="原文为空"></span>' : ''}
        </a>
      `
    }
  }
  return html
}

function renderSidebarTree(scrollToActive = false) {
  const container = document.getElementById('sidebar-tree')
  if (!container || !state.catalog) return

  const q = state.sidebarFilter.trim()
  const filtered = filterTreeNodes(state.catalog.tree, q)

  if (filtered.length === 0) {
    container.innerHTML = `<div class="sidebar-empty">未找到匹配的目录或文档</div>`
    return
  }

  const originalNodes = filtered.filter((n) => {
    const col = n.collection
    return (
      col !== 'NuggetsBooklet' && col !== 'LiYn' && col !== 'xy-sea'
    )
  })
  const submoduleNodes = filtered.filter((n) => {
    const col = n.collection
    return (
      col === 'NuggetsBooklet' || col === 'LiYn' || col === 'xy-sea'
    )
  })

  const forceOpen = q.length > 0
  let html = ''
  if (originalNodes.length > 0) {
    html += `<div class="sidebar-section-label">原创笔记</div>`
    html += renderTreeHtml(originalNodes, forceOpen)
  }
  if (submoduleNodes.length > 0) {
    html += `<div class="sidebar-section-label">精选专栏 · Submodules</div>`
    html += renderTreeHtml(submoduleNodes, forceOpen)
  }

  container.innerHTML = html

  if (scrollToActive && state.activeDocId) {
    requestAnimationFrame(() => {
      const activeEl = container.querySelector('.tree-doc-link.active')
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
    })
  }
}

function getCardBadgeClass(card: LibraryCard): string {
  if (card.group === 'original') return 'original'
  if (card.collection === 'NuggetsBooklet') return 'booklet'
  return 'column'
}

function renderHomeView(): string {
  const catalog = state.catalog
  if (!catalog) return ''

  const tabs = [
    { key: 'all', label: '全部专题', count: catalog.libraryCards.length },
    {
      key: 'NuggetsBooklet',
      label: '掘金小册',
      count: catalog.libraryCards.filter(
        (c) => c.collection === 'NuggetsBooklet'
      ).length,
    },
    {
      key: 'original',
      label: '原创笔记',
      count: catalog.libraryCards.filter((c) => c.group === 'original').length,
    },
    {
      key: 'LiYn',
      label: 'LiYn 专栏',
      count: catalog.libraryCards.filter((c) => c.collection === 'LiYn').length,
    },
    {
      key: 'xy-sea',
      label: 'xy-sea 精选',
      count: catalog.libraryCards.filter((c) => c.collection === 'xy-sea')
        .length,
    },
  ]

  const kw = state.homeFilter.trim().toLowerCase()
  const visibleCards = catalog.libraryCards.filter((card) => {
    if (state.homeTab === 'original' && card.group !== 'original') return false
    if (
      state.homeTab !== 'all' &&
      state.homeTab !== 'original' &&
      card.collection !== state.homeTab
    ) {
      return false
    }
    if (kw) {
      const inTitle = card.title.toLowerCase().includes(kw)
      const inLabel = card.collectionLabel.toLowerCase().includes(kw)
      const inPreview = card.previewDocs.some((d) =>
        d.title.toLowerCase().includes(kw)
      )
      return inTitle || inLabel || inPreview
    }
    return true
  })

  const recentHtml =
    state.history.length > 0
      ? `
      <section class="recent-section">
        <div class="section-header-row">
          <h2 class="section-heading">最近阅读</h2>
          <button type="button" class="text-link-btn" id="clear-history-btn">清空记录</button>
        </div>
        <div class="recent-grid">
          ${state.history
            .map(
              (item) => `
            <a href="#/doc/${item.id}" class="recent-card">
              <span class="recent-card-meta">${escapeHtml(item.collectionLabel)} · ${escapeHtml(item.breadcrumb)}</span>
              <span class="recent-card-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</span>
            </a>
          `
            )
            .join('')}
        </div>
      </section>
    `
      : ''

  return `
    <div class="home-container">
      <header class="home-hero">
        <div class="home-eyebrow">A SOUL KNOWLEDGE ARCHIVE</div>
        <h1 class="home-title">A SOUL BLOG</h1>
        <p class="home-subtitle">
          个人技术博客与前端知识库归档，统一聚合原创工程实践笔记及多个 Git Submodule 专栏小册，支持全库秒级检索与沉浸式阅读。
        </p>
        <div class="home-stats-row">
          <span class="home-stat"><strong>${catalog.totalDocs.toLocaleString('zh-CN')}</strong> 篇 Markdown 文档</span>
          <span class="home-stat-sep">·</span>
          <span class="home-stat"><strong>${catalog.totalBooklets}</strong> 个专题与小册</span>
          <span class="home-stat-sep">·</span>
          <span class="home-stat"><strong>${formatNumber(catalog.totalWords)}</strong> 总字数</span>
        </div>
        <div class="home-actions">
          <button type="button" class="home-search-box" id="home-search-trigger">
            ${icons.search}
            <span class="home-search-box-text">全文检索 ${catalog.totalDocs.toLocaleString('zh-CN')} 篇文档、小册章节...</span>
            <span class="kbd-pill">⌘K</span>
          </button>
          <button type="button" class="btn-primary" id="random-doc-btn">
            ${icons.shuffle}
            <span>随机阅读</span>
          </button>
        </div>
      </header>

      ${recentHtml}

      <section>
        <div class="library-toolbar">
          <div class="filter-tabs" role="tablist">
            ${tabs
              .map(
                (t) => `
              <button
                type="button"
                role="tab"
                class="filter-tab ${state.homeTab === t.key ? 'active' : ''}"
                data-home-tab="${t.key}"
              >
                <span>${t.label}</span>
                <span class="filter-tab-count">${t.count}</span>
              </button>
            `
              )
              .join('')}
          </div>
          <input
            type="search"
            id="home-filter-input"
            class="library-filter-input"
            placeholder="筛选专题名称..."
            value="${escapeHtml(state.homeFilter)}"
            aria-label="筛选专题名称"
          />
        </div>

        ${
          visibleCards.length === 0
            ? `<div class="article-empty-card"><h3>未找到匹配的专题</h3><p>试试更换关键词或点击顶部搜索框在全部 ${catalog.totalDocs} 篇文档中检索。</p></div>`
            : `<div class="cards-grid">
                ${visibleCards
                  .map((card) => {
                    const firstDoc = card.previewDocs[0]
                    return `
                    <article class="collection-card">
                      <div class="collection-card-top">
                        <span class="collection-badge ${getCardBadgeClass(card)}">${escapeHtml(card.collectionLabel)}</span>
                        <span class="collection-count">${card.count} 篇</span>
                      </div>
                      <h3 class="collection-card-title">${escapeHtml(card.title)}</h3>
                      <ul class="collection-preview-list">
                        ${card.previewDocs
                          .map(
                            (doc) => `
                          <li>
                            <a href="#/doc/${doc.id}" class="collection-preview-link" data-open-folder="${card.id}" title="${escapeHtml(doc.title)}">
                              <span class="collection-preview-dot"></span>
                              <span class="collection-preview-text">${escapeHtml(doc.title)}</span>
                            </a>
                          </li>
                        `
                          )
                          .join('')}
                      </ul>
                      <div class="collection-card-footer">
                        ${
                          firstDoc
                            ? `<button type="button" class="collection-open-btn" data-start-doc="${firstDoc.id}" data-open-folder="${card.id}">
                                 <span>开始阅读</span>
                                 ${icons.arrowRight}
                               </button>`
                            : ''
                        }
                      </div>
                    </article>
                  `
                  })
                  .join('')}
              </div>`
        }
      </section>
    </div>
  `
}

function renderReaderView(): string {
  if (state.docLoading) {
    return `
      <div class="reader-layout ${state.wideMode ? 'wide' : ''}">
        <div class="reader-article-wrap">
          <div class="skeleton-wrap">
            <div class="skeleton-line title"></div>
            <div class="skeleton-line" style="width: 40%"></div>
            <div class="skeleton-line" style="width: 92%; margin-top: 18px"></div>
            <div class="skeleton-line" style="width: 86%"></div>
            <div class="skeleton-line" style="width: 78%"></div>
            <div class="skeleton-line" style="width: 90%"></div>
          </div>
        </div>
      </div>
    `
  }

  if (state.docError || !state.activeDoc) {
    return `
      <div class="reader-layout ${state.wideMode ? 'wide' : ''}">
        <div class="reader-article-wrap">
          <div class="article-empty-card">
            <h3>未能加载该文档</h3>
            <p>${escapeHtml(state.docError || '文档不存在或路径已变更。')}</p>
            <button type="button" class="btn-secondary" id="back-home-btn">返回知识库首页</button>
          </div>
        </div>
      </div>
    `
  }

  const doc = state.activeDoc
  const badgeClass =
    doc.group === 'original'
      ? 'original'
      : doc.collection === 'NuggetsBooklet'
        ? 'booklet'
        : 'column'

  const bodyHtml = doc.isEmpty
    ? `
      <div class="article-empty-card">
        <h3>该文档原文暂无内容</h3>
        <p>原始仓库文件 <code>${escapeHtml(doc.path)}</code> 为空文件，可能尚未补充内容或仅作目录占位。</p>
        <a href="${escapeHtml(doc.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary">
          <span>在 GitHub 查看源文件</span>
          ${icons.external}
        </a>
      </div>
    `
    : `<div class="prose" id="article-prose">${doc.html}</div>`

  const pagerHtml =
    doc.prev || doc.next
      ? `
      <nav class="article-pager" aria-label="章节翻页">
        ${
          doc.prev
            ? `<a href="#/doc/${doc.prev.id}" class="pager-card prev">
                 <span class="pager-label">← 上一篇</span>
                 <span class="pager-title" title="${escapeHtml(doc.prev.title)}">${escapeHtml(doc.prev.title)}</span>
               </a>`
            : ''
        }
        ${
          doc.next
            ? `<a href="#/doc/${doc.next.id}" class="pager-card next">
                 <span class="pager-label">下一篇 →</span>
                 <span class="pager-title" title="${escapeHtml(doc.next.title)}">${escapeHtml(doc.next.title)}</span>
               </a>`
            : ''
        }
      </nav>
    `
      : ''

  const tocHtml =
    doc.toc.length > 0
      ? `
      <aside class="toc-aside" aria-label="本页目录">
        <div class="toc-sticky">
          <div class="toc-title">本页目录</div>
          <ul class="toc-list" id="toc-list">
            ${doc.toc
              .map(
                (item, idx) => `
              <li class="toc-item level-${item.level}">
                <a href="javascript:void(0)" data-toc-target="${item.id}" class="${idx === 0 ? 'active' : ''}" title="${escapeHtml(item.text)}">
                  ${escapeHtml(item.text)}
                </a>
              </li>
            `
              )
              .join('')}
          </ul>
          <button type="button" class="toc-top-btn" id="scroll-top-btn">
            ${icons.arrowUp}
            <span>回到顶部</span>
          </button>
        </div>
      </aside>
    `
      : ''

  return `
    <div class="reader-layout ${state.wideMode ? 'wide' : ''}">
      <article class="reader-article-wrap">
        <header class="article-header">
          <div class="article-crumbs">
            <span class="collection-badge ${badgeClass}">${escapeHtml(doc.collectionLabel)}</span>
            ${doc.breadcrumbs
              .slice(1)
              .map(
                (seg) =>
                  `<span>/</span><span>${escapeHtml(seg)}</span>`
              )
              .join('')}
          </div>
          <h1 class="article-title">${escapeHtml(doc.title)}</h1>
          <div class="article-meta">
            <span class="article-meta-item">${icons.fileText} ${doc.words.toLocaleString('zh-CN')} 字</span>
            ${
              doc.readMinutes > 0
                ? `<span class="article-meta-item">${icons.clock} 约 ${doc.readMinutes} 分钟阅读</span>`
                : ''
            }
            <a href="${escapeHtml(doc.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="article-source-link">
              <span>查看源文件</span>
              ${icons.external}
            </a>
          </div>
        </header>

        ${bodyHtml}
        ${pagerHtml}
      </article>
      ${tocHtml}
    </div>
  `
}

function renderMain() {
  const mainEl = document.getElementById('main-region')
  if (!mainEl) return

  if (!state.activeDocId) {
    mainEl.innerHTML = renderHomeView()
    bindHomeEvents()
    updateReadingProgress(false)
    document.title = 'A SOUL BLOG · 技术博客与知识库归档'
  } else {
    mainEl.innerHTML = renderReaderView()
    bindReaderEvents()
    updateReadingProgress(true)
    if (state.activeDoc) {
      document.title = `${state.activeDoc.title} · A SOUL BLOG`
    }
  }
}

function bindHomeEvents() {
  document
    .getElementById('home-search-trigger')
    ?.addEventListener('click', () => openSearchModal())

  document
    .getElementById('random-doc-btn')
    ?.addEventListener('click', () => {
      if (allDocIds.length === 0) return
      const randomId = allDocIds[Math.floor(Math.random() * allDocIds.length)]
      navigateToDoc(randomId)
    })

  document
    .getElementById('clear-history-btn')
    ?.addEventListener('click', () => clearHistory())

  document.querySelectorAll<HTMLButtonElement>('[data-home-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.homeTab = btn.dataset.homeTab || 'all'
      renderMain()
    })
  })

  const filterInput = document.getElementById(
    'home-filter-input'
  ) as HTMLInputElement | null
  if (filterInput) {
    filterInput.addEventListener('input', () => {
      const pos = filterInput.selectionStart
      state.homeFilter = filterInput.value
      renderMain()
      const nextInput = document.getElementById(
        'home-filter-input'
      ) as HTMLInputElement | null
      if (nextInput) {
        nextInput.focus()
        if (pos !== null) nextInput.setSelectionRange(pos, pos)
      }
    })
  }

  document
    .querySelectorAll<HTMLElement>('[data-start-doc]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const docId = btn.dataset.startDoc
        const folderId = btn.dataset.openFolder
        if (docId) navigateToDoc(docId, folderId)
      })
    })

  document
    .querySelectorAll<HTMLAnchorElement>('a[data-open-folder]')
    .forEach((link) => {
      link.addEventListener('click', () => {
        const folderId = link.dataset.openFolder
        if (folderId) state.expandedFolders.add(folderId)
      })
    })
}

function bindReaderEvents() {
  document
    .getElementById('back-home-btn')
    ?.addEventListener('click', () => navigateToHome())

  document
    .getElementById('scroll-top-btn')
    ?.addEventListener('click', () =>
      window.scrollTo({ top: 0, behavior: 'smooth' })
    )

  // TOC click -> smooth scroll
  document
    .querySelectorAll<HTMLAnchorElement>('[data-toc-target]')
    .forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault()
        const id = a.dataset.tocTarget
        if (!id) return
        const target = document.getElementById(id)
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      })
    })

  const prose = document.getElementById('article-prose')
  if (!prose) return

  // Copy buttons inside code blocks
  prose.querySelectorAll<HTMLButtonElement>('.code-copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const codeEl = btn.closest('.code-block')?.querySelector('pre code')
      const text = codeEl?.textContent || ''
      try {
        await navigator.clipboard.writeText(text)
        btn.textContent = '已复制'
        btn.classList.add('copied')
        setTimeout(() => {
          btn.textContent = '复制'
          btn.classList.remove('copied')
        }, 1600)
      } catch {
        btn.textContent = '复制失败'
        setTimeout(() => {
          btn.textContent = '复制'
        }, 1400)
      }
    })
  })

  // Image click-to-zoom & broken image handler
  prose.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    img.addEventListener('error', () => {
      img.classList.add('img-broken')
    })
    img.addEventListener('click', () => {
      if (img.classList.contains('img-broken')) return
      openLightbox(img.src, img.alt)
    })
  })
}

function openLightbox(src: string, alt: string) {
  const overlay = document.getElementById('lightbox-overlay')
  const img = document.getElementById('lightbox-img') as HTMLImageElement | null
  if (!overlay || !img) return
  img.src = src
  img.alt = alt || ''
  overlay.classList.add('open')
}

function closeLightbox() {
  const overlay = document.getElementById('lightbox-overlay')
  if (overlay) overlay.classList.remove('open')
}

// Scroll-spy & Reading Progress
let scrollRaf = 0
function updateReadingProgress(visible: boolean) {
  const bar = document.getElementById('reading-progress')
  if (!bar) return
  if (!visible) {
    bar.classList.remove('active')
    bar.style.width = '0%'
    return
  }
  bar.classList.add('active')
  const docHeight =
    document.documentElement.scrollHeight - window.innerHeight
  const pct =
    docHeight > 0
      ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100))
      : 0
  bar.style.width = `${pct.toFixed(1)}%`
}

function updateTocSpy() {
  if (!state.activeDoc || state.activeDoc.toc.length === 0) return
  const tocLinks = document.querySelectorAll<HTMLAnchorElement>(
    '#toc-list a[data-toc-target]'
  )
  if (tocLinks.length === 0) return

  let activeId = state.activeDoc.toc[0].id
  const offset = 110
  for (const item of state.activeDoc.toc) {
    const el = document.getElementById(item.id)
    if (el && el.getBoundingClientRect().top <= offset) {
      activeId = item.id
    }
  }

  tocLinks.forEach((link) => {
    link.classList.toggle('active', link.dataset.tocTarget === activeId)
  })
}

function onWindowScroll() {
  if (scrollRaf) return
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0
    if (state.activeDocId && state.activeDoc) {
      updateReadingProgress(true)
      updateTocSpy()
    }
  })
}

// ==========================================
// COMMAND-K GLOBAL SEARCH
// ==========================================
async function ensureSearchIndex() {
  if (state.searchIndex || state.searchLoading) return
  state.searchLoading = true
  renderSearchResults()
  try {
    const res = await fetch(`${BASE}data/search-index.json`)
    if (res.ok) {
      state.searchIndex = (await res.json()) as SearchRow[]
    }
  } catch {
    state.searchIndex = []
  } finally {
    state.searchLoading = false
    renderSearchResults()
  }
}

function openSearchModal() {
  state.searchOpen = true
  state.searchSelectedIdx = 0
  const overlay = document.getElementById('search-overlay')
  if (overlay) overlay.classList.add('open')
  const input = document.getElementById(
    'search-modal-input'
  ) as HTMLInputElement | null
  if (input) {
    input.value = state.searchQuery
    input.focus()
    input.select()
  }
  void ensureSearchIndex()
  renderSearchResults()
}

function closeSearchModal() {
  state.searchOpen = false
  const overlay = document.getElementById('search-overlay')
  if (overlay) overlay.classList.remove('open')
}

function highlightMatch(text: string, terms: string[]): string {
  if (terms.length === 0) return escapeHtml(text)
  const escaped = escapeHtml(text)
  const pattern = terms
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')
  if (!pattern) return escaped
  return escaped.replace(new RegExp(`(${pattern})`, 'gi'), '<mark>$1</mark>')
}

let currentSearchMatches: SearchRow[] = []

function computeSearchResults(): SearchRow[] {
  if (!state.searchIndex) return []
  const raw = state.searchQuery.trim().toLowerCase()
  const terms = raw ? raw.split(/\s+/).filter(Boolean) : []

  const scoped = state.searchIndex.filter((row) => {
    if (state.searchScope === 'all') return true
    if (state.searchScope === 'original') return row[4] === 'original'
    return row[3] === state.searchScope
  })

  if (terms.length === 0) {
    return scoped.slice(0, 18)
  }

  const scored: Array<{ row: SearchRow; score: number }> = []
  for (const row of scoped) {
    const title = row[1].toLowerCase()
    const pathLabel = row[2].toLowerCase()
    const headings = row[5].toLowerCase()
    const excerpt = row[6].toLowerCase()

    let score = 0
    let matchedAll = true
    for (const term of terms) {
      let termScore = 0
      if (title === term) termScore += 120
      else if (title.includes(term)) termScore += 60
      if (pathLabel.includes(term)) termScore += 35
      if (headings.includes(term)) termScore += 20
      if (excerpt.includes(term)) termScore += 8
      if (termScore === 0) {
        matchedAll = false
        break
      }
      score += termScore
    }

    if (matchedAll) {
      scored.push({ row, score })
    }
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, 40).map((s) => s.row)
}

function renderSearchResults() {
  const listEl = document.getElementById('search-results')
  const countEl = document.getElementById('search-result-count')
  if (!listEl) return

  if (state.searchLoading) {
    listEl.innerHTML = `<div class="search-empty">正在加载全文索引...</div>`
    return
  }

  currentSearchMatches = computeSearchResults()
  if (state.searchSelectedIdx >= currentSearchMatches.length) {
    state.searchSelectedIdx = 0
  }

  if (countEl) {
    countEl.textContent = state.searchQuery.trim()
      ? `匹配 ${currentSearchMatches.length}${currentSearchMatches.length === 40 ? '+' : ''} 条结果`
      : `共 ${state.catalog?.totalDocs.toLocaleString('zh-CN') || 0} 篇文档`
  }

  if (currentSearchMatches.length === 0) {
    listEl.innerHTML = `<div class="search-empty">未找到与 “${escapeHtml(state.searchQuery)}” 相关的文档</div>`
    return
  }

  const terms = state.searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  listEl.innerHTML = currentSearchMatches
    .map((row, idx) => {
      const [id, title, pathLabel, , , , excerpt] = row
      return `
        <div
          class="search-result-item ${idx === state.searchSelectedIdx ? 'selected' : ''}"
          data-search-doc="${id}"
          data-search-idx="${idx}"
        >
          <div class="search-result-title">${highlightMatch(title, terms)}</div>
          <div class="search-result-path">${highlightMatch(pathLabel || '原创笔记', terms)}</div>
          ${
            excerpt
              ? `<div class="search-result-excerpt">${highlightMatch(excerpt, terms)}</div>`
              : ''
          }
        </div>
      `
    })
    .join('')
}

function moveSearchSelection(delta: number) {
  if (currentSearchMatches.length === 0) return
  state.searchSelectedIdx =
    (state.searchSelectedIdx + delta + currentSearchMatches.length) %
    currentSearchMatches.length
  const items = document.querySelectorAll<HTMLElement>('.search-result-item')
  items.forEach((el, idx) => {
    const active = idx === state.searchSelectedIdx
    el.classList.toggle('selected', active)
    if (active) el.scrollIntoView({ block: 'nearest' })
  })
}

// ==========================================
// ROUTE HANDLER
// ==========================================
async function handleRouteChange() {
  const { docId, headingId } = parseRoute()
  state.activeDocId = docId

  if (!docId) {
    state.activeDoc = null
    state.docLoading = false
    state.docError = null
    updateTopbar()
    renderSidebarTree(false)
    renderMain()
    window.scrollTo({ top: 0 })
    return
  }

  // Auto-expand ancestor folders in sidebar
  const ancestors = docAncestors.get(docId) || []
  for (const folderId of ancestors) {
    state.expandedFolders.add(folderId)
  }

  const cached = state.docCache.get(docId)
  if (cached) {
    state.activeDoc = cached
    state.docLoading = false
    state.docError = null
    pushHistory(cached)
    updateTopbar()
    renderSidebarTree(true)
    renderMain()
    if (headingId) {
      document.getElementById(headingId)?.scrollIntoView({ behavior: 'smooth' })
    } else {
      window.scrollTo({ top: 0 })
    }
    return
  }

  state.docLoading = true
  state.docError = null
  state.activeDoc = null
  updateTopbar()
  renderSidebarTree(true)
  renderMain()

  try {
    const res = await fetch(`${BASE}data/docs/${docId}.json`)
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }
    const detail = (await res.json()) as DocDetail
    state.docCache.set(docId, detail)

    // Guard against stale navigation
    if (state.activeDocId !== docId) return

    state.activeDoc = detail
    state.docLoading = false
    pushHistory(detail)
    updateTopbar()
    renderMain()
    if (headingId) {
      document.getElementById(headingId)?.scrollIntoView({ behavior: 'smooth' })
    } else {
      window.scrollTo({ top: 0 })
    }
  } catch (err) {
    if (state.activeDocId !== docId) return
    state.docLoading = false
    state.docError =
      err instanceof Error ? err.message : '加载文档失败，请稍后重试'
    updateTopbar()
    renderMain()
  }
}

// ==========================================
// SHELL BOOTSTRAP
// ==========================================
function renderShell() {
  const app = document.getElementById('app')
  if (!app) return

  app.innerHTML = `
    <div class="reading-progress" id="reading-progress"></div>

    <header class="topbar">
      <div class="topbar-left">
        <button type="button" class="mobile-menu-btn" id="mobile-menu-btn" aria-label="展开目录">
          ${icons.menu}
        </button>
        <button type="button" class="brand-btn" id="brand-home-btn" aria-label="返回首页">
          <span class="brand-mark">AS</span>
          <span class="brand-title">A SOUL BLOG</span>
        </button>
        <span class="topbar-divider" id="topbar-divider" style="display:none"></span>
        <div class="topbar-breadcrumb" id="topbar-breadcrumb"></div>
      </div>

      <div class="topbar-right">
        <button type="button" class="search-trigger" id="topbar-search-btn" aria-label="全局搜索">
          ${icons.search}
          <span class="search-trigger-text">搜索文档...</span>
          <span class="kbd-pill">⌘K</span>
        </button>
        <button
          type="button"
          class="icon-btn"
          id="wide-toggle-btn"
          title="切换宽屏阅读"
          aria-label="切换宽屏阅读"
          style="display:none"
        >
          ${icons.wide}
        </button>
        <button
          type="button"
          class="icon-btn"
          id="theme-toggle-btn"
          title="${state.theme === 'dark' ? '切换浅色模式' : '切换深色模式'}"
          aria-label="切换深浅主题"
        >
          ${state.theme === 'dark' ? icons.sun : icons.moon}
        </button>
        <a
          href="https://github.com/140948940/a-soul-blog"
          target="_blank"
          rel="noopener noreferrer"
          class="icon-btn"
          title="GitHub 仓库"
          aria-label="GitHub 仓库"
        >
          ${icons.github}
        </a>
      </div>
    </header>

    <div class="workspace">
      <div class="sidebar-backdrop" id="sidebar-backdrop"></div>

      <aside class="sidebar" id="sidebar" aria-label="文档目录">
        <div class="sidebar-header">
          <button type="button" class="sidebar-nav-home active" id="sidebar-home-btn">
            <span class="sidebar-nav-home-left">
              ${icons.home}
              <span>知识库总览</span>
            </span>
            <span class="tree-count" id="sidebar-total-count">-</span>
          </button>
          <div class="sidebar-filter-wrap">
            <span class="sidebar-filter-icon">${icons.search}</span>
            <input
              type="text"
              id="sidebar-filter-input"
              class="sidebar-filter-input"
              placeholder="过滤目录或小册..."
              aria-label="过滤目录或小册"
            />
            <button
              type="button"
              id="sidebar-filter-clear"
              class="sidebar-filter-clear"
              aria-label="清空过滤"
              style="display:none"
            >
              ${icons.close}
            </button>
          </div>
        </div>
        <nav class="sidebar-tree" id="sidebar-tree"></nav>
      </aside>

      <main class="main-region" id="main-region">
        <div class="home-container">
          <div class="skeleton-wrap">
            <div class="skeleton-line title"></div>
            <div class="skeleton-line" style="width: 55%"></div>
          </div>
        </div>
      </main>
    </div>

    <div class="modal-overlay" id="search-overlay" role="dialog" aria-modal="true" aria-label="全局文档搜索">
      <div class="search-modal">
        <div class="search-modal-input-row">
          <span class="search-modal-icon">${icons.search}</span>
          <input
            type="text"
            id="search-modal-input"
            class="search-modal-input"
            placeholder="输入标题、小册名或关键词（支持空格分词，如 vue3 响应式）..."
            autocomplete="off"
          />
          <span class="kbd-pill">ESC</span>
        </div>
        <div class="search-modal-scopes" id="search-scopes">
          <button type="button" class="scope-chip active" data-scope="all">全部</button>
          <button type="button" class="scope-chip" data-scope="NuggetsBooklet">掘金小册</button>
          <button type="button" class="scope-chip" data-scope="original">原创笔记</button>
          <button type="button" class="scope-chip" data-scope="LiYn">LiYn 专栏</button>
          <button type="button" class="scope-chip" data-scope="xy-sea">xy-sea 精选</button>
        </div>
        <div class="search-results" id="search-results"></div>
        <div class="search-modal-footer">
          <span id="search-result-count"></span>
          <div class="search-footer-hints">
            <span>↑↓ 切换</span>
            <span>↵ 打开</span>
            <span>ESC 关闭</span>
          </div>
        </div>
      </div>
    </div>

    <div class="lightbox-overlay" id="lightbox-overlay" role="dialog" aria-label="图片大图预览">
      <img class="lightbox-img" id="lightbox-img" alt="" />
    </div>
  `

  bindGlobalEvents()
}

function bindGlobalEvents() {
  document
    .getElementById('brand-home-btn')
    ?.addEventListener('click', () => navigateToHome())

  document
    .getElementById('sidebar-home-btn')
    ?.addEventListener('click', () => {
      state.mobileSidebarOpen = false
      syncMobileSidebar()
      navigateToHome()
    })

  document
    .getElementById('mobile-menu-btn')
    ?.addEventListener('click', () => {
      state.mobileSidebarOpen = !state.mobileSidebarOpen
      syncMobileSidebar()
    })

  document
    .getElementById('sidebar-backdrop')
    ?.addEventListener('click', () => {
      state.mobileSidebarOpen = false
      syncMobileSidebar()
    })

  document
    .getElementById('topbar-search-btn')
    ?.addEventListener('click', () => openSearchModal())

  document
    .getElementById('theme-toggle-btn')
    ?.addEventListener('click', () => {
      setTheme(state.theme === 'dark' ? 'light' : 'dark')
    })

  document
    .getElementById('wide-toggle-btn')
    ?.addEventListener('click', () => toggleWideMode())

  // Sidebar tree delegated events
  const sidebarTree = document.getElementById('sidebar-tree')
  sidebarTree?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement
    const folderBtn = target.closest<HTMLElement>('[data-toggle-folder]')
    if (folderBtn) {
      const folderId = folderBtn.dataset.toggleFolder
      if (!folderId) return
      if (state.expandedFolders.has(folderId)) {
        state.expandedFolders.delete(folderId)
      } else {
        state.expandedFolders.add(folderId)
      }
      renderSidebarTree(false)
      return
    }
    const docLink = target.closest<HTMLAnchorElement>('[data-doc-id]')
    if (docLink) {
      state.mobileSidebarOpen = false
      syncMobileSidebar()
    }
  })

  // Sidebar filter
  const sidebarInput = document.getElementById(
    'sidebar-filter-input'
  ) as HTMLInputElement | null
  const sidebarClear = document.getElementById('sidebar-filter-clear')
  sidebarInput?.addEventListener('input', () => {
    state.sidebarFilter = sidebarInput.value
    if (sidebarClear) {
      sidebarClear.style.display = state.sidebarFilter ? 'inline-flex' : 'none'
    }
    renderSidebarTree(false)
  })
  sidebarClear?.addEventListener('click', () => {
    state.sidebarFilter = ''
    if (sidebarInput) sidebarInput.value = ''
    sidebarClear.style.display = 'none'
    renderSidebarTree(false)
  })

  // Search Modal Events
  const searchOverlay = document.getElementById('search-overlay')
  searchOverlay?.addEventListener('click', (e) => {
    if (e.target === searchOverlay) closeSearchModal()
  })

  const searchInput = document.getElementById(
    'search-modal-input'
  ) as HTMLInputElement | null
  searchInput?.addEventListener('input', () => {
    state.searchQuery = searchInput.value
    state.searchSelectedIdx = 0
    renderSearchResults()
  })

  document.getElementById('search-scopes')?.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-scope]')
    if (!chip) return
    state.searchScope = chip.dataset.scope || 'all'
    state.searchSelectedIdx = 0
    document
      .querySelectorAll('#search-scopes .scope-chip')
      .forEach((el) => el.classList.toggle('active', el === chip))
    renderSearchResults()
  })

  document.getElementById('search-results')?.addEventListener('click', (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>(
      '[data-search-doc]'
    )
    if (!item) return
    const docId = item.dataset.searchDoc
    if (docId) {
      closeSearchModal()
      navigateToDoc(docId)
    }
  })

  // Lightbox close
  document
    .getElementById('lightbox-overlay')
    ?.addEventListener('click', () => closeLightbox())

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      if (state.searchOpen) closeSearchModal()
      else openSearchModal()
      return
    }

    if (e.key === 'Escape') {
      if (state.searchOpen) {
        closeSearchModal()
        return
      }
      closeLightbox()
      if (state.mobileSidebarOpen) {
        state.mobileSidebarOpen = false
        syncMobileSidebar()
      }
      return
    }

    if (state.searchOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        moveSearchSelection(1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        moveSearchSelection(-1)
      } else if (e.key === 'Enter') {
        const picked = currentSearchMatches[state.searchSelectedIdx]
        if (picked) {
          e.preventDefault()
          closeSearchModal()
          navigateToDoc(picked[0])
        }
      }
      return
    }

    const activeTag = (document.activeElement?.tagName || '').toLowerCase()
    const isTyping =
      activeTag === 'input' ||
      activeTag === 'textarea' ||
      (document.activeElement as HTMLElement | null)?.isContentEditable

    if (!isTyping && e.key === '/') {
      e.preventDefault()
      openSearchModal()
    } else if (!isTyping && e.altKey && e.key === 'ArrowLeft' && state.activeDoc?.prev) {
      e.preventDefault()
      navigateToDoc(state.activeDoc.prev.id)
    } else if (!isTyping && e.altKey && e.key === 'ArrowRight' && state.activeDoc?.next) {
      e.preventDefault()
      navigateToDoc(state.activeDoc.next.id)
    }
  })

  window.addEventListener('scroll', onWindowScroll, { passive: true })
  window.addEventListener('hashchange', () => void handleRouteChange())
}

async function init() {
  renderShell()
  try {
    const res = await fetch(`${BASE}data/catalog.json`)
    if (!res.ok) throw new Error(`Failed to load catalog (${res.status})`)
    state.catalog = (await res.json()) as CatalogData
    indexTree(state.catalog.tree)

    const countEl = document.getElementById('sidebar-total-count')
    if (countEl) {
      countEl.textContent = String(state.catalog.totalDocs)
    }

    await handleRouteChange()
  } catch (err) {
    const mainEl = document.getElementById('main-region')
    if (mainEl) {
      mainEl.innerHTML = `
        <div class="home-container">
          <div class="article-empty-card">
            <h3>知识库索引加载失败</h3>
            <p>${escapeHtml(err instanceof Error ? err.message : '未知错误')}</p>
          </div>
        </div>
      `
    }
  }
}

void init()
