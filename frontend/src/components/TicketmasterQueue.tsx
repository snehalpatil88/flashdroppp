import { motion, AnimatePresence } from 'framer-motion'
import { useEffect, useState, useRef } from 'react'
import { QueueStatus } from '../types'

interface Props {
  status: QueueStatus
  productName: string
  onProceed: () => void
}

function ProgressRing({ position, total }: { position: number; total: number }) {
  const pct = total > 0 ? Math.max(0, (total - position) / total) : 0
  const r = 54; const circ = 2 * Math.PI * r
  return (
    <svg width="140" height="140" className="rotate-[-90deg]">
      <circle cx="70" cy="70" r={r} fill="none" stroke="#1f2937" strokeWidth="10"/>
      <motion.circle cx="70" cy="70" r={r} fill="none"
        stroke="#f97316" strokeWidth="10" strokeLinecap="round"
        strokeDasharray={circ}
        initial={{ strokeDashoffset: circ }}
        animate={{ strokeDashoffset: circ - pct * circ }}
        transition={{ duration: 1, ease: 'easeOut' }}
      />
    </svg>
  )
}

function CheckoutPanel({ expiresAt, onProceed }: { expiresAt: string; onProceed: () => void }) {
  const [secs, setSecs] = useState(60)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Auto scroll into view
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const calc = () => setSecs(Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000)))
    calc()
    const t = setInterval(calc, 500)
    return () => clearInterval(t)
  }, [expiresAt])

  const pct = (secs / 60) * 100
  const urgent = secs <= 20
  const m = Math.floor(secs / 60)
  const s = secs % 60

  return (
    <motion.div ref={ref}
      initial={{ scale: 0.85, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 200, damping: 15 }}
      className={`rounded-2xl overflow-hidden border-2 ${urgent ? 'border-red-500' : 'border-green-500'}`}>

      {/* Header */}
      <div className={`px-5 py-3 flex items-center justify-between ${urgent ? 'bg-red-900' : 'bg-green-900'}`}>
        <div className="flex items-center gap-2">
          <motion.div className={`w-3 h-3 rounded-full ${urgent ? 'bg-red-400' : 'bg-green-400'}`}
            animate={{ scale: [1, 1.5, 1] }} transition={{ duration: 0.7, repeat: Infinity }}/>
          <span className={`font-bold text-sm ${urgent ? 'text-red-200' : 'text-green-200'}`}>
            {urgent ? '⚠ HURRY — TIME RUNNING OUT!' : '🎉 YOUR ITEM IS RESERVED!'}
          </span>
        </div>
        <span className={`font-mono text-3xl font-black tabular-nums ${urgent ? 'text-red-300 animate-pulse' : 'text-green-300'}`}>
          {String(m).padStart(2,'0')}:{String(s).padStart(2,'0')}
        </span>
      </div>

      {/* Timer bar */}
      <div className="h-2 bg-gray-800">
        <motion.div className={`h-full ${urgent ? 'bg-red-500' : 'bg-green-500'}`}
          animate={{ width: `${pct}%` }} transition={{ duration: 0.5 }}/>
      </div>

      <div className="p-5 bg-gray-950">
        <p className="text-gray-300 text-sm mb-5 leading-relaxed">
          {urgent
            ? `Only ${secs} seconds left! Complete your purchase now or your item will be given to the next person in queue.`
            : 'Your item is being held just for you. You have 60 seconds to complete the purchase.'}
        </p>

        {/* Big CTA button */}
        <motion.button onClick={onProceed}
          whileTap={{ scale: 0.97 }}
          whileHover={{ scale: 1.02 }}
          className={`w-full py-5 rounded-xl font-bold text-lg text-white transition-all ${urgent ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600'}`}>
          🛒 COMPLETE PURCHASE NOW →
        </motion.button>

        <p className="text-center text-xs text-gray-600 mt-3 font-mono">
          Reservation ID: {expiresAt.slice(0,10)}... · Expires at {new Date(expiresAt).toLocaleTimeString()}
        </p>
      </div>
    </motion.div>
  )
}

export default function TicketmasterQueue({ status, productName, onProceed }: Props) {
  const { phase } = status
  const [prevPos, setPrevPos] = useState<number | null>(null)
  const [posFlash, setPosFlash] = useState(false)

  useEffect(() => {
    if (status.currentPosition && prevPos !== null && status.currentPosition !== prevPos) {
      setPosFlash(true)
      setTimeout(() => setPosFlash(false), 600)
    }
    if (status.currentPosition) setPrevPos(status.currentPosition)
  }, [status.currentPosition])

  if (phase === 'WAITLIST') return (
    <motion.div initial={{ opacity:0, y:8 }} animate={{ opacity:1, y:0 }}
      className="bg-gray-900 border border-gray-700 rounded-2xl p-5">
      <div className="flex items-center gap-2 mb-3">
        <motion.div className="w-2.5 h-2.5 rounded-full bg-amber-400"
          animate={{ scale:[1,1.4,1] }} transition={{ duration:1, repeat:Infinity }}/>
        <span className="text-xs font-mono text-amber-400 uppercase tracking-widest font-bold">On Waitlist</span>
      </div>
      <div className="flex items-baseline gap-2 mb-2">
        <span className="font-display text-5xl font-black text-white">#{status.waitlistPosition?.toLocaleString()}</span>
        <span className="text-gray-500 text-sm">of {status.waitlistCount?.toLocaleString()} registered</span>
      </div>
      <p className="text-gray-500 text-xs font-mono">
        All {status.waitlistCount?.toLocaleString()} participants get positions simultaneously at drop time.
        No timing advantage — positions are randomly shuffled.
      </p>
      {status.dropTime && (
        <div className="mt-3 bg-gray-800 rounded-xl p-3 text-xs font-mono text-gray-400">
          ⏰ Drop fires at {new Date(status.dropTime).toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit', second:'2-digit' })}
        </div>
      )}
    </motion.div>
  )

  if (phase === 'WAITING') {
    const pos = status.currentPosition ?? status.originalPosition ?? 0
    const total = status.totalWaiting ?? 0
    const stock = status.stockRemaining ?? 0
    const estWait = status.estimatedWaitSeconds ?? 0
    const hasChance = pos <= stock

    return (
      <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }}
        className="bg-gray-950 border border-gray-700 rounded-2xl overflow-hidden">

        {/* Top bar */}
        <div className="bg-gray-900 px-4 py-2 flex items-center justify-between border-b border-gray-800">
          <div className="flex items-center gap-2">
            <motion.div className="w-2 h-2 rounded-full bg-brand-500"
              animate={{ scale:[1,1.5,1] }} transition={{ duration:0.8, repeat:Infinity }}/>
            <span className="text-xs font-mono text-gray-400 uppercase tracking-widest">Queue Active</span>
          </div>
          <span className="text-xs font-mono text-gray-500">{stock} of {status.totalParticipants?.toLocaleString() ?? total} participants</span>
        </div>

        <div className="p-5">
          {/* YOU ARE IN LINE */}
          <div className="text-center mb-4">
            <p className="text-xs font-mono text-gray-500 uppercase tracking-[0.3em] mb-3">YOU ARE IN LINE</p>
            <div className="relative inline-block">
              <ProgressRing position={pos} total={total}/>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <AnimatePresence mode="wait">
                  <motion.span key={pos}
                    initial={{ scale: 1.5, color: '#f97316' }}
                    animate={{ scale: 1, color: posFlash ? '#22c55e' : '#ffffff' }}
                    className="font-display text-4xl font-black leading-none">
                    {pos.toLocaleString()}
                  </motion.span>
                </AnimatePresence>
                <span className="text-gray-600 text-xs font-mono mt-0.5">of {total.toLocaleString()}</span>
              </div>
            </div>
            <p className="text-xs font-mono text-gray-500 mt-1 uppercase tracking-widest">POSITION</p>
          </div>

          {/* Live stats */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            {[
              { label: 'USERS AHEAD', value: Math.max(0, pos - 1).toLocaleString(), color: 'text-white' },
              { label: 'EST. WAIT', value: `${estWait}s`, color: 'text-brand-400' },
              { label: 'IN STOCK', value: stock.toLocaleString(), color: hasChance ? 'text-green-400' : 'text-red-400' },
            ].map(s => (
              <div key={s.label} className="bg-gray-900 rounded-xl p-3 text-center">
                <motion.p key={s.value} initial={{ y:-8, opacity:0 }} animate={{ y:0, opacity:1 }}
                  className={`font-display text-2xl font-bold ${s.color}`}>{s.value}</motion.p>
                <p className="text-[10px] font-mono text-gray-500 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Chance indicator */}
          <div className={`rounded-xl px-3 py-2.5 text-xs font-mono flex items-center gap-2 ${hasChance ? 'bg-green-950 text-green-400 border border-green-900' : 'bg-red-950 text-red-400 border border-red-900'}`}>
            <span className="text-base">{hasChance ? '✓' : '⚠'}</span>
            <span>{hasChance
              ? `You're within the ${stock} available items — great chance!`
              : `Only ${stock} items left. ${pos - stock} people ahead of you may take them.`}</span>
          </div>

          <p className="text-center text-[10px] font-mono text-gray-700 mt-3">
            Original #{status.originalPosition?.toLocaleString()} · {status.totalParticipants?.toLocaleString()} total participants
          </p>
        </div>
      </motion.div>
    )
  }

  if (phase === 'CHECKOUT' && status.reservation) {
    return <CheckoutPanel expiresAt={status.reservation.expiresAt} onProceed={onProceed}/>
  }

  if (phase === 'COMPLETED') return (
    <motion.div initial={{ scale:0.9 }} animate={{ scale:1 }}
      className="bg-green-950 border border-green-700 rounded-2xl p-6 text-center">
      <motion.div initial={{ scale:0 }} animate={{ scale:1 }} transition={{ type:'spring', stiffness:200 }}
        className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-3">
        <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7"/>
        </svg>
      </motion.div>
      <h3 className="font-display text-2xl font-bold text-white mb-1">ORDER CONFIRMED!</h3>
      <p className="text-green-400 text-sm">You purchased {productName} successfully.</p>
    </motion.div>
  )

  if (phase === 'REJECTED') return (
    <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }}
      className="bg-gray-900 border border-gray-700 rounded-2xl p-6 text-center">
      <div className="text-5xl mb-3">😔</div>
      <h3 className="font-display text-xl font-bold text-white mb-3">SOLD OUT BEFORE YOUR TURN</h3>
      <div className="bg-gray-800 rounded-xl p-4 text-sm">
        <p className="text-gray-300">You were <span className="text-white font-bold text-lg">position #{status.originalPosition?.toLocaleString()}</span></p>
        <p className="text-gray-400 mt-1">out of <span className="text-white font-bold">{status.totalParticipants?.toLocaleString()}</span> participants</p>
      </div>
      <p className="text-xs text-gray-600 mt-3 font-mono">Zero inventory inconsistencies. The atomic gate worked correctly.</p>
    </motion.div>
  )

  if (phase === 'EXPIRED') return (
    <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }}
      className="bg-amber-950 border border-amber-800 rounded-2xl p-6 text-center">
      <div className="text-4xl mb-2">⏰</div>
      <h3 className="font-display text-xl font-bold text-white mb-1">CHECKOUT WINDOW EXPIRED</h3>
      <p className="text-amber-400 text-sm">Your 60s window passed. Item returned to the next person in queue.</p>
    </motion.div>
  )

  return null
}
