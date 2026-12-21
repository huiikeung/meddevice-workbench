import React, { useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'

export function StandardSpotlight({ title, noun, icon: Icon, items, more, children }) {
  const [index, setIndex] = useState(0)
  const count = items.length
  if (!count) return null
  const position = index % count
  const item = items[position]
  return (
    <section className="md-tile standard-spotlight" aria-label={title}>
      <div className="md-tile-head">
        <h2>{title}</h2>
        {children}
        <span className="grow" />
        {count > 1 && (
          <>
            <button className="md-icon-btn" aria-label={'上一条' + noun} onClick={() => setIndex((position + count - 1) % count)}>
              <ChevronLeft size={15} />
            </button>
            <small>{position + 1} / {count}</small>
            <button className="md-icon-btn" aria-label={'下一条' + noun} onClick={() => setIndex((position + 1) % count)}>
              <ChevronRight size={15} />
            </button>
          </>
        )}
      </div>
      <div className="standard-feature" aria-live="polite">
        <div className="md-b-cover-wrap">
          <button className="md-b-cover journal" aria-label={item.action + ' ' + item.name} onClick={item.open}>
            <span>{item.tag}</span>
            <Icon className="wave" strokeWidth={0.7} />
            <strong>{item.cover}</strong>
            <span>{item.year}</span>
          </button>
        </div>
        <div className="grow">
          <div className="standard-number">{item.heading}</div>
          <button className="standard-title" title={item.name} onClick={item.open}>{item.name}</button>
          <div className="standard-dates">{item.details}</div>
        </div>
        <div className="standard-links">
          <button className="md-pill" onClick={item.open}>{item.action} <ArrowUpRight size={13} /></button>
          <button className="sub" onClick={more}>查看更多 <ChevronRight size={13} /></button>
        </div>
      </div>
    </section>
  )
}
