import React, { useMemo, useRef, useEffect } from 'react'
import { Empty, Md, useData } from './common.jsx'

export function FilePreview({ id }) {
  const [doc, error] = useData('doc', { id })
  useEffect(() => {
    if (doc) document.title = doc.name
  }, [doc])
  if (!doc) return <Empty err={error} loading />
  return (
    <main className="file-preview">
      {doc.md ? (
        <ReadingPage doc={doc} text={doc.md} font={16} query="" />
      ) : (
        <Empty err={'当前无法在浏览器中预览「' + doc.name + '」'} />
      )}
    </main>
  )
}

const chapter = /^第[一二三四五六七八九十百零〇\d]+[章节编]/
const article =
  /^(第[一二三四五六七八九十百零〇\d]+条(?:之[一二三四五六七八九十]+)?)(.*)$/
const page = /^PDF 第 (\d+) 页$/
const numbered =
  /^([一二三四五六七八九十]+、|[（(][一二三四五六七八九十\d]+[）)]|\d+(?:\.\d+)*[、. ])/
function reflow(doc, text, title) {
  const pdf = doc.ext === 'pdf' && !doc.web,
    official = Boolean(doc.web)
  const out = []
  let paragraph = ''
  let cover = false
  const flush = () => {
    if (paragraph) out.push(paragraph)
    paragraph = ''
  }
  for (const line of text.split('\n')) {
    let t = line.trim()
    const heading = t.match(/^#{1,6}\s+/)
    const value = heading ? t.slice(heading[0].length) : t
    if (!t) {
      flush()
      continue
    }
    if (
      !out.length &&
      !paragraph &&
      value.replace(/\s/g, '') === title.replace(/\s/g, '')
    )
      continue
    if (
      pdf &&
      (/^[—-]+\s*\d+\s*[—-]+$/.test(value) ||
        value === '国家市场监督管理总局规章')
    )
      continue
    if (pdf && page.test(value)) {
      flush()
      cover = page.exec(value)[1] === '1'
      out.push('###### ' + value)
      continue
    }
    if (t.startsWith('|')) {
      flush()
      out.push(t)
      continue
    }
    if (chapter.test(value) && value.length < 65) {
      flush()
      out.push('## ' + value)
      continue
    }
    if (article.test(value) && doc.reg) {
      flush()
      t = value.replace(article, '**$1**　$2').replace(/　\s+/, '　')
    } else if (heading && (value.length > 68 || /^（.*）$/.test(value))) {
      t = value
    } else if (heading) {
      flush()
      out.push(t)
      continue
    } else if (official) {
      t = t.replace(/([*_<])/g, '\\$1')
    }
    if (!pdf) {
      out.push(t)
      continue
    }
    if (
      numbered.test(t) ||
      (cover && t.length <= 42) ||
      /^[>•●▪]/.test(t) ||
      /[。；！？：]$/.test(paragraph) ||
      /\s{3,}/.test(t)
    )
      flush()
    if (paragraph && /[a-zA-Z0-9]$/.test(paragraph) && /^[A-Za-z0-9]/.test(t))
      paragraph += ' '
    paragraph += t
  }
  flush()
  return out
    .map(
      (line, i) =>
        line +
        (line.startsWith('|') && out[i + 1]?.startsWith('|') ? '\n' : '\n\n'),
    )
    .join('')
}
function OfficialBody({ doc, content }) {
  const blocks = []
  let start = 0
  for (const { label, url } of doc.attachments || []) {
    if (!label || !url.startsWith('https://www.nmpa.gov.cn/')) continue
    const escaped = label.replace(/([*_<])/g, '\\$1')
    const index = content.indexOf(escaped, start)
    if (index < 0) continue
    const before = content.slice(start, index).trim()
    if (before) blocks.push(<Md key={'text' + index} text={before} />)
    blocks.push(
      <p className="official-file" key={index}>
        <a href={url} target="_blank" rel="noopener" title="打开国家药监局原附件">
          {label}
        </a>
      </p>,
    )
    start = index + escaped.length
  }
  const rest = content.slice(start).trim()
  if (rest) blocks.push(<Md key="rest" text={rest} />)
  return (
    <>
      {blocks}
      {!doc.attachments?.length && /\.(docx?|xlsx?|pptx?|pdf|zip|rar|ofd)\b/i.test(content) && (
        <p className="official-file">
          <a href={doc.web} target="_blank" rel="noopener">前往官网查看附件 ↗</a>
        </p>
      )}
    </>
  )
}

export function ReadingPage({ doc, text, font, raw, query }) {
  const ref = useRef(null)
  const title = doc.web ? doc.name : doc.name.replace(/\.[^.]+$/, '')
  const content = useMemo(
    () =>
      doc.ext === 'md' || doc.ext === 'markdown'
        ? text
        : reflow(doc, text, title),
    [doc, text, title],
  )
  const outline = useMemo(
    () =>
      content
        .split('\n')
        .filter((s) => /^#{1,5} /.test(s))
        .map((s) => s.replace(/^#+ /, ''))
        .filter((s) => s.length <= 60)
        .slice(0, 100),
    [content],
  )
  useEffect(() => {
    const node = ref.current
    if (!node) return
    node.querySelectorAll('h6').forEach((el) => {
      if (page.test(el.textContent)) el.classList.add('page-number')
    })
    const terms = query.trim().split(/\s+/).filter(Boolean)
    if (!terms.length) return
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    const matches = []
    while (walker.nextNode()) {
      const part = walker.currentNode
      const term = terms.find((t) => part.data.includes(t))
      if (term) matches.push([part, term])
    }
    for (const [part, term] of matches) {
      const mark = document.createElement('mark')
      mark.textContent = term
      const hit = part.splitText(part.data.indexOf(term))
      hit.splitText(term.length)
      hit.replaceWith(mark)
    }
    return () =>
      node
        .querySelectorAll('mark')
        .forEach((mark) => mark.replaceWith(mark.textContent))
  }, [content, raw, query])
  function jump(heading) {
    const node = [...ref.current.querySelectorAll('h1,h2,h3,h4,h5')].find(
      (el) => el.textContent === heading.replaceAll('**', ''),
    )
    node?.scrollIntoView({ block: 'start' })
  }
  return (
    <section
      className={'reading-page ' + (doc.reg ? 'is-law' : '')}
      style={{ '--read-size': font + 'px' }}
    >
      <header>
        <h1>{title}</h1>
        <div>
          {[
            doc.meta?.文号,
            doc.meta?.发布机构 || doc.source,
            doc.published || doc.meta?.日期 || (doc.meta?.版本截至 && '版本截至 ' + doc.meta.版本截至),
            doc.web ? '官网正文' : doc.mode,
            doc.flag,
          ]
            .filter(Boolean)
            .join('　·　')}
        </div>
      </header>
      {!raw && outline.length > 1 && (
        <details className="reading-outline">
          <summary>本节目录 · {outline.length} 项</summary>
          {outline.map((line, i) => (
            <button key={i} onClick={() => jump(line)}>
              {line}
            </button>
          ))}
        </details>
      )}
      <div ref={ref} key={query}>
        {raw ? <pre>{text}</pre> : doc.origin === 'official' ? (
          <OfficialBody doc={doc} content={content} />
        ) : <Md text={content} />}
      </div>
    </section>
  )
}
