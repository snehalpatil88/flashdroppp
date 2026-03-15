import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { productsApi, waitlistApi, queueApi, usersApi, createSSE } from '../services/api'
import { useUserStore } from '../store/userStore'
import { Product, QueueStatus } from '../types'
import { StockBar, QueueDisplay } from '../components/ui'
import LiveCountdown from '../components/LiveCountdown'
import AIPrediction from '../components/AIPrediction'
import IndiaHeatmap from '../components/IndiaHeatmap'
import MultiUserDemo from '../components/MultiUserDemo'
import TicketmasterQueue from '../components/TicketmasterQueue'
import DropHypeAnimation from '../components/DropHypeAnimation'

export default function ProductPage() {
  const { id } = useParams<{ id: string }>()
  const nav = useNavigate()
  const { user, setUser } = useUserStore()
  const [product, setProduct] = useState<Product | null>(null)
  const [qStatus, setQStatus] = useState<QueueStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [joining, setJoining] = useState(false)
  const [showReg, setShowReg] = useState(false)
  const [showCheckoutBanner, setShowCheckoutBanner] = useState(false)
  const [showHype, setShowHype] = useState(false)
  const [hypeShown, setHypeShown] = useState(false)
  const [form, setForm] = useState({ name:'', email:'', phone:'', address:'', city:'' })
  const [err, setErr] = useState('')
  const sseRef = useRef<EventSource|null>(null)
  const pollRef = useRef<NodeJS.Timeout|null>(null)

  const loadProduct = async () => {
    if (!id) return
    try { const d = await productsApi.get(id); setProduct(d) } catch {} finally { setLoading(false) }
  }

  const loadQ = async () => {
    if (!id || !user) return
    try {
      const d = await queueApi.getStatus(user.id, id)
      setQStatus(d)
      // Auto-show checkout banner when user reaches CHECKOUT phase
      if (d.phase === 'CHECKOUT') {
        setShowCheckoutBanner(true)
      }
    } catch {}
  }

  useEffect(() => {
    loadProduct()
    if (user && id) loadQ()
    if (!id) return

    const sse = createSSE(`/api/products/${id}/stream`, {
      init: (d:any) => setProduct(p => p ? {...p, currentStock:d.currentStock, status:d.status, metrics:{...p.metrics,...(d.metrics||{})}} : p),
      'waitlist-update': (d:any) => setProduct(p => p ? {...p, metrics:{...p.metrics, waitlistCount:d.count}} : p),
      'stock-update': (d:any) => setProduct(p => p ? {...p, currentStock:d.currentStock, metrics:{...p.metrics, stockRemaining:d.currentStock, stockSoldPct:d.soldPct}} : p),
      'drop-started': () => {
        loadProduct()
        if (user) loadQ()
        if (!hypeShown) { setShowHype(true); setHypeShown(true) }
      },
      'drop-complete': (d:any) => setProduct(p => p ? {...p, status: d.status === 'SOLD_OUT' ? 'SOLD_OUT' : 'ENDED'} : p),
      'queue-update': (d:any) => {
        if (d.userId === user?.id) {
          setQStatus(q => q ? {
            ...q,
            phase: d.status,
            originalPosition: d.position ?? q.originalPosition,
            totalParticipants: d.totalParticipants ?? q.totalParticipants,
            reservation: d.reservationId ? {
              id: d.reservationId,
              expiresAt: d.expiresAt,
              secondsRemaining: 60,
            } : q.reservation
          } : {
            phase: d.status,
            originalPosition: d.position,
            totalParticipants: d.totalParticipants,
            reservation: d.reservationId ? {
              id: d.reservationId,
              expiresAt: d.expiresAt,
              secondsRemaining: 60,
            } : undefined
          })
          if (d.status === 'CHECKOUT') {
            setShowCheckoutBanner(true)
            setTimeout(() => loadQ(), 300)
          }
        }
      },
      'position-update': (d:any) => {
        if (d.userId === user?.id) {
          setQStatus(q => q ? {...q, currentPosition:d.currentPosition, totalWaiting:d.totalWaiting, stockRemaining:d.stockRemaining, estimatedWaitSeconds:d.estimatedWaitSeconds} : null)
        }
      },
      reset: () => { loadProduct(); setQStatus(null); setShowCheckoutBanner(false) },
    })
    sseRef.current = sse

    if (user && id) {
      pollRef.current = setInterval(loadQ, 2000)
    }

    return () => {
      sse.close()
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [id, user?.id])

  const handleRegister = async () => {
    if (!form.name || !form.email) { setErr('Name and email required'); return }
    try {
      const d = await usersApi.register(form)
      setUser(d.user)
      setShowReg(false)
      setErr('')
      // Auto-join after registration
      if (id) {
        try { await waitlistApi.join(d.user.id, id) } catch {}
        await queueApi.getStatus(d.user.id, id).then(s => setQStatus(s)).catch(() => {})
      }
    } catch (e:any) { setErr(e.response?.data?.error ?? 'Registration failed') }
  }

  const handleJoin = async () => {
    if (!user) { setShowReg(true); return }
    if (!id) return
    setJoining(true); setErr('')
    try {
      await waitlistApi.join(user.id, id)
      await loadQ()
    } catch (e:any) { setErr(e.response?.data?.error ?? 'Failed to join') }
    finally { setJoining(false) }
  }

  if (loading) return (
    <div className="flex justify-center items-center py-32">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 border-[3px] border-brand-500 border-t-transparent rounded-full animate-spin"/>
        <p className="text-sm text-gray-500">Loading product...</p>
      </div>
    </div>
  )

  if (!product) return (
    <div className="text-center py-20">
      <p className="text-gray-500 text-lg">Product not found</p>
      <Link to="/" className="text-brand-500 hover:underline mt-2 block">← Back to deals</Link>
    </div>
  )

  const disc = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
  const isLive = product.status === 'LIVE'
  const isScheduled = product.status === 'SCHEDULED'
  const isDone = product.status === 'SOLD_OUT' || product.status === 'ENDED'
  const hasJoined = qStatus && qStatus.phase !== 'NOT_JOINED'
  const isAtCheckout = qStatus?.phase === 'CHECKOUT'

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">

      {/* Drop Hype Animation */}
      {showHype && (
        <DropHypeAnimation
          productName={product.name}
          onDismiss={() => setShowHype(false)}
        />
      )}

      {/* CHECKOUT ALERT BANNER - appears when it's user's turn */}
      <AnimatePresence>
        {showCheckoutBanner && isAtCheckout && (
          <motion.div
            initial={{ opacity:0, y:-20, scale:0.95 }}
            animate={{ opacity:1, y:0, scale:1 }}
            exit={{ opacity:0, y:-20 }}
            className="fixed top-16 left-0 right-0 z-50 px-4 py-3 bg-green-500 text-white shadow-lg"
          >
            <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center shrink-0">
                  <span className="text-lg">🎉</span>
                </div>
                <div>
                  <p className="font-bold text-sm">It's your turn! Item reserved for you.</p>
                  <p className="text-green-100 text-xs">You have 60 seconds to complete your purchase.</p>
                </div>
              </div>
              <button
                onClick={() => nav(`/checkout/${id}`)}
                className="bg-white text-green-600 font-bold text-sm px-5 py-2.5 rounded-xl hover:bg-green-50 transition-colors shrink-0 animate-pulse"
              >
                Complete Purchase →
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-6 transition-colors">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
        All Deals
      </Link>

      <div className="grid lg:grid-cols-2 gap-8 mb-8">
        {/* Left: Product image & specs */}
        <div>
          <div className={`relative bg-gray-100 rounded-2xl overflow-hidden aspect-square mb-4 ${isLive ? 'ring-2 ring-brand-400' : ''}`}>
            <img src={product.imageUrl} alt={product.name}
              className={`w-full h-full object-cover transition-all ${isDone ? 'grayscale opacity-50' : ''}`}
              onError={(e:any) => { e.target.src = `https://placehold.co/600x600?text=${encodeURIComponent(product.brand)}` }}
            />
            {disc > 0 && (
              <div className="absolute top-4 left-4 bg-red-500 text-white text-sm font-bold px-3 py-1.5 rounded-xl shadow-sm">
                {disc}% OFF
              </div>
            )}
            {isLive && (
              <div className="absolute top-4 right-4 badge bg-green-500 text-white shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-white live-dot"/>LIVE
              </div>
            )}
            {isDone && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="bg-black/65 text-white font-display text-4xl font-bold px-8 py-4 rounded-2xl text-center">
                  SOLD OUT
                  {product.metrics.dropEvent?.soldOutInSeconds && (
                    <div className="text-base font-sans font-normal mt-1 text-gray-300">
                      in {product.metrics.dropEvent.soldOutInSeconds.toFixed(1)} seconds
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Highlights */}
          {product.highlights?.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-4">
              {product.highlights.map(h => (
                <span key={h} className="badge bg-brand-50 text-brand-700 border border-brand-100 text-xs">{h}</span>
              ))}
            </div>
          )}

          {/* Specs */}
          {Object.keys(product.specs).length > 0 && (
            <div className="card p-4">
              <h3 className="font-semibold text-gray-900 text-sm mb-3">Specifications</h3>
              <div className="divide-y divide-gray-50">
                {Object.entries(product.specs).map(([k,v]) => (
                  <div key={k} className="flex justify-between text-sm py-2 first:pt-0 last:pb-0">
                    <span className="text-gray-500">{k}</span>
                    <span className="font-medium text-gray-900">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Action panel */}
        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-sm font-bold text-brand-500">{product.brand}</span>
              <span className="text-gray-300">·</span>
              <span className="text-sm text-gray-500">{product.category}</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-gray-900 mb-3 leading-tight">{product.name}</h1>
            <p className="text-gray-600 text-sm leading-relaxed mb-4">{product.description}</p>

            <div className="flex items-baseline gap-3 mb-1">
              <span className="font-display text-4xl font-bold text-gray-900">₹{product.price.toLocaleString('en-IN')}</span>
              {product.originalPrice > product.price && (
                <span className="text-gray-400 line-through text-xl">₹{product.originalPrice.toLocaleString('en-IN')}</span>
              )}
            </div>
            {product.originalPrice > product.price && (
              <p className="text-red-500 text-sm font-semibold mb-4">
                You save ₹{(product.originalPrice - product.price).toLocaleString('en-IN')} ({disc}% off)
              </p>
            )}
          </div>

          {/* Countdown (scheduled) */}
          {isScheduled && (
            <div className="card p-4 bg-amber-50 border-amber-100">
              <p className="text-xs font-bold text-amber-700 uppercase tracking-wider mb-3">⏰ Drop starts in</p>
              <LiveCountdown targetTime={product.dropTime}/>
              <div className="flex gap-4 mt-4 pt-3 border-t border-amber-100">
                {[
                  { label:'Registered', value: product.metrics.waitlistCount.toLocaleString() },
                  { label:'Units', value: product.initialStock.toString() },
                  { label:'Competition', value: `${Math.round(product.metrics.waitlistCount / Math.max(1,product.initialStock))}x` },
                ].map(s => (
                  <div key={s.label} className="text-center flex-1">
                    <p className={`font-bold text-gray-900 ${s.label==='Competition' ? 'text-red-500' : ''}`}>{s.value}</p>
                    <p className="text-xs text-gray-500">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live stock bar */}
          {isLive && (
            <div className="card p-4">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-2 h-2 rounded-full bg-green-500 live-dot"/>
                <span className="text-sm font-bold text-green-700">DROP IS LIVE NOW</span>
                <span className="ml-auto font-mono text-xs text-gray-500">
                  {product.metrics.WAITING} waiting · {product.metrics.ordersPerSec}/s
                </span>
              </div>
              <StockBar current={product.metrics.stockRemaining} initial={product.metrics.initialStock} height="h-3"/>
              <div className="flex justify-between mt-2 text-xs font-mono">
                <span className="text-green-600">{product.metrics.COMPLETED} purchased</span>
                <span className="text-amber-500">{product.metrics.CHECKOUT} at checkout</span>
                <span className="text-red-500">{product.metrics.REJECTED} missed</span>
              </div>
            </div>
          )}

          {/* Sold out stats */}
          {isDone && product.metrics.dropEvent && (
            <div className="card p-4 bg-gray-50">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Drop Results</p>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div>
                  <p className="font-display text-2xl font-bold text-brand-500">{product.metrics.dropEvent.soldOutInSeconds?.toFixed(1)}s</p>
                  <p className="text-xs text-gray-500">Sold Out In</p>
                </div>
                <div>
                  <p className="font-display text-2xl font-bold text-gray-900">{product.metrics.dropEvent.totalParticipants.toLocaleString()}</p>
                  <p className="text-xs text-gray-500">Participants</p>
                </div>
                <div>
                  <p className="font-display text-2xl font-bold text-green-600">{product.metrics.dropEvent.totalOrders}</p>
                  <p className="text-xs text-gray-500">Orders</p>
                </div>
              </div>
            </div>
          )}

          {/* Queue / Join / Register */}
          <AnimatePresence mode="wait">
            {hasJoined && qStatus ? (
              <TicketmasterQueue key="queue" status={qStatus} productName={product.name} onProceed={() => nav(`/checkout/${id}`)}/>
            ) : showReg ? (
              <motion.div key="reg" initial={{ opacity:0, y:8 }} animate={{ opacity:1, y:0 }} className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-1">Create Account to Join</h3>
                <p className="text-xs text-gray-500 mb-4">Register to get in the waitlist for this drop</p>
                <div className="space-y-2.5">
                  {[
                    {k:'name', p:'Full name *', t:'text'},
                    {k:'email', p:'Email address *', t:'email'},
                    {k:'phone', p:'Phone number', t:'tel'},
                    {k:'city', p:'City', t:'text'},
                    {k:'address', p:'Delivery address', t:'text'},
                  ].map(f => (
                    <input key={f.k} className="input-field" type={f.t} placeholder={f.p}
                      value={(form as any)[f.k]} onChange={e => setForm(p => ({...p,[f.k]:e.target.value}))}/>
                  ))}
                  {err && <p className="text-red-500 text-sm">{err}</p>}
                  <button onClick={handleRegister} disabled={!form.name||!form.email} className="btn-primary w-full py-3">
                    Create Account & Join Waitlist
                  </button>
                  <button onClick={() => setShowReg(false)} className="w-full text-sm text-gray-400 hover:text-gray-600 py-1">Cancel</button>
                </div>
              </motion.div>
            ) : !isDone ? (
              <motion.div key="join">
                {err && <p className="text-red-500 text-sm mb-2 bg-red-50 rounded-xl p-2.5">{err}</p>}
                <button onClick={handleJoin} disabled={joining || isDone}
                  className={`btn-primary w-full py-4 text-base font-bold ${isLive ? 'ring-2 ring-offset-2 ring-brand-400' : ''}`}>
                  {joining ? '⟳ Joining...' : isLive ? '🔥 Join Queue Now' : '+ Join Waitlist'}
                </button>
                {!user && (
                  <p className="text-xs text-gray-400 text-center mt-2">You'll be asked to create an account</p>
                )}
                {user && isScheduled && (
                  <p className="text-xs text-gray-400 text-center mt-2">
                    You'll get a random queue position when the drop fires
                  </p>
                )}
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* Trust badges */}
          <div className="grid grid-cols-3 gap-2">
            {[
              {icon:'🔐', label:'Atomic Gate', sub:'No overselling'},
              {icon:'⚖️', label:'Fair Queue', sub:'Random positions'},
              {icon:'♻️', label:'Auto-reclaim', sub:'Expired = returned'},
            ].map(t => (
              <div key={t.label} className="bg-gray-50 rounded-xl p-3 text-center">
                <div className="text-xl mb-1">{t.icon}</div>
                <p className="text-xs font-semibold text-gray-700">{t.label}</p>
                <p className="text-[10px] text-gray-400 mt-0.5">{t.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AI Prediction + Heatmap */}
      {(isScheduled || isLive) && (
        <div className="grid lg:grid-cols-2 gap-6">
          {product.prediction && (
            <AIPrediction prediction={product.prediction} waitlistCount={product.metrics.waitlistCount}/>
          )}
          <IndiaHeatmap cityBreakdown={product.metrics.cityBreakdown ?? {}}/>
        </div>
      )}

      {/* Multi-User Live Demo Panel */}
      <MultiUserDemo
        productId={product.id}
        productName={product.name}
        productPrice={product.price}
        isLive={isLive}
      />
    </div>
  )
}
