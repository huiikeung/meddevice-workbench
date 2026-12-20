import React, { useState } from 'react'
import {
  useData,
  SearchBox,
  Empty,
  Pager,
  Link,
  Modal,
  Tabs,
  Pill,
  MarketSwitch,
} from './common.jsx'

export function Cases({
  market,
  changeMarket,
  query,
  select,
  stats,
  initialStage,
  compare,
  go,
  manage,
  collection,
}) {
  const [filter, set] = useState({ q: query, year: initialStage || '' }),
    [page, turn] = useState(0),
    [chosen, pick] = useState([])
  const [rows, err] = useData('cases', { ...filter, market })
  const put = (fields) => {
    set({ ...filter, ...fields })
    turn(0)
  }
  const toggle = (c) =>
    pick(
      chosen.some((t) => t.id === c.id)
        ? chosen.filter((t) => t.id !== c.id)
        : [...chosen, c],
    )
  return (
    <div className="page">
      <div className="row intro">
        <div className="grow">
          <div className="row region-heading">
            <h1>审评案例</h1>
            <MarketSwitch
              market={market}
              changeMarket={(next) => changeMarket(next, { q: filter.q })}
            />
          </div>
          <p>器审中心公开技术审评报告 · 选择两份或三份报告，按章节对照原文。</p>
        </div>
        <button className="md-btn" onClick={manage}>
          知识库管理
        </button>
        {['personal', 'enterprise'].map((scope) =>
          (scope === 'personal' && stats.fixed) ||
          collection.folders.some((f) => f.scope === scope) ? (
            <button
              key={scope}
              className="md-btn"
              onClick={() =>
                go('全库', filter.q, {
                  origin: scope === 'personal' ? 'mine' : scope,
                  kind: '申报与开发案例',
                })
              }
            >
              {scope === 'personal' ? '个人资料' : '企业资料'}
            </button>
          ) : null,
        )}
        <button
          className="md-btn is-primary"
          disabled={chosen.length < 2}
          onClick={() => compare(chosen.map((c) => c.id))}
        >
          对比报告（{chosen.length}）
        </button>
      </div>
      <div className="row tools">
        <SearchBox
          value={filter.q}
          set={(q) => put({ q })}
          placeholder="产品、受理号或申请人"
        />
        <label className="check">
          <input
            type="checkbox"
            checked={!!filter.full}
            onChange={(e) => put({ full: e.target.checked })}
          />
          搜正文（每词至少 3 字）
        </label>
        {Object.entries({
          kind: ['全部类别', '医疗器械', '体外诊断试剂'],
          year: ['全部年份', ...stats.years.map((t) => t.year).reverse()],
          form: ['全部申请', '注册', '变更注册'],
        }).map(([key, labels]) => (
          <select
            aria-label={labels[0]}
            value={filter[key] || ''}
            key={key}
            onChange={(e) => put({ [key]: e.target.value })}
          >
            {labels.map((s, i) => (
              <option key={s} value={i ? s : ''}>
                {s}
              </option>
            ))}
          </select>
        ))}
        <button
          className="md-btn"
          onClick={() => {
            set({ q: '' })
            turn(0)
          }}
        >
          重置
        </button>
      </div>
      <div className="row mt">
        <b>{rows?.length ?? '…'} 份报告</b>
        {chosen.map((c) => (
          <button
            key={c.id}
            className="md-pill is-accent"
            onClick={() => toggle(c)}
          >
            {c.name.slice(0, 16)} ×
          </button>
        ))}
      </div>
      <div className="md-tile result">
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>对比</th>
                <th>产品名称 / 类别</th>
                <th>受理号</th>
                <th>申请人</th>
                <th>报告日期</th>
                <th>原件</th>
              </tr>
            </thead>
            <tbody>
              {rows?.slice(page * 30, page * 30 + 30).map((c) => {
                const checked = chosen.some((x) => x.id === c.id)
                return (
                  <tr key={c.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={'选择' + c.name}
                        checked={checked}
                        disabled={!checked && chosen.length >= 3}
                        onChange={() => toggle(c)}
                      />
                    </td>
                    <td className="file">
                      <button
                        onClick={() =>
                          select(c.id, null, filter.full ? filter.q : '')
                        }
                      >
                        {c.name}
                      </button>
                      <small>
                        {c.kind} · {c.grade} · {c.form}
                      </small>
                    </td>
                    <td>{c.ids}</td>
                    <td>{c.applicant}</td>
                    <td className="md-nowrap">{c.date}</td>
                    <td>
                      <Link id={c.doc}>{c.pages} 页</Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!rows?.length && <Empty err={err} loading={!rows} />}
        {rows && (
          <Pager
            total={rows.length}
            page={page}
            set={(v) => {
              turn(v)
              document.querySelector('.page').scrollTop = 0
            }}
          />
        )}
      </div>
    </div>
  )
}
const norm = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
function chunks(r, key, query, page) {
  const all = r.pages.map((text, i) => ({ n: i + 1, text }))
  if (key === '全文') return all
  if (key === '引用页') return all.filter((c) => c.n === page)
  if (key === '命中页') {
    const terms = query.split(/\s+/).map(norm).filter(Boolean)
    return all.filter((c) => terms.some((t) => norm(c.text).includes(t)))
  }
  if (!r.headers[key]) return []
  const [start, pos] = r.headers[key],
    keys = Object.keys(r.headers)
  const [end, stop] = r.headers[keys[keys.indexOf(key) + 1]] || [
    r.opinionEnd + 1,
    0,
  ]
  const result = []
  for (let n = start; n <= Math.min(end, all.length); n++) {
    const chars = Array.from(r.pages[n - 1]),
      text = chars
        .slice(n === start ? pos : 0, n === end ? stop : chars.length)
        .join('')
        .trim()
    if (text) result.push({ n, text })
  }
  return result
}
function Sources({ id, open }) {
  const [page, turn] = useState(0),
    [refs, err] = useData('search', { case: id, page, market: 'NMPA' })
  return (
    <>
      <p className="notice">
        按编号或名称匹配本地文件，具体版次以报告原件为准。
      </p>
      {refs?.rows.map((d) => (
        <p className="ref" key={d.id}>
          <button className="link" onClick={() => open(d.id)}>
            {d.name}
          </button>
          <small className="warning">{d.flag}</small>
        </p>
      ))}
      {!refs?.total ? (
        <Empty err={err} loading={!refs} />
      ) : (
        <Pager total={refs.total} page={page} set={turn} />
      )}
    </>
  )
}
function Column({ id, tab, query, page, open, inspect }) {
  const [r, err] = useData('case', { id })
  if (!r) return <Empty err={err} loading />
  const blocks = chunks(r, tab, query, page)
  return (
    <section className="report">
      <header>
        <h3>{r.name}</h3>
        <small>
          {r.applicant} · {r.ids.join('、')} · {r.date}
        </small>
        <div className="row">
          <button className="link" onClick={() => open(r.doc)}>
            报告 PDF
          </button>
          <button className="link" onClick={() => inspect(r.doc)}>
            专注阅读与收藏 ↗
          </button>
          {r.ocr.length > 0 && <Pill>含 OCR</Pill>}
        </div>
      </header>
      <div className="report-content" key={tab}>
        {tab === '引用资料' ? (
          <Sources id={id} open={open} />
        ) : blocks.length ? (
          blocks.map((b) => (
            <div key={b.n}>
              <Link id={r.doc} page={b.n}>
                第 {b.n} 页
              </Link>
              <p>{b.text}</p>
            </div>
          ))
        ) : (
          <p className="notice">未定位到对应文字，请查看全文或原件。</p>
        )}
      </div>
    </section>
  )
}
export function Reports({ item, open, close, inspect }) {
  const { ids, page, q } = item
  const [tab, show] = useState(page ? '引用页' : q ? '命中页' : '适用范围')
  return (
    <Modal
      title={ids.length > 1 ? '审评报告对比' : '审评报告'}
      close={close}
      wide
    >
      <Tabs
        items={[
          ...(page ? ['引用页'] : []),
          ...(q ? ['命中页'] : []),
          '适用范围',
          '结构组成',
          '型号规格',
          '工作原理',
          '非临床研究',
          '临床评价',
          '受益与风险',
          '审评意见',
          '引用资料',
          '全文',
        ]}
        value={tab}
        set={show}
      />
      <div className="columns">
        {ids.map((id) => (
          <Column
            inspect={inspect}
            key={id}
            id={id}
            tab={tab}
            query={q}
            page={page}
            open={open}
          />
        ))}
      </div>
    </Modal>
  )
}
