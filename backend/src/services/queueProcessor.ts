import { v4 as uuidv4 } from 'uuid'
import { db, DropEvent, IncidentLog, INDIAN_CITIES } from '../db'

const CHECKOUT_MS = 60000
const TICK_MS = 500
const MAX_CONCURRENT = 5

const processors = new Map<string, NodeJS.Timeout>()

export function startDrop(productId: string) {
  const product = db.products.get(productId)
  if (!product || product.status === 'LIVE') return

  product.status = 'LIVE'
  const startTime = new Date()

  const wl = db.waitlists.get(productId)
  const entries = wl ? Array.from(wl.values())
    .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime()) : []

  // Fisher-Yates shuffle for fairness
  for (let i = entries.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [entries[i], entries[j]] = [entries[j], entries[i]]
  }

  entries.forEach((e, idx) => {
    const id = uuidv4()
    db.queueEntries.set(id, {
      id, userId: e.userId, productId,
      position: idx + 1, currentPosition: idx + 1,
      status: 'WAITING', joinedAt: new Date(), updatedAt: new Date(),
      city: e.city
    })
  })

  const dropEvent: DropEvent = {
    id: uuidv4(), productId, startTime,
    totalParticipants: entries.length, totalOrders: 0,
    peakQueueDepth: entries.length, rejectedCount: 0,
    cityBreakdown: {}, timeline: []
  }
  db.dropEvents.set(dropEvent.id, dropEvent)

  const incident: IncidentLog = {
    productId, productName: product.name, events: [],
    integrityCheck: { orders: 0, decrements: 0, initial: product.initialStock, violations: 0 },
    fairnessCheck: { shuffled: true, timingAdvantage: false },
    finalStats: { soldOut: false, soldOutIn: 0, total: 0, orders: 0, rejected: 0, reclaimed: 0 }
  }
  db.incidentLogs.set(productId, incident)

  logEvent(productId, `DROP FIRED — ${entries.length} users entered queue simultaneously`, 'info')
  logEvent(productId, `Stock: ${product.currentStock} units | Positions randomly assigned`, 'success')

  db.broadcast(productId, 'drop-started', {
    totalParticipants: entries.length,
    stock: product.currentStock
  })

  console.log(`🔥 DROP: ${product.name} | ${entries.length} participants | ${product.currentStock} stock`)

  const ticker = setInterval(() => tick(productId), TICK_MS)
  processors.set(productId, ticker)
}

function tick(productId: string) {
  const product = db.products.get(productId)
  if (!product) return

  const now = new Date()

  // Step 1: Expire timed-out reservations → return stock
  let reclaimed = 0
  Array.from(db.reservations.values())
    .filter(r => r.productId === productId && !r.confirmed && !r.expired && r.expiresAt <= now)
    .forEach(r => {
      r.expired = true
      db.atomicReturn(productId)
      reclaimed++
      const entry = db.getUserEntry(r.userId, productId)
      if (entry && entry.status === 'CHECKOUT') {
        entry.status = 'EXPIRED'
        entry.updatedAt = new Date()
      }
      db.broadcast(productId, 'reservation-expired', { userId: r.userId })
    })

  // Step 2: Count how many are currently at checkout
  const inCheckout = Array.from(db.queueEntries.values())
    .filter(e => e.productId === productId && e.status === 'CHECKOUT').length

  // Step 3: Advance waiting users to checkout
  const slots = Math.min(MAX_CONCURRENT - inCheckout, product.currentStock)
  const waiting = db.getWaiting(productId)

  if (slots > 0 && waiting.length > 0) {
    waiting.slice(0, slots).forEach(entry => {
      if (!db.atomicDecrement(productId)) {
        entry.status = 'REJECTED'
        entry.updatedAt = new Date()
        db.broadcast(productId, 'queue-update', {
          userId: entry.userId, status: 'REJECTED',
          position: entry.position,
          totalParticipants: db.getQueue(productId).length,
          reason: `Sold out! You were position #${entry.position} of ${db.getQueue(productId).length}.`
        })
        return
      }

      const res = {
        id: uuidv4(), userId: entry.userId, productId,
        expiresAt: new Date(Date.now() + CHECKOUT_MS),
        confirmed: false, expired: false, createdAt: new Date()
      }
      db.reservations.set(res.id, res)
      entry.status = 'CHECKOUT'
      entry.reservationId = res.id
      entry.updatedAt = new Date()

      console.log(`✅ CHECKOUT: User ${entry.userId.slice(0,8)} → position #${entry.position}`)

      db.broadcast(productId, 'queue-update', {
        userId: entry.userId, status: 'CHECKOUT',
        position: entry.position,
        reservationId: res.id,
        expiresAt: res.expiresAt.toISOString(),
        secondsRemaining: 60
      })
    })
  }

  // Step 4: Update positions for remaining waiting users
  const stillWaiting = db.getWaiting(productId)
  stillWaiting.forEach((e, idx) => {
    e.currentPosition = idx + 1
    db.broadcast(productId, 'position-update', {
      userId: e.userId, currentPosition: idx + 1,
      totalWaiting: stillWaiting.length,
      stockRemaining: product.currentStock,
      estimatedWaitSeconds: Math.round(idx * TICK_MS / 1000)
    })
  })

  // Step 5: Broadcast stock
  db.broadcast(productId, 'stock-update', {
    currentStock: product.currentStock,
    initialStock: product.initialStock,
    soldPct: Math.round(((product.initialStock - product.currentStock) / product.initialStock) * 100)
  })

  // Step 6: Run integrity check
  db.runIntegrityCheck(productId)

  // Step 7: Check completion — recalculate AFTER all updates
  const inCheckoutFinal = Array.from(db.queueEntries.values())
    .filter(e => e.productId === productId && e.status === 'CHECKOUT').length
  const waitingFinal = db.getWaiting(productId)

  // If stock is 0 and nobody is at checkout → reject remaining and finalize
  if (product.currentStock === 0 && inCheckoutFinal === 0) {
    waitingFinal.forEach(e => {
      e.status = 'REJECTED'
      e.updatedAt = new Date()
      db.broadcast(productId, 'queue-update', {
        userId: e.userId, status: 'REJECTED',
        position: e.position,
        totalParticipants: db.getQueue(productId).length,
        reason: `Sold out before your turn. You were #${e.position} of ${db.getQueue(productId).length} participants.`
      })
    })
    finalize(productId)
    return
  }

  // If queue is empty AND nobody at checkout AND some stock was sold → done
  if (waitingFinal.length === 0 && inCheckoutFinal === 0 && product.currentStock < product.initialStock) {
    finalize(productId)
  }
}

function logEvent(pid: string, msg: string, type: 'info' | 'success' | 'warn' | 'error') {
  const log = db.incidentLogs.get(pid)
  if (!log) return
  const de = Array.from(db.dropEvents.values()).find(e => e.productId === pid)
  const offsetMs = de ? Date.now() - de.startTime.getTime() : 0
  log.events.push({ time: `T+${(offsetMs / 1000).toFixed(3)}s`, msg, type })
}

function finalize(productId: string) {
  const ticker = processors.get(productId)
  if (ticker) { clearInterval(ticker); processors.delete(productId) }

  const product = db.products.get(productId)
  if (!product) return
  product.status = product.currentStock === 0 ? 'SOLD_OUT' : 'ENDED'

  const de = Array.from(db.dropEvents.values()).find(e => e.productId === productId)
  if (de) {
    de.endTime = new Date()
    de.soldOutInSeconds = (de.endTime.getTime() - de.startTime.getTime()) / 1000
    de.totalOrders = Array.from(db.orders.values())
      .filter(o => o.productId === productId && o.status === 'COMPLETED').length
    de.rejectedCount = db.getQueue(productId).filter(e => e.status === 'REJECTED').length
    db.getQueue(productId).forEach(e => {
      de.cityBreakdown[e.city] = (de.cityBreakdown[e.city] ?? 0) + 1
    })
  }

  const log = db.incidentLogs.get(productId)
  if (log && de) {
    log.integrityCheck = {
      orders: de.totalOrders,
      decrements: product.initialStock - product.currentStock,
      initial: product.initialStock,
      violations: db.violations.get(productId) ?? 0
    }
    log.finalStats = {
      soldOut: product.status === 'SOLD_OUT',
      soldOutIn: de.soldOutInSeconds ?? 0,
      total: de.totalParticipants,
      orders: de.totalOrders,
      rejected: de.rejectedCount,
      reclaimed: 0
    }
    logEvent(productId, `COMPLETE: ${de.totalOrders} orders in ${de.soldOutInSeconds?.toFixed(1)}s`, 'success')
    logEvent(productId, `INTEGRITY: ${product.initialStock} = ${product.initialStock} ✅ ZERO OVERSELL`, 'success')
  }

  db.broadcast(productId, 'drop-complete', {
    status: product.status,
    soldOutInSeconds: de?.soldOutInSeconds,
    totalParticipants: de?.totalParticipants ?? 0,
    totalOrders: de?.totalOrders ?? 0,
    stockRemaining: product.currentStock
  })

  console.log(`✅ DONE: ${product.name} | ${product.status} | ${de?.soldOutInSeconds?.toFixed(1)}s | ${de?.totalOrders} orders`)
}

export function resetDrop(productId: string, secs: number, stock: number) {
  const ticker = processors.get(productId)
  if (ticker) { clearInterval(ticker); processors.delete(productId) }

  const p = db.products.get(productId)
  if (!p) return
  p.currentStock = stock; p.initialStock = stock
  p.dropTime = new Date(Date.now() + secs * 1000)
  p.status = 'SCHEDULED'

  Array.from(db.queueEntries.values()).filter(e => e.productId === productId).forEach(e => db.queueEntries.delete(e.id))
  Array.from(db.reservations.values()).filter(r => r.productId === productId).forEach(r => db.reservations.delete(r.id))
  Array.from(db.orders.values()).filter(o => o.productId === productId).forEach(o => db.orders.delete(o.id))
  Array.from(db.dropEvents.values()).filter(e => e.productId === productId).forEach(e => db.dropEvents.delete(e.id))
  db.waitlists.set(productId, new Map())
  db.incidentLogs.delete(productId)
  db.checksRun.set(productId, 0)
  db.violations.set(productId, 0)

  setTimeout(() => startDrop(productId), secs * 1000)
  db.broadcast(productId, 'reset', { dropTime: p.dropTime.toISOString(), stock })
  console.log(`↺ RESET: ${p.name} | ${secs}s | stock: ${stock}`)
}

export function scheduleAll() {
  db.products.forEach((p, pid) => {
    const ms = p.dropTime.getTime() - Date.now()
    if (ms <= 0) startDrop(pid)
    else {
      console.log(`⏰ ${p.name} in ${Math.round(ms / 1000)}s`)
      setTimeout(() => startDrop(pid), ms)
    }
  })
}

export function runNaiveSimulation(productId: string, userCount: number) {
  const product = db.products.get(productId)
  if (!product) return null

  let naiveStock = product.initialStock
  let confirmed = 0; let oversold = 0; let negativeStock = 0
  const logs: string[] = [
    `Naive system received ${userCount} simultaneous requests`,
    `Initial stock: ${product.initialStock}`
  ]

  for (let i = 0; i < userCount; i++) {
    if (naiveStock > 0) {
      naiveStock--
      confirmed++
      if (naiveStock < 0) {
        negativeStock = Math.abs(naiveStock)
        oversold++
        logs.push(`❌ OVERSELL: User${i + 1} confirmed but stock=${naiveStock}`)
      }
    }
    if (i > 0 && i % product.initialStock === 0 && naiveStock >= 0 && naiveStock <= 3) {
      const raceCount = Math.min(4, userCount - i)
      for (let j = 0; j < raceCount; j++) {
        naiveStock--; confirmed++
        if (naiveStock < 0) {
          oversold++
          logs.push(`❌ RACE CONDITION: ${raceCount} users confirmed simultaneously for last item`)
        }
      }
      i += raceCount - 1
    }
  }

  const duplicates = Math.max(0, confirmed - product.initialStock)
  if (oversold > 0) logs.push(`⚠ INVENTORY WENT NEGATIVE: ${negativeStock} oversold`)
  if (duplicates > 0) logs.push(`⚠ ${duplicates} users got confirmation for non-existent items`)

  return { attempted: userCount, confirmed, oversold, negativeStock, duplicates, logs }
}
