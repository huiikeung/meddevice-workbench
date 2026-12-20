import React, { useState, useRef } from 'react'
import {
  Plus,
  Minus,
  Maximize,
  LayoutGrid,
  ScatterChart,
  Search,
  ArrowUp,
  Sparkles,
  Paperclip,
  X,
  Archive,
  RotateCcw,
  Star,
  FileText,
} from 'lucide-react'
import { pages, Modal, SearchBox, useData, MarketSwitch } from './common.jsx'
import { blank, forms } from './forms.jsx'
const categories = {
  临床需求: ['临床', '临床评价证据表', '#20875e'],
  产品改进: ['研发', '设计输入清单', '#346ada'],
  注册问题: ['注册', '注册资料清单', '#8663c7'],
  风险线索: ['上市后', '风险分析表', '#da7340'],
}
const prompts = {
  NMPA: [
    [
      5266,
      '注册问题',
      '软件版本变更后，需要更新哪些申报资料？',
      '对照变更前后的预期用途、功能与风险，列出需要复核的文件。',
      '医疗器械软件注册审查指导原则',
    ],
    [
      1507,
      '产品改进',
      '尿液分析仪的操作提示能否更直观？',
      '从界面、状态提示和异常反馈三个方面记录改进点。',
      '全自动尿液分析仪综述资料',
    ],
    [
      6435,
      '临床需求',
      '经导管二尖瓣夹系统如何选择临床终点？',
      '阅读审评报告的临床评价章节，提取目标人群和评价指标。',
      '经导管二尖瓣夹系统审评报告',
    ],
    [
      1983,
      '风险线索',
      '不同规格的呼吸管路会不会被误接？',
      '梳理规格标识、连接位置与使用场景。',
      '呼吸管路产品技术要求',
    ],
    [
      13765,
      '注册问题',
      '如何梳理医用电气设备适用标准？',
      '从基本安全与基本性能两方面整理待核对条款。',
      'GB 9706.1-2020',
    ],
    [
      3555,
      '临床需求',
      '气管插管的型号怎样更容易辨认？',
      '记录不同使用环境下的识别需求。',
      '一次性使用气管插管产品技术要求',
    ],
    [
      5211,
      '临床需求',
      '同品种对比缺少哪些证据？',
      '按适用范围、结构组成和性能差异列出证据缺口。',
      '医疗器械临床评价技术指导原则',
    ],
    [
      3274,
      '风险线索',
      '呼吸管路使用中有哪些连接风险？',
      '按使用环节整理风险线索和待核实事项。',
      '一次性使用呼吸管路综述资料',
    ],
    [
      1668,
      '产品改进',
      '如何简化设备维护记录？',
      '从设备状态提示和追溯记录中寻找改进机会。',
      '软式内镜清洗消毒机综述资料',
    ],
  ],
  FDA: [
    [
      11651,
      '注册问题',
      '软件变更后是否要提交新的 510(k)？',
      '逐项记录变更内容、预期用途和验证证据。',
      '何时为现有器械软件变更申报 510(k)',
    ],
    [
      11530,
      '产品改进',
      '如何验证生产和质量体系中的软件？',
      '列出关键功能、使用风险和已有测试记录。',
      '计算机软件保证指南',
    ],
    [
      12675,
      '临床需求',
      'IDE 临床试验需要记录哪些偏差？',
      '从试验案例中整理偏差情形及后续措施。',
      'IDE 临床试验案例',
    ],
    [
      12316,
      '风险线索',
      '如何追踪召回产品的处置情况？',
      '记录受影响的批次、客户通知和回收进展。',
      '产品召回行业指南',
    ],
  ],
  EU: [
    [
      13198,
      '注册问题',
      '应如何判断软件在 MDR 或 IVDR 下的分类？',
      '列出预期用途、输入数据和输出对临床决策的影响。',
      '软件定性和分类指南',
    ],
    [
      13163,
      '产品改进',
      '如何验证医用软件的临床性能？',
      '把每项性能主张对应到现有临床证据。',
      '医疗器械软件临床评价与性能评价指南',
    ],
    [
      13107,
      '临床需求',
      'PMCF 计划应跟踪哪些产品风险？',
      '整理证据缺口、随访对象及观察终点。',
      '上市后临床跟踪计划模板',
    ],
    [
      13137,
      '风险线索',
      '如何判断投诉是否涉及严重事件？',
      '对照警戒术语，记录事件经过和潜在后果。',
      'MDR 警戒术语和概念问答',
    ],
  ],
  OTHER: [
    [
      40479,
      '产品改进',
      '电动病床的护栏，单手能否可靠锁定？',
      '把护理人员在床旁的操作步骤，转成可验证的设计输入。',
      '电动病床产品技术要求',
    ],
    [
      17116,
      '注册问题',
      '产品分类应考虑哪些风险因素？',
      '列出使用部位、接触时间和预期用途。',
      '医疗器械分类原则',
    ],
    [
      16521,
      '临床需求',
      '现有临床证据覆盖了哪些人群？',
      '按人群、适应证和终点整理缺口。',
      '医疗器械临床评价',
    ],
    [
      17126,
      '风险线索',
      '如何建立上市后监测记录？',
      '整理投诉来源、事件类型和跟踪结果。',
      '医疗器械上市后监测',
    ],
  ],
}
function suggestion([doc, kind, title, body, name]) {
  return {
    id: 'source-' + doc,
    kind,
    title,
    body,
    source: { id: doc, name },
    suggestion: true,
    photo: [40479, 1507, 1983, 3555, 3274, 1668].includes(doc) ? doc : null,
  }
}
export function newIdea(data = {}) {
  const { kind = '临床需求', title = '', body = '', source, photo } = data
  return {
    id: crypto.randomUUID(),
    type: 'idea',
    kind,
    title,
    body,
    stage: categories[kind][0],
    project: '',
    status: '待评估',
    tags: '',
    files: [],
    source,
    photo,
    created: new Date().toLocaleDateString('sv-SE'),
  }
}
function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      resolve({
        id: crypto.randomUUID(),
        name: file.name,
        base64: reader.result.split(',')[1],
      })
    reader.onerror = () => reject(Error('读取附件失败'))
    reader.readAsDataURL(file)
  })
}
async function addFiles(files) {
  if (Array.from(files).reduce((n, f) => n + f.size, 0) > 8000000)
    throw Error('本次添加的附件合计请控制在 8 MB 以内')
  return Promise.all(Array.from(files).map(readFile))
}
function splitNote(text) {
  const [title, ...body] = text.trim().split('\n')
  return {
    title: /^https?:\/\//.test(title)
      ? '网页线索 · ' + title.split('/')[2]
      : title.slice(0, 80),
    body: [/^https?:\/\//.test(title) ? title : title.slice(80), ...body]
      .join('\n')
      .trim(),
  }
}
function Intro({
  ideas,
  save,
  ask,
  reset,
  projects,
  status,
  showStatus,
  market,
  changeMarket,
  captures,
}) {
  const capture =
    market === 'NMPA'
      ? 'capture'
      : 'capture-' + (market === 'ALL' ? 'OTHER' : market)
  const [note, set] = useState(sessionStorage.getItem(capture) || ''),
    [kind, choose] = useState(captures[market]?.kind || '临床需求'),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [focused, focus] = useState(false),
    [files, attach] = useState(captures[market]?.files || []),
    [project, link] = useState(captures[market]?.project || '')
  React.useEffect(() => {
    captures[market] = { files, kind, project }
  }, [files, kind, project, market, captures])
  const picker = useRef(),
    today = new Date(),
    expanded = focused || !!note || !!files.length
  const change = (value) => {
    set(value)
    sessionStorage.setItem(capture, value)
  }
  async function drop(list) {
    try {
      const next = await addFiles(list)
      if (
        [...files, ...next].reduce((n, f) => n + f.base64.length, 0) > 10700000
      )
        throw Error('附件合计请控制在 8 MB 以内')
      attach([...files, ...next])
      fail('')
    } catch (e) {
      fail(e.message)
    }
  }
  async function submit(analyze) {
    if (busy || (!note.trim() && !files.length)) return
    wait(true)
    fail('')
    try {
      const item = await save({
        ...newIdea({ kind, ...splitNote(note || files[0].name) }),
        files,
        project,
      })
      change('')
      delete captures[market]
      attach([])
      focus(false)
      reset()
      if (analyze) ask(item)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section
      className="md-hero"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="row between region-date">
        <p className="md-hero-date">
          {today.getFullYear()} · {today.getMonth() + 1} 月 {today.getDate()} 日
          · 周{'日一二三四五六'[today.getDay()]}
        </p>
        <MarketSwitch market={market} changeMarket={changeMarket} />
      </div>
      <h1 className="md-hero-line">
        <b>需求与问题</b>
      </h1>
      <div className="record-counts">
        {['待评估', '跟进中', '已落实'].map((label) => (
          <button
            key={label}
            aria-pressed={status === label}
            onClick={() => showStatus(status === label ? '' : label)}
          >
            {label}{' '}
            <b>
              {ideas.filter((i) => !i.archived && i.status === label).length}
            </b>
          </button>
        ))}
      </div>
      <form
        className={'md-hero-composer ' + (expanded ? 'is-expanded' : '')}
        onFocus={() => focus(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) focus(false)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          drop(e.dataTransfer.files)
        }}
        onSubmit={(e) => {
          e.preventDefault()
          submit(false)
        }}
      >
        <div className="md-hero-row">
          <button
            type="button"
            className="md-hero-plus"
            title="添加附件"
            onClick={() => picker.current.click()}
          >
            {expanded ? <Paperclip size={16} /> : <Sparkles size={16} />}
          </button>
          <input
            type="file"
            hidden
            multiple
            ref={picker}
            onChange={(e) => {
              drop(e.target.files)
              e.target.value = ''
            }}
          />
          <textarea
            aria-label="记录需求或问题"
            rows={expanded ? 3 : 1}
            placeholder="记录临床需求、改进建议，或拖入附件…"
            value={note}
            disabled={busy}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.key !== 'Enter' || e.shiftKey)
                return
              e.preventDefault()
              submit(e.metaKey || e.ctrlKey)
            }}
          />
          <button
            type="submit"
            className="md-send"
            aria-label="保存记录"
            disabled={busy || (!note.trim() && !files.length)}
          >
            <ArrowUp size={17} />
          </button>
        </div>
        {files.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => attach(files.filter((t) => t.id !== f.id))}
          >
            {f.name} ×
          </button>
        ))}
        {expanded && (
          <div className="md-hero-bar">
            <div className="md-hero-picks">
              <select
                aria-label="记录类型"
                value={kind}
                onChange={(e) => choose(e.target.value)}
              >
                {Object.keys(categories).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <select
                aria-label="关联项目"
                value={project}
                onChange={(e) => link(e.target.value)}
              >
                <option value="">未关联项目</option>
                {projects.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md-hero-btns">
              <button
                disabled={busy || (!note.trim() && !files.length)}
                className="md-hero-quiet"
              >
                保存
              </button>
              <button
                type="button"
                disabled={busy || !note.trim()}
                className="md-hero-go"
                onClick={() => submit(true)}
              >
                <Sparkles size={12} />
                交给助手
              </button>
            </div>
          </div>
        )}
      </form>
      {error && <p className="warning">{error}</p>}
    </section>
  )
}
function Card({ idea, ideate }) {
  const [failedPhoto, setFailedPhoto] = useState(null)
  return (
    <button className="md-card" onClick={() => ideate(idea)}>
      {idea.photo && idea.photo !== failedPhoto && (
        <img
          draggable={false}
          src={'/illustration?id=' + idea.photo}
          onError={() => setFailedPhoto(idea.photo)}
          alt={idea.source?.name || ''}
        />
      )}
      <div className="md-card-note">
        <h3>
          {idea.star && '★ '}
          {idea.title}
        </h3>
        {idea.body && <p>{idea.body}</p>}
      </div>
      <div className="md-card-foot">
        <i style={{ background: categories[idea.kind][2] }} />
        {idea.kind}
        {idea.files?.length > 0 && (
          <>
            <Paperclip size={11} />
            {idea.files.length}
          </>
        )}
        <span className="grow" />
        {idea.suggestion
          ? '知库示例 ↗'
          : idea.archived
            ? '已归档'
            : idea.status}
      </div>
    </button>
  )
}
function Scatter({ items, ideate, children, market }) {
  const positionKey =
    market === 'NMPA' ? 'idea-positions' : 'idea-positions-' + market
  const [scale, zoom] = useState(1),
    [offset, move] = useState({ x: 0, y: 0 }),
    [positions, place] = useState(() =>
      JSON.parse(localStorage.getItem(positionKey) || '{}'),
    )
  const drag = useRef(null),
    suppress = useRef(false)
  function start(e) {
    if (e.button !== 0) return
    const card = e.target.closest('[data-card]'),
      id = card?.dataset.card
    drag.current = {
      id,
      x: e.clientX,
      y: e.clientY,
      origin: card
        ? { x: parseFloat(card.style.left), y: parseFloat(card.style.top) }
        : offset,
    }
    suppress.current = false
  }
  function update(e) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!suppress.current && Math.hypot(dx, dy) < 5) return
    suppress.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    if (d.id)
      place((old) => ({
        ...old,
        [d.id]: { x: d.origin.x + dx / scale, y: d.origin.y + dy / scale },
      }))
    else move({ x: d.origin.x + dx, y: d.origin.y + dy })
  }
  function end() {
    if (drag.current?.id)
      localStorage.setItem(positionKey, JSON.stringify(positions))
    drag.current = null
  }
  function reset() {
    zoom(1)
    move({ x: 0, y: 0 })
    place({})
    localStorage.removeItem(positionKey)
  }
  return (
    <>
      <div
        className="md-stage"
        style={{
          '--grid-size': 28 * scale + 'px',
          '--grid-x': offset.x + 'px',
          '--grid-y': offset.y + 'px',
        }}
        onClickCapture={(e) => {
          if (suppress.current && e.detail) {
            e.stopPropagation()
            suppress.current = false
          }
        }}
        onPointerDown={start}
        onPointerMove={update}
        onPointerUp={end}
        onPointerCancel={end}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey)
            zoom((z) => Math.min(1.6, Math.max(0.4, z - e.deltaY * 0.005)))
          else move((v) => ({ x: v.x - e.deltaX, y: v.y - e.deltaY }))
        }}
      >
        <div
          className="md-world"
          style={{
            transform:
              'translate(' +
              offset.x +
              'px,' +
              offset.y +
              'px) scale(' +
              scale +
              ')',
          }}
        >
          {children}
          {items.map((idea, i) => {
            const side = i % 2 ? 1 : -1,
              n = Math.floor(i / 2),
              col = n % 3
            const pos = positions[idea.id] || {
              x: side * (col === 2 ? 155 : 410),
              y: Math.floor(n / 3) * 585 + [-144, 145, 329][col],
            }
            return (
              <div
                key={idea.id}
                data-card={idea.id}
                className="md-node"
                style={{
                  left: pos.x,
                  top: pos.y,
                  '--r': side * 3 + 'deg',
                }}
              >
                <Card idea={idea} ideate={ideate} />
              </div>
            )
          })}
        </div>
      </div>
      <div className="md-toolrow md-toolrow-right">
        <button
          className="md-icon-btn"
          title="缩小"
          onClick={() => zoom(Math.max(0.4, scale - 0.1))}
        >
          <Minus size={15} />
        </button>
        <button onClick={() => zoom(1)}>{Math.round(scale * 100)}%</button>
        <button
          className="md-icon-btn"
          title="放大"
          onClick={() => zoom(Math.min(1.6, scale + 0.1))}
        >
          <Plus size={15} />
        </button>
        <button className="md-icon-btn" title="重置布局" onClick={reset}>
          <Maximize size={14} />
        </button>
      </div>
    </>
  )
}
export function Ideas(props) {
  const { ideas, ideate, projects } = props
  const [mode, switchTo] = useState(
      localStorage.getItem('idea-mode') || '卡片',
    ),
    [q, search] = useState(''),
    [kind, filter] = useState('全部'),
    [status, setStatus] = useState(''),
    [pool, scope] = useState('全部来源')
  const reset = () => {
    setStatus('')
    search('')
    filter('全部')
    scope('全部来源')
    switchTo('卡片')
    localStorage.setItem('idea-mode', '卡片')
    document.querySelector('.md-wall-scroll')?.scrollTo(0, 0)
  }
  const showStatus = (value) => {
    reset()
    setStatus(value)
    if (value) scope('我的记录')
  }
  const mine = ideas
    .filter((t) => !!t.archived === (pool === '归档'))
    .sort(
      (a, b) =>
        Number(!!b.star) - Number(!!a.star) || b.stamp.localeCompare(a.stamp),
    )
  const source = (
    props.market === 'ALL'
      ? Object.values(prompts).flat()
      : prompts[props.market]
  )
    .map((row) => {
      const item = suggestion(row)
      if (!props.stats.fixed) return { ...item, source: null, photo: null }
      return item
    })
    .filter(
      (t) =>
        !ideas.some((i) =>
          t.source ? i.source?.id === t.source.id : i.title === t.title,
        ),
    )
  const items = (
    pool === '知库示例'
      ? source
      : pool === '全部来源'
        ? [...mine, ...source]
        : mine
  ).filter(
    (t) =>
      (!status || t.status === status) &&
      (kind === '全部' || kind === t.kind) &&
      [
        t.title,
        t.body,
        t.tags,
        t.source?.name,
        projects.find((p) => p.id === t.project)?.name,
        t.stage,
        t.status,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  const hero = (
    <Intro {...props} reset={reset} status={status} showStatus={showStatus} />
  )
  return (
    <div className="md-home">
      {mode === '画布' ? (
        <Scatter items={items} ideate={ideate} market={props.market}>
          {hero}
        </Scatter>
      ) : (
        <div className="md-wall-scroll">
          {hero}
          <div className="md-wall">
            {items.map((idea) => (
              <div key={idea.id} className="md-wall-cell">
                <Card idea={idea} ideate={ideate} />
              </div>
            ))}
          </div>
        </div>
      )}
      {!items.length && (
        <div className="idea-empty">
          {pool === '归档' ? '还没有归档记录' : '没有匹配的记录'}{' '}
          <button className="link" onClick={reset}>
            查看全部
          </button>
        </div>
      )}
      <div className="md-dockbar" role="toolbar" aria-label="需求与问题视图">
        <div className="md-seg">
          {[
            ['画布', ScatterChart],
            ['卡片', LayoutGrid],
          ].map(([label, Icon]) => (
            <button
              className={mode === label ? 'is-on' : ''}
              key={label}
              title={label}
              onClick={() => {
                localStorage.setItem('idea-mode', label)
                switchTo(label)
              }}
            >
              <Icon size={15} />
            </button>
          ))}
        </div>
        <span className="md-dockbar-sep" />
        <div className="md-chips">
          {['全部', ...Object.keys(categories)].map((k) => (
            <button
              key={k}
              className={kind === k ? 'is-on' : ''}
              onClick={() => filter(k)}
            >
              {k}
            </button>
          ))}
        </div>
        <select
          aria-label="记录来源"
          value={pool}
          onChange={(e) => {
            setStatus('')
            scope(e.target.value)
          }}
        >
          {['全部来源', '我的记录', '知库示例', '归档'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <label className="idea-search">
          <Search size={14} />
          <input
            type="search"
            placeholder="搜索记录"
            aria-label="搜索需求与问题"
            value={q}
            onChange={(e) => {
              search(e.target.value)
              switchTo('卡片')
            }}
          />
        </label>
        <button
          className="md-round is-primary"
          title="新增需求或问题"
          onClick={() => ideate()}
        >
          <Plus size={19} />
        </button>
      </div>
    </div>
  )
}
export function IdeaEditor({
  market,
  initial,
  projects,
  save,
  close,
  open,
  ask,
  edit,
  project,
}) {
  const [item, set] = useState(() =>
      initial?.rev ? initial : newIdea(initial),
    ),
    [query, search] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [dirty, change] = useState(false)
  const [result] = useData('search', { market, q: query, limit: 4 })
  const put = (fields) => {
    set((old) => ({ ...old, ...fields }))
    change(true)
    fail('')
  }
  async function commit(action, extra = {}) {
    if (!item.title.trim() || busy) return
    wait(true)
    try {
      const r = await save({ ...item, ...extra })
      set(r)
      change(false)
      close()
      action?.(r)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  const form = forms.find((f) => f.title === categories[item.kind][1])
  const makeDraft = (r) => {
    const d = blank(form, r.project)
    d.title = r.title + ' · ' + form.title
    d.notes = [r.body, r.source?.name].filter(Boolean).join('\n')
    d.rows[0][
      r.kind === '产品改进'
        ? 2
        : r.kind === '注册问题'
          ? 1
          : r.kind === '风险线索'
            ? 1
            : 0
    ] = r.title
    edit(d)
  }
  return (
    <Modal
      title={
        initial?.suggestion
          ? '根据知库示例新建记录'
          : item.rev
            ? '编辑需求或问题'
            : '新增需求或问题'
      }
      close={() => {
        if (!dirty || confirm('放弃未保存的修改？')) close()
      }}
    >
      <fieldset className="idea-form" disabled={busy}>
        <input
          type="text"
          aria-label="记录标题"
          autoFocus
          placeholder="简述需求或问题"
          value={item.title}
          onChange={(e) => put({ title: e.target.value })}
        />
        <textarea
          rows={5}
          aria-label="记录详情"
          placeholder="记录使用场景、问题、证据和下一步…"
          value={item.body}
          onChange={(e) => put({ body: e.target.value })}
        />
        <div className="formgrid">
          {[
            ['kind', '类型', Object.keys(categories)],
            ['stage', '阶段', Object.keys(pages)],
            ['status', '进展', ['待评估', '跟进中', '已落实']],
          ].map(([key, label, options]) => (
            <label key={key}>
              {label}
              <select
                value={item[key]}
                onChange={(e) =>
                  put({
                    [key]: e.target.value,
                    ...(key === 'kind'
                      ? { stage: categories[e.target.value][0] }
                      : {}),
                  })
                }
              >
                {options.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            所属项目
            <select
              aria-label="所属项目"
              value={item.project}
              onChange={(e) =>
                put({ project: e.target.value, unlinked: !e.target.value })
              }
            >
              <option value="">未关联</option>
              {projects.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            标签
            <input
              placeholder="如 可用性、用户反馈"
              value={item.tags}
              onChange={(e) => put({ tags: e.target.value })}
            />
          </label>
          <label>
            本机附件
            <input
              type="file"
              multiple
              onChange={async (e) => {
                const list = Array.from(e.target.files)
                e.target.value = ''
                try {
                  wait(true)
                  put({ files: [...item.files, ...(await addFiles(list))] })
                } catch (e) {
                  fail(e.message)
                } finally {
                  wait(false)
                }
              }}
            />
          </label>
        </div>
        {item.body
          .match(/https?:\/\/[^\s<>]+/g)
          ?.slice(0, 5)
          .map((url, n) => (
            <a
              className="link"
              key={n}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {url} ↗
            </a>
          ))}
        {item.files.map((f) => (
          <div key={f.id} className="row">
            {f.base64 ? (
              f.name
            ) : (
              <a className="link" download href={'/attachment?id=' + f.id}>
                {f.name}
              </a>
            )}
            <button
              aria-label="移除附件"
              onClick={() =>
                put({ files: item.files.filter((t) => t.id !== f.id) })
              }
            >
              <X size={14} />
            </button>
          </div>
        ))}
        {item.source ? (
          <div className="row">
            <FileText size={16} />
            <button className="link grow" onClick={() => open(item.source.id)}>
              {item.source.name} ↗
            </button>
            <button onClick={() => put({ source: null, photo: null })}>
              移除关联
            </button>
          </div>
        ) : (
          <>
            <SearchBox
              placeholder="输入文件名，关联一份知库资料"
              value={query}
              set={search}
            />
            {query &&
              result?.rows.map((d) => (
                <button
                  className="link"
                  key={d.id}
                  onClick={() => {
                    put({ source: { id: d.id, name: d.name } })
                    search('')
                  }}
                >
                  {d.name}
                </button>
              ))}
          </>
        )}
        <div className="row mt">
          <button
            className="md-icon-btn"
            title="置顶"
            onClick={() => put({ star: !item.star })}
          >
            <Star size={17} fill={item.star ? 'currentColor' : 'none'} />
          </button>
          {item.rev && (
            <button
              className="md-btn is-small"
              onClick={() => commit(null, { archived: !item.archived })}
            >
              {item.archived ? <RotateCcw size={13} /> : <Archive size={13} />}
              {item.archived ? '恢复' : '归档'}
            </button>
          )}
          <span className="grow" />
          {error && <span className="warning">{error}</span>}
        </div>
        <div className="row end">
          <button
            className="md-btn"
            disabled={!item.title.trim()}
            onClick={() => commit((r) => ask(r))}
          >
            <Sparkles size={15} />
            交给助手
          </button>
          <button
            className="md-btn"
            disabled={!item.title.trim()}
            onClick={() => commit(makeDraft)}
          >
            转为{form.title}
          </button>
          {!item.project && (
            <button
              className="md-btn"
              disabled={!item.title.trim()}
              onClick={() => commit((r) => project(undefined, r))}
            >
              转为项目
            </button>
          )}
          <button
            className="md-btn is-primary"
            disabled={!item.title.trim()}
            onClick={() => commit()}
          >
            {item.rev ? '保存修改' : '保存记录'}
          </button>
        </div>
      </fieldset>
    </Modal>
  )
}
