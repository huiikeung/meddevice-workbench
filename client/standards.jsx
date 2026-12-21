import React, { useMemo, useRef, useState } from 'react'
import { ArrowUpRight, BookOpen, FileCheck2, Files, Megaphone, Ruler } from 'lucide-react'
import { StandardSpotlight } from './standard-spotlight.jsx'
import { Empty, fmt, Pager, SearchBox, standardPage, useData } from './common.jsx'
import { ReferenceTitle } from './pharmacopoeia.jsx'
import { cmdeServices, standardPlatforms } from './regulatory-links.js'
import { openOfficial } from './assistant.jsx'
import { Library } from './library.jsx'
import styles from './standards.css'

const colors = { GB: 'blue', YY: 'teal', DB: 'amber', T: 'violet' }
const natures = {
  GB: '强制性',
  'GB/T': '推荐性',
  'GB/Z': '指导性技术文件',
  YY: '强制性',
  'YY/T': '推荐性',
}
const emptyFilter = { family: '', kind: '', group: '', status: '', q: '', page: 0 }
const pageSize = 30
const industryUrl = 'https://app.nidc.org.cn/jianybz/jybzTwoGj.do?formAction='
const nidcLists = {
  directory: {
    name: '医疗器械标准目录', icon: BookOpen, color: 'blue',
    url: cmdeServices.医疗器械标准目录查询,
    includes: (row) => !!row.nidcId,
  },
  ylqx: {
    name: '器械强制性行业标准', icon: FileCheck2, color: 'teal',
    url: industryUrl + 'listTsDalid&type=ylqx&page=list_ylqx',
    includes: (row) => row.kind === 'YY' && !!row.nidcText,
  },
  qxtjbz: {
    name: '器械非采标推荐性行业标准', icon: Files, color: 'violet',
    url: industryUrl + 'listTsDalid&type=qxtjbz&page=list_qxtjbz',
    includes: (row) => row.kind === 'YY/T' && !!row.nidcText,
  },
}

function standardTarget(row, list) {
  if (!list) {
    const title = row.family === 'T' ? '在全国团体标准信息平台检索该标准' : '查看官方详情'
    return { url: row.url, title }
  }
  if (!row.nidcText) {
    return { url: nidcLists.directory.url + '?formAction=view&id=' + row.nidcId, title: '查看' }
  }
  // The NIDC directory uses qxtjbz for both YY and YY/T previews.
  const type = list === 'directory' ? 'qxtjbz' : list
  return { url: industryUrl + 'viewBzpdfjs&type=' + type + '&id=' + row.nidcText, title: '在线预览' }
}

function normalize(value) {
  return value.normalize('NFKC').toLowerCase().replace(/[\s/—–-]/g, '')
}

function useStandards(today) {
  const [data, error] = useData('standards')
  const records = useMemo(() => {
    if (!data) return []
    const day = Date.parse(today || data.date)
    return data.rows.map((row) => {
      let status = row.status
      // Some implementation dates refer to another standard instead of a calendar day.
      const daysUntil = (Date.parse(row.active) - day) / 86400000
      if (Number.isFinite(daysUntil) && ['现行', '即将实施'].includes(status)) {
        status = daysUntil > 0 ? '即将实施' : '现行'
      }
      return {
        ...row,
        status,
        daysUntil,
        search: normalize([row.code, row.name, row.group, row.topic].join(' ')),
      }
    }).sort((a, b) => b.issued.localeCompare(a.issued))
  }, [data, today])
  return { data, error, records }
}

function upcomingStandards(rows) {
  return rows.filter((row) => row.status === '即将实施')
    .sort((a, b) => a.active.localeCompare(b.active))
}

function LatestStandards({ rows, list, upcoming, setUpcoming, more }) {
  const items = rows.slice(0, 5).map((row) => {
    const target = standardTarget(row, list || (row.nidcText ? 'directory' : undefined))
    return {
      name: row.name,
      tag: row.kind,
      cover: standardPlatforms[row.family].name,
      year: row.issued.slice(0, 4),
      heading: <>{row.code}{upcoming && row.daysUntil > 0 && <span>距实施 {row.daysUntil} 天</span>}</>,
      details: <>
        <span>{row.issued} 发布</span>
        {row.active && <span>{row.active.length === 10 ? row.active + ' 实施' : row.active}</span>}
      </>,
      action: row.nidcText ? '在线预览' : row.family === 'T' ? '官网检索' : '查看详情',
      open: () => openOfficial(target.url),
    }
  })
  return (
    <StandardSpotlight title="最新标准" noun="标准" icon={Ruler} items={items} more={more}>
      <div className="period-switch" role="group" aria-label="标准时间">
        {['最新发布', '即将实施'].map((label) => (
          <button key={label} aria-pressed={upcoming === (label === '即将实施')}
            disabled={label === '即将实施' && !rows.some((item) => item.status === '即将实施')}
            onClick={() => setUpcoming(label === '即将实施')}>
            {label}
          </button>
        ))}
      </div>
    </StandardSpotlight>
  )
}

export function BoardStandards({ today, go }) {
  const { records } = useStandards(today)
  const [upcoming, setUpcoming] = useState(false)
  const pending = upcoming ? upcomingStandards(records) : []
  const active = pending.length > 0
  if (!records.length) return null
  return (
    <LatestStandards key={String(active)} rows={active ? pending : records}
      upcoming={active} setUpcoming={setUpcoming}
      more={() => go(standardPage, '', active ? { upcoming: true } : undefined)} />
  )
}

export function Standards(props) {
  const { market, initialStage, query, libraryView } = props
  const [tab, setTab] = useState(
    libraryView || (!initialStage?.family && ['FDA', 'EU'].includes(market)) ? '本机标准' : '公开标准',
  )
  const [filter, setFilter] = useState({
    ...emptyFilter,
    family: initialStage?.family || '',
    status: initialStage?.upcoming ? '即将实施' : '',
    q: query,
  })
  const switcher = (
    <div className="md-seg" role="group" aria-label="标准来源">
      {['公开标准', '中检院目录', '标准与分类管理', '本机标准'].map((label) => {
        const active = tab === label
        return (
          <button
            key={label}
            aria-pressed={active}
            className={active ? 'is-on' : ''}
            onClick={() => setTab(label)}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
  if (tab === '标准与分类管理') {
    return <Notices {...props}>{switcher}</Notices>
  }
  if (tab === '本机标准') {
    return (
      <Library
        {...props}
        initialStage={initialStage?.family || initialStage?.upcoming ? undefined : initialStage}
        standardSwitch={switcher}
      />
    )
  }
  return (
    <Catalogue filter={filter} setFilter={setFilter} page={props.page} go={props.go}
      today={props.collection.today} nidc={tab === '中检院目录'}>
      {switcher}
    </Catalogue>
  )
}

function Notices({ collection, page, go, children }) {
  const container = useRef(null)
  const tools = useRef(null)
  const [data, error] = useData('standard-notices', { rev: collection.catalogRevision }, true)
  const [filter, setFilter] = useState({ q: '', year: '', category: '', page: 0 })
  const put = (changes) => setFilter({ ...filter, page: 0, ...changes })
  const { q, year, category } = filter
  const items = data || []
  const categories = [...new Set(items.flatMap((item) => item.categories))]
  const years = [...new Set(items.map((item) => item.published.slice(0, 4)))]
  const terms = q.trim().split(/\s+/).map(normalize)
  const results = items.filter((item) =>
    (!category || item.categories.includes(category)) && item.published.startsWith(year) &&
    terms.every((term) => normalize(item.name).includes(term)),
  )
  const start = filter.page * pageSize
  const url = collection.sources['中检院 · 标准与分类管理']
  return (
    <div className="page standards" ref={container}>
      <style>{styles}</style>
      <div className="row intro">
        <div className="grow">
          <div className="row region-heading">
            <ReferenceTitle page={page} go={go} />
            {children}
          </div>
          <p>中检院 · 医疗器械标准与分类管理{data && ' · ' + fmt(items.length) + ' 条'}</p>
        </div>
        <button className="md-pill" disabled={!url} onClick={() => openOfficial(url)}>
          中检院官网 <ArrowUpRight size={13} />
        </button>
      </div>
      <StandardSpotlight
        key={[category, year, q].join('|')}
        title="最新通知" noun="通知" icon={Megaphone}
        items={results.slice(0, 5).map((item) => ({
          name: item.name,
          tag: 'NIDC',
          cover: '标准管理',
          year: item.published.slice(0, 4),
          heading: item.categories.join(' · '),
          details: <>中检院 · {item.published} 发布</>,
          action: '官网原文',
          open: () => openOfficial(item.web),
        }))}
        more={() => {
          put({ page: 0 })
          tools.current.scrollIntoView({ block: 'start' })
        }}
      />
      <div className="row tools" ref={tools}>
        <SearchBox value={q} set={(q) => put({ q })} placeholder="搜索通知标题、标准编号或产品名称" />
        <select aria-label="通知栏目" value={category} onChange={(e) => put({ category: e.target.value })}>
          <option value="">全部栏目</option>
          {categories.map((key) => <option key={key}>{key}</option>)}
        </select>
        <select aria-label="发布年份" value={year} onChange={(e) => put({ year: e.target.value })}>
          <option value="">全部年份</option>
          {years.map((key) => <option key={key}>{key}</option>)}
        </select>
        <button className="md-btn" onClick={() => put({ q: '', category: '', year: '' })}>重置</button>
      </div>
      {data && <small>共 {fmt(results.length)} 条</small>}
      <section className="md-tile result">
        {!results.length ? <Empty err={error} loading={!data} /> : (
          <>
            {results.slice(start, start + pageSize).map((item) => (
              <button className="standard-row standard-notice" key={item.web} onClick={() => openOfficial(item.web)}>
                <time dateTime={item.published}>{item.published}</time>
                <span className="notice-category">{item.categories.join(' · ')}</span>
                <span className="standard-name">{item.name}</span>
                <ArrowUpRight size={15} />
              </button>
            ))}
            <Pager total={results.length} page={filter.page} limit={pageSize} set={(page) => {
              put({ page })
              container.current.scrollTop = 0
            }} />
          </>
        )}
      </section>
    </div>
  )
}

function Catalogue({ filter: publicFilter, setFilter: setPublicFilter, page, go, children, nidc, today }) {
  const container = useRef(null)
  const tools = useRef(null)
  const { data, error, records } = useStandards(today)
  const [directory, setDirectory] = useState({ ...emptyFilter, list: 'directory' })
  const [filter, setFilter] = nidc ? [directory, setDirectory] : [publicFilter, setPublicFilter]
  const put = (changes) => setFilter({ ...filter, page: 0, ...changes })
  const { family, kind, status, group, q, list } = filter
  const platform = nidc ? nidcLists[list] : standardPlatforms[family]
  const textList = nidc && list !== 'directory'
  const groupName = { DB: '地区', T: '发布团体' }[family] || '专业领域'
  const terms = q.trim().split(/\s+/).map(normalize).filter(Boolean)
  const found = records.filter((row) => terms.every((term) => row.search.includes(term)))
  const inList = nidc ? platform.includes : (row) => !family || row.family === family
  const selected = records.filter(inList)
  const groups = family || nidc ? [...new Set(selected.map((row) => row.group))]
    .sort((a, b) => a.localeCompare(b, 'zh-CN')) : []
  const statuses = [...new Set(selected.map((row) => row.status))].sort()
  const matching = found.filter((row) => inList(row) &&
    (!kind || row.kind === kind) && (!group || row.group === group),
  )
  const upcoming = status === '即将实施'
  const results = upcoming ? upcomingStandards(matching) : matching.filter((row) => !status || row.status === status)
  if (q.trim()) {
    const target = normalize(q)
    const exact = (row) => {
      const number = normalize(row.code.replace(/[-—–]\d{4}$/, ''))
      return number === target || number.replace(/^[a-z]+/, '') === target
    }
    results.sort((a, b) => Number(exact(b)) - Number(exact(a)))
  }
  const start = filter.page * pageSize
  return (
    <div className="page standards" ref={container}>
      <style>{styles}</style>
      <div className="row intro">
        <div className="grow">
          <div className="row region-heading">
            <ReferenceTitle page={page} go={go} />
            {children}
          </div>
          <p>{nidc ? '中检院 · ' + platform.name : '医疗器械标准目录'}{data && ' · ' + fmt(nidc ? selected.length : records.length) + ' 条 · 收录于 ' + data.date}</p>
        </div>
        {platform && (
          <button className="md-pill" onClick={() => openOfficial(platform.url)}>
            {nidc ? '中检院官网' : platform.name + '平台'} <ArrowUpRight size={13} />
          </button>
        )}
      </div>
      {!q.trim() && (!status || upcoming) && results.length > 0 && (
        <LatestStandards key={[list, family, kind, group, status].join('|')}
          rows={results} list={list} upcoming={upcoming}
          setUpcoming={(value) => put({ status: value ? '即将实施' : '' })}
          more={() => {
            put({ page: 0 })
            tools.current.scrollIntoView({ block: 'start' })
          }} />
      )}
      {nidc ? (
        <div className="pharma-volumes nidc-lists" role="group" aria-label="中检院标准查询">
          {Object.entries(nidcLists).map(([code, { name, icon: Icon, color, includes }]) => (
            <button key={code} className="md-tile" aria-pressed={list === code}
              style={{ '--volume-color': 'var(--tint-' + color + ')' }}
              onClick={() => setDirectory({ ...emptyFilter, list: code, q })}>
              <span className="pharma-icon"><Icon size={20} /></span>
              <span className="grow"><strong>{name}</strong></span>
              {data && <span>{fmt(found.filter(includes).length)} 条</span>}
            </button>
          ))}
        </div>
      ) : <div className="pharma-volumes" role="group" aria-label="标准类别">
        {Object.entries(standardPlatforms).map(([code, { name }]) => (
          <button
            key={code}
            className="md-tile"
            style={{ '--volume-color': 'var(--tint-' + colors[code] + ')' }}
            aria-pressed={family === code}
            onClick={() => put({ family: family === code ? '' : code, kind: '', group: '', status: '' })}
          >
            <span className="pharma-icon">{code === 'T' ? 'T/' : code}</span>
            <span className="grow"><strong>{name}</strong></span>
            {data && <span>{fmt(found.filter((row) => row.family === code).length)} 条</span>}
          </button>
        ))}
      </div>}
      <div className="row tools" ref={tools}>
        <SearchBox value={q} set={(q) => put({ q })} placeholder={nidc ? '搜索标准编号、名称或专业领域' : '搜索标准编号、名称、专业领域或发布团体'} />
        {groups.length > 0 && (
          <select aria-label={groupName} value={group} onChange={(e) => put({ group: e.target.value })}>
            <option value="">全部{groupName}</option>
            {groups.map((label) => <option key={label}>{label}</option>)}
          </select>
        )}
        {statuses.length > 1 && (
          <select aria-label="实施状态" value={status} onChange={(e) => put({ status: e.target.value })}>
            <option value="">全部状态</option>
            {statuses.map((label) => <option key={label}>{label}</option>)}
          </select>
        )}
        <button className="md-btn" onClick={() => setFilter({ ...emptyFilter, list })}>重置</button>
      </div>
      <div className="row between">
        {textList ? <small>点击标准名称查看中检院原文</small> : <div className="row standard-types" role="group" aria-label="标准性质">
          <button
            className={'md-pill ' + (!family && !kind ? 'is-primary' : '')}
            onClick={() => put({ family: '', kind: '', group: '', status: '' })}
          >
            全部标准
          </button>
          {Object.entries(natures).filter(([code]) => !family || code.startsWith(family)).map(([code, label]) => (
            <button
              key={code}
              className={'md-pill ' + (kind === code ? 'is-primary' : '')}
              aria-pressed={kind === code}
              onClick={() => put({ kind: kind === code ? '' : code })}
            >
              {code} · {label}
            </button>
          ))}
        </div>}
        {data && <small>共 {fmt(results.length)} 条</small>}
      </div>
      {!nidc && (!family || family === 'DB' || family === 'T') && (
        <small className="standard-scope">地方和团体标准按医疗器械相关关键词收录，团体平台每次检索最多显示 100 条。</small>
      )}
      <section className={list === 'directory' ? 'md-tile result nidc-directory' : 'md-tile result'}>
        {!results.length ? <Empty err={error} loading={!data} /> : (
          <>
            <div className="standard-row standard-head">
              <span>标准编号</span><span>标准名称</span><span>实施状态</span><span>发布日期</span><span>实施日期</span>
            </div>
            {results.slice(start, start + pageSize).map((row) => {
              const target = standardTarget(row, list)
              return (
                <button
                  className="standard-row"
                  key={row.code}
                  onClick={() => openOfficial(target.url)}
                  title={target.title}
                >
                  <span className="standard-code">{row.code}</span>
                  <span className="standard-name">
                    {row.name}
                    <small title={row.inferred ? '工作台按标准名称归类' : undefined}>
                      {[row.group, row.topic].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                  <span className={'badge ' + ({ 现行: 'current', 即将实施: 'upcoming' }[row.status] || 'retired')}>{row.status}</span>
                  <span className="standard-issued">{row.issued}</span>
                  <span className="standard-active">{row.active || '—'}</span>
                  {list === 'directory' ? (
                    <span className="standard-action">{target.title} <ArrowUpRight size={14} /></span>
                  ) : <ArrowUpRight size={15} />}
                </button>
              )
            })}
            <Pager total={results.length} page={filter.page} limit={pageSize} set={(page) => {
              put({ page })
              container.current.scrollTop = 0
            }} />
          </>
        )}
      </section>
    </div>
  )
}
