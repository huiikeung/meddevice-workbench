import React, { useState } from 'react'
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableCell,
  TableRow,
  WidthType,
  HeadingLevel,
  ShadingType,
} from 'docx'
import { Plus, Trash2 } from 'lucide-react'
import { projectMarkets, regionOfProject, regions, standardPage } from './common.jsx'
export const forms = [
  [
    '竞品调研表',
    '调研',
    '产品名称|生产企业|预期用途|核心参数|资料来源|差异与机会',
  ],
  ['产品立项评估', '调研', '用户需求|应用场景|现有方案|可行性依据|待确认事项'],
  [
    '分类与注册路径',
    '注册',
    '目标市场|预期用途|分类依据|拟申报路径|证据与待核实项',
  ],
  [
    '设计输入清单',
    '研发',
    '需求编号|需求来源|设计输入|验收准则|验证方法|责任人',
  ],
  [
    '风险分析表',
    '研发',
    '风险编号|危险情况|可能伤害|初始风险|控制措施|验证证据|剩余风险',
  ],
  ['需求追溯矩阵', '研发', '需求编号|设计输出|风险编号|验证报告|确认记录|状态'],
  [
    '设计验证计划',
    '验证',
    '验证项目|依据及版本|样品与条件|判定标准|报告编号|负责人',
  ],
  [
    '临床评价证据表',
    '临床',
    '评价问题|证据来源|研究对象|主要结果|局限性|补充资料',
  ],
  ['同品种对比表', '临床', '对比项目|申报产品|对比产品|差异分析|支持性证据'],
  ['注册资料清单', '注册', '申报章节|文件名称|版本|责任人|状态|缺失资料'],
  [
    '补正回复记录',
    '注册',
    '问题编号|原始意见|原因分析|拟回复与附件|责任人|复核状态',
  ],
  [
    '适用标准清单',
    '标准',
    '标准编号|标准名称|产品适用条款|版本状态|官方来源|核验日期',
  ],
  [
    '设计转换检查表',
    '生产质量',
    '输出文件|关键工序|生产要求|检验记录|问题与处理',
  ],
  [
    '质量整改记录',
    '生产质量',
    '问题描述|原因分析|纠正措施|责任人|期限|效果验证',
  ],
  [
    '上市后反馈记录',
    '上市后',
    '日期|型号与批次|反馈内容|风险评估|处理措施|跟踪结果',
  ],
  [
    '变更影响分析',
    '上市后',
    '变更事项|影响文件|风险影响|补充验证|注册影响|评审意见',
  ],
].map(([title, stage, cols]) => ({ title, stage, cols: cols.split('|') }))
const regionalForms = {
  NMPA: [
    [
      '注册单元划分记录',
      '注册',
      '型号规格|预期用途|结构组成|差异分析|划分依据|拟划分单元',
    ],
    [
      '同品种医疗器械临床评价清单',
      '临床',
      '对比器械|注册证编号|临床数据来源|差异及影响|支持性证据|待补资料',
    ],
  ],
  FDA: [
    [
      '510(k) 实质等同性对比表',
      '注册',
      '对比项|申报器械|对比器械及 K 号|技术差异|安全有效性问题|验证证据',
    ],
    [
      'eSTAR 资料准备清单',
      '注册',
      '申报类型|eSTAR 章节|问题或要求|附件名称|版本|责任人|状态',
    ],
  ],
  EU: [
    [
      'MDR / IVDR 通用安全与性能要求清单',
      '注册',
      '适用法规|附录 I 条款|适用性与理由|符合方法|标准及版本|证据与位置',
    ],
    [
      '上市后临床随访（PMCF）计划表',
      '上市后',
      '待确认问题|随访方法|目标人群|评价指标|时间安排|责任人',
    ],
  ],
}
export function formsFor(market) {
  if (market === 'ALL') return Object.keys(regionalForms).flatMap(formsFor)
  return (regionalForms[market] || []).map(([title, stage, cols]) => ({
    title,
    stage,
    cols: cols.split('|'),
    market,
  }))
}
export function download(name, blob) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name.replace(/[\\/:*?"<>|]/g, '-')
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
const text = (v) =>
  String(v ?? '')
    .replace(/\|/g, '&#124;')
    .replace(/\n/g, '<br>')
function makeTable(cols, rows) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [cols, ...rows].map(
      (cells, i) =>
        new TableRow({
          tableHeader: i === 0,
          children: cells.map(
            (s) =>
              new TableCell({
                width: { size: 100 / cells.length, type: WidthType.PERCENTAGE },
                shading: {
                  type: ShadingType.CLEAR,
                  fill: i === 0 ? 'DAE5F8' : i % 2 ? 'FFFFFF' : 'F5F7FB',
                },
                margins: { top: 90, bottom: 90, left: 100, right: 100 },
                children: String(s)
                  .split('\n')
                  .map(
                    (t) =>
                      new Paragraph({
                        children: [
                          new TextRun({ text: t, bold: !i, size: 21 }),
                        ],
                      }),
                  ),
              }),
          ),
        }),
    ),
  })
}
export async function exportSheet(title, info, cols, rows, fmt) {
  if (fmt === 'Word') {
    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: { orientation: 'landscape' },
              margin: { top: 900, bottom: 900, left: 900, right: 900 },
            },
          },
          children: [
            new Paragraph({ heading: HeadingLevel.HEADING_1, text: title }),
            ...info.map(
              (t) => new Paragraph({ text: t, spacing: { after: 140 } }),
            ),
            makeTable(cols, rows),
          ],
        },
      ],
    })
    download(title + '.docx', await Packer.toBlob(doc))
    return
  }
  const body = [cols, cols.map(() => '---'), ...rows]
    .map((c) => '| ' + c.map(text).join(' | ') + ' |')
    .join('\n')
  download(
    title + '.md',
    new Blob(['# ' + title + '\n\n' + info.join('\n\n') + '\n\n' + body], {
      type: 'text/markdown',
    }),
  )
}
function useUnsavedChanges(dirty) {
  React.useEffect(() => {
    if (!dirty) return
    const ask = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])
}
export function Draft({ initial, projects, save, close, market }) {
  const [d, set] = useState(initial),
    [dirty, change] = useState(false),
    [busy, wait] = useState(false),
    [message, msg] = useState('')
  const put = (next) => {
    set({ ...d, ...next })
    change(true)
    msg('有未保存的修改')
  }
  const update = async () => {
    wait(true)
    try {
      const r = await save(d)
      set(r)
      change(false)
      msg('已保存到本机 · ' + r.stamp.replace('T', ' '))
    } catch (e) {
      msg(e.message)
    } finally {
      wait(false)
    }
  }
  const project = projects.find((p) => p.id === d.project)?.name || '未关联项目'
  const info = [
    '适用地区　' + (regions[d.market || market] || '未指定'),
    '项目　' + project,
    '文件编号　' +
      d.code +
      '　　版本　' +
      d.version +
      '　　编制　' +
      d.author +
      '　　日期　' +
      d.date,
    '备注　' + d.notes,
  ]
  useUnsavedChanges(dirty)
  return (
    <div className="modal">
      <div className="sheet">
        <div className="row">
          <h2>填写模板 · {regions[d.market || market] || '未指定'}</h2>
          <span className="grow muted">{message}</span>
          <button
            className="md-btn"
            onClick={() => {
              if (!dirty || confirm('放弃未保存的修改？')) close()
            }}
          >
            关闭
          </button>
        </div>
        <fieldset disabled={busy}>
          <div className="formgrid">
            {[
              ['title', '文件名称'],
              ['code', '文件编号'],
              ['version', '版本'],
              ['author', '编制人'],
              ['date', '日期'],
            ].map(([id, label]) => (
              <label key={id}>
                {label}
                <input
                  type={id === 'date' ? 'date' : 'text'}
                  value={d[id]}
                  onChange={(e) => put({ [id]: e.target.value })}
                />
              </label>
            ))}
            <label>
              所属项目
              <select
                value={d.project}
                onChange={(e) => put({ project: e.target.value })}
              >
                <option value="">未关联</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="scroll">
            <table className="editable">
              <thead>
                <tr>
                  {d.cols.map((c, j) => (
                    <th key={j}>{c}</th>
                  ))}
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j}>
                        <textarea
                          aria-label={d.cols[j] + (i + 1)}
                          value={v}
                          onChange={(e) =>
                            put({
                              rows: d.rows.map((line, k) =>
                                k === i
                                  ? line.map((t, l) =>
                                      l === j ? e.target.value : t,
                                    )
                                  : line,
                              ),
                            })
                          }
                        />
                      </td>
                    ))}
                    <td>
                      <button
                        aria-label="删除行"
                        disabled={d.rows.length === 1}
                        onClick={() =>
                          put({ rows: d.rows.filter((_, k) => k !== i) })
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="md-btn is-small"
            onClick={() => put({ rows: [...d.rows, d.cols.map(() => '')] })}
          >
            <Plus size={14} />
            增加一行
          </button>
          <label className="note">
            备注
            <textarea
              value={d.notes}
              onChange={(e) => put({ notes: e.target.value })}
            />
          </label>
          <div className="row end">
            {['Markdown', 'Word'].map((t) => (
              <button
                key={t}
                className="md-btn"
                onClick={() => exportSheet(d.title, info, d.cols, d.rows, t)}
              >
                导出 {t}
              </button>
            ))}
            <button
              disabled={!d.title.trim()}
              className="md-btn is-primary"
              onClick={update}
            >
              保存草稿
            </button>
          </div>
        </fieldset>
      </div>
    </div>
  )
}
export function blank(form, project = '') {
  return {
    id: crypto.randomUUID(),
    type: 'draft',
    ...form,
    project,
    date: new Date().toLocaleDateString('sv-SE'),
    author: '',
    version: 'V1.0',
    code: '',
    notes: form.source ? '表头来源　' + form.source : '',
    rows: [1, 2, 3].map(() => form.cols.map(() => '')),
  }
}
const actions = [
  ['调研', '整理用户需求与竞品资料', '竞品调研表'],
  ['注册', '明确产品分类和申报路径', '分类与注册路径'],
  ['研发', '定义预期用途与设计指标', '设计输入清单'],
  ['研发', '评估危害与控制措施', '风险分析表'],
  ['验证', '制定验证与确认计划', '设计验证计划'],
  ['临床', '论证评价路径与证据充分性', '临床评价证据表'],
  ['注册', '核对申报资料与证据缺口', '注册资料清单'],
  ['生产质量', '评审设计转换与放行条件', '设计转换检查表'],
  ['上市后', '跟踪投诉、不良事件与变更', '上市后反馈记录'],
]
const features = {
  有源: ['验证', '评估电气安全及电磁兼容要求', '9706'],
  含软件: [
    '研发',
    '评估软件生命周期与网络安全资料',
    '医疗器械软件注册审查指导原则',
  ],
  人体接触: ['验证', '确认接触部位、时长与生物学评价范围', '16886.1'],
  无菌提供: ['生产质量', '评估灭菌、包装完整性及货架有效期', '灭菌'],
  体外诊断: ['临床', '核对分析性能和临床评价证据', '体外诊断试剂临床'],
}
export function Project({
  market,
  initial,
  save,
  close,
  go,
  fill,
  docs,
  drafts,
  idea,
}) {
  const [p, set] = useState(
    initial || {
      id: crypto.randomUUID(),
      name: idea?.title || '',
      purpose: idea?.body || '',
      sourceIdea: idea?.id,
      model: '',
      market: projectMarkets[market] || '多市场',
      features: [],
      type: 'project',
      done: {},
      refs: [],
    },
  )
  const [status, msg] = useState(''),
    [dirty, change] = useState(false),
    [busy, wait] = useState(false)
  const put = (next) => {
    set({ ...p, ...next })
    change(true)
    msg('有未保存的修改')
  }
  useUnsavedChanges(dirty)
  const persist = async () => {
    wait(true)
    try {
      const r = await save({
        ...p,
        files: (p.files || []).filter((x) => p.refs.includes(x.id)),
      })
      set(r)
      change(false)
      msg('已保存到本机')
      return true
    } catch (e) {
      msg(e.message)
      return false
    } finally {
      wait(false)
    }
  }
  const region = regionOfProject(p)
  const references = {
    FDA: {
      有源: '60601',
      含软件: '软件',
      人体接触: '生物相容',
      体外诊断: '体外诊断',
    },
    EU: {
      有源: '电磁兼容',
      含软件: 'MDSW',
      人体接触: '10993',
      无菌提供: '无菌',
      体外诊断: 'IVDR',
    },
    OTHER: {
      有源: 'IEC 60601',
      含软件: 'IEC 62304',
      人体接触: 'ISO 10993',
      体外诊断: 'IVD',
    },
  }[region]
  const tasks = [
    ...actions,
    ...p.features.map((k) => {
      const [stage, title, ref] = features[k]
      return [stage, title, references?.[k] || ref]
    }),
  ]
  const headers = ['阶段', '待办事项', '状态', '参考资料 / 模板']
  const rows = tasks.map(([stage, action, source]) => [
    stage,
    action,
    p.done[action] ? '已完成' : '待处理',
    source,
  ])
  const info = [
    '目标市场　' + p.market + '　　型号　' + p.model,
    '预期用途　' + p.purpose,
    '产品特征　' + p.features.join('、'),
    ...docs
      .filter((x) => p.refs.includes(x.id))
      .map((x) => '参考资料　' + x.name + '　' + x.path),
  ]
  const leave = async (fn) => {
    if ((!dirty && p.rev) || (await persist())) fn()
  }
  return (
    <div className="modal">
      <div className="sheet">
        <div className="row">
          <h2>{p.rev ? '项目档案' : '新建项目'}</h2>
          <span className="grow muted">{status}</span>
          <button
            className="md-btn"
            onClick={() => {
              if (!dirty || confirm('放弃未保存的修改？')) close()
            }}
          >
            关闭
          </button>
        </div>
        <fieldset disabled={busy}>
          <div className="formgrid">
            <label>
              产品名称
              <input
                value={p.name}
                onChange={(e) => put({ name: e.target.value })}
              />
            </label>
            <label>
              型号规格
              <input
                value={p.model}
                onChange={(e) => put({ model: e.target.value })}
              />
            </label>
            <label>
              目标市场
              <select
                value={p.market}
                onChange={(e) => put({ market: e.target.value })}
              >
                {['中国', '美国', '欧盟', '多市场'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="note">
            预期用途
            <textarea
              value={p.purpose}
              onChange={(e) => put({ purpose: e.target.value })}
            />
          </label>
          <div className="row">
            {Object.keys(features).map((k) => (
              <label className="check" key={k}>
                <input
                  type="checkbox"
                  checked={p.features.includes(k)}
                  onChange={(e) =>
                    put({
                      features: e.target.checked
                        ? [...p.features, k]
                        : p.features.filter((f) => f !== k),
                    })
                  }
                />
                {k}
              </label>
            ))}
          </div>
          <div className="row mt">
            <h3>研发与注册工作清单</h3>
            <span className="muted grow">
              {rows.filter((r) => r[2] === '已完成').length} / {rows.length}{' '}
              已完成 · 按特征生成，适用性待评审
            </span>
            <button
              className="md-btn is-primary"
              disabled={!p.name.trim()}
              onClick={persist}
            >
              保存项目
            </button>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {headers.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([stage, action, state, ref]) => (
                  <tr key={action}>
                    <td>{stage}</td>
                    <td>{action}</td>
                    <td>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={!!p.done[action]}
                          onChange={(e) =>
                            put({
                              done: { ...p.done, [action]: e.target.checked },
                            })
                          }
                        />
                        {state}
                      </label>
                    </td>
                    <td>
                      <button
                        disabled={!p.name.trim()}
                        className="link"
                        onClick={() =>
                          leave(() => {
                            const f = forms.find((x) => x.title === ref)
                            if (f) fill(f, p.id, region)
                            else if (/指导原则|MDSW|IVDR/.test(ref))
                              go('法规动态', ref, region)
                            else go(standardPage, ref, undefined, region)
                          })
                        }
                      >
                        {ref} ↗
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row mt">
            <b>关联资料</b>
            <button
              className="link"
              disabled={!p.name.trim()}
              onClick={() => leave(() => go('全库', p.name, undefined, region))}
            >
              按产品名查资料 ↗
            </button>
            <button
              className="link"
              disabled={!p.name.trim()}
              onClick={() => leave(() => go('案例', p.name, undefined, region))}
            >
              查看同类案例 ↗
            </button>
          </div>
          {p.refs.map((id) => (
            <p key={id}>
              {docs.find((x) => x.id === id)?.name}{' '}
              <button
                className="link"
                onClick={() => put({ refs: p.refs.filter((x) => x !== id) })}
              >
                移除关联
              </button>
            </p>
          ))}
          {drafts
            .filter((d) => d.project === p.id)
            .map((d) => (
              <p key={d.id}>草稿 · {d.title}</p>
            ))}
          <div className="row end">
            {['Markdown', 'Word'].map((t) => (
              <button
                key={t}
                disabled={!p.name.trim()}
                className="md-btn"
                onClick={() =>
                  exportSheet(p.name + ' 工作清单', info, headers, rows, t)
                }
              >
                导出 {t}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  )
}
