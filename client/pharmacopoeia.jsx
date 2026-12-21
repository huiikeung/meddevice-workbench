import React, { useEffect, useMemo, useRef, useState } from 'react'
import DOMPurify from 'dompurify'
import { ArrowLeft, BookOpen, ChevronRight, FlaskConical, Leaf, Microscope } from 'lucide-react'
import { Empty, fmt, Modal, Pager, SearchBox, standardPage, useData } from './common.jsx'

const volumes = {
  一部: { label: '中药', icon: Leaf, color: 'var(--tint-teal)' },
  二部: { label: '化学药', icon: FlaskConical, color: 'var(--tint-blue)' },
  三部: { label: '生物制品', icon: Microscope, color: 'var(--tint-violet)' },
  四部: { label: '通则与药用辅料', icon: BookOpen, color: 'var(--tint-amber)' },
}

export function ReferenceTitle({ page, go }) {
  return (
    <>
      <h1>药典标准库</h1>
      <div className="md-seg reference-tabs" role="group" aria-label="药典标准库">
        {['药典标准库', standardPage].map((target) => (
          <button
            key={target}
            className={page === target ? 'is-on' : ''}
            aria-pressed={page === target}
            onClick={() => page !== target && go(target)}
          >
            {target === standardPage ? '标准' : '药典'}
          </button>
        ))}
      </div>
    </>
  )
}

const initialFilter = { volume: '', section: '', q: '', full: false, page: 0 }

export function Pharmacopoeia({ page, go, readEntry }) {
  const container = useRef(null)
  const [filter, setFilter] = useState(initialFilter)
  const [result, error] = useData('pharmacopoeia', filter, true)
  const put = (changes) => setFilter({ ...filter, page: 0, ...changes })
  return (
    <div className="page pharmacopoeia" ref={container}>
      <div className="row intro">
        <div className="grow">
          <div className="row region-heading">
            <ReferenceTitle page={page} go={go} />
          </div>
          <p>《中华人民共和国药典》2025 年版{result && ' · ' + fmt(result.size) + ' 个条目'}</p>
        </div>
      </div>
      <div className="pharma-volumes">
        {Object.entries(volumes).map(([name, { label, icon: Icon, color }]) => {
          const active = filter.volume === name
          const counts = result?.volumes[name]
          return (
            <button
              key={name}
              className="md-tile"
              style={{ '--volume-color': color }}
              aria-pressed={active}
              onClick={() => put({ volume: active ? '' : name, section: '' })}
            >
              <span className="pharma-icon"><Icon size={21} /></span>
              <span className="grow">
                <strong>{name}</strong>
                <small>{label}</small>
              </span>
              {counts && <span>{fmt(Object.values(counts).reduce((a, b) => a + b, 0))} 条</span>}
            </button>
          )
        })}
      </div>
      <div className="row tools">
        <SearchBox
          value={filter.q}
          set={(q) => put({ q })}
          placeholder={filter.full ? '搜索条目名称、分类和正文' : '搜索药典条目，如甘草、氯化钠'}
        />
        <div className="md-seg" role="group" aria-label="搜索范围">
          {[false, true].map((full) => (
            <button
              key={String(full)}
              className={filter.full === full ? 'is-on' : ''}
              aria-pressed={filter.full === full}
              onClick={() => put({ full })}
            >
              {full ? '全文' : '名称'}
            </button>
          ))}
        </div>
        <select
          aria-label="药典目录"
          value={filter.volume + '/' + filter.section}
          onChange={(event) => {
            const [volume, section] = event.target.value.split('/')
            put({ volume, section })
          }}
        >
          <option value="/">全部目录</option>
          {Object.entries(result?.volumes || {}).map(([name, groups]) => (
            <optgroup key={name} label={name + ' · ' + volumes[name].label}>
              <option value={name + '/'}>{name}全部</option>
              {Object.entries(groups).map(([group, count]) => (
                <option key={group} value={name + '/' + group}>{group}（{count}）</option>
              ))}
            </optgroup>
          ))}
        </select>
        <button className="md-btn" onClick={() => setFilter(initialFilter)}>重置</button>
      </div>
      <section className="md-tile pharma-list">
        <div className="md-tile-head">
          <h2>{filter.section || filter.volume || '全部条目'}</h2>
          {result && <span className="md-tile-meta">{fmt(result.total)} 条</span>}
        </div>
        {error || !result?.total ? (
          <Empty err={error} loading={!result} />
        ) : (
          <>
            {result.rows.map((row) => (
              <button className="pharma-row" key={row.id} onClick={() => readEntry(row.id)}>
                <span className="grow">{row.title}</span>
                <small>{row.path.join(' · ')}</small>
                <ChevronRight size={15} />
              </button>
            ))}
            <Pager total={result.total} page={filter.page} set={(page) => {
              put({ page })
              container.current.scrollTop = 0
            }} />
          </>
        )}
      </section>
    </div>
  )
}

function entryHtml(entry) {
  const body = document.createElement('div')
  body.append(DOMPurify.sanitize(entry.html, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'sub', 'sup', 's', 'hr', 'a', 'img',
      'h1', 'h2', 'h3', 'h4', 'table', 'tbody', 'tr', 'th', 'td', 'ul', 'li'],
    ALLOWED_ATTR: ['href', 'title', 'src', 'alt', 'rowspan', 'colspan'],
    ALLOW_DATA_ATTR: false,
  }))
  if (body.firstElementChild?.textContent.trim() === entry.title) body.firstElementChild.remove()
  for (const link of body.querySelectorAll('a')) {
    const id = link.getAttribute('href')?.match(/^(?:#|view\.php\?id=)([a-f0-9]{32})$/)?.[1]
    if (id) link.setAttribute('href', '#' + id)
    else link.removeAttribute('href')
  }
  for (const image of body.querySelectorAll('img')) {
    if (!image.src.startsWith('https://db.ouryao.com/upload/')) image.remove()
    image.loading = 'lazy'
    image.referrerPolicy = 'no-referrer'
  }
  return body.innerHTML
}

function EntryReader({ id, follow, back, close }) {
  const [entry, error] = useData('pharmacopoeia', { id })
  const html = useMemo(() => entry && entryHtml(entry), [entry])
  const title = entry?.title || '中国药典 2025'
  useEffect(() => {
    if (!close) document.title = title
  }, [close, title])
  const actions = back && (
    <button className="md-btn is-small" onClick={back}>
      <ArrowLeft size={14} />返回上条
    </button>
  )
  const content = entry ? (
    <>
      <small>{entry.path.join(' › ')}</small>
      <div
        className="prose pharma-article"
        onClick={(event) => {
          const link = event.target.closest('a[href]')
          if (!link) return
          event.preventDefault()
          if (link.hash.slice(1) !== id) follow(link.hash.slice(1))
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </>
  ) : <Empty err={error} loading />
  if (!close) {
    return (
      <article className="pharma-sidebar">
        <header className="row">
          <h2 className="grow">{title}</h2>
          {actions}
        </header>
        {content}
      </article>
    )
  }
  return (
    <Modal title={title} close={close} actions={actions}>
      {content}
    </Modal>
  )
}

export function DrugEntry({ id, close }) {
  const [trail, setTrail] = useState([id])
  const current = trail.at(-1)
  return (
    <EntryReader
      key={current}
      id={current}
      follow={(next) => setTrail([...trail, next])}
      back={trail.length > 1 && (() => setTrail(trail.slice(0, -1)))}
      close={close}
    />
  )
}
