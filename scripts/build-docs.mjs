import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import MarkdownIt from 'markdown-it'
import hljs from 'highlight.js'
import sanitizeHtml from 'sanitize-html'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..')
const BLOGS_DIR = path.join(ROOT, 'blogs')
const PUBLIC_DATA_DIR = path.join(ROOT, 'public', 'data')
const DOCS_OUT_DIR = path.join(PUBLIC_DATA_DIR, 'docs')
const MEDIA_OUT_DIR = path.join(ROOT, 'public', 'doc-media')
const BASE_URL = '/a-soul-blog/'

const IGNORED_DIRS = new Set(['.git', '.github', 'node_modules', '.changeset'])

const COLLECTION_META = {
  NuggetsBooklet: {
    key: 'NuggetsBooklet',
    label: '掘金小册',
    shortLabel: '掘金小册',
    group: 'submodule',
    description: '收录的 70+ 本掘金技术小册与系统进阶指南',
    repo: '140948940/NuggetsBooklet',
    branch: 'master',
  },
  LiYn: {
    key: 'LiYn',
    label: 'LiYn 专栏',
    shortLabel: 'LiYn',
    group: 'submodule',
    description: 'Vue 源码原理、React、微前端、浏览器与算法深度文章',
    repo: '140948940/blog',
    branch: 'main',
  },
  'xy-sea': {
    key: 'xy-sea',
    label: 'xy-sea 精选',
    shortLabel: 'xy-sea',
    group: 'submodule',
    description: '前端工程化、性能优化、源码剖析与高频算法/手写题库',
    repo: '140948940/xy-sea-blog',
    branch: 'main',
  },
  Vue: {
    key: 'Vue',
    label: 'Vue 笔记',
    shortLabel: 'Vue',
    group: 'original',
    description: 'Vue、ElementUI 与 uni-app 实战问题复盘与技巧',
    repo: '140948940/a-soul-blog',
    branch: 'main',
  },
  Js: {
    key: 'Js',
    label: 'JavaScript',
    shortLabel: 'JS',
    group: 'original',
    description: 'JavaScript、qiankun 微前端与浏览器兼容性笔记',
    repo: '140948940/a-soul-blog',
    branch: 'main',
  },
  React: {
    key: 'React',
    label: 'React 笔记',
    shortLabel: 'React',
    group: 'original',
    description: 'React、Umi 部署与代码高亮等工程实践记录',
    repo: '140948940/a-soul-blog',
    branch: 'main',
  },
  Ts: {
    key: 'Ts',
    label: 'TypeScript',
    shortLabel: 'TS',
    group: 'original',
    description: 'TypeScript 类型系统与日常开发记录',
    repo: '140948940/a-soul-blog',
    branch: 'main',
  },
  Other: {
    key: 'Other',
    label: '其他笔记',
    shortLabel: '其他',
    group: 'original',
    description: 'PM2、脚本效率与工具技巧杂记',
    repo: '140948940/a-soul-blog',
    branch: 'main',
  },
  _root: {
    key: '_root',
    label: '入门与示例',
    shortLabel: '入门',
    group: 'original',
    description: '博客入门与示例文档',
    repo: '140948940/a-soul-blog',
    branch: 'main',
  },
}

const LANG_ALIASES = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  javscript: 'javascript',
  javasript: 'javascript',
  javascrpt: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  vue: 'xml',
  wxml: 'xml',
  html: 'xml',
  svg: 'xml',
  wxss: 'css',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  curl: 'bash',
  yml: 'yaml',
  grqphql: 'graphql',
  gql: 'graphql',
  conf: 'ini',
  cnf: 'ini',
  env: 'ini',
  patch: 'diff',
  py: 'python',
  rb: 'ruby',
  golang: 'go',
  md: 'markdown',
  jsonc: 'json',
  json5: 'json',
}

const collator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
})

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function stableId(relPosixPath) {
  return crypto.createHash('sha1').update(relPosixPath).digest('hex').slice(0, 12)
}

function toPosix(p) {
  return p.split(path.sep).join('/')
}

function cleanDisplayTitle(fileName) {
  const stem = fileName.replace(/\.md$/i, '').trim()
  if (!stem) return '未命名文档'
  return stem
}

function buildSourceUrl(relPosixPath) {
  // relPosixPath starts with "blogs/..."
  const parts = relPosixPath.split('/')
  const top = parts[1]
  const meta = COLLECTION_META[top]
  if (meta && meta.group === 'submodule') {
    const subParts = parts.slice(2).map(encodeURIComponent).join('/')
    return `https://github.com/${meta.repo}/blob/${meta.branch}/${subParts}`
  }
  const encoded = parts.map(encodeURIComponent).join('/')
  return `https://github.com/140948940/a-soul-blog/blob/main/${encoded}`
}

function countWords(text) {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_\-|~]/g, ' ')
  const cjk = (cleaned.match(/[\u4e00-\u9fa5]/g) || []).length
  const latin = (cleaned.match(/[a-zA-Z0-9]+/g) || []).length
  return cjk + latin
}

function extractExcerpt(text, maxLen = 150) {
  const plain = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>~#-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!plain) return ''
  return plain.length > maxLen ? plain.slice(0, maxLen) + '…' : plain
}

function preprocessMarkdown(raw) {
  // Normalize angle-bracketed markdown image URLs: ![alt](<https://...>)
  let s = raw.replace(/!\[([^\]]*)\]\(<(https?:\/\/[^>]+)>\)/g, '![$1]($2)')
  // Normalize protocol-relative markdown images: ![alt](//...)
  s = s.replace(/!\[([^\]]*)\]\(\/\/([^)\s]+)\)/g, '![$1](https://$2)')
  // Normalize protocol-relative HTML img src
  s = s.replace(/(<img\b[^>]*\bsrc=["'])\/\/([^"']+)(["'])/gi, '$1https://$2$3')
  // Strip raw <script>...</script> and <style>...</style> blocks outside fenced code blocks
  // by splitting on fenced code blocks first so code examples remain intact!
  const segments = s.split(/(```[\s\S]*?```)/g)
  for (let i = 0; i < segments.length; i += 2) {
    segments[i] = segments[i]
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
  }
  return segments.join('')
}

function createMarkdownRenderer() {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: false,
    breaks: false,
  })

  // Custom fenced code block renderer with copy button and safe highlighting
  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx]
    const rawInfo = (token.info || '').trim().split(/\s+/)[0] || ''
    const cleanedLang = rawInfo.toLowerCase().replace(/[^a-z0-9_+-]/g, '')
    const mappedLang = LANG_ALIASES[cleanedLang] || cleanedLang

    let highlighted
    let displayLang = rawInfo || 'text'
    if (mappedLang && hljs.getLanguage(mappedLang)) {
      try {
        highlighted = hljs.highlight(token.content, {
          language: mappedLang,
          ignoreIllegals: true,
        }).value
        displayLang = cleanedLang || mappedLang
      } catch {
        highlighted = escapeHtml(token.content)
      }
    } else {
      highlighted = escapeHtml(token.content)
      if (!displayLang || displayLang === '!' || displayLang === 'tip') {
        displayLang = 'text'
      }
    }

    return (
      `<div class="code-block" data-lang="${escapeHtml(displayLang)}">` +
      `<div class="code-block-header">` +
      `<span class="code-lang">${escapeHtml(displayLang)}</span>` +
      `<button type="button" class="code-copy-btn" aria-label="复制代码">复制</button>` +
      `</div>` +
      `<pre><code class="hljs">${highlighted}</code></pre>` +
      `</div>\n`
    )
  }

  // Wrap tables for horizontal overflow scrolling
  const defaultTableOpen =
    md.renderer.rules.table_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
  const defaultTableClose =
    md.renderer.rules.table_close ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

  md.renderer.rules.table_open = (tokens, idx, options, env, self) =>
    `<div class="table-wrap">${defaultTableOpen(tokens, idx, options, env, self)}`
  md.renderer.rules.table_close = (tokens, idx, options, env, self) =>
    `${defaultTableClose(tokens, idx, options, env, self)}</div>`

  // Extract TOC and inject deterministic anchor IDs on headings
  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const level = Number(token.tag.slice(1))
    const inlineToken = tokens[idx + 1]
    const headingText = inlineToken
      ? inlineToken.children
          ?.filter((t) => t.type === 'text' || t.type === 'code_inline')
          .map((t) => t.content)
          .join('')
          .trim() || ''
      : ''

    const headingId = `h-${env.headingCount++}`
    token.attrSet('id', headingId)
    if (headingText && level >= 1 && level <= 4) {
      env.toc.push({ id: headingId, text: headingText, level })
    }
    return self.renderToken(tokens, idx, options)
  }

  return md
}

const SANITIZE_OPTIONS = {
  allowedTags: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'div',
    'span',
    'a',
    'img',
    'pre',
    'code',
    'blockquote',
    'ul',
    'ol',
    'li',
    'table',
    'thead',
    'tbody',
    'tfoot',
    'tr',
    'th',
    'td',
    'hr',
    'br',
    'strong',
    'b',
    'em',
    'i',
    'del',
    's',
    'u',
    'sup',
    'sub',
    'kbd',
    'mark',
    'details',
    'summary',
    'figure',
    'figcaption',
    'button',
    'input',
    'section',
    'article',
    'dl',
    'dt',
    'dd',
    'abbr',
    'cite',
    'small',
  ],
  allowedAttributes: {
    '*': ['id', 'class', 'title', 'dir', 'align'],
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading', 'referrerpolicy'],
    div: ['data-lang'],
    button: ['type', 'aria-label'],
    input: ['type', 'checked', 'disabled'],
    td: ['colspan', 'rowspan', 'align'],
    th: ['colspan', 'rowspan', 'align'],
    details: ['open'],
    ol: ['start'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'data', 'tel'],
  allowProtocolRelative: false,
}

function sortEntries(entries) {
  return [...entries].sort((a, b) => {
    // Directories before files at top level, or README first inside folders
    const aIsReadme = !a.isDir && /^readme\.md$/i.test(a.name)
    const bIsReadme = !b.isDir && /^readme\.md$/i.test(b.name)
    if (aIsReadme !== bIsReadme) return aIsReadme ? -1 : 1
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
    return collator.compare(a.name, b.name)
  })
}

function main() {
  const startTime = Date.now()
  console.log('🔨 Building documentation index & pre-rendered articles...')

  if (!fs.existsSync(BLOGS_DIR)) {
    console.error(`❌ blogs directory not found: ${BLOGS_DIR}`)
    process.exit(1)
  }

  // Clean output directories
  fs.rmSync(PUBLIC_DATA_DIR, { recursive: true, force: true })
  fs.rmSync(MEDIA_OUT_DIR, { recursive: true, force: true })
  fs.mkdirSync(DOCS_OUT_DIR, { recursive: true })
  fs.mkdirSync(MEDIA_OUT_DIR, { recursive: true })

  // Pass 1: Walk directory tree and collect all markdown files
  const allDocs = []
  const pathToDocId = new Map()

  function walkTree(dirPath, relParts, topCollection) {
    const rawEntries = fs.readdirSync(dirPath, { withFileTypes: true })
    const entries = rawEntries
      .filter((e) => !IGNORED_DIRS.has(e.name))
      .map((e) => ({
        name: e.name,
        isDir: e.isDirectory(),
        fullPath: path.join(dirPath, e.name),
      }))

    const sorted = sortEntries(entries)
    const children = []

    for (const entry of sorted) {
      if (entry.isDir) {
        const nextRel = [...relParts, entry.name]
        const col = topCollection || entry.name
        const sub = walkTree(entry.fullPath, nextRel, col)
        if (sub.count > 0) {
          const folderRel = toPosix(path.join('blogs', ...nextRel))
          const meta = COLLECTION_META[entry.name]
          children.push({
            id: `dir-${stableId(folderRel)}`,
            type: 'folder',
            name: entry.name.trim(),
            displayName:
              relParts.length === 0 && meta ? meta.label : entry.name.trim(),
            collection: col,
            count: sub.count,
            children: sub.children,
          })
        }
      } else if (/\.md$/i.test(entry.name)) {
        const nextRel = [...relParts, entry.name]
        const relPosix = toPosix(path.join('blogs', ...nextRel))
        const id = stableId(relPosix)
        const col = topCollection || '_root'
        const colMeta = COLLECTION_META[col] || {
          key: col,
          label: col,
          shortLabel: col,
          group: 'original',
        }
        const title = cleanDisplayTitle(entry.name)
        const breadcrumbs = nextRel.slice(0, -1).map((seg, idx) => {
          if (idx === 0 && COLLECTION_META[seg]) {
            return COLLECTION_META[seg].label
          }
          return seg.trim()
        })

        const docRecord = {
          id,
          fullPath: entry.fullPath,
          relPosix,
          fileName: entry.name,
          title,
          collection: col,
          collectionLabel: colMeta.label,
          group: colMeta.group,
          breadcrumbs,
          folderPath: toPosix(path.join('blogs', ...relParts)),
          sourceUrl: buildSourceUrl(relPosix),
        }

        allDocs.push(docRecord)
        pathToDocId.set(relPosix, id)

        children.push({
          id,
          type: 'doc',
          name: title,
          collection: col,
          isEmpty: false,
        })
      }
    }

    const count = children.reduce(
      (sum, item) => sum + (item.type === 'folder' ? item.count : 1),
      0
    )
    return { children, count }
  }

  const rootWalk = walkTree(BLOGS_DIR, [], null)

  // Order top-level tree: Original blogs first or Submodules organized cleanly
  const TOP_ORDER = [
    'Vue',
    'Js',
    'React',
    'Ts',
    'Other',
    'NuggetsBooklet',
    'LiYn',
    'xy-sea',
  ]
  rootWalk.children.sort((a, b) => {
    const aKey = a.type === 'folder' ? a.collection : '_root'
    const bKey = b.type === 'folder' ? b.collection : '_root'
    const ai = TOP_ORDER.indexOf(aKey)
    const bi = TOP_ORDER.indexOf(bKey)
    if (ai !== -1 && bi !== -1) return ai - bi
    if (ai !== -1) return -1
    if (bi !== -1) return 1
    return collator.compare(a.name, b.name)
  })

  // Group docs by folder for Prev/Next linking
  const docsByFolder = new Map()
  for (const doc of allDocs) {
    if (!docsByFolder.has(doc.folderPath)) {
      docsByFolder.set(doc.folderPath, [])
    }
    docsByFolder.get(doc.folderPath).push(doc)
  }

  // Pass 2: Render all markdown files
  const md = createMarkdownRenderer()
  const copiedMedia = new Map()
  const searchIndex = []
  const docStatsMap = new Map()
  let totalWords = 0
  let emptyCount = 0
  let mediaCount = 0

  for (const doc of allDocs) {
    const rawContent = fs.readFileSync(doc.fullPath, 'utf8')
    const trimmed = rawContent.trim()
    const isEmpty = trimmed.length === 0
    if (isEmpty) emptyCount++

    const words = isEmpty ? 0 : countWords(rawContent)
    totalWords += words
    const readMinutes = isEmpty ? 0 : Math.max(1, Math.ceil(words / 350))
    const excerpt = isEmpty ? '' : extractExcerpt(rawContent, 140)

    const env = { headingCount: 0, toc: [] }
    let html = ''

    if (!isEmpty) {
      const prepared = preprocessMarkdown(rawContent)
      const rendered = md.render(prepared, env)

      // Sanitize & rewrite relative images/links in one pass
      const docDir = path.dirname(doc.fullPath)
      html = sanitizeHtml(rendered, {
        ...SANITIZE_OPTIONS,
        transformTags: {
          img: (tagName, attribs) => {
            let src = (attribs.src || '').trim()
            if (src.startsWith('//')) {
              src = 'https:' + src
            } else if (
              src &&
              !src.startsWith('http://') &&
              !src.startsWith('https://') &&
              !src.startsWith('data:') &&
              !src.startsWith('/')
            ) {
              // Attempt to resolve local file relative to markdown file
              const cleanSrc = decodeURIComponent(src.split(/[?#]/)[0])
              const candidate = path.resolve(docDir, cleanSrc)
              if (
                candidate.startsWith(BLOGS_DIR) &&
                fs.existsSync(candidate) &&
                fs.statSync(candidate).isFile()
              ) {
                let targetName = copiedMedia.get(candidate)
                if (!targetName) {
                  const ext = path.extname(candidate).toLowerCase() || '.png'
                  targetName = `${stableId(toPosix(path.relative(ROOT, candidate)))}${ext}`
                  fs.copyFileSync(candidate, path.join(MEDIA_OUT_DIR, targetName))
                  copiedMedia.set(candidate, targetName)
                  mediaCount++
                }
                src = `${BASE_URL}doc-media/${targetName}`
              }
            }
            return {
              tagName,
              attribs: {
                ...attribs,
                src,
                loading: 'lazy',
                referrerpolicy: 'no-referrer',
              },
            }
          },
          a: (tagName, attribs) => {
            const href = (attribs.href || '').trim()
            if (!href) return { tagName, attribs }
            if (/^https?:\/\//i.test(href)) {
              return {
                tagName,
                attribs: {
                  ...attribs,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                },
              }
            }
            // Resolve relative .md links to internal hash routes
            if (/\.md(#.*)?$/i.test(href) && !href.startsWith('#')) {
              const [relLink] = href.split('#')
              try {
                const decoded = decodeURIComponent(relLink)
                const resolved = path.resolve(docDir, decoded)
                const relFromRoot = toPosix(path.relative(ROOT, resolved))
                const targetId = pathToDocId.get(relFromRoot)
                if (targetId) {
                  return {
                    tagName,
                    attribs: {
                      ...attribs,
                      href: `#/doc/${targetId}`,
                    },
                  }
                }
              } catch {
                // Keep original href on malformed URI
              }
            }
            return { tagName, attribs }
          },
        },
      })
    }

    // Filter TOC: prefer h2/h3, fall back to h1/h2 if no h2/h3 exist
    let toc = env.toc.filter((h) => h.level === 2 || h.level === 3)
    if (toc.length === 0) {
      toc = env.toc.filter((h) => h.level >= 1 && h.level <= 3)
    }

    const siblings = docsByFolder.get(doc.folderPath) || []
    const sibIndex = siblings.findIndex((d) => d.id === doc.id)
    const prev =
      sibIndex > 0
        ? { id: siblings[sibIndex - 1].id, title: siblings[sibIndex - 1].title }
        : null
    const next =
      sibIndex >= 0 && sibIndex < siblings.length - 1
        ? { id: siblings[sibIndex + 1].id, title: siblings[sibIndex + 1].title }
        : null

    const docPayload = {
      id: doc.id,
      title: doc.title,
      path: doc.relPosix,
      breadcrumbs: doc.breadcrumbs,
      collection: doc.collection,
      collectionLabel: doc.collectionLabel,
      group: doc.group,
      words,
      readMinutes,
      isEmpty,
      sourceUrl: doc.sourceUrl,
      toc,
      html,
      prev,
      next,
    }

    fs.writeFileSync(
      path.join(DOCS_OUT_DIR, `${doc.id}.json`),
      JSON.stringify(docPayload)
    )

    docStatsMap.set(doc.id, { isEmpty, words, readMinutes })

    const pathLabel = doc.breadcrumbs.join(' / ')
    const headingsText = toc
      .slice(0, 12)
      .map((h) => h.text)
      .join(' ')

    searchIndex.push([
      doc.id,
      doc.title,
      pathLabel,
      doc.collection,
      doc.group,
      headingsText,
      excerpt,
    ])
  }

  // Enrich tree nodes with empty flags
  function annotateTree(nodes) {
    for (const node of nodes) {
      if (node.type === 'doc') {
        const st = docStatsMap.get(node.id)
        if (st) node.isEmpty = st.isEmpty
      } else if (node.children) {
        annotateTree(node.children)
      }
    }
  }
  annotateTree(rootWalk.children)

  // Build curated library cards (top-level original categories + submodules' booklets/topics)
  const libraryCards = []

  function collectFirstDocs(node, limit = 3) {
    const result = []
    function dfs(n) {
      if (result.length >= limit) return
      if (n.type === 'doc') {
        result.push({ id: n.id, title: n.name })
      } else if (n.children) {
        for (const c of n.children) {
          dfs(c)
          if (result.length >= limit) break
        }
      }
    }
    dfs(node)
    return result
  }

  for (const topNode of rootWalk.children) {
    if (topNode.type === 'doc') continue
    const meta = COLLECTION_META[topNode.collection] || {
      key: topNode.collection,
      label: topNode.displayName,
      shortLabel: topNode.displayName,
      group: 'original',
      description: '',
    }

    if (topNode.collection === 'NuggetsBooklet') {
      // Each subfolder is a booklet!
      for (const child of topNode.children || []) {
        if (child.type === 'folder') {
          libraryCards.push({
            id: child.id,
            title: child.displayName,
            collection: 'NuggetsBooklet',
            collectionLabel: '掘金小册',
            group: 'submodule',
            count: child.count,
            previewDocs: collectFirstDocs(child, 3),
          })
        }
      }
    } else if (
      topNode.collection === 'LiYn' ||
      topNode.collection === 'xy-sea'
    ) {
      // Subfolders as topic cards + direct docs
      for (const child of topNode.children || []) {
        if (child.type === 'folder') {
          libraryCards.push({
            id: child.id,
            title: child.displayName,
            collection: topNode.collection,
            collectionLabel: meta.label,
            group: 'submodule',
            count: child.count,
            previewDocs: collectFirstDocs(child, 3),
          })
        }
      }
    } else {
      libraryCards.push({
        id: topNode.id,
        title: topNode.displayName,
        collection: topNode.collection,
        collectionLabel: '原创笔记',
        group: 'original',
        description: meta.description,
        count: topNode.count,
        previewDocs: collectFirstDocs(topNode, 4),
      })
    }
  }

  const collectionCounts = {}
  for (const doc of allDocs) {
    collectionCounts[doc.collection] =
      (collectionCounts[doc.collection] || 0) + 1
  }

  const catalog = {
    generatedAt: new Date().toISOString(),
    totalDocs: allDocs.length,
    emptyDocs: emptyCount,
    totalWords,
    totalBooklets: libraryCards.length,
    collectionCounts,
    tree: rootWalk.children,
    libraryCards,
  }

  fs.writeFileSync(
    path.join(PUBLIC_DATA_DIR, 'catalog.json'),
    JSON.stringify(catalog)
  )
  fs.writeFileSync(
    path.join(PUBLIC_DATA_DIR, 'search-index.json'),
    JSON.stringify(searchIndex)
  )

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2)
  console.log(
    `✅ Built ${allDocs.length} markdown documents (${libraryCards.length} collections/booklets, ${mediaCount} local media files, ${emptyCount} empty files) in ${elapsed}s`
  )
}

main()
