import React from 'react'
import { createPortal } from 'react-dom'
import { HeartPulse } from 'lucide-react'
const id = 'meddevice-workbench'
let host

async function openSidebar({ url, path }, joinSession) {
  const sidebar = host.sidebarRight
  if (url && !host.sidebarRightTabs.get('browser')) return false
  const navigation = joinSession?.()
  for (let attempt = 0; attempt < 15; attempt++) {
    if (navigation?.aborted) return false
    try {
      if (path) {
        const session = sidebar.mounted.getSnapshot()
        if (!session) {
          await new Promise((resolve) => setTimeout(resolve, 50))
          continue
        }
        const encode = (segment) =>
          encodeURIComponent(segment).replace(/%3A/gi, ':')
        const address =
          'dsh-resource://file/session/' +
          encode(session) +
          '/' +
          path.split('/').map(encode).join('/')
        await sidebar.openResource(address, { destination: 'sidebar' })
      } else {
        await sidebar.openTab('browser', {
          params: { url },
          revealIfOpened: false,
        })
      }
      if (sidebar.isFullscreen?.() && window.innerWidth >= 768)
        sidebar.exitFullscreen()
      return true
    } catch (error) {
      if (!error.message?.includes('no session surface is mounted')) throw error
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  return false
}
function Icon({ size }) {
  return <HeartPulse size={size || 18} />
}
// DSH only enables its browser in session mode. Keep the same iframe in the
// center column across that transition, outside the replaceable main slot.
function DeskHost({ usePanelInfo }) {
  const panel = usePanelInfo((info) => info.activePanelId)
  const [column, setColumn] = React.useState(null)
  const [split, setSplit] = React.useState(null)
  const visible = panel === id || (panel === null && split && !split.aborted)
  React.useLayoutEffect(() => {
    if (panel === id) {
      setColumn(
        document.querySelector('[data-global-panel] > [data-slot="main"]')
          ?.parentElement,
      )
    }
  }, [panel])
  React.useLayoutEffect(() => {
    if (!split) return
    // Selecting a conversation or another panel ends this split view.
    const leave = () => setSplit(null)
    if (split.aborted) return leave()
    split.addEventListener('abort', leave)
    return () => split.removeEventListener('abort', leave)
  }, [split])
  const joinSession = React.useCallback(() => {
    if (split && !split.aborted) return split
    const { layout } = host
    layout.selectPanel(null)
    const navigation = layout.beginNavigation()
    setSplit(navigation)
    return navigation
  }, [split])
  if (!column || !visible) return null
  return createPortal(
    <>
      <style>
        {
          '[data-slot="main"]:has(~ iframe[data-meddevice-workbench]) { display: none !important; }'
        }
      </style>
      <Desk joinSession={joinSession} />
    </>,
    column,
  )
}

function Desk({ joinSession }) {
  const frame = React.useRef(null)
  const join = React.useRef(joinSession)
  React.useLayoutEffect(() => {
    join.current = joinSession
  }, [joinSession])
  React.useEffect(() => {
    const requests = new Map()
    async function relay(event) {
      if (
        event.origin !== 'http://127.0.0.1:4386' ||
        event.source !== frame.current?.contentWindow
      )
        return
      const { op, requestId, payload } = event.data || {}
      if (op === 'document' && requestId) {
        let opened = false
        try {
          const path = payload?.path?.replaceAll('\\', '/')
          if (path?.startsWith('/') || /^[A-Za-z]:\//.test(path))
            opened = await openSidebar({ path }, join.current)
        } catch (error) {
          console.warn('无法打开 DSH 文件预览', error.message)
        }
        if (event.source === frame.current?.contentWindow)
          event.source.postMessage(
            { requestId, value: { opened } },
            event.origin,
          )
        return
      }
      if (op === 'website' && requestId) {
        let opened = false
        try {
          const url = new URL(payload.url)
          if (['http:', 'https:'].includes(url.protocol)) {
            opened = await openSidebar({ url: url.href }, join.current)
          }
        } catch (error) {
          console.warn('无法打开 DSH 浏览器', error.message)
        }
        if (!opened && /^https?:\/\//.test(payload?.url))
          window.open(payload.url, '_blank', 'noopener,noreferrer')
        if (event.source === frame.current?.contentWindow)
          event.source.postMessage(
            { requestId, value: { opened } },
            event.origin,
          )
        return
      }
      if (op === 'cancel') return requests.get(requestId)?.abort()
      if (!['models', 'chat'].includes(op) || !requestId) return
      const controller = new AbortController()
      requests.set(requestId, controller)
      try {
        const init =
          op === 'chat'
            ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
              }
            : {}
        const res = await fetch('meddevice-ai/' + op, {
          ...init,
          signal: controller.signal,
        })
        const value = await res.json()
        event.source.postMessage({ requestId, value }, event.origin)
      } catch {
        event.source.postMessage(
          { requestId, value: { error: 'DSH 连接中断' } },
          event.origin,
        )
      } finally {
        requests.delete(requestId)
      }
    }
    window.addEventListener('message', relay)
    return () => {
      window.removeEventListener('message', relay)
      for (const c of requests.values()) c.abort()
    }
  }, [])
  return (
    <iframe
      data-meddevice-workbench=""
      ref={frame}
      title="医疗器械工作台"
      src="http://127.0.0.1:4386/?dsh=1"
      style={{ width: '100%', height: '100%', border: 'none' }}
      allow="clipboard-write"
    />
  )
}
export const inject = ['slots', 'sidebarRight', 'sidebarRightTabs', 'layout']
export function apply(ctx) {
  host = ctx
  ctx.slots.inject('shell.overlay', () =>
    ctx.slots.register({ name: 'shell.overlay', id }, DeskHost),
  )
  ctx.slots.inject('main', () =>
    ctx.slots.register({ name: 'main', key: id }, () => null),
  )
  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      {
        name: 'sidebar.panellist',
        id,
        order: 5,
        label: () => '医疗器械工作台',
      },
      Icon,
    ),
  )
  ctx.inject?.(['betterSidebar'], (inner) => {
    const sidebar = inner.betterSidebar ?? inner.get?.('betterSidebar')
    if (sidebar?.registerTab)
      inner.effect(
        () =>
          sidebar.registerTab({
            id,
            title: () => '医疗器械工作台',
            icon: (size) => <Icon size={size} />,
            order: 61,
            single: true,
            component: Desk,
          }),
        'meddevice workbench sidebar',
      )
  })
}
