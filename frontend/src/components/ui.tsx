import { motion, AnimatePresence } from 'framer-motion'
import { useCountdown } from '../hooks/useCountdown'
import { QueueStatus } from '../types'

// ── CountdownTimer ────────────────────────────────────────────────────────────
function Digit({ value, label }: { value: number; label: string }) {
  const d = String(value).padStart(2, '0')
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="bg-gray-900 text-white rounded-xl w-16 h-16 flex items-center justify-center">
        <AnimatePresence mode="wait">
          <motion.span
            key={d}
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="font-display text-3xl font-bold tabular-nums leading-none"
          >
            {d}
          </motion.span>
        </AnimatePresence>
      </div>
      <span className="text-[11px] font-mono text-gray-500 uppercase tracking-wider">{label}</span>
    </div>
  )
}

export function CountdownTimer({ targetTime }: { targetTime: string }) {
  const { h, m, s, total } = useCountdown(targetTime)
  const urgent = total > 0 && total < 10000

  // Show placeholder if no time yet
  if (!targetTime) {
    return (
      <div className="flex items-start gap-3">
        <Digit value={0} label="min" />
        <span className="text-2xl text-gray-400 mt-4">:</span>
        <Digit value={0} label="sec" />
      </div>
    )
  }

  return (
    <div className={`flex items-start gap-3 ${urgent ? 'animate-pulse' : ''}`}>
      {h > 0 && (
        <>
          <Digit value={h} label="hrs" />
          <span className="text-2xl text-gray-400 mt-4">:</span>
        </>
      )}
      <Digit value={m} label="min" />
      <span className="text-2xl text-gray-400 mt-4">:</span>
      <Digit value={s} label="sec" />
    </div>
  )
}

// ── StockBar ──────────────────────────────────────────────────────────────────
export function StockBar({
  current,
  initial,
  height = 'h-2',
  showNumbers = true,
}: {
  current: number
  initial: number
  height?: string
  showNumbers?: boolean
}) {
  const pct = initial > 0 ? (current / initial) * 100 : 0
  const color = pct > 50 ? 'bg-green-500' : pct > 20 ? 'bg-amber-500' : pct > 0 ? 'bg-red-500' : 'bg-gray-300'
  const label = pct > 50 ? 'In Stock' : pct > 20 ? 'Selling Fast' : pct > 0 ? 'Almost Gone!' : 'Sold Out'
  const tc = pct > 50 ? 'text-green-600' : pct > 20 ? 'text-amber-600' : 'text-red-600'

  return (
    <div className="w-full">
      {showNumbers && (
        <div className="flex justify-between items-center mb-1.5">
          <span className={`text-xs font-semibold ${tc}`}>{label}</span>
          <span className="text-xs font-mono text-gray-500">{current} of {initial} left</span>
        </div>
      )}
      <div className={`w-full bg-gray-100 rounded-full overflow-hidden ${height}`}>
        <motion.div
          className={`${height} rounded-full ${color}`}
          initial={{ width: '100%' }}
          animate={{ width: `${Math.max(0, pct)}%` }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        />
      </div>
    </div>
  )
}

// ── QueueDisplay ──────────────────────────────────────────────────────────────
function ReservationTimer({ expiresAt, onProceed }: { expiresAt: string; onProceed: () => void }) {
  const { m, s, total } = useCountdown(expiresAt)
  const secs = m * 60 + s
  const pct = (secs / 60) * 100
  const urgent = secs <= 15

  return (
    <motion.div
      initial={{ scale: 0.95, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className={`rounded-2xl p-5 border-2 ${urgent ? 'border-red-300 bg-red-50' : 'border-green-300 bg-green-50'}`}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className={`w-2.5 h-2.5 rounded-full ${urgent ? 'bg-red-500 animate-pulse' : 'bg-green-500'}`} />
          <span className={`text-sm font-semibold ${urgent ? 'text-red-700' : 'text-green-700'}`}>
            {urgent ? '⚠ Hurry! Time running out' : "It's your turn!"}
          </span>
        </div>
        <span className={`font-mono text-2xl font-bold ${urgent ? 'text-red-600 animate-pulse' : 'text-green-600'}`}>
          {String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}
        </span>
      </div>
      <div className="h-2 bg-white rounded-full overflow-hidden mb-4">
        <motion.div
          className={`h-full rounded-full ${urgent ? 'bg-red-400' : 'bg-green-400'}`}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.5 }}
        />
      </div>
      <p className={`text-xs mb-4 ${urgent ? 'text-red-600' : 'text-green-600'}`}>
        Complete your purchase before the window closes or your item returns to stock.
      </p>
      <button onClick={onProceed} className="w-full btn-primary py-3.5 text-base">
        Complete Purchase Now →
      </button>
    </motion.div>
  )
}

export function QueueDisplay({
  status,
  productName,
  onProceed,
}: {
  status: QueueStatus
  productName: string
  onProceed: () => void
}) {
  const { phase } = status

  if (phase === 'WAITLIST') {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card p-5">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          <span className="text-sm font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full">
            On Waitlist
          </span>
        </div>
        <p className="text-gray-700 text-sm">
          You're <span className="font-bold">#{status.waitlistPosition}</span> of{' '}
          <span className="font-bold">{status.waitlistCount?.toLocaleString()}</span> registered.
        </p>
        <p className="text-gray-400 text-xs mt-2 font-mono">
          Positions randomly assigned at drop time — no timing advantage.
        </p>
        {status.dropTime && (
          <div className="mt-3 bg-gray-50 rounded-xl p-3 text-xs text-gray-500 font-mono">
            Drop at:{' '}
            {new Date(status.dropTime).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </div>
        )}
      </motion.div>
    )
  }

  if (phase === 'WAITING') {
    const pos = status.currentPosition ?? 1
    const total = status.totalWaiting ?? 0
    const stock = status.stockRemaining ?? 0
    const hasChance = pos <= stock
    const pct = total > 0 ? Math.min(100, ((total - pos) / total) * 100) : 0

    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-1">Queue Position</p>
            <div className="flex items-baseline gap-1.5">
              <motion.span
                key={pos}
                initial={{ scale: 1.3, color: '#f97316' }}
                animate={{ scale: 1, color: '#111827' }}
                className="font-display text-4xl font-bold"
              >
                #{pos}
              </motion.span>
              <span className="text-gray-400 text-sm">of {total} waiting</span>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-1">Est. Wait</p>
            <span className="font-mono text-2xl font-semibold text-gray-700">
              {status.estimatedWaitSeconds ?? 0}s
            </span>
          </div>
        </div>
        <div className="h-2 bg-gray-100 rounded-full overflow-hidden mb-3">
          <motion.div
            className={`h-full rounded-full ${hasChance ? 'bg-green-400' : 'bg-red-400'}`}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.5 }}
          />
        </div>
        <div
          className={`rounded-xl px-3 py-2.5 text-xs font-medium ${
            hasChance ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          }`}
        >
          {hasChance
            ? `✓ ${stock} items remain — you're likely to get one!`
            : `⚠ Only ${stock} items left, ${pos - 1} people ahead of you.`}
        </div>
        <p className="text-xs text-gray-400 mt-3 font-mono text-center">
          Original #{status.originalPosition} · {status.totalParticipants?.toLocaleString()} total participants
        </p>
      </motion.div>
    )
  }

  if (phase === 'CHECKOUT' && status.reservation) {
    return <ReservationTimer expiresAt={status.reservation.expiresAt} onProceed={onProceed} />
  }

  if (phase === 'COMPLETED') {
    return (
      <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} className="card p-5 text-center border-green-200">
        <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
          <svg className="w-6 h-6 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h3 className="font-semibold text-gray-900 mb-1">Order Confirmed!</h3>
        <p className="text-sm text-gray-500">You purchased {productName} successfully.</p>
      </motion.div>
    )
  }

  if (phase === 'REJECTED') {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-5 bg-gray-50">
        <div className="text-3xl mb-3 text-center">😔</div>
        <h3 className="font-semibold text-gray-700 mb-2 text-center">Sold Out Before Your Turn</h3>
        <p className="text-sm text-gray-500 text-center leading-relaxed">
          You were <span className="font-bold text-gray-800">position #{status.originalPosition}</span> of{' '}
          <span className="font-bold text-gray-800">{status.totalParticipants?.toLocaleString()}</span> participants.
        </p>
        <div className="mt-3 bg-white rounded-xl p-3 border border-gray-200">
          <p className="text-xs text-gray-500 font-mono text-center">
            Zero inventory inconsistencies. The system processed every request fairly.
          </p>
        </div>
      </motion.div>
    )
  }

  if (phase === 'EXPIRED') {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-5 text-center">
        <div className="text-3xl mb-3">⏰</div>
        <h3 className="font-semibold text-gray-700 mb-2">Checkout Window Expired</h3>
        <p className="text-sm text-gray-500">
          Your 60s window passed. Item returned to stock for the next person.
        </p>
      </motion.div>
    )
  }

  return null
}
