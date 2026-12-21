import React, { useEffect, useState } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { markets } from './regulatory-links.js'
import {
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
} from 'lucide-react'
export const fmt = (n) => n.toLocaleString('en-US')
export const standardPage = '药典标准库/标准'
export const regions = { ...markets, ALL: '全部市场' }
export const projectMarkets = {
  NMPA: '中国',
  FDA: '美国',
  EU: '欧盟',
  OTHER: '多市场',
}
export const regionOfProject = (p) =>
  Object.keys(projectMarkets).find((key) => projectMarkets[key] === p.market) ||
  'OTHER'
export function MarketSwitch({ market, changeMarket, official = false }) {
  const label = official ? '发布机构' : '适用市场'
  return (
    <div className="market-switch" role="group" aria-label={label}>
      <span>{label}</span>
      {Object.entries(official ? markets : regions).map(([code, label]) => (
        <button
          key={code}
          type="button"
          aria-pressed={market === code}
          onClick={() => changeMarket(code)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
export const pages = {
  调研: '0,1,2',
  研发: '3',
  验证: '4',
  临床: '5',
  注册: '6',
  生产质量: '7,8',
  上市后: '9',
}
export const names = {
  调研: '市场调研与立项',
  研发: '设计开发与风险管理',
  验证: '验证与确认',
  临床: '临床评价与试验',
  注册: '注册申报与审评',
  生产质量: '生产与质量管理',
  上市后: '上市后管理与变更',
  全库: '全部资料',
  模板: '模板中心',
  案例: '审评案例',
  项目: '我的项目',
  药典标准库: '药典标准库',
  [standardPage]: '标准',
}
export async function api(path, args = {}, body) {
  const query = new URLSearchParams(
    Object.entries(args).filter(
      ([, v]) => v !== undefined && v !== '' && v !== false,
    ),
  )
  const response = await fetch(
    '/api/' + path + '?' + query,
    body
      ? {
          method: 'POST',
          body: JSON.stringify(body),
          headers: { 'Content-Type': 'application/json' },
        }
      : {},
  )
  const data = await response.json()
  if (!response.ok) throw Error(data.error || '加载失败')
  return data
}
export function useData(path, args = {}, retain = false) {
  const key = JSON.stringify(args)
  const [data, set] = useState(),
    [err, error] = useState('')
  useEffect(() => {
    let live = true
    if (!retain) set(undefined)
    error('')
    const timer = setTimeout(
      () =>
        api(path, args)
          .then((v) => {
            if (live) set(v)
          })
          .catch((e) => {
            if (live) error(e.message)
          }),
      args.q ? 180 : 0,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [path, key, retain])
  return [data, err]
}
export function SearchBox({ value, set, placeholder }) {
  return (
    <div className="query">
      <Search size={16} />
      <input
        type="search"
        aria-label="搜索"
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  )
}
export function Pager({ total, page, set, limit = 30 }) {
  return (
    <div className="row end pager">
      <small>共 {fmt(total)} 条</small>
      <button
        className="md-btn is-small"
        disabled={!page}
        onClick={() => set(page - 1)}
      >
        <ChevronLeft size={14} />
        上一页
      </button>
      <span>
        {page + 1} / {Math.max(1, Math.ceil(total / limit))}
      </span>
      <button
        className="md-btn is-small"
        disabled={(page + 1) * limit >= total}
        onClick={() => set(page + 1)}
      >
        下一页
        <ChevronRight size={14} />
      </button>
    </div>
  )
}
export function Link({ id, page, children }) {
  return (
    <a
      className="md-btn is-small"
      target="_blank"
      rel="noopener"
      href={'/original?id=' + id + (page ? '#page=' + page : '')}
    >
      {children}
      <ArrowUpRight size={13} />
    </a>
  )
}
export function Empty({ err, loading }) {
  return (
    <div className="empty">
      {err || (loading ? '正在检索…' : '没有匹配结果，请调整筛选条件。')}
    </div>
  )
}
export function Md({ text }) {
  const rendered = React.useMemo(
    () =>
      DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: true }), {
        ALLOWED_TAGS: [
          'p',
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'table',
          'thead',
          'tbody',
          'th',
          'tr',
          'td',
          'br',
          'em',
          'strong',
          'del',
          'code',
          'pre',
          'blockquote',
          'ul',
          'ol',
          'li',
          'hr',
          'sup',
          'sub',
        ],
        ALLOWED_ATTR: ['colspan', 'rowspan'],
      }),
    [text],
  )
  return (
    <div className="prose" dangerouslySetInnerHTML={{ __html: rendered }} />
  )
}
export function Modal({ title, close, children, wide = false, actions }) {
  return (
    <div className="modal">
      <article className={'sheet ' + (wide ? 'wide' : '')}>
        <div className="row heading">
          <h2 className="grow">{title}</h2>
          {actions}
          <button aria-label="关闭" className="md-icon-btn" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </article>
    </div>
  )
}
export function Tabs({ items, value, set }) {
  return (
    <div className="row tabs">
      {items.map((k) => (
        <button
          key={k}
          className={'md-pill ' + (k === value ? 'is-primary' : '')}
          onClick={() => set(k)}
        >
          {k}
        </button>
      ))}
    </div>
  )
}
export function Pill({ children }) {
  return <span className="badge">{children}</span>
}
