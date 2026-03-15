import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { createSSE, waitlistApi, queueApi, purchaseApi, usersApi, adminApi } from '../services/api'

interface SimUser {
  id: string
  name: string
  city: string
  color: string
  status: 'idle' | 'waitlist' | 'waiting' | 'checkout' | 'completed' | 'rejected' | 'expired'
  position?: number
  totalParticipants?: number
  reservationId?: string
  expiresAt?: string
  log: string[]
  orderId?: string
}

const COLORS = [
  'bg-purple-500', 'bg-blue-500', 'bg-green-500', 'bg-pink-500',
  'bg-amber-500', 'bg-cyan-500', 'bg-red-500', 'bg-indigo-500',
]
const CITIES = ['Mumbai', 'Delhi', 'Bangalore', 'Chennai', 'Hyderabad', 'Pune']
const NAMES = ['Arjun M.', 'Priya K.', 'Rahul S.', 'Sneha R.', 'Vikram A.', 'Ananya P.', 'Rohit V.', 'Deepika N.']

const STATUS_LABEL: Record<string, { label: string; color: string; bg: string }> = {
  idle: { label: 'Idle', color: 'text-gray-500', bg: 'bg-gray-100' },
  waitlist: { label: 'On Waitlist', color: 'text-amber-700', bg: 'bg-amber-50' },
  waiting: { label: 'In Queue', color: 'text-blue-700', bg: 'bg-blue-50' },
  checkout: { label: '🛒 Checkout!', color: 'text-green-700', bg: 'bg-green-100' },
  completed: { label: '✅ Purchased', color: 'text-green-700', bg: 'bg-green-50' },
  rejected: { label: '❌ Missed Out', color: 'text-red-600', bg: 'bg-red-50' },
  expired: { label: '⏰ Expired', color: 'text-amber-600', bg: 'bg-amber-50' },
}

interface Props {
  productId: string
  productName: string
  productPrice: number
  isLive: boolean
}

export default function MultiUserDemo({ productId, productName, productPrice, isLive }: Props) {
  const [users, setUsers] = useState<SimUser[]>([])
  const [running, setRunning] = useState(false)
  const [log, setLog] = useState<{ time: string; msg: string; type: string }[]>([])
  const sseRef = useRef<EventSource | null>(null)
  const logRef = useRef<HTMLDivElement>(null)

  const addLog = (msg: string, type: 'info' | 'success' | 'warn' | 'error' = 'info') => {
    const time = new Date().toLocaleTimeString('en', { hour12: false })
    setLog(prev => [...prev.slice(-50), { time, msg, type }])
    setTimeout(() => logRef.current?.scrollTo(0, logRef.current.scrollHeight), 50)
  }

  const updateUser = (id: string, update: Partial<SimUser>) => {
    setUsers(prev => prev.map(u => u.id === id ? { ...u, ...update } : u))
  }

  const addUserLog = (userId: string, msg: string) => {
    setUsers(prev => prev.map(u => u.id === userId ? { ...u, log: [...u.log.slice(-5), msg] } : u))
  }

  // Setup SSE to track queue updates for all sim users
  useEffect(() => {
    if (!productId) return
    const sse = createSSE(`/api/products/${productId}/stream`, {
      'drop-started': (d: any) => {
        addLog(`🔥 DROP FIRED — ${d.totalParticipants} users in queue simultaneously`, 'success')
        // Refresh all user statuses after drop
        setTimeout(() => refreshAllStatuses(), 1000)
      },
      'stock-update': (d: any) => {
        addLog(`📦 Stock: ${d.currentStock} remaining (${d.soldPct}% sold)`, 'info')
      },
      'drop-complete': (d: any) => {
        addLog(`✅ DROP COMPLETE — Sold out in ${d.soldOutInSeconds?.toFixed(1)}s | ${d.totalOrders} orders | ${d.totalParticipants} participants`, 'success')
      },
      'queue-update': (d: any) => {
        // Find which sim user this is for
        setUsers(prev => {
          const user = prev.find(u => u.id === d.userId)
          if (!user) return prev
          if (d.status === 'CHECKOUT') {
            addLog(`👤 ${user.name} reached checkout! Reservation: 60s window`, 'success')
            addUserLog(user.id, `✅ CHECKOUT — 60s window`)
            // Auto-complete purchase for sim users (they're bots)
            setTimeout(() => autoCompletePurchase(user, d.reservationId, d.expiresAt), 2000 + Math.random() * 8000)
          } else if (d.status === 'REJECTED') {
            addLog(`❌ ${user.name} rejected — ${d.reason?.slice(0, 60)}`, 'error')
            addUserLog(user.id, `❌ REJECTED: pos #${d.position}`)
          } else if (d.status === 'EXPIRED') {
            addLog(`⏰ ${user.name} reservation expired — item returned to pool`, 'warn')
            addUserLog(user.id, `⏰ EXPIRED`)
          }
          return prev.map(u => u.id === d.userId ? {
            ...u,
            status: d.status.toLowerCase() as SimUser['status'],
            position: d.position,
            reservationId: d.reservationId,
            expiresAt: d.expiresAt,
          } : u)
        })
      },
      'position-update': (d: any) => {
        setUsers(prev => prev.map(u =>
          u.id === d.userId ? { ...u, currentPosition: d.currentPosition, status: 'waiting' } : u
        ))
      },
    })
    sseRef.current = sse
    return () => sse.close()
  }, [productId])

  const autoCompletePurchase = async (user: SimUser, reservationId: string, expiresAt: string) => {
    if (!reservationId || !expiresAt) return
    // Check reservation hasn't expired
    if (new Date(expiresAt) <= new Date()) return

    try {
      const result = await purchaseApi.confirm({
        userId: user.id,
        productId,
        reservationId,
        address: `${user.city}, India`,
        paymentMethod: 'UPI (auto)',
        idempotencyKey: `demo-${user.id}-${productId}`,
      })
      updateUser(user.id, { status: 'completed', orderId: result.orderId })
      addUserLog(user.id, `✅ PURCHASED! Order: ${result.orderId?.slice(0,8)}`)
      addLog(`🎉 ${user.name} PURCHASED successfully — Order ${result.orderId?.slice(0,8)}`, 'success')
    } catch (e: any) {
      const msg = e.response?.data?.error ?? 'Purchase failed'
      updateUser(user.id, { status: 'expired' })
      addUserLog(user.id, `❌ ${msg}`)
    }
  }

  const refreshAllStatuses = async () => {
    setUsers(prev => {
      prev.forEach(async u => {
        try {
          const s = await queueApi.getStatus(u.id, productId)
          updateUser(u.id, { status: s.phase?.toLowerCase() as SimUser['status'], position: s.originalPosition, totalParticipants: s.totalParticipants })
        } catch {}
      })
      return prev
    })
  }

  const spawnUsers = async (count: number) => {
    setRunning(true)
    addLog(`🚀 Spawning ${count} simulated users...`, 'info')

    const newUsers: SimUser[] = []
    for (let i = 0; i < count; i++) {
      const userId = `demo-${Date.now()}-${i}-${Math.random().toString(36).slice(2,6)}`
      const name = NAMES[i % NAMES.length]
      const city = CITIES[Math.floor(Math.random() * CITIES.length)]
      const color = COLORS[i % COLORS.length]

      // Register user
      try {
        await usersApi.register({ name, email: `${userId}@demo.com`, city, phone: '', address: `${city}, India` })
        newUsers.push({ id: userId, name, city, color, status: 'idle', log: [`Registered from ${city}`] })
      } catch {}
    }

    setUsers(prev => [...prev, ...newUsers])

    // Join waitlist with stagger
    for (const u of newUsers) {
      try {
        await waitlistApi.join(u.id, productId)
        updateUser(u.id, { status: 'waitlist' })
        addUserLog(u.id, `📋 Joined waitlist`)
      } catch {}
      await new Promise(r => setTimeout(r, 50 + Math.random() * 100))
    }

    addLog(`✅ ${newUsers.length} users joined waitlist`, 'success')
    setRunning(false)
  }

  const clearUsers = () => {
    setUsers([])
    setLog([])
    addLog('🧹 Demo reset', 'info')
  }

  const statusGroups = {
    waitlist: users.filter(u => u.status === 'waitlist').length,
    waiting: users.filter(u => u.status === 'waiting').length,
    checkout: users.filter(u => u.status === 'checkout').length,
    completed: users.filter(u => u.status === 'completed').length,
    rejected: users.filter(u => u.status === 'rejected').length,
  }

  return (
    <div className="card p-5 mt-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-indigo-100 rounded-lg flex items-center justify-center text-sm">🎭</div>
          <span className="font-semibold text-gray-900 text-sm">Multi-User Live Demo</span>
          <span className="badge bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs">Hackathon Demo Mode</span>
        </div>
        <button onClick={clearUsers} className="text-xs text-gray-400 hover:text-gray-600 border border-gray-200 px-2 py-1 rounded-lg">Clear</button>
      </div>

      <p className="text-xs text-gray-500 mb-4">
        Simulate multiple customers experiencing the drop simultaneously. Watch the atomic gate in action as users compete for limited stock.
      </p>

      {/* Spawn controls */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {[3, 5, 8, 12].map(n => (
          <button key={n} onClick={() => spawnUsers(n)} disabled={running}
            className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-sm font-medium transition-all disabled:opacity-50">
            {running ? '⟳' : '+'} {n} Users
          </button>
        ))}
        {!isLive && (
          <button onClick={() => adminApi.startDrop(productId).catch(() => {})}
            className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-xl text-sm font-semibold transition-all ml-auto">
            🔥 Fire Drop Now
          </button>
        )}
      </div>

      {/* Status summary */}
      {users.length > 0 && (
        <div className="flex gap-2 mb-4 flex-wrap">
          {[
            { label: 'Waitlist', count: statusGroups.waitlist, color: 'bg-amber-100 text-amber-700' },
            { label: 'In Queue', count: statusGroups.waiting, color: 'bg-blue-100 text-blue-700' },
            { label: 'Checkout', count: statusGroups.checkout, color: 'bg-green-100 text-green-700' },
            { label: 'Purchased', count: statusGroups.completed, color: 'bg-green-600 text-white' },
            { label: 'Rejected', count: statusGroups.rejected, color: 'bg-red-100 text-red-700' },
          ].map(s => s.count > 0 && (
            <div key={s.label} className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${s.color}`}>
              {s.count} {s.label}
            </div>
          ))}
        </div>
      )}

      {/* User cards */}
      {users.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 mb-4">
          <AnimatePresence>
            {users.map(u => {
              const cfg = STATUS_LABEL[u.status] ?? STATUS_LABEL.idle
              return (
                <motion.div key={u.id} initial={{ scale:0, opacity:0 }} animate={{ scale:1, opacity:1 }}
                  className={`rounded-xl p-2.5 border ${u.status === 'checkout' ? 'border-green-400 ring-1 ring-green-400 ring-offset-1' : u.status === 'completed' ? 'border-green-200' : u.status === 'rejected' ? 'border-red-100' : 'border-gray-100'} bg-white`}>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <div className={`w-5 h-5 rounded-full ${u.color} flex items-center justify-center text-white text-[9px] font-bold shrink-0`}>
                      {u.name[0]}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-900 truncate">{u.name}</p>
                      <p className="text-[9px] text-gray-400">{u.city}</p>
                    </div>
                  </div>
                  <div className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${cfg.bg} ${cfg.color} mb-1.5`}>
                    {cfg.label}
                    {u.status === 'waiting' && u.position && <span className="ml-1">#{u.position}</span>}
                  </div>
                  {u.log.slice(-1).map((l, i) => (
                    <p key={i} className="text-[9px] text-gray-400 font-mono truncate">{l}</p>
                  ))}
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      )}

      {users.length === 0 && (
        <div className="text-center py-8 bg-gray-50 rounded-xl mb-4">
          <p className="text-2xl mb-2">👥</p>
          <p className="text-sm text-gray-500">Add simulated users to see the queue in action</p>
          <p className="text-xs text-gray-400 mt-1">Each user will join the waitlist, get a queue position, and auto-purchase when their turn arrives</p>
        </div>
      )}

      {/* Live event log */}
      <div>
        <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Live Event Log</p>
        <div ref={logRef} className="terminal max-h-40 overflow-y-auto space-y-0.5">
          {log.length === 0 && <p className="text-gray-600">Waiting for events... Add users to begin.</p>}
          {log.map((e, i) => (
            <p key={i} className={e.type === 'success' ? 'success' : e.type === 'error' ? 'error' : e.type === 'warn' ? 'warn' : 'info'}>
              <span className="text-gray-600 mr-2">{e.time}</span>{e.msg}
            </p>
          ))}
        </div>
      </div>

      <p className="text-xs text-gray-400 mt-3 font-mono">
        Sim users auto-complete purchase within 2-10s of checkout. Real users have 60s.
      </p>
    </div>
  )
}
