import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { productsApi } from '../services/api'
import { Product } from '../types'
import ProductCard from '../components/ProductCard'

const CATS = ['All','Phones','Laptops','TVs','Audio','Gaming','Appliances','Cameras','Wearables','Tablets']

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [cat, setCat] = useState('All')
  const [status, setStatus] = useState('All')

  const load = async () => {
    try { const d = await productsApi.list(); setProducts(d.products ?? []) }
    catch {} finally { setLoading(false) }
  }

  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t) }, [])

  const filtered = products.filter(p => {
    const catOk = cat === 'All' || p.category === cat
    const stOk = status === 'All'
      || (status === 'Live' && p.status === 'LIVE')
      || (status === 'Upcoming' && p.status === 'SCHEDULED')
      || (status === 'Ended' && (p.status === 'SOLD_OUT' || p.status === 'ENDED'))
    return catOk && stOk
  })

  const liveCount = products.filter(p => p.status === 'LIVE').length
  const upcomingCount = products.filter(p => p.status === 'SCHEDULED').length
  const totalRevenue = products.reduce((s,p) => s + (p.metrics.totalOrders * p.price), 0)

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Hero */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
        className="bg-gradient-to-r from-brand-500 to-brand-600 rounded-2xl p-6 mb-6 text-white relative overflow-hidden">
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 80% 50%, white 0%, transparent 60%)' }}/>
        <div className="relative flex items-start justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              {liveCount > 0 && <span className="badge bg-white/20 text-white border border-white/30"><span className="w-1.5 h-1.5 rounded-full bg-white live-dot"/>🔥 {liveCount} LIVE</span>}
              {upcomingCount > 0 && <span className="badge bg-white/20 text-white border border-white/30">⏰ {upcomingCount} Upcoming</span>}
            </div>
            <h1 className="font-display text-3xl md:text-4xl font-bold mb-1">Lightning Deals Platform</h1>
            <p className="text-orange-100 text-sm max-w-lg">
              Atomic inventory gate. Fair random queue. Real-time transparency. The only platform that proves it never oversells.
            </p>
          </div>
          <div className="flex gap-4 text-center">
            {[
              { label: 'Products', value: products.length },
              { label: 'Live Drops', value: liveCount },
              { label: 'Revenue', value: `₹${Math.round(totalRevenue/1000)}K` },
            ].map(s => (
              <div key={s.label} className="bg-white/10 rounded-xl px-4 py-3">
                <p className="font-display text-2xl font-bold">{s.value}</p>
                <p className="text-orange-200 text-xs">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="flex gap-2 flex-wrap">
          {['All','Live','Upcoming','Ended'].map(s => (
            <button key={s} onClick={() => setStatus(s)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${status === s ? 'bg-brand-500 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:border-brand-300'}`}>
              {s === 'Live' && liveCount > 0 && <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-400 mr-1.5 live-dot"/>}
              {s}{s === 'Live' && liveCount > 0 ? ` (${liveCount})` : ''}
            </button>
          ))}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {CATS.map(c => (
            <button key={c} onClick={() => setCat(c)}
              className={`whitespace-nowrap px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${cat === c ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:border-gray-400'}`}>
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[...Array(8)].map((_,i) => (
            <div key={i} className="card overflow-hidden animate-pulse">
              <div className="bg-gray-200 aspect-[4/3]"/>
              <div className="p-4 space-y-3"><div className="h-3 bg-gray-200 rounded w-1/3"/><div className="h-4 bg-gray-200 rounded"/><div className="h-6 bg-gray-200 rounded w-1/2"/></div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20">
          <div className="text-5xl mb-4">🛒</div>
          <p className="text-gray-500">No deals for this filter.</p>
          <button onClick={() => { setCat('All'); setStatus('All') }} className="mt-3 text-brand-500 hover:underline text-sm">Clear filters</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((p, i) => <ProductCard key={p.id} product={p} index={i}/>)}
        </div>
      )}

      {/* How it works */}
      <div className="mt-10 card p-6">
        <h2 className="font-display text-lg font-bold text-gray-900 mb-4">The Atomic Inventory Gate — How It Works</h2>
        <div className="grid sm:grid-cols-4 gap-4">
          {[
            { step:'01', icon:'📋', title:'Join Waitlist', desc:'Register email before drop. No timing advantage — all get positions simultaneously.' },
            { step:'02', icon:'🎲', title:'Fair Queue', desc:'At T=0, positions assigned via Fisher-Yates shuffle. First to register gets no priority.' },
            { step:'03', icon:'🔐', title:'Atomic Gate', desc:'Single-threaded decrement. Stock CANNOT go negative. Race conditions are impossible.' },
            { step:'04', icon:'⏱', title:'60s Window', desc:'Checkout in 60s or item auto-releases back to stock for next person in queue.' },
          ].map(i => (
            <div key={i.step} className="flex gap-3">
              <div className="w-8 h-8 rounded-lg bg-brand-50 flex items-center justify-center shrink-0 text-lg">{i.icon}</div>
              <div>
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-xs font-mono text-brand-500 font-bold">{i.step}</span>
                  <span className="font-semibold text-gray-900 text-sm">{i.title}</span>
                </div>
                <p className="text-xs text-gray-500 leading-relaxed">{i.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
