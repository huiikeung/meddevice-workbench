import React, { useEffect, useState, useRef } from 'react'
import {
  FolderPlus,
  RefreshCw,
  FolderOpen,
  Landmark,
  Building2,
  ChevronRight,
  HardDrive,
  UserRound,
} from 'lucide-react'
import { api, fmt, regions } from './common.jsx'
import { FolderActions } from './classification.jsx'
import { markets } from './regulatory-links.js'

export function useCollection() {
  const [data, set] = useState({
    folders: [],
    counts: {},
    kinds: [],
    sources: {},
  })
  const [error, fail] = useState('')
  const sequence = useRef(0)
  const pending = useRef(0)
  async function load(action) {
    if (!action && pending.current) return
    if (action) pending.current++
    const id = ++sequence.current
    try {
      const next = await api('collection', {}, action)
      if (id === sequence.current) {
        set(next)
        fail('')
      }
      return next
    } catch (e) {
      if (id === sequence.current) fail(e.message)
      if (action) throw e
    } finally {
      if (action) pending.current--
    }
  }
  useEffect(() => {
    load()
    const refresh = () => load()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  useEffect(() => {
    const timer = setInterval(
      () => load(),
      data.scanning
        ? 750
        : data.updating
          ? 1800
          : data.pdf?.active && data.pdf?.total
            ? 5500
            : 15000,
    )
    return () => clearInterval(timer)
  }, [data.scanning, data.updating, data.pdf?.active, data.pdf?.total])
  return { ...data, load, error }
}
const time = (s) => (s ? s.replace('T', ' ').slice(0, 16) : '等待首次同步')
const scopes = {
  personal: {
    label: '个人资料',
    icon: UserRound,
    hint: '选择个人文档、项目资料或已挂载的云盘目录。',
  },
  enterprise: {
    label: '企业资料',
    icon: Building2,
    hint: '选择有访问权限的共享盘或企业同步目录。',
  },
}
function FolderSection(props) {
  const { scope, collection: c, go, run, busy, stats } = props
  const { label, icon: Icon, hint } = scopes[scope]
  const [path, change] = useState('')
  const legacy = scope === 'personal' && !c.detached && stats.fixed > 0
  const folders = c.folders.filter((f) => f.scope === scope)
  const total = (c.counts[scope] || 0) + (legacy ? stats.fixed : 0)
  const choose = async (action) => {
    if (await run(action, { path, scope })) change('')
  }
  return (
    <section className={'md-tile kb-folders ' + scope}>
      <div className="row">
        <span className="kb-symbol">
          <Icon size={18} />
        </span>
        <div className="grow">
          <h2>{label}</h2>
          <small>
            {fmt(total)} 份 · {folders.length + Number(legacy)} 个目录
          </small>
        </div>
        <button
          className="md-btn is-primary"
          disabled={busy || c.scanning}
          aria-label={'选择' + label + '文件夹'}
          onClick={() => choose('choose')}
        >
          <FolderPlus size={15} />
          选择文件夹
        </button>
      </div>
      <p>{hint}</p>
      <details className="kb-path">
        <summary>粘贴文件夹路径</summary>
        <form
          className="row mt"
          onSubmit={(e) => {
            e.preventDefault()
            choose('add')
          }}
        >
          <input
            className="grow"
            aria-label={label + '路径'}
            value={path}
            onChange={(e) => change(e.target.value)}
            placeholder="文件夹完整路径"
          />
          <button
            className="md-btn"
            disabled={busy || c.scanning || !path.trim()}
          >
            添加目录
          </button>
        </form>
      </details>
      {folders.map((f) => {
        const name = f.path.split('/').pop()
        const browse = (region) =>
          go(
            '全库',
            '',
            { origin: scope === 'personal' ? 'mine' : scope, folder: f.id },
            region,
          )
        return (
          <div className="folder-line" key={f.id}>
            <div className="row">
              <FolderOpen size={16} />
              <b className="grow">{name}</b>
              <small>
                {fmt(f.total)} 份 · {fmt(f.readable)} 份阅读稿
              </small>
            </div>
            <small className="kb-location">{f.path}</small>
            <div className="row kb-counts">
              {Object.entries(markets).map(([m, title]) =>
                f.regions[m] ? (
                  <button className="md-pill" key={m} onClick={() => browse(m)}>
                    {title} · {fmt(f.regions[m])}
                  </button>
                ) : null,
              )}
            </div>
            {f.note && <small className="warning">{f.note}</small>}
            <FolderActions
              {...props}
              folder={f.id}
              total={f.total}
              pending={f.pending}
              info={time(f.checked)}
              browse={() => browse('ALL')}
            />
          </div>
        )
      })}
      {legacy && (
        <div className="folder-line">
          <div className="row">
            <FolderOpen size={16} />
            <b className="grow">
              {c.legacyPath?.split('/').pop() || '原有知库'}
            </b>
            <small>{fmt(stats.fixed)} 份 · 存量索引</small>
          </div>
          <small className="kb-location">{c.legacyPath}</small>
          <FolderActions
            {...props}
            folder="fixed"
            total={stats.fixed}
            pending={c.legacyPending}
            info={'已合并 ' + fmt(stats.merged || 0) + ' 条重复记录'}
            browse={() => go('全库', '', '固定知库', 'ALL')}
          />
        </div>
      )}
    </section>
  )
}
export function SourceManager(props) {
  const { collection: c, go } = props
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function run(action, args = {}) {
    wait(true)
    fail('')
    try {
      await c.load({ action, ...args })
      return true
    } catch (e) {
      fail(e.message)
      return false
    } finally {
      wait(false)
    }
  }
  return (
    <div className="page">
      <div className="source-manager">
        <div className="row intro">
          <div className="grow">
            <h1>知识库管理</h1>
            <p>
              新目录每分钟检查一次。用 AI
              自动分类可整理命名不规范的文件，原件保存在原处。
            </p>
          </div>
          {!!c.folders.length && (
            <button
              className="md-btn"
              disabled={busy || c.scanning}
              onClick={() => run('folders')}
            >
              <RefreshCw size={15} />
              {c.scanning ? '正在归类…' : '扫描全部目录'}
            </button>
          )}
        </div>
        {(error || c.error) && (
          <p className="warning" role="alert">
            {error || c.error}
          </p>
        )}
        <div className="kb-grid">
          {Object.keys(scopes).map((scope) => (
            <FolderSection
              key={scope}
              {...props}
              scope={scope}
              run={run}
              busy={busy}
            />
          ))}
        </div>
        <section className="md-tile kb-public">
          <div className="row">
            <span className="kb-symbol">
              <Landmark size={18} />
            </span>
            <div className="grow">
              <h2>公共知识库</h2>
              <small>
                {c.checked
                  ? '上次检查 ' + time(c.checked)
                  : '内置官方目录 · ' + fmt(c.counts.official || 0) + ' 条'}
              </small>
            </div>
            <label className="check">
              <input
                type="checkbox"
                disabled={busy}
                checked={!!c.enabled}
                onChange={(e) => run('auto', { enabled: e.target.checked })}
              />
              每天 {c.dailyHour ?? 8}:00 自动检查
            </label>
            <button
              className="md-btn"
              disabled={busy || c.updating}
              onClick={() => run('official')}
            >
              <RefreshCw size={14} />
              {c.updating ? '正在检查…' : '立即检查'}
            </button>
          </div>
          <div className="kb-public-list">
            {Object.entries(markets).map(([code, label]) => (
              <button key={code} onClick={() => go('法规动态', '', code)}>
                <b>{label}</b>
                <span className="grow" />
                <small>{fmt(c.public?.[code] || 0)} 条索引</small>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
          {c.note && <small>{c.note}</small>}
          <div className="row kb-controls">
            <small className="grow">
              表单按监管地区提供，可填写、保存和导出。
            </small>
            <button className="link" onClick={() => go('模板')}>
              打开模板中心 →
            </button>
          </div>
        </section>
        {!!c.pdf?.total && (
          <section className="md-tile pdf-progress">
            <div className="row">
              <h3 className="grow">扫描件转 Markdown</h3>
              <span>
                {fmt(c.pdf.done)} / {fmt(c.pdf.total)} 份
              </span>
              {c.pdf.done + c.pdf.failed < c.pdf.total && (
                <button
                  className="md-btn is-small"
                  disabled={busy}
                  onClick={() =>
                    run('pdf', { operation: c.pdf.active ? 'pause' : 'resume' })
                  }
                >
                  {c.pdf.active ? '暂停' : '继续识别'}
                </button>
              )}
            </div>
            <progress value={c.pdf.done} max={c.pdf.total || 1} />
            <small>
              MinerU · PaddleOCR-VL-1.8-8bit{' · '}
              {c.pdf.active
                ? c.pdf.current
                  ? '已处理 ' +
                    c.pdf.current.page +
                    ' / ' +
                    c.pdf.current.total +
                    ' 页'
                  : c.pdf.done + c.pdf.failed === c.pdf.total
                    ? '队列已处理'
                    : '准备识别'
                : '已暂停'}
            </small>
            {c.pdf.current && <small>{c.pdf.current.name}</small>}
            {c.pdf.error && <small className="warning">{c.pdf.error}</small>}
            {c.pdf.review > 0 && (
              <button className="link" onClick={() => go('全库', '', '待核对')}>
                查看 {fmt(c.pdf.review)} 份待核对文件 →
              </button>
            )}
            {c.pdf.failed > 0 && (
              <button
                className="link"
                onClick={() => run('pdf', { operation: 'retry' })}
              >
                重试 {c.pdf.failed} 份失败文件
              </button>
            )}
          </section>
        )}

        <div className="kb-foot">
          <HardDrive size={15} />
          <span>本机数据目录　{c.dataPath}</span>
        </div>
      </div>
    </div>
  )
}
export function OriginBar({
  market,
  filter,
  put,
  collection: c,
  manage,
  reg,
  go,
  stats,
  template,
}) {
  const folders = c.folders.filter((f) =>
    ['mine', 'fixed'].includes(filter.origin)
      ? f.scope === 'personal'
      : f.scope === filter.origin,
  )
  return (
    <div className="row origin-bar">
      <span>资料来源</span>
      {[
        ['', '全部资料'],
        ...(!template ? [['official', '公共知识库']] : []),
        ...(stats.fixed || c.folders.some((f) => f.scope === 'personal')
          ? [['mine', '个人资料']]
          : []),
        ...(c.folders.some((f) => f.scope === 'enterprise')
          ? [['enterprise', '企业资料']]
          : []),
      ].map(([key, label]) => (
        <button
          key={key}
          aria-pressed={
            (filter.origin === 'fixed' ? 'mine' : filter.origin || '') === key
          }
          onClick={() =>
            put({
              origin: key,
              source: '',
              folder: '',
              ocr: '',
              officialText: false,
              link: false,
            })
          }
        >
          {label}
        </button>
      ))}
      {['mine', 'fixed', 'enterprise'].includes(filter.origin) &&
        (folders.length > 0 ||
          (filter.origin !== 'enterprise' && stats.fixed > 0)) && (
          <select
            aria-label="文件夹"
            value={filter.origin === 'fixed' ? 'fixed' : filter.folder || ''}
            onChange={(e) => {
              const value = e.target.value
              put({
                origin:
                  value === 'fixed'
                    ? 'fixed'
                    : filter.origin === 'enterprise'
                      ? 'enterprise'
                      : 'mine',
                folder: value === 'fixed' ? '' : value,
                source: '',
                ocr: '',
              })
            }}
          >
            <option value="">全部文件夹</option>
            {filter.origin !== 'enterprise' && stats.fixed > 0 && (
              <option value="fixed">
                {c.legacyPath?.split('/').pop() || '原有知库'}
              </option>
            )}
            {folders.map((f) => (
              <option key={f.id} value={f.id} title={f.path}>
                {folders.some(
                  (other) =>
                    other.id !== f.id &&
                    other.path.split('/').pop() === f.path.split('/').pop(),
                )
                  ? f.path
                  : f.path.split('/').pop()}
              </option>
            ))}
          </select>
        )}
      {reg && markets[market] && (
        <button onClick={() => go('法规动态', filter.q, market)}>
          法规动态 →
        </button>
      )}
      <span className="grow" />
      <button className="md-btn" onClick={manage}>
        <FolderPlus size={15} />
        知识库管理
      </button>
    </div>
  )
}
export function Adjust({ doc, stats, collection }) {
  const [kind, set] = useState(doc.kind),
    [market, changeMarket] = useState(doc.market),
    [stages, change] = useState(
      doc.stage
        .split('|')
        .filter((v) => v !== '' && Number(v) < 10)
        .map(Number),
    ),
    [message, say] = useState('')
  return (
    <details className="adjust">
      <summary>
        调整分类 · {regions[market] || '未指定市场'} · {kind}
      </summary>
      <div className="row mt">
        <select
          aria-label="资料地区"
          value={market}
          onChange={(e) => changeMarket(e.target.value)}
        >
          <option value="OTHER">未指定市场</option>
          {Object.entries(markets).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={kind}
          aria-label="资料类别"
          onChange={(e) => set(e.target.value)}
        >
          {collection.kinds.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        {stats.stages.slice(0, 10).map((s, i) => (
          <label className="check" key={i}>
            <input
              type="checkbox"
              checked={stages.includes(i)}
              onChange={(e) =>
                change(
                  e.target.checked
                    ? [...stages, i]
                    : stages.filter((n) => n !== i),
                )
              }
            />
            {s}
          </label>
        ))}
        <button
          className="md-btn"
          onClick={async () => {
            try {
              await collection.load({
                action: 'classify',
                market,
                id: doc.id,
                kind,
                stages,
              })
              say('已保存')
            } catch (e) {
              say(e.message)
            }
          }}
        >
          保存分类
        </button>
        <small>{message}</small>
      </div>
    </details>
  )
}
