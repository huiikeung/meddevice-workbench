import React, { useMemo, useRef, useState } from 'react'
import { Download, Bookmark, ArrowUpRight, Plus, Settings2, Files } from 'lucide-react'
import { StandardSpotlight } from './standard-spotlight.jsx'
import {
  useData,
  Link,
  Tabs,
  SearchBox,
  Pager,
  Empty,
  Modal,
  Pill,
  pages,
  names,
  fmt,
  MarketSwitch,
  regions,
  standardPage,
} from './common.jsx'
import { regulatoryLinks, standardQueries, standardLinks } from './regulatory-links.js'
import { ReferenceTitle } from './pharmacopoeia.jsx'
import { marked as markdown } from 'marked'
import { forms, formsFor } from './forms.jsx'
import { OriginBar, Adjust } from './collection.jsx'
import { ReadingPage } from './reading.jsx'
import { openOfficial } from './assistant.jsx'
const fileModes = [
  '全部',
  'docx',
  'doc',
  'xlsx',
  'xls',
  'pptx',
  'ppt',
  'pdf',
  'md',
  'html',
]
function sourceLabel(source, market) {
  if (market === 'ALL') return source.replace(/^[0-9]+-/, '')
  // A document can belong to a different market from its top-level folder.
  if (source === '01-NMPA' && market !== 'NMPA') return '法规与申报资料'
  if (source === '03-MDR' && market !== 'EU') return '其他国家与地区法规'
  if (source === '02-FDA' && market !== 'FDA') return '跨市场资料'
  return source.replace(/^[0-9]+-/, '')
}
export function Library({
  market,
  changeMarket,
  page,
  query,
  libraryView,
  open,
  inspect,
  go,
  stats,
  fill,
  drafts,
  edit,
  bookmark,
  marked,
  initialStage,
  standardSwitch,
  collection,
  manage,
}) {
  const origin =
    initialStage?.origin ||
    {
      我的资料: 'mine',
      固定知库: 'fixed',
      待核对: 'fixed',
      我的案例: 'mine',
    }[initialStage]
  const template = page === '模板',
    standards = page === standardPage,
    examples = page === '案例'
  const links = regulatoryLinks[market]
  const shortcuts = standards
    ? standardLinks[market]
    : examples
      ? {
          NMPA: {
            器审中心审评报告: 'https://www.cmde.org.cn/xwdt/shpbg/index.html',
          },
          FDA: {
            '510(k)': links?.['510(k)'],
            PMA: links?.PMA,
            MAUDE: links?.MAUDE,
          },
          EU: { EUDAMED: links?.EUDAMED, 专家委员会: links?.专家委员会 },
        }[market]
      : null
  const [filter, update] = useState({
    q: query,
    stage:
      examples || origin || initialStage === '草稿' || initialStage?.kind
        ? undefined
        : initialStage || pages[page],
    origin,
    folder: initialStage?.folder,
    ocr: initialStage === '待核对' ? initialStage : '',
    kind: template
      ? '模板与样表'
      : initialStage === '我的案例'
        ? '申报与开发案例'
        : initialStage?.kind || '',
    page: 0,
    ...libraryView?.filter,
  })
  const templateStage =
    template && Object.keys(pages).find((key) => pages[key] === initialStage)
  const useBuiltIn = templateStage && !stats.fixed && !collection.folders.length
  const [tab, setTab] = useState(
    libraryView?.tab ??
      (initialStage === '草稿'
        ? '我的草稿'
        : template && !query && (!initialStage || useBuiltIn)
          ? '直接填写'
          : template
            ? '原版模板'
            : '全部'),
  )
  const [stage, setStage] = useState(
    libraryView?.stage || templateStage || '全部',
  )
  function switchRegion(next) {
    const { q, full, stage: phase, origin, kind, ext, flag, folder } = filter
    changeMarket(next, {
      q,
      tab,
      stage,
      filter: {
        q,
        full,
        stage: phase,
        origin,
        kind,
        ext,
        flag,
        folder,
      },
    })
  }
  const put = (next) => update({ ...filter, page: 0, ...next })
  const tools = useRef(null)
  const openFile = (doc) =>
    doc.web ? openOfficial(doc.web) : open(doc.id, doc.folder != null ? doc.name : undefined)
  const [result, error] = useData('search', {
    ...filter,
    ...(standards && { reg: true, localLibrary: true, kind: '标准与目录' }),
    market,
    examples,
    rev: collection.revision,
  })
  const stageList = Object.entries(pages)
  const noStandards = standards && !stats.sources.some((source) => source.standards)
  const filterStage = (s) => {
    setStage(s)
    put({ stage: pages[s] })
  }
  const list = [...formsFor(market), ...forms].filter(
    (f) =>
      (stage === '全部' || f.stage === stage) && f.title.includes(filter.q),
  )
  const summary = template
    ? '选择工作表直接填写，原版模板和草稿按地区归档。'
    : examples
      ? '按产品或文件名查找本区的申报示例和案例资料。'
      : standards
        ? '按标准编号、名称或版本查找本机标准文件与目录。'
        : '点击文件名打开文件。点击管理图标可调整分类、关联项目或查看阅读稿。'
  return (
    <div className="page">
      <div className="row intro">
        <div className="grow">
          <div className="row region-heading">
            {standards ? (
              <>
                <ReferenceTitle page={page} go={go} />
                {standardSwitch}
              </>
            ) : (
              <h1>{examples ? '申报案例与示例' : names[page]}</h1>
            )}
            <MarketSwitch market={market} changeMarket={switchRegion} />
          </div>
          <p>{summary}</p>
        </div>
        {pages[page] && (
          <>
            <button
              className="md-btn"
              onClick={() => go('模板', '', pages[page])}
            >
              本阶段模板
            </button>
            <button className="md-btn" onClick={() => go('案例', filter.q)}>
              {market === 'NMPA' ? '审评案例' : '申报案例'}
            </button>
          </>
        )}
        {shortcuts && (
          <div className="row">
            {Object.entries(shortcuts).map(([n, url]) => (
              <button
                key={url}
                onClick={() => openOfficial(url)}
                className="md-pill"
              >
                {n}
                <ArrowUpRight size={12} />
              </button>
            ))}
          </div>
        )}
      </div>
      {standards && !noStandards && !filter.page && !filter.q.trim() && result && (
        <StandardSpotlight
          title="最近收录" noun="本机标准" icon={Files}
          items={result.rows.slice(0, 5).map((doc) => ({
            name: doc.name,
            tag: doc.ext.toUpperCase(),
            cover: '本机标准',
            year: doc.year,
            heading: doc.code || regions[doc.market],
            details: <>
              <span>{doc.source}</span>
              {doc.year && <span>版本年份 {doc.year}</span>}
              {doc.flag && <span className="warning">{doc.flag}</span>}
            </>,
            action: doc.web ? '官网原文' : '打开文件',
            open: () => openFile(doc),
          }))}
          more={() => tools.current.scrollIntoView({ block: 'start' })}
        />
      )}
      {!noStandards && (!template || tab === '原版模板') && (
        <OriginBar
          filter={filter}
          put={put}
          collection={collection}
          manage={manage}
          stats={stats}
          localOnly={template || standards}
        />
      )}
      {template && (
        <Tabs
          items={['直接填写', '原版模板', '我的草稿']}
          value={tab}
          set={(v) => {
            setTab(v)
            filterStage('全部')
            update({ q: '', kind: '模板与样表', page: 0 })
          }}
        />
      )}
      {noStandards && !error ? (
        <div className="md-tile empty">
          <p>当前市场暂无标准文件</p>
          <button className="link" onClick={manage}>前往知识库添加标准文件夹 →</button>
        </div>
      ) : template && tab === '我的草稿' ? (
        <div className="md-tile scroll">
          <table>
            <thead>
              <tr>
                <th>文件名称</th>
                <th>版本</th>
                <th>编制人</th>
                <th>保存时间</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => (
                <tr key={d.id}>
                  <td>{d.title}</td>
                  <td>{d.version}</td>
                  <td>{d.author || '—'}</td>
                  <td>{d.stamp.replace('T', ' ')}</td>
                  <td>
                    <button className="link" onClick={() => edit(d)}>
                      继续填写
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!drafts.length && (
            <div className="empty">保存后可在这里继续填写。</div>
          )}
        </div>
      ) : template && tab === '直接填写' ? (
        <>
          <div className="row tools">
            <SearchBox
              value={filter.q}
              set={(q) => put({ q })}
              placeholder="找表单，如风险分析、设计输入"
            />
            <select value={stage} onChange={(e) => filterStage(e.target.value)}>
              {['全部', ...Object.keys(pages), '标准'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="formcards">
            {list.map((f) => (
              <button
                key={f.title}
                className="md-tile template"
                onClick={() => fill(f)}
              >
                <div className="row">
                  <Pill>{f.stage}</Pill>
                  <span className="grow" />
                  <small>{f.market ? regions[f.market] : '通用表单'}</small>
                  <Plus size={17} />
                </div>
                <h2>{f.title}</h2>
                <div className="mini">
                  <table>
                    <thead>
                      <tr>
                        {f.cols.slice(0, 4).map((c) => (
                          <th key={c}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[0, 1].map((i) => (
                        <tr key={i}>
                          {f.cols.slice(0, 4).map((c) => (
                            <td key={c} />
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <span className="link">开始填写 →</span>
              </button>
            ))}
            {!list.length && <Empty />}
          </div>
        </>
      ) : (
        <>
          <div className="tools row" ref={tools}>
            <SearchBox
              value={filter.q}
              set={(q) => put({ q })}
              placeholder={
                standards
                  ? '标准编号或名称，如 ' + standardQueries[market][0]
                  : '文件名、目录或关键词，用空格分隔'
              }
            />
            <label className="check">
              <input
                type="checkbox"
                checked={!!filter.full}
                onChange={(e) => put({ full: e.target.checked })}
              />
              搜正文（每词至少 3 字）
            </label>
            {(template || page === '全库') && (
              <select
                aria-label="阶段"
                value={filter.stage || ''}
                onChange={(e) => put({ stage: e.target.value })}
              >
                <option value="">全部阶段</option>
                <option value="13">其他资料 · 待归类</option>
                {stageList.map(([k, v]) => (
                  <option key={k} value={v}>
                    {names[k]}
                  </option>
                ))}
              </select>
            )}
            {!standards && !template && (
              <select
                aria-label="类型"
                value={filter.kind}
                onChange={(e) => put({ kind: e.target.value })}
              >
                <option value="">全部类型</option>
                {stats.types.map((t) => (
                  <option key={t.label}>{t.label}</option>
                ))}
              </select>
            )}
            <select
              value={filter.ext || ''}
              aria-label="文件格式"
              onChange={(e) => put({ ext: e.target.value })}
            >
              {[
                ...new Set([
                  ...fileModes,
                  ...stats.formats.map((t) => t.label).filter(Boolean),
                ]),
              ].map((e, i) => (
                <option key={e} value={i ? e : ''}>
                  {i ? e.toUpperCase() : '全部格式'}
                </option>
              ))}
            </select>
            <select
              value={filter.source || ''}
              aria-label="来源"
              onChange={(e) => put({ source: e.target.value })}
            >
              <option value="">全部来源</option>
              {stats.sources
                .filter((t) => {
                    if (standards && !t.standards) return false
                  if (filter.origin === 'mine')
                    return ['personal', 'fixed'].includes(t.origin)
                  return !filter.origin || filter.origin === t.origin
                })
                .map((t) => (
                  <option key={t.origin + t.label} value={t.label}>
                      {standards ? t.label : sourceLabel(t.label, market)}
                  </option>
                ))}
            </select>
            <button
              className="md-btn"
              onClick={() => {
                update({
                  q: '',
                  stage: pages[page],
                  kind: template ? '模板与样表' : '',
                  page: 0,
                })
              }}
            >
              重置
            </button>
          </div>
          <div className="row between">
            {standards ? (
              <div className="row">
                {market === 'NMPA' && stats.fixed > 0 && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!!filter.link}
                      onChange={(e) => put({ link: e.target.checked })}
                    />
                    有关联案例
                  </label>
                )}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!filter.flag}
                    onChange={(e) => put({ flag: e.target.checked })}
                  />
                  有版本提示
                </label>
              </div>
            ) : (
              <div className="row">
                {pages[page]?.split(',').map((id) => (
                  <button
                    className={
                      'md-pill ' + (filter.stage === id ? 'is-primary' : '')
                    }
                    key={id}
                    onClick={() =>
                      put({ stage: filter.stage === id ? pages[page] : id })
                    }
                  >
                    {stats.stages[id]}
                  </button>
                ))}
                <select
                  value={filter.mode || ''}
                  onChange={(e) => put({ mode: e.target.value })}
                >
                  <option value="">全部阅读状态</option>
                  {stats.modes.map((t) => (
                    <option key={t.label}>{t.label}</option>
                  ))}
                </select>
                {filter.origin === 'fixed' && (
                  <select
                    aria-label="扫描件识别状态"
                    value={filter.ocr || ''}
                    onChange={(e) => put({ ocr: e.target.value })}
                  >
                    <option value="">全部识别状态</option>
                    {['等待中', '识别中', '完成', '待核对', '失败'].map(
                      (state) => (
                        <option key={state} value={state}>
                          扫描件 · {state}
                        </option>
                      ),
                    )}
                  </select>
                )}
              </div>
            )}
            <span className="muted">
              {result ? fmt(result.total) + ' 个文件' : '检索中…'}
            </span>
          </div>
          <div className="md-tile result library-results">
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>文件名称</th>
                    <th>{standards ? '编号 / 版次' : '资料类型'}</th>
                    <th>{standards && stats.sizes.cases ? '报告提及' : '来源'}</th>
                    <th>文件格式</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {result?.rows.map((d) => (
                    <tr key={d.id}>
                      <td className="file">
                        <button onClick={() => openFile(d)}>
                          {d.name}
                        </button>
                        {d.web && d.origin === 'fixed' && (
                          <small className="edition-source">
                            官网正文 · {new URL(d.web).hostname}
                          </small>
                        )}
                        {d.copies > 0 && (
                          <small>已合并 {d.copies} 条重复记录</small>
                        )}
                        {d.published && (
                          <small>
                            {d.source}　{d.published}
                          </small>
                        )}
                        {d.folder && standards && <small>{d.source}</small>}
                        {market === 'ALL' && regions[d.market] && (
                          <small>{regions[d.market]}</small>
                        )}
                        {d.flag && <small className="warning">{d.flag}</small>}
                      </td>
                      <td>
                        {standards ? (d.code || '—') + (d.year ? '–' + d.year : '') : d.kind}
                      </td>
                      <td>
                        {standards && stats.sizes.cases ? (
                          d.links ? (
                            <button
                              className="link"
                              onClick={() => inspect(d.id, '', '关联案例')}
                            >
                              {d.links} 份
                            </button>
                          ) : (
                            '—'
                          )
                        ) : (
                          standards ? d.source : sourceLabel(d.source, market)
                        )}
                      </td>
                      <td>
                        <Pill>
                          {filter.ocr ||
                            (d.web ? '官网' : d.ext?.toUpperCase() || d.mode)}
                        </Pill>
                      </td>
                      <td>
                        <div className="row actions">
                          <button
                            title="收藏"
                            aria-label="收藏"
                            onClick={() => bookmark(d)}
                          >
                            <Bookmark
                              size={16}
                              fill={marked(d.id) ? 'currentColor' : 'none'}
                            />
                          </button>
                          {d.folder != null && (
                            <button
                              title="管理文件：调整分类、关联项目和阅读稿"
                              aria-label="管理文件"
                              onClick={() => inspect(d.id, filter.full ? filter.q : '')}
                            >
                              <Settings2 size={16} />
                            </button>
                          )}
                          {!d.web && (
                            <button
                              className="link"
                              title={d.folder != null ? '打开文件' : '调整分类、关联项目和阅读稿'}
                              onClick={() =>
                                d.folder != null
                                  ? openFile(d)
                                  : inspect(d.id, filter.full ? filter.q : '')
                              }
                            >
                              详情
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!result?.total &&
            result &&
            ((filter.origin === 'mine' &&
              !stats.fixed &&
              !collection.folders.some((f) => f.scope === 'personal')) ||
              (filter.origin === 'enterprise' &&
                !collection.folders.some((f) => f.scope === 'enterprise'))) ? (
              <div className="empty">
                <button className="link" onClick={manage}>
                  选择资料文件夹，自动归类 →
                </button>
              </div>
            ) : (
              !result?.total && <Empty err={error} loading={!result} />
            )}
            {result && (
              <Pager
                total={result.total}
                page={filter.page}
                set={(v) => {
                  put({ page: v })
                  document.querySelector('.page').scrollTop = 0
                }}
              />
            )}
          </div>
        </>
      )}
    </div>
  )
}
function Related({ doc, select }) {
  const [rows, err] = useData('cases', { doc: doc.id, market: 'NMPA' })
  return (
    <>
      <p className="muted">
        按标准编号或文件标题匹配。表中列出报告首次提及页，年份以报告所引版本为准。
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>产品名称</th>
              <th>受理号</th>
              <th>引用年份</th>
              <th>原文</th>
            </tr>
          </thead>
          <tbody>
            {rows?.map((c) => (
              <tr key={c.id}>
                <td>
                  <button className="link" onClick={() => select(c.id, c.page)}>
                    {c.name}
                  </button>
                </td>
                <td>{c.ids}</td>
                <td>{c.version || '待核对'}</td>
                <td>
                  <Link id={c.doc} page={c.page}>
                    第 {c.page} 页
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows?.length && <Empty err={err} loading={!rows} />}
    </>
  )
}
function readingParts(md) {
  if (!md) return []
  const result = []
  let block = ''
  for (const text of md.split(/\n\n+/)) {
    const largeTable = text.length > 16000 && text.startsWith('|')
    if (
      block &&
      block.length + text.length > 16000 &&
      !(largeTable && block.length < 2000)
    ) {
      result.push(block)
      block = ''
    }
    // Repeat the table header on each screen of a long spreadsheet.
    if (largeTable) {
      const [titles, rules, ...rows] = text.split('\n')
      if (rules?.startsWith('| ---') && rows.length) {
        const header = titles + '\n' + rules
        block += (block ? '\n\n' : '') + header
        for (const row of rows) {
          if (block.length > 16000 && block !== header) {
            result.push(block)
            block = header
          }
          block += '\n' + row
        }
        continue
      }
    }
    block += (block ? '\n\n' : '') + text
  }
  if (block) result.push(block)
  return result
}
export function Reader({
  market,
  stats,
  collection,
  item,
  ideate,
  open,
  select,
  close,
  projects,
  attach,
  marked,
  bookmark,
  fill,
}) {
  const [d, err] = useData('doc', { id: item.id, market }),
    [tab, show] = useState(item.tab || '阅读稿'),
    [message, msg] = useState(''),
    [query, set] = useState(item.q || ''),
    [part, turn] = useState(0)
  const [raw, toggleRaw] = useState(false)
  const [focus, setFocus] = useState(false)
  const [font, setFont] = useState(
    () => Number(localStorage.getItem('read-size')) || 17,
  )
  const parts = useMemo(
    () =>
      d?.web && d.md && d.md.length < 90000 ? [d.md] : readingParts(d?.md),
    [d],
  )
  const visible = useMemo(() => {
    const norm = (s) =>
      s
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, '')
    const terms = query.split(/\s+/).map(norm).filter(Boolean)
    if (!terms.length) return parts
    return parts.filter((s) => {
      const txt = norm(s)
      return terms.some((t) => txt.includes(t))
    })
  }, [parts, query])
  const tables = useMemo(() => {
    if (!d || d.kind !== '模板与样表' || !visible[part]?.includes('|'))
      return []
    return markdown
      .lexer(visible[part])
      .filter(
        (t) =>
          t.type === 'table' && t.header.length > 1 && t.header.length <= 30,
      )
  }, [d, visible, part])
  if (!d)
    return (
      <Modal title="资料详情" close={close}>
        <Empty err={err} loading />
      </Modal>
    )
  return (
    <Modal
      title={tab === '阅读稿' ? d.kind : d.name}
      close={close}
      wide
      actions={
        d.md &&
        tab === '阅读稿' && (
          <button
            className="md-btn is-small focus-toggle"
            aria-pressed={focus}
            onClick={(e) => {
              e.currentTarget.closest('.sheet').scrollTop = 0
              setFocus(!focus)
            }}
          >
            {focus ? '显示工具' : '专注阅读'}
          </button>
        )
      }
    >
      <div className="row reader-tools">
        {d.web && (
          <button
            className="md-btn is-small"
            onClick={() => openOfficial(d.web)}
          >
            官网原文 ↗
          </button>
        )}
        {d.md && (
          <>
            <button className="md-btn is-small" onClick={() => toggleRaw(!raw)}>
              {raw ? '排版阅读' : '原始文字'}
            </button>
            {[-1, 1].map((n) => (
              <button
                key={n}
                className="md-btn is-small"
                disabled={font + n < 14 || font + n > 24}
                onClick={() => {
                  setFont(font + n)
                  localStorage.setItem('read-size', font + n)
                }}
              >
                {n === 1 ? 'A＋' : 'A−'}
              </button>
            ))}
          </>
        )}
        {d.size > 0 && (
          <button className="md-btn is-small" onClick={() => open(d.id, d.folder != null ? d.name : undefined)}>
            打开原件
          </button>
        )}
        {d.md && d.folder == null && (
          <a href={'/markdown?id=' + d.id} className="md-btn is-small" download>
            <Download size={14} />
            Markdown
          </a>
        )}
        <button className="md-btn is-small" onClick={() => bookmark(d)}>
          {marked(d.id) ? '取消收藏' : '收藏'}
        </button>
        <button
          className="md-btn is-small"
          onClick={() =>
            ideate({ title: d.name, source: { id: d.id, name: d.name } })
          }
        >
          记录需求或问题
        </button>
        {projects.length > 0 && (
          <select
            aria-label="关联项目"
            value=""
            onChange={async (e) => {
              const p = projects.find((t) => t.id === e.target.value)
              if (p)
                try {
                  await attach(d, p)
                  msg('已关联 ' + p.name)
                } catch (e) {
                  msg(e.message)
                }
            }}
          >
            <option value="">关联项目</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <small>{message}</small>
      </div>
      {(d.folder ||
        (d.origin === 'fixed' &&
          !d.web &&
          d.review == null &&
          collection.kinds.includes(d.kind))) && (
        <Adjust doc={d} stats={stats} collection={collection} />
      )}
      {d.versions?.length > 1 && (
        <div className="row mt">
          {d.versions.map((v) => (
            <button
              className={'md-pill ' + (v.id === d.id ? 'is-primary' : '')}
              key={v.id}
              disabled={v.id === d.id}
              onClick={() => open(v.id)}
            >
              {v.version}
            </button>
          ))}
        </div>
      )}
      {d.task && (
        <div className="row mt">
          <small>
            MinerU · PaddleOCR-VL-1.8-8bit　{d.task.state}{' '}
            {d.task.total > 0 && d.task.page + ' / ' + d.task.total + ' 页'}
          </small>
          {['等待中', '失败'].includes(d.task.state) && (
            <button
              className="link"
              onClick={async () => {
                try {
                  await collection.load({
                    action: 'pdf',
                    operation: 'prioritize',
                    id: d.id,
                  })
                  msg('已优先安排，完成后重新打开即可阅读')
                } catch (e) {
                  msg(e.message)
                }
              }}
            >
              优先识别
            </button>
          )}
        </div>
      )}
      {d.missingPages?.length > 0 && (
        <div className="row mt">
          <small>未识别出文字，打开原页核对</small>
          {d.missingPages.map((n) => (
            <Link key={n} id={d.id} page={n}>
              第 {n} 页
            </Link>
          ))}
        </div>
      )}
      {d.origin !== 'official' && d.size > 0 && (
        <details className="file-path">
          <summary>
            {d.source} · 查看原件
            {d.copies > 0 ? '及合并来源（' + d.copies + '）' : ''}
          </summary>
          {d.path}
          {d.originals?.map((a) => (
            <a
              key={a.id}
              href={'/original?id=' + a.id}
              className="link original-copy"
              target="_blank"
              rel="noopener"
            >
              {a.path} ↗
            </a>
          ))}
        </details>
      )}
      {(d.flag || d.reg || d.mode.includes('OCR')) && (
        <p className="notice">
          {[
            d.flag,
            d.reg ? '现行状态与适用性待官方核验' : '',
            d.mode === '前页 OCR'
              ? '仅收录部分前页 OCR，请核对原件'
              : d.mode === '含 OCR'
                ? '含 OCR，关键内容请核对原件'
                : '',
          ]
            .filter(Boolean)
            .join('　·　')}
        </p>
      )}
      <Tabs
        items={[
          '阅读稿',
          ...(d.reg ? ['版本与范围'] : []),
          ...(d.links ? ['关联案例'] : []),
        ]}
        value={tab}
        set={show}
      />
      {tab === '版本与范围' ? (
        <>
          <table>
            <tbody>
              {[
                ['标准编号', d.code],
                ['文件年份', d.year],
                ...Object.entries(d.meta),
              ].map(([k, v]) => (
                <tr key={k}>
                  <th>{k}</th>
                  <td>
                    {Array.isArray(v) ? (
                      <>
                        <Link id={d.id} page={v[0]}>
                          第 {v[0]} 页
                        </Link>
                        　{v[1]}
                      </>
                    ) : (
                      v || '待核实'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.other?.length > 0 && <h3 className="mt">同编号文件</h3>}
          {d.other?.map((x) => (
            <p key={x.id}>
              <button className="link" onClick={() => open(x.id)}>
                {x.name}
              </button>{' '}
              {x.flag}
            </p>
          ))}
        </>
      ) : tab === '关联案例' ? (
        <Related doc={d} select={select} />
      ) : d.md ? (
        <>
          <div className="row">
            <SearchBox
              value={query}
              set={(v) => {
                set(v)
                turn(0)
              }}
              placeholder="在阅读稿内查找"
            />
            {visible.length > 1 && (
              <Pager page={part} set={turn} limit={1} total={visible.length} />
            )}
          </div>
          {visible.length ? (
            <>
              {tables.length > 0 && (
                <div className="row">
                  {tables.map((t, i) => (
                    <button
                      className="md-btn is-small"
                      key={i}
                      onClick={() =>
                        fill({
                          title:
                            d.name.replace(/\.[^.]+$/, '') + ' · 表 ' + (i + 1),
                          cols: t.header.map(
                            (h, j) => h.text.trim() || '第 ' + (j + 1) + ' 列',
                          ),
                          source: d.path,
                        })
                      }
                    >
                      按表 {i + 1} 的表头新建空表
                    </button>
                  ))}
                </div>
              )}
              <ReadingPage
                doc={d}
                text={visible[part] || ''}
                font={font}
                raw={raw}
                query={query}
              />
            </>
          ) : (
            <Empty />
          )}
        </>
      ) : (
        <div className="empty">
          <h2>{d.name}</h2>
          {d.mode} · 请选择上方原件或官网链接查看。
        </div>
      )}
    </Modal>
  )
}
