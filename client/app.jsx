import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  Search,
  Bookmark,
  Clock3,
  Plus,
  ArrowUpRight,
  ChevronRight,
  BookOpen,
  FileText,
  NotebookPen,
  ScanSearch,
  PenTool,
  ListChecks,
  Stethoscope,
  Files,
  Factory,
  HeartPulse,
  CircleHelp,
  FolderPlus,
  ExternalLink,
  MessageSquare,
  Sparkles,
  PenLine,
} from 'lucide-react'
import { Ideas, IdeaEditor } from './ideas.jsx'
import {
  Assistant,
  embedded,
  ModelDialog,
  openDocument,
  openOfficial,
  useModels,
} from './assistant.jsx'
import inspiration from './adong-ideas.css'
import extra from './extras.css'
import styles from './adong.css'
import css from './desk.css'
import {
  api,
  fmt,
  Modal,
  names,
  pages,
  standardPage,
  useData,
  Pill,
  MarketSwitch,
  regions,
  regionOfProject,
} from './common.jsx'
import { markets, standardLinks, standardPlatforms, standardQueries } from './regulatory-links.js'
import { forms, formsFor, Draft, Project, blank } from './forms.jsx'
import { Cases, Reports } from './cases.jsx'
import { Reader, Library } from './library.jsx'
import { FilePreview } from './reading.jsx'
import { useCollection, SourceManager } from './collection.jsx'
import { useClassification } from './classification.jsx'
import collectionStyle from './collection.css'
import { Updates } from './updates.jsx'
import updatesStyle from './updates.css'
import { Pharmacopoeia, DrugEntry } from './pharmacopoeia.jsx'
import pharmacopoeiaStyle from './pharmacopoeia.css'
import { BoardStandards, Standards } from './standards.jsx'

function Clock() {
  const [now, set] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => set(new Date()), 10000)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="md-b-clock">
      <small>
        {now.toLocaleDateString('zh-CN', {
          month: 'numeric',
          day: 'numeric',
          weekday: 'short',
        })}
      </small>
      {now.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })}
    </div>
  )
}
function Latest({ stats, select, go, market, open, manage }) {
  const [index, show] = useState(0),
    c = stats.recent[index] || stats.recent[0]
  const reports = market === 'NMPA' && stats.years.length > 0
  const local = market === 'ALL'
  const destination = reports ? '案例' : local ? '全库' : '法规动态'
  if (!c)
    return (
      <section className="md-tile md-b-latest is-empty">
        <h2>添加本地资料</h2>
        <button className="md-btn" onClick={manage}>
          选择个人或企业文件夹
        </button>
      </section>
    )
  const view = () => {
    if (reports) select(c.id)
    else if (c.web) openOfficial(c.web, market)
    else open(c.id, c.name)
  }
  return (
    <section className="md-tile md-b-latest">
      <div className="md-b-slide" key={c.id}>
        <div className="md-b-cover-wrap">
          <button onClick={view} className="md-b-cover journal">
            <span className="row">
              <HeartPulse size={19} />{' '}
              {reports ? 'CMDE' : local ? '知库' : market}
            </span>
            <Activity strokeWidth={0.6} className="wave" />
            <strong>
              医疗器械
              <br />
              {reports ? (
                <>
                  技术审评
                  <br />
                  报告
                </>
              ) : local ? (
                '参考资料'
              ) : (
                '法规动态'
              )}
            </strong>
            <span>{reports ? c.ids.split('、')[0] : regions[market]}</span>
          </button>
          <span className="md-b-cover-pill is-published">
            <i />
            {reports ? c.pages + ' 页' : c.kind}
          </span>
        </div>
        <div className="md-b-latest-copy">
          <div className="md-b-eyebrow">
            {reports
              ? '库内近期审评报告'
              : local
                ? '近期收录'
                : regions[market] + ' · 近期发布'}
          </div>
          <h1>
            <button title={c.name} onClick={view}>
              {c.name}
            </button>
          </h1>
          <div className="md-b-summary">{c.applicant || c.source}</div>
          {!local && (
            <div className="md-b-when">
              <Clock3 size={13} />
              {reports ? c.date + ' · ' + c.grade : c.published}
            </div>
          )}
          <div className="md-b-chips">
            <button className="md-b-chip is-published" onClick={view}>
              <BookOpen size={16} />
              <span className="md-b-chip-name">
                {reports ? '分章阅读' : c.web ? '官网原文' : '打开原件'}
              </span>
              <ChevronRight size={14} />
            </button>
            {reports && (
              <a
                onClick={(event) => {
                  event.preventDefault()
                  open(c.doc)
                }}
                className="md-b-chip"
                href={'/original?id=' + c.doc}
                target="_blank"
                rel="noopener"
              >
                <FileText size={16} />
                <span className="md-b-chip-name">打开原件</span>
                <ArrowUpRight size={14} />
              </a>
            )}
          </div>
          <div className="md-b-quiet">
            <button onClick={() => go(destination)}>
              {reports
                ? '查看全部案例与对比'
                : local
                  ? '浏览本区资料'
                  : '查看更多法规动态'}{' '}
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>
      <div className="md-b-dots">
        {stats.recent.map((r, i) => (
          <button
            key={r.id}
            aria-label={r.name}
            title={r.name}
            className={index === i ? 'is-on' : ''}
            onClick={() => show(i)}
          >
            {index === i && <i />}
          </button>
        ))}
      </div>
    </section>
  )
}
function Chart({ stats, go, market }) {
  const [table, set] = useState(false),
    max = Math.max(...stats.years.map((y) => y.n))
  if (market !== 'NMPA' || !stats.years.length)
    return (
      <section className="md-tile chart">
        <div className="md-tile-head">
          <h2>按资料类型浏览</h2>
        </div>
        <div className="shortcuts region-types">
          {!stats.types.length && (
            <button onClick={() => go('模板')}>
              浏览通用表单 <ChevronRight size={14} />
            </button>
          )}
          {stats.types.slice(0, 6).map(({ label, n }) => (
            <button key={label} onClick={() => go('全库', '', { kind: label })}>
              <b className="grow">{label}</b>
              {fmt(n)}
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      </section>
    )
  return (
    <section className="md-tile chart">
      <div className="md-tile-head">
        <h2>审评报告</h2>
        <span className="md-tile-meta">按报告年份</span>
        <span className="grow" />
        <div className="md-mini-seg">
          {['图', '表'].map((t, i) => (
            <button
              key={t}
              className={+table === i ? 'is-on' : ''}
              onClick={() => set(!!i)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <button className="big" onClick={() => go('案例')}>
        {fmt(stats.sizes.cases)}
      </button>
      <span className="tag">
        {stats.years[0].year} – {stats.years.at(-1).year} 年 · 库内收录
      </span>
      {table ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>年份</th>
                <th>报告数量</th>
              </tr>
            </thead>
            <tbody>
              {stats.years.map((y) => (
                <tr key={y.year}>
                  <td>{y.year}</td>
                  <td>
                    <button
                      className="link"
                      onClick={() => go('案例', '', y.year)}
                    >
                      {y.n} 份 ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bars">
          {stats.years.map((y) => (
            <button
              key={y.year}
              title={y.year + ' 年 · ' + y.n + ' 份'}
              onClick={() => go('案例', '', y.year)}
            >
              <i style={{ height: (y.n / max) * 82 + '%' }}>
                <small>{y.n}</small>
              </i>
              <span>{y.year.slice(-2)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
const icons = [
  ScanSearch,
  PenTool,
  ListChecks,
  Stethoscope,
  Files,
  Factory,
  HeartPulse,
]
const colors = [
  '#ed496c',
  '#3c73da',
  '#8062cf',
  '#0aaf86',
  '#28569b',
  '#e58a21',
  '#079ec6',
]
function Board(props) {
  const { stats, projects, drafts, go, fill, project, bookmarks } = props
  const showStandards = ['NMPA', 'ALL'].includes(props.market)
  const standardCount = stats.sources.reduce((n, s) => n + s.standards, 0)
  const shortcuts = [
    forms[3],
    ...formsFor(props.market),
    forms[8],
    forms[9],
  ].slice(0, 3)
  const readable = stats.modes
    .filter((m) => ['阅读稿', '前页 OCR', '含 OCR'].includes(m.label))
    .reduce((n, m) => n + m.n, 0)
  return (
    <div className="page md-board-page md-b-page">
      <div className="md-b-bar">
        <MarketSwitch {...props} />
        <button className="md-b-status" onClick={() => go('全库')}>
          <i className="is-ok" />
          器械知库 · {fmt(stats.sizes.total)} 份
        </button>
        {readable > 0 && (
          <button className="md-b-status" onClick={() => go('全库')}>
            <i className="is-ok" />
            Markdown 阅读稿 {fmt(readable)}
          </button>
        )}
        <span className="grow" />
        <button className="md-pill" onClick={props.manage}>
          <FolderPlus size={14} />
          知识库管理
        </button>
        <button className="md-pill" onClick={() => go('模板')}>
          <NotebookPen size={14} />
          填模板
        </button>
        <button className="md-pill" onClick={() => project()}>
          <Plus size={14} />
          新建项目
        </button>
        <Clock />
      </div>
      <div className="board">
        <Latest {...props} />
        <Chart {...props} />
        <div className="stack">
          <section className="md-tile">
            <div className="md-tile-head">
              <h2>常用模板</h2>
              <span className="grow" />
              <button className="sub" onClick={() => go('模板')}>
                全部模板 ↗
              </button>
            </div>
            <div className="shortcuts">
              {shortcuts.map((form, i) => (
                <button key={form.title} onClick={() => fill(form)}>
                  <span style={{ '--color': colors[i + 1] }}>{form.stage}</span>
                  <b className="grow">{form.title}</b>
                  <Plus size={15} />
                </button>
              ))}
            </div>
          </section>
          <section className="md-tile">
            <div className="md-tile-head">
              <h2>我的项目</h2>
              <span className="grow" />
              <button className="sub" onClick={() => go('项目')}>
                进入项目 ↗
              </button>
            </div>
            <div className="totals">
              {[
                ['项目', projects.length, () => go('项目')],
                ['草稿', drafts.length, () => go('模板', '', '草稿')],
                ['收藏', bookmarks.length, props.favorites],
              ].map(([k, n, fn]) => (
                <button onClick={fn} key={k}>
                  <small>{k}</small>
                  {n}
                </button>
              ))}
            </div>
            <button
              className="last"
              onClick={() =>
                projects.length ? project(projects[0]) : project()
              }
            >
              <FolderPlus size={15} />
              <span className="grow">
                {projects[0]?.name || '建立产品档案与工作清单'}
              </span>
              <ChevronRight size={14} />
            </button>
          </section>
        </div>
      </div>
      <div className="board-references">
        {showStandards && <BoardStandards today={props.collection.today} go={go} />}
        <div className="md-tile quick">
          <div className="md-tile-head">
            <h2>药典标准库</h2>
            {standardCount > 0 && (
              <span className="md-tile-meta">本机标准 {fmt(standardCount)} 份</span>
            )}
            <span className="grow" />
            <button className="sub" onClick={() => go(standardPage)}>
              全部标准 ↗
            </button>
          </div>
          <div className="row">
            <button className="md-pill" onClick={() => go('药典标准库')}>
              <BookOpen size={13} />中国药典 2025
            </button>
            {showStandards
              ? Object.entries(standardPlatforms).map(([family, platform]) => (
                  <button
                    className="md-pill"
                    key={family}
                    onClick={() => go(standardPage, '', { family })}
                  >
                    {platform.name}
                  </button>
                ))
              : standardCount > 0
                ? standardQueries[props.market].map((q) => (
                    <button className="md-pill" key={q} onClick={() => go(standardPage, q)}>
                      <Search size={13} />
                      {q}
                    </button>
                  ))
                : Object.entries(standardLinks[props.market]).map(([name, url]) => (
                    <button className="md-pill" key={url} onClick={() => openOfficial(url)}>
                      {name}
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
          </div>
        </div>
      </div>
      <div className="stages">
        {Object.entries(pages).map(([k, v], i) => {
          const data = stats.phases[v],
            Icon = icons[i]
          return (
            <button
              className="md-tile stage"
              key={k}
              onClick={() => go(k)}
              style={{ '--color': colors[i] }}
            >
              <div className="row">
                <span className="md-b-mark">
                  <Icon size={15} />
                </span>
                <b className="grow">{k}</b>
                <ArrowUpRight size={14} />
              </div>
              <strong>{fmt(data.total)}</strong>
              <small>{names[k]}</small>
              <div className="meta">
                官方 <b>{fmt(data.official)}</b>　文件{' '}
                <b>{fmt(data.total - data.official)}</b>
              </div>
              <div className="meter">
                <i
                  style={{
                    width: (data.official / (data.total || 1)) * 100 + '%',
                  }}
                />
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
function Projects({
  projects,
  drafts,
  project,
  edit,
  open,
  ideas,
  ideate,
  market,
  changeMarket,
}) {
  return (
    <div className="page">
      <div className="row intro">
        <div className="grow">
          <div className="row region-heading">
            <h1>我的项目</h1>
            <MarketSwitch market={market} changeMarket={changeMarket} />
          </div>
          <p>按产品管理工作清单、参考资料和表单草稿。</p>
        </div>
        <button className="md-btn is-primary" onClick={() => project()}>
          <Plus size={16} />
          新建项目
        </button>
      </div>
      <div className="formcards">
        {projects.map((p) => (
          <section className="md-tile template" key={p.id}>
            <div className="row">
              <Pill>{p.market}</Pill>
              <small>{p.model}</small>
            </div>
            <h2>{p.name}</h2>
            <p>{p.purpose}</p>
            <button className="link mt" onClick={() => project(p)}>
              打开工作清单 ↗
            </button>
            {ideas
              .filter((t) => t.project === p.id && !t.archived)
              .map((t) => (
                <button className="ref" key={t.id} onClick={() => ideate(t)}>
                  {t.kind} · {t.title}
                </button>
              ))}
            {(p.files || [])
              .filter((d) => p.refs.includes(d.id))
              .map((d) => (
                <button className="ref" key={d.id} onClick={() => open(d.id, d.name)}>
                  {d.name}
                </button>
              ))}
            {drafts
              .filter((d) => d.project === p.id)
              .map((d) => (
                <button key={d.id} className="ref" onClick={() => edit(d)}>
                  草稿 · {d.title}
                </button>
              ))}
          </section>
        ))}
        {!projects.length && (
          <button className="md-tile template" onClick={() => project()}>
            <FolderPlus />
            <h2>新建第一个产品档案</h2>
            <small>填写产品名称和特征，生成研发与注册工作清单。</small>
          </button>
        )}
      </div>
    </div>
  )
}
const destinations = [
  '大屏',
  '法规动态',
  '需求与问题',
  ...Object.keys(pages),
  '药典标准库',
  '案例',
  '模板',
  '项目',
  '知识库',
]
function initialPage() {
  try {
    const value = decodeURIComponent(location.hash.slice(1))
    if (value === '灵感') return '需求与问题'
    if (value === '法规标准' || value === standardPage) return standardPage
    if ([...destinations, '全库'].includes(value)) return value
  } catch {}
  return '大屏'
}
function App() {
  const collection = useCollection()
  const captures = useRef({})
  const [market, setMarket] = useState(() => {
    const requested =
      new URLSearchParams(location.search).get('market') ||
      sessionStorage.getItem('desk-market') ||
      sessionStorage.getItem('med-return-market')
    const options = initialPage() === '法规动态' ? markets : regions
    if (requested === 'OTHER' && options === regions) return 'ALL'
    return Object.hasOwn(options, requested) ? requested : 'NMPA'
  })
  const [summaries, error] = useData(
      'overview',
      { rev: collection.revision, split: true },
      true,
    ),
    [route, set] = useState({ page: initialPage(), query: '', key: 0 }),
    [stack, views] = useState([]),
    [state, store] = useState([])
  const stats = summaries?.[market]
  function changeMarket(next, libraryView) {
    if (!Object.hasOwn(regions, next) || next === market) return
    setMarket(next)
    if (
      libraryView?.filter &&
      page !== '模板' &&
      page !== standardPage &&
      !summaries[next].types.some((t) => t.label === libraryView.filter.kind)
    ) {
      libraryView.filter.kind = ''
    }
    set((current) => ({ ...current, libraryView }))
    prepare(null)
  }
  useEffect(() => {
    sessionStorage.setItem('desk-market', market)
    const url = new URL(location.href)
    if (url.searchParams.has('market')) {
      url.searchParams.set('market', market)
      history.replaceState(null, '', url)
    }
  }, [market])
  const [problem, fail] = useState('')
  const manager = useModels(),
    [dock, toggle] = useState(false),
    [context, prepare] = useState(null)
  const classification = useClassification(collection)
  const [narrow, resize] = useState(innerWidth < 1250)
  useEffect(() => {
    const update = () => resize(innerWidth < 1250)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  useEffect(() => {
    const sync = () =>
      api('state')
        .then((data) => store(data))
        .catch((e) => fail(e.message))
    sync()
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [collection.catalogRevision])
  const { page } = route
  const activePage = page === standardPage ? '药典标准库' : page
  const go = (page, query = '', initialStage, target = market) => {
    views([])
    if (page === '法规动态') {
      if (Object.hasOwn(markets, initialStage)) target = initialStage
      else if (!markets[target]) target = 'NMPA'
    }
    if (target === 'OTHER') target = 'ALL'
    changeMarket(target)
    history.replaceState(null, '', '#' + encodeURIComponent(page))
    set({ page, query, initialStage, key: route.key + 1 })
  }
  const close = () => views((v) => v.slice(0, -1)),
    push = (item) => views((v) => [...v, item])
  const inspect = (id, q = '', tab) => push({ type: 'reader', id, q, tab })
  const open = (id, filename) =>
    openDocument(id, filename).catch((error) => fail(error.message))
  const select = (id, page, q) => push({ type: 'reports', ids: [id], page, q }),
    compare = (ids) => push({ type: 'reports', ids })
  const edit = (d) =>
      push({
        type: 'draft',
        d: {
          ...d,
          market: projectRegions.get(d.project) || d.market || market,
        },
      }),
    fill = (f, p, region = f.market || market) =>
      edit({ ...blank(f, p), market: region }),
    project = (p, idea) => push({ type: 'project', p, idea })
  const ideate = (initial) => push({ type: 'idea', initial })
  const modelDialog = () => {
    manager.refresh()
    push({ type: 'model' })
  }
  const ask = (idea) => {
    const text = [
      '请将这条' + idea.kind + '整理成可执行的下一步，列出需要补充的证据。',
      idea.title,
      idea.body,
    ]
      .filter(Boolean)
      .join('\n')
    prepare({ text, refs: idea.source ? [idea.source] : [] })
    toggle(true)
  }
  const allProjects = state.filter((s) => s.type === 'project')
  const projectRegions = new Map(
    allProjects.map((p) => [p.id, regionOfProject(p)]),
  )
  const inMarket = (s) =>
    market === 'ALL' || (projectRegions.get(s.project) || s.market) === market
  const projects = allProjects.filter(
      (p) => market === 'ALL' || regionOfProject(p) === market,
    ),
    drafts = state.filter((s) => s.type === 'draft' && inMarket(s)),
    bookmarks = state.filter(
      (s) => s.type === 'bookmark' && s.active && inMarket(s),
    )
  const ideas = state
    .filter((s) => s.type === 'idea')
    .map((s) =>
      s.project || s.unlinked
        ? s
        : {
            ...s,
            project: allProjects.find((p) => p.sourceIdea === s.id)?.id || '',
          },
    )
    .filter(inMarket)
  const pending = ideas.filter(
    (i) => !i.archived && i.status === '待评估',
  ).length
  const save = async (obj) => {
    const record = await api(
      'save',
      {},
      { market: market === 'ALL' ? 'OTHER' : market, ...obj },
    )
    store((old) => [record, ...old.filter((t) => t.id !== record.id)])
    return record
  }
  const marked = (id) => bookmarks.some((b) => b.doc === id)
  const bookmark = (d) => {
    const id = 'mark-' + d.id
    save({
      ...state.find((s) => s.id === id),
      id,
      type: 'bookmark',
      market: d.market || market,
      doc: d.id,
      web: d.web,
      name: d.name,
      active: !marked(d.id),
    }).catch((e) => fail(e.message))
  }
  const attach = (d, p) =>
    save({
      ...p,
      refs: [...new Set([...p.refs, d.id])],
      files: [
        ...(p.files || []).filter((x) => x.id !== d.id),
        { id: d.id, name: d.name, path: d.path },
      ],
    })
  const favorites = () => push({ type: 'bookmarks' })
  const props = {
    captures: captures.current,
    classification,
    manager,
    modelDialog,
    market,
    changeMarket,
    collection,
    manage: () => go('知识库'),
    page,
    query: route.libraryView?.q ?? route.query,
    libraryView: route.libraryView,
    initialStage: route.initialStage,
    inspect,
    readEntry: (id) => {
      if (embedded) {
        const url = new URL('/', location.origin)
        url.searchParams.set('pharmacopoeia', id)
        return openOfficial(url.href)
      }
      push({ type: 'pharmacopoeia', id })
    },
    stats,
    go,
    open,
    select,
    compare,
    close,
    save,
    projects,
    drafts,
    edit,
    fill,
    project,
    attach,
    marked,
    bookmark,
    bookmarks,
    favorites,
    ideas,
    ideate,
    ask,
  }
  const Content =
    {
      大屏: Board,
      药典标准库: Pharmacopoeia,
      [standardPage]: Standards,
      法规动态: Updates,
      需求与问题: Ideas,
      案例: market === 'NMPA' && stats?.years.length ? Cases : Library,
      知识库: SourceManager,
      项目: Projects,
    }[page] || Library
  useEffect(() => {
    document
      .querySelector('.md-nav .is-on')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (page === '全库') document.querySelector('.query input')?.focus()
  }, [route, !!stats])
  return (
    <div
      className={
        'md-root ' + (dock ? 'has-dock ' : '') + (narrow ? 'is-narrow' : '')
      }
    >
      <style>
        {styles + css + inspiration + extra + collectionStyle + updatesStyle + pharmacopoeiaStyle}
      </style>
      <div className="md-ambient">
        <i />
        <i />
        <i />
      </div>
      <main className="md-main" inert={stack.length ? '' : undefined}>
        <div className="md-topbar">
          <nav className="md-nav">
            {destinations.map((k) => (
              <React.Fragment key={k}>
                {['法规动态', '调研', '药典标准库'].includes(k) && (
                  <span className="nav-divider" aria-hidden="true" />
                )}
                <button
                  className={k === activePage ? 'is-on' : ''}
                  onClick={() => go(k)}
                  aria-label={k}
                >
                  {k}
                  {k === '需求与问题' && pending > 0 && (
                    <span className="idea-count">{pending}</span>
                  )}
                </button>
              </React.Fragment>
            ))}
          </nav>
          <span className="md-grow" />
          <span className="md-topbar-model">
            <button
              className="md-open-dock"
              title={'助手模型 · ' + manager.model.name}
              aria-label="助手模型"
              onClick={modelDialog}
            >
              <Sparkles size={14} />
              <span>{manager.loading ? '助手模型' : manager.model.name}</span>
            </button>
          </span>
          <button
            className="md-icon-btn quick-idea"
            title="新增需求或问题"
            onClick={() => ideate()}
          >
            <PenLine size={16} />
          </button>
          <button
            className="md-icon-btn"
            title="全库搜索"
            aria-label="全库搜索"
            onClick={() => go('全库')}
          >
            <Search size={16} />
          </button>
          <button title="我的收藏" className="md-icon-btn" onClick={favorites}>
            <Bookmark size={16} />
          </button>
          <button
            title="使用帮助"
            className="md-icon-btn"
            onClick={() => push({ type: 'help' })}
          >
            <CircleHelp size={17} />
          </button>
          <button
            className="md-icon-btn"
            title="在浏览器打开"
            aria-label="在浏览器打开"
            onClick={() =>
              api('browser', {}, { page, market }).catch((e) => fail(e.message))
            }
          >
            <ExternalLink size={16} />
          </button>
          {!dock && (
            <button
              className="md-open-dock assistant-toggle"
              title="助手"
              aria-label="助手"
              onClick={() => toggle(true)}
            >
              <MessageSquare size={15} />
              助手
            </button>
          )}
        </div>
        {stats ? (
          <Content key={route.key + '-' + market} {...props} />
        ) : (
          <div className="md-loading">{error || '正在打开器械知库…'}</div>
        )}
      </main>
      {Object.keys(regions).map((region) => (
        <Assistant
          key={region}
          market={region}
          visible={dock && region === market}
          manager={manager}
          hide={() => toggle(false)}
          modelDialog={modelDialog}
          context={region === market ? context : null}
          clearContext={() => prepare(null)}
          open={open}
          ideate={ideate}
        />
      ))}
      {stack.map((item, i) => (
        <div
          key={i}
          inert={i < stack.length - 1 ? '' : undefined}
          className="layer"
        >
          {item.type === 'model' ? (
            <ModelDialog manager={manager} close={close} />
          ) : item.type === 'idea' ? (
            <IdeaEditor {...props} initial={item.initial} />
          ) : item.type === 'reader' ? (
            <Reader {...props} item={item} />
          ) : item.type === 'pharmacopoeia' ? (
            <DrugEntry id={item.id} close={close} />
          ) : item.type === 'reports' ? (
            <Reports {...props} item={item} />
          ) : item.type === 'draft' ? (
            <Draft {...props} initial={item.d} />
          ) : item.type === 'project' ? (
            <Project
              {...props}
              initial={item.p}
              docs={item.p?.files || []}
              idea={item.idea}
            />
          ) : item.type === 'bookmarks' ? (
            <Modal
              title="我的收藏"
              close={close}
              actions={
                <MarketSwitch
                  market={market}
                  changeMarket={changeMarket}
                  official={page === '法规动态'}
                />
              }
            >
              {bookmarks.map((b) => (
                <div className="row ref" key={b.id}>
                  <button
                    className="grow link"
                    onClick={() => (b.web ? openOfficial(b.web) : open(b.doc, b.name))}
                  >
                    {b.name}
                  </button>
                  <button
                    className="md-btn is-small"
                    onClick={() => bookmark({ id: b.doc, name: b.name })}
                  >
                    取消收藏
                  </button>
                </div>
              ))}
              {!bookmarks.length && (
                <div className="empty">
                  在资料列表点击书签，即可在这里找到已收藏文件。
                </div>
              )}
            </Modal>
          ) : (
            <Modal title="医疗器械工作台" close={close}>
              <div className="prose">
                <h3>记录需求与问题</h3>
                <p>
                  按回车保存，Shift + 回车换行，⌘ / Ctrl +
                  回车保存并交给助手。知库示例根据本机资料编写，保存后才计入项目记录。在画布上可以拖动卡片。附件保存在本机，助手使用你发送的文字和选中的知库摘录。对话在当前页面保留，可将回答保存为记录。
                </p>
                <h3>按任务找资料</h3>
                <p>
                  “适用市场”筛选当前阶段的文件、模板和法规。“全部市场”可检索所有资料，包括未指定市场的文件。法规动态按发布机构分开显示。勾选搜正文可查阅读稿，每个词至少三个字。
                </p>
                <h3>填写与保存</h3>
                <p>
                  在项目里新建产品档案，勾选产品特征。打开资料可关联已有项目。项目、草稿和收藏保存在本机，数据目录见“知识库”页底部。
                </p>
                <h3>核对出处</h3>
                <p>
                  公共知识库链接到官方页面。个人和企业资料来自你选择的文件夹，打开原件时需能访问该目录。阅读稿为本次索引快照，图片、表格、OCR
                  与章节定位可能有遗漏。法规标准和审评报告按标题或编号自动关联，版次和适用性请核对原件与官网。
                </p>
                <p>
                  界面基于{' '}
                  <a
                    className="link"
                    target="_blank"
                    rel="noopener"
                    href="https://github.com/adongwanai/adong-media-desk"
                  >
                    阿东玩AI · adong-media-desk
                  </a>
                  （MIT）。
                </p>
              </div>
            </Modal>
          )}
        </div>
      ))}
      {problem && (
        <button className="problem" onClick={() => fail('')}>
          {problem} ×
        </button>
      )}
    </div>
  )
}
const params = new URLSearchParams(location.search)
const entryId = params.get('pharmacopoeia')
const fileId = params.get('file')
createRoot(document.getElementById('root')).render(
  entryId || fileId ? (
    <div className="md-root">
      <style>{styles + css + collectionStyle + pharmacopoeiaStyle}</style>
      {entryId ? <DrugEntry id={entryId} /> : <FilePreview id={fileId} />}
    </div>
  ) : (
    <App />
  ),
)
