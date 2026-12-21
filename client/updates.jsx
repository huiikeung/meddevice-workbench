import React, { useState } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock3,
  BookOpen,
  FlaskConical,
  Workflow,
  Contact,
  GraduationCap,
  Megaphone,
  MessagesSquare,
  ListFilter,
  Paperclip,
  Plus,
  RefreshCw,
  CalendarDays,
  Search,
  FileSpreadsheet,
  FileText,
  Landmark,
} from 'lucide-react'
import {
  MarketSwitch,
  Pager,
  SearchBox,
  Tabs,
  useData,
  fmt,
} from './common.jsx'
import { openOfficial } from './assistant.jsx'
import {
  cmdeSearch,
  cmdeServices,
  markets,
  regulatoryLinks,
} from './regulatory-links.js'

const pageSize = 20
const filters = {
  NMPA: [
    '法规文件',
    '公告通告',
    '审评科学',
    '行业标准',
    '政策解读',
    '监管工作',
    '中检院',
    '办事大厅',
  ],
  FDA: ['法规文件', '公告通告', '指导原则', '安全警示', '监管工作'],
  EU: ['法规文件', '公告通告', '指导原则', '行业标准', '监管工作'],
}
const colors = {
  法规政策: 'blue',
  公告通知: 'teal',
  审评报告: 'blue',
  共性问题: 'violet',
  临床评价路径推荐: 'teal',
  交流园地: 'green',
  法规文件: 'blue',
  公告通告: 'indigo',
  指导原则: 'teal',
  行业标准: 'amber',
  政策解读: 'violet',
  监管工作: 'green',
  安全警示: 'orange',
  法规草案: 'rose',
}
const periods = { 日: '今日', 周: '本周', 月: '本月' }
const lawTopics = ['全部文件', '法规', '部门规章', '规范性文件', '工作文件']
const nidcTopics = ['全部动态', '法规政策', '公告通知']
const reviewTopics = [
  '指导原则',
  '临床评价路径推荐',
  '审评报告',
  '共性问题',
  '交流园地',
]
function category(item) {
  if (item.source.startsWith('中检院 · ')) return item.channel
  if (item.topic) return '法规文件'
  if (item.kind === '指导原则与指南') return '指导原则'
  if (item.channel === '行业标准公告' || item.kind === '标准与目录')
    return '行业标准'
  if (item.channel === '联邦公报') return '公告通告'
  return item.channel
}
function marketOf(source) {
  if (source.startsWith('FDA ·')) return 'FDA'
  if (source.startsWith('欧盟 ·')) return 'EU'
  return 'NMPA'
}
function SourceCheck({ collection: c, market, changeMarket, visit }) {
  const [panel, setPanel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await c.load(action)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const sources = Object.entries(c.sources).filter(
    ([label]) => marketOf(label) === market,
  )
  const archives = (c.archives || []).filter(
    ({ label }) => marketOf(label) === market,
  )
  const partial =
    sources.some(([label]) => c.checks?.[label]?.includes('暂不可用')) ||
    archives.some(({ status }) => {
      const match = status.match(/(\d+) \/ (\d+) 页/)
      return status.includes('暂不可用') || (match && match[1] !== match[2])
    })
  const toggle = (name) => setPanel(panel === name ? '' : name)
  return (
    <>
      <div className="row intro">
        <h1>法规动态</h1>
        <MarketSwitch market={market} changeMarket={changeMarket} official />
        <span className="grow" />
        <button
          className="md-btn"
          aria-expanded={panel === 'links'}
          onClick={() => toggle('links')}
        >
          <Landmark size={15} />
          常用网址
        </button>
        <button
          className="md-btn"
          aria-expanded={panel === 'sources'}
          onClick={() => toggle('sources')}
        >
          <ListFilter size={15} />
          来源管理
          {partial && (
            <i className="source-warning" title="部分来源收录不完整" />
          )}
        </button>
        <button
          className="md-btn is-primary"
          disabled={busy || c.updating}
          onClick={() => run({ action: 'official' })}
        >
          <RefreshCw size={14} />
          {c.updating ? '正在检查…' : '立即检查'}
        </button>
      </div>
      {panel === 'links' && (
        <div className="updates-sources row">
          {Object.entries(regulatoryLinks[market]).map(([name, web]) => (
            <button
              key={web}
              className="resource-link"
              onClick={() => visit({ web })}
            >
              {name} <ArrowUpRight size={14} />
            </button>
          ))}
        </div>
      )}
      {panel === 'sources' && (
        <section className="updates-sources">
          <div className="row between">
            <label className="check">
              <input
                type="checkbox"
                disabled={busy}
                checked={!!c.enabled}
                onChange={(e) =>
                  run({ action: 'auto', enabled: e.target.checked })
                }
              />
              每天 {c.dailyHour}:00 自动检查所有地区
            </label>
            <small>
              历史目录按已成功读取的页数统计，未完成的页面会在下次定时检查时重试。
            </small>
          </div>
          <div className="updates-channels">
            {sources.map(([label, url]) => (
              <div key={label}>
                <button className="link" onClick={() => visit({ web: url })}>
                  {label} <ArrowUpRight size={13} />
                </button>
                <small>{c.checks?.[label] || '等待检查'}</small>
              </div>
            ))}
          </div>
          <div className="updates-channels">
            {archives.map(({ label, url, status }) => (
              <div key={label}>
                <button className="link" onClick={() => visit({ web: url })}>
                  {label} <ArrowUpRight size={13} />
                </button>
                <small>{status}</small>
              </div>
            ))}
          </div>
        </section>
      )}
      {(error || c.error || c.note?.includes('中断')) && (
        <p className="warning" role="alert">
          {error || c.error || c.note}
        </p>
      )}
    </>
  )
}

function interval(day, unit, offset) {
  const date = new Date(day + 'T00:00:00Z')
  if (unit === '月') date.setUTCMonth(date.getUTCMonth() + offset, 1)
  else if (unit === '周')
    date.setUTCDate(
      date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + offset * 7,
    )
  else date.setUTCDate(date.getUTCDate() + offset)
  const start = date.toISOString().slice(0, 10)
  if (unit === '月') date.setUTCMonth(date.getUTCMonth() + 1, 0)
  if (unit === '周') date.setUTCDate(date.getUTCDate() + 6)
  return [start, date.toISOString().slice(0, 10)]
}
function inPeriod(date, { start, end, unit }) {
  if (date?.length === 7) return unit === '月' && date === start.slice(0, 7)
  return date?.length === 10 && date >= start && date <= end
}
function Overview({ items, collection: c, visit, selectPeriod }) {
  const [unit, setUnit] = useState('日')
  const [offset, shift] = useState(0)
  if (!c.today) return null
  const [start, end] = interval(c.today, unit, offset)
  const dates =
    unit === '日'
      ? start
      : unit === '月'
        ? start.slice(0, 7)
        : start + ' – ' + end.slice(5)
  const period = { start, end: end < c.today ? end : c.today, dates, unit }
  const current = items.filter((i) => inPeriod(i.published, period))
  const main = current.slice(0, 2)
  if (main.length < 2) {
    const previous = items.filter(
      (i) => i.published?.length === 10 && i.published < start,
    )
    main.push(...previous.slice(0, 2 - main.length))
  }
  const title = offset === 0 ? periods[unit] : '该' + unit
  function reset(newUnit) {
    setUnit(newUnit)
    shift(0)
    selectPeriod(null)
  }
  function step(n) {
    shift(n)
    selectPeriod(null)
  }
  return (
    <section className="digest">
      <div className="row digest-head">
        <h2>{title}速览</h2>
        <div className="period-switch" role="group" aria-label="速览周期">
          {Object.keys(periods).map((u) => (
            <button key={u} aria-pressed={unit === u} onClick={() => reset(u)}>
              {u}
            </button>
          ))}
        </div>
        <div className="period-date">
          <button
            className="md-icon-btn"
            aria-label={'上一' + unit}
            onClick={() => step(offset - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <button onClick={() => step(0)} title="回到当前日期">
            {dates}
          </button>
          <button
            className="md-icon-btn"
            aria-label={'下一' + unit}
            disabled={!offset}
            onClick={() => step(offset + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <span className="grow" />
        <small>
          <Clock3 size={13} />
          {c.checked
            ? '上次检查 ' + c.checked.slice(0, 16).replace('T', ' ')
            : '等待首次检查'}{' '}
          · {c.enabled ? '每天 ' + c.dailyHour + ':00' : '自动检查已关闭'}
        </small>
      </div>
      <div className="digest-grid">
        <button className="digest-count" onClick={() => selectPeriod(period)}>
          <span>
            <CalendarDays size={16} />
            {title}发布
          </span>
          <strong>
            {current.length}
            <small> 条</small>
          </strong>
          <span>
            {current.length ? '查看本期动态' : '本期暂无收录'}{' '}
            <ChevronRight size={14} />
          </span>
        </button>
        {[0, 1].map((idx) => {
          const item = main[idx]
          return item ? (
            <button
              className="digest-story"
              key={item.id}
              onClick={() => visit(item)}
            >
              <span>
                <i
                  style={{
                    background: 'var(--tint-' + colors[category(item)] + ')',
                  }}
                />
                {inPeriod(item.published, period)
                  ? category(item)
                  : '最近发布 · ' + category(item)}
                <time>{item.published}</time>
              </span>
              <strong>{item.name}</strong>
              <span>
                <ArrowUpRight size={13} />
                查看原文 <ChevronRight size={13} />
              </span>
            </button>
          ) : (
            <div className="digest-story empty" key={idx}>
              暂无更早的动态
            </div>
          )
        })}
      </div>
    </section>
  )
}

function UpdateRow({ item, visit, marked, bookmark, ideate, ideas }) {
  const label = category(item)
  const conflicting =
    item.indexedFrom &&
    label === '共性问题' &&
    !item.published &&
    item.name.includes(' / ')
  const saved = marked(item.id)
  const related = ideas.find((i) => i.source?.id === item.id && !i.archived)
  const record = () =>
    ideate(
      related || {
        kind: label === '安全警示' ? '风险线索' : '注册问题',
        title: item.name,
        source: { id: item.id, name: item.name },
      },
    )
  return (
    <li>
      <div className="updates-date">
        {item.published ? (
          <time dateTime={item.published}>{item.published}</time>
        ) : conflicting ? (
          <time>日期待核对</time>
        ) : (
          <time>{item.version ? '版本 ' + item.version : '日期未列明'}</time>
        )}
        <span style={{ '--topic-color': 'var(--tint-' + colors[label] + ')' }}>
          {item.topic || label}
        </span>
      </div>
      <div className="md-s-entry">
        <button className="updates-title" onClick={() => visit(item)}>
          {item.name}
        </button>
        {item.excerpt && <p>{item.excerpt}</p>}
        <small>
          {item.nidc && <span>中检院{item.category && ' · ' + item.category}</span>}
          {item.indexedFrom && <span>器审中心 · {item.indexedFrom}</span>}
          {conflicting && <span>原表同一链接对应多个问题</span>}
          {item.status && <span>{item.status}</span>}
          {item.number && !item.name.includes(item.number) && (
            <span>{item.number}</span>
          )}
          {!!item.attachments && (
            <button onClick={() => visit(item)}>
              <Paperclip size={12} />
              {item.attachments} 个附件
            </button>
          )}
          <button onClick={() => visit(item)}>
            官网原文 <ArrowUpRight size={12} />
          </button>
        </small>
      </div>
      <div className="updates-actions">
        <button
          className="md-icon-btn"
          aria-label={saved ? '取消收藏' : '收藏'}
          aria-pressed={saved}
          onClick={() => bookmark(item)}
          title={saved ? '取消收藏' : '收藏'}
        >
          <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />
        </button>
        <button className="md-pill is-small" onClick={record}>
          {!related && <Plus size={13} />}
          {related ? '查看问题' : '记录问题'}
        </button>
      </div>
    </li>
  )
}

const serviceIcons = {
  体外诊断试剂指导原则分类检索: FlaskConical,
  医疗器械标准目录查询: BookOpen,
  技术审评流程: Workflow,
  审评进度查询: Clock3,
  技术审评咨询: MessagesSquare,
  工作通告: Megaphone,
  器审云课堂: GraduationCap,
  器审中心联系方式: Contact,
}
function ServiceHall({ visit }) {
  return (
    <section className="cmde-hall" aria-label="器审中心办事大厅">
      {Object.entries(cmdeServices).map(([name, web]) => {
        const Icon = serviceIcons[name] || Search
        return (
          <button key={web} onClick={() => visit({ web })}>
            <Icon size={18} />
            <span>{name}</span>
            <ArrowUpRight size={15} />
          </button>
        )
      })}
    </section>
  )
}

function ClinicalProducts({ query, visit }) {
  const [page, setPage] = useState(0)
  const [data, error] = useData('clinical-products', {
    q: query,
    offset: page * 10,
  })
  if (!data) return <small>{error || '查询中…'}</small>
  return (
    <section aria-label="临床评价路径检索">
      {data.warnings.map((warning) => (
        <p key={warning} className="warning">
          {warning}
        </p>
      ))}
      <div className="row updates-summary">
        <small>本地汇总表 · {fmt(data.total)} 条匹配记录</small>
        <span className="grow" />
        {data.total > 10 && (
          <Pager total={data.total} page={page} set={setPage} limit={10} />
        )}
      </div>
      {!!data.rows.length && (
        <div className="cmde-products">
          <table>
            <thead>
              <tr>
                <th>分类编码</th>
                <th>产品类别与品名</th>
                <th>管理类别</th>
                <th>推荐路径与适用条件</th>
                <th>来源</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((product) => (
                <tr key={product.sheet + '-' + product.row}>
                  <td>{product.code}</td>
                  <td>
                    <details>
                      <summary>
                        {product.category || product.group || '其他'}
                      </summary>
                      {product.description && <p>{product.description}</p>}
                      {product.use && <p>{product.use}</p>}
                      <small>
                        {product.sheet} · 第 {product.row} 行
                      </small>
                    </details>
                    <small>{product.names}</small>
                  </td>
                  <td>{product.grade || '—'}</td>
                  <td>
                    {product.paths.map(
                      (value, i) =>
                        value && (
                          <div key={i}>
                            {i === 0 && !value.includes('备案') && (
                              <strong>免临床评价 · </strong>
                            )}
                            {value}
                          </div>
                        ),
                    )}
                    {!product.paths.some(Boolean) && '原表未列明'}
                  </td>
                  <td>
                    {product.web && (
                      <button className="link" onClick={() => visit(product)}>
                        {product.sheet === '增加产品'
                          ? '2024 年增补'
                          : '2022 年通告'}{' '}
                        <ArrowUpRight size={12} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function ClinicalPaths({ query, visit }) {
  const [files, error] = useData('clinical-paths')
  const relevant = files?.filter((item) =>
    query
      .trim()
      .split(/\s+/)
      .every((term) => item.name.includes(term)),
  )
  return (
    <>
      <div className="row updates-summary">
        <small>
          {query.trim()
            ? '检索产品及路径资料'
            : files?.length
              ? '输入产品名称或分类编码，检索本地汇总表'
              : '使用器审中心官网检索临床评价推荐路径'}
        </small>
        <span className="grow" />
        <button className="link" onClick={() => visit({ web: cmdeSearch })}>
          官网联合检索 <ArrowUpRight size={13} />
        </button>
      </div>
      {query.trim() && !!files?.length && (
        <ClinicalProducts key={query} query={query.trim()} visit={visit} />
      )}
      {!!relevant?.length && (
        <small>本地知库 · {relevant.length} 份路径资料</small>
      )}
      <div className="cmde-files">
        {relevant?.map((doc) => (
          <a
            key={doc.id}
            href={'/original?id=' + doc.id}
            target="_blank"
            rel="noopener"
          >
            {doc.ext.startsWith('xls') ? (
              <FileSpreadsheet size={17} />
            ) : (
              <FileText size={17} />
            )}
            <span>{doc.name}</span>
            <ArrowUpRight size={14} />
          </a>
        ))}
        {error && <p className="warning">{error}</p>}
      </div>
    </>
  )
}

function nidcSection(records, topic) {
  const rows = []
  for (const item of records) {
    if (!item.nidc) continue
    const channel = topic === '全部动态' ? Object.keys(item.nidc)[0] : topic
    const entry = item.nidc[channel]
    if (entry) rows.push({ ...item, ...entry, channel, source: '中检院 · ' + entry.category })
  }
  return rows.sort((a, b) => b.published.localeCompare(a.published))
}

function MarketFeed(props) {
  const { collection: c, market, marked, visit } = props
  const [items, error] = useData(
    'updates',
    { market, rev: c.catalogRevision },
    true,
  )
  const [filter, setFilter] = useState('全部')
  const [topic, setTopic] = useState('')
  const laws = market === 'NMPA' && filter === '法规文件'
  const nidc = filter === '中检院'
  const review = filter === '审评科学'
  const hall = filter === '办事大厅'
  const clinical = review && topic === '临床评价路径推荐'
  const forum = review && topic === '交流园地'
  let sectionUrl = c.cmde?.[topic]
  if (nidc) {
    sectionUrl = c.sources['中检院 · ' + topic] || 'https://www.nidc.org.cn/index.html'
  } else if (laws) {
    sectionUrl = c.chinaLaws?.[topic] ||
      (topic === '工作文件'
        ? 'https://www.nmpa.gov.cn/xxgk/fgwj/gzwj/index.html'
        : 'https://www.cmde.org.cn/flfg/index.html')
  }
  const [year, setYear] = useState('')
  const [period, setPeriod] = useState(null)
  const [query, setQuery] = useState(
    props.initialStage === market ? props.query || '' : '',
  )
  const [saved, setSaved] = useState(false)
  const [shown, setShown] = useState(pageSize)
  const [source, setSource] = useState('')
  const words = query.trim().toLowerCase().split(/\s+/)
  const records = items || []
  const section = nidc ? nidcSection(records, topic) : records.filter((item) => {
    const selected = review ? topic : filter
    if (selected !== '全部' && selected !== category(item)) return false
    return !laws || topic === '全部文件' || (item.topic || '工作文件') === topic
  })
  const years = [
    ...new Set(section.map((i) => i.published?.slice(0, 4)).filter(Boolean)),
  ]
    .sort()
    .reverse()
  const sources = [...new Set(section.map((i) => i.source))]
  const rows = section.filter((item) => {
    if (saved && !marked(item.id)) return false
    if (source && source !== item.source) return false
    if (year && !item.published?.startsWith(year)) return false
    if (period && !inPeriod(item.published, period)) return false
    const text = [
      item.name,
      item.excerpt,
      item.number,
      item.source,
      item.channel,
      item.nidc && '中检院',
      item.status,
    ]
      .join(' ')
      .toLowerCase()
    return words.every((word) => text.includes(word))
  })
  function change(setter) {
    return (value) => {
      setter(value)
      setShown(pageSize)
    }
  }
  function navigate(next, subTopic = '') {
    setFilter(next)
    setTopic(subTopic)
    setYear('')
    setSource('')
    setQuery('')
    setSaved(false)
    setPeriod(null)
    setShown(pageSize)
  }
  function selectPeriod(next) {
    if (next) navigate('全部')
    setPeriod(next)
  }
  const types = ['全部', ...filters[market]]
  if (records.some((i) => category(i) === '法规草案')) types.push('法规草案')
  return (
    <>
      {items && (
        <Overview
          items={records}
          collection={c}
          visit={visit}
          selectPeriod={selectPeriod}
        />
      )}
      <div className="row updates-bar">
        <Tabs
          items={types}
          value={filter}
          set={(next) => {
            if (next === '审评科学') navigate(next, reviewTopics[0])
            else if (next === '中检院') navigate(next, nidcTopics[0])
            else if (market === 'NMPA' && next === '法规文件')
              navigate(next, lawTopics[0])
            else navigate(next)
          }}
        />
        <span className="grow" />
        {!hall && !clinical && (!forum || section.length > 0) && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={saved}
                onChange={(e) => change(setSaved)(e.target.checked)}
              />
              只看收藏
            </label>
            <select
              aria-label="官方栏目"
              value={source}
              onChange={(e) => change(setSource)(e.target.value)}
            >
              <option value="">全部栏目</option>
              {sources.map((s) => (
                <option value={s} key={s}>
                  {s.replace(/^(国家药监局|FDA|欧盟) · /, '')}
                </option>
              ))}
            </select>
            <select
              aria-label="发布年份"
              value={year}
              onChange={(e) => {
                setPeriod(null)
                change(setYear)(e.target.value)
              }}
            >
              <option value="">全部年份</option>
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </>
        )}
        {!hall && (!forum || section.length > 0) && (
          <SearchBox
            value={query}
            set={change(setQuery)}
            placeholder={
              clinical ? '搜索产品、分类编码或子目录' : '搜索标题、文号、摘要'
            }
          />
        )}
      </div>
      {(laws || review || nidc) && (
        <div className="row cmde-topics">
          <Tabs
            items={nidc ? nidcTopics : laws ? lawTopics : reviewTopics}
            value={topic}
            set={(next) => navigate(filter, next)}
          />
          <span className="grow" />
          {topic === '审评报告' && (
            <button className="link" onClick={() => props.go('案例', query)}>
              本地报告对比
            </button>
          )}
          {sectionUrl && (
            <button className="link" onClick={() => visit({ web: sectionUrl })}>
              {nidc ? '中检院' : laws && topic !== '全部文件' ? '药监局' : '器审中心'}官网{' '}
              <ArrowUpRight size={13} />
            </button>
          )}
        </div>
      )}
      {hall ? (
        <ServiceHall visit={visit} />
      ) : forum && !section.length ? (
        <section className="cmde-hall">
          <button onClick={() => visit({ web: sectionUrl })}>
            <Landmark size={18} />
            <span>交流园地 · 器审中心</span>
            <ArrowUpRight size={15} />
          </button>
          <button onClick={() => visit({ web: cmdeServices.器审云课堂 })}>
            <GraduationCap size={17} />
            <span>器审云课堂</span>
            <ArrowUpRight size={15} />
          </button>
        </section>
      ) : clinical ? (
        <>
          {!!rows.length && (
            <ul className="md-s-list">
              {rows.map((item) => (
                <UpdateRow key={item.id} item={item} {...props} />
              ))}
            </ul>
          )}
          <ClinicalPaths query={query} visit={visit} />
        </>
      ) : (
        <>
          <div className="row updates-summary" aria-live="polite">
            <small>
              {markets[market]} ·{' '}
              {items ? '已收录 ' + fmt(records.length) + ' 条' : '加载中…'}
            </small>
            {period && (
              <button className="link" onClick={() => setPeriod(null)}>
                {period.dates} ×
              </button>
            )}
            <span className="grow" />
            {items &&
              (filter !== '全部' ||
                year ||
                query ||
                saved ||
                source ||
                period) && (
                <>
                  <small>匹配 {fmt(rows.length)} 条</small>
                  <button className="link" onClick={() => navigate('全部')}>
                    重置筛选
                  </button>
                </>
              )}
          </div>
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <ul className="md-s-list">
            {rows.slice(0, shown).map((item) => (
              <UpdateRow key={item.id} item={item} {...props} />
            ))}
            {!rows.length && !error && (
              <li className="empty">
                {!items ? '正在加载法规动态…' : '暂无符合条件的动态'}
              </li>
            )}
          </ul>
          {rows.length > shown && (
            <button
              className="md-btn updates-more"
              onClick={() => setShown(shown + pageSize)}
            >
              查看更多（剩余 {rows.length - shown} 条）
            </button>
          )}
        </>
      )}
    </>
  )
}
export function Updates(props) {
  const { market, changeMarket } = props
  function visit(item) {
    openOfficial(item.web, market)
  }
  return (
    <div className="page updates-page">
      <SourceCheck
        collection={props.collection}
        market={market}
        changeMarket={changeMarket}
        visit={visit}
      />
      <MarketFeed key={market} visit={visit} {...props} />
    </div>
  )
}
