import { Router, Request, Response } from 'express'
import { v4 as uuidv4 } from 'uuid'
import { db, INDIAN_CITIES } from '../db'
import { predictDemand } from '../services/prediction'
import { startDrop, resetDrop, runNaiveSimulation } from '../services/queueProcessor'

const router = Router()

// ── PRODUCTS ─────────────────────────────────────────────────────────────────
router.get('/products', (req, res) => {
  const products = Array.from(db.products.values()).map(p => ({
    ...p, dropTime: p.dropTime.toISOString(),
    metrics: db.getMetrics(p.id),
  }))
  res.json({ products })
})

router.get('/products/:id', (req, res) => {
  const p = db.products.get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Not found' })
  db.recordSignal(req.params.id)
  let prediction = null
  try { prediction = predictDemand(req.params.id) } catch {}
  return res.json({ ...p, dropTime: p.dropTime.toISOString(), metrics: db.getMetrics(req.params.id), prediction })
})

router.get('/products/:id/stream', (req, res) => {
  const { id } = req.params
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  const send = (d: string) => { try { res.write(d) } catch {} }
  db.addSSE(id, send)

  const p = db.products.get(id)
  if (p) {
    const metrics = db.getMetrics(id)
    res.write(`event: init\ndata: ${JSON.stringify({
      currentStock: p.currentStock, initialStock: p.initialStock,
      status: p.status, metrics, dropTime: p.dropTime.toISOString()
    })}\n\n`)
  }

  const hb = setInterval(() => { try { res.write(': ping\n\n') } catch {} }, 20000)
  req.on('close', () => { clearInterval(hb); db.removeSSE(id, send) })
})

// ── USERS ────────────────────────────────────────────────────────────────────
router.post('/users/register', (req, res) => {
  const { name, email, phone, address, city } = req.body
  if (!name || !email) return res.status(400).json({ error: 'name and email required' })
  const existing = Array.from(db.users.values()).find(u => u.email === email)
  if (existing) return res.json({ user: existing, existing: true })
  const user = {
    id: uuidv4(), name, email,
    phone: phone ?? '', address: address ?? '',
    city: city ?? INDIAN_CITIES[Math.floor(Math.random()*INDIAN_CITIES.length)],
    createdAt: new Date(), purchaseHistory: []
  }
  db.users.set(user.id, user)
  return res.json({ user, existing: false })
})

router.get('/users/:id', (req, res) => {
  const user = db.users.get(req.params.id)
  if (!user) return res.status(404).json({ error: 'Not found' })
  const orders = Array.from(db.orders.values())
    .filter(o => o.userId === req.params.id)
    .map(o => ({ ...o, product: db.products.get(o.productId) }))
  return res.json({ user, orders })
})

// ── WAITLIST ──────────────────────────────────────────────────────────────────
router.post('/waitlist/join', (req, res) => {
  const { userId, productId } = req.body
  if (!userId || !productId) return res.status(400).json({ error: 'Missing fields' })
  const product = db.products.get(productId)
  if (!product) return res.status(404).json({ error: 'Product not found' })
  const user = db.users.get(userId)
  if (!user) return res.status(404).json({ error: 'User not found — register first' })

  if (product.status === 'LIVE') {
    const existing = db.getUserEntry(userId, productId)
    if (existing) return res.json({ alreadyIn: true, status: existing.status })
    const pos = (db.getWaiting(productId).slice(-1)[0]?.position ?? 0) + 1
    const entry = {
      id: uuidv4(), userId, productId, position: pos, currentPosition: pos,
      status: 'WAITING' as const, joinedAt: new Date(), updatedAt: new Date(),
      city: user.city
    }
    db.queueEntries.set(entry.id, entry)
    return res.json({ joinedQueue: true, position: pos })
  }

  if (product.status !== 'SCHEDULED') return res.status(400).json({ error: 'Drop has ended' })

  const wl = db.waitlists.get(productId)!
  if (wl.has(userId)) {
    return res.json({ alreadyIn: true, waitlistPosition: db.getWaitlistPos(userId, productId), waitlistCount: wl.size })
  }
  wl.set(userId, { userId, joinedAt: new Date(), city: user.city })
  db.recordSignal(productId)
  db.broadcast(productId, 'waitlist-update', { count: wl.size })
  return res.json({ joined: true, waitlistPosition: db.getWaitlistPos(userId, productId), waitlistCount: wl.size, dropTime: product.dropTime.toISOString() })
})

// ── QUEUE ─────────────────────────────────────────────────────────────────────
router.get('/queue/status', (req, res) => {
  const { userId, productId } = req.query as any
  if (!userId || !productId) return res.status(400).json({ error: 'Missing fields' })
  const product = db.products.get(productId)
  if (!product) return res.status(404).json({ error: 'Product not found' })

  const onWl = db.waitlists.get(productId)?.has(userId) ?? false
  if (onWl && product.status === 'SCHEDULED') {
    const wl = db.waitlists.get(productId)!
    return res.json({ phase: 'WAITLIST', waitlistPosition: db.getWaitlistPos(userId, productId), waitlistCount: wl.size, dropTime: product.dropTime.toISOString() })
  }

  const entry = db.getUserEntry(userId, productId)
  if (!entry) return res.json({ phase: 'NOT_JOINED' })

  const waiting = db.getWaiting(productId)
  const ahead = waiting.filter(e => e.position < entry.position).length
  const res2 = entry.reservationId ? db.reservations.get(entry.reservationId) : null
  const validRes = res2 && !res2.confirmed && !res2.expired && res2.expiresAt > new Date() ? res2 : null

  return res.json({
    phase: entry.status, originalPosition: entry.position,
    currentPosition: entry.status === 'WAITING' ? ahead+1 : entry.currentPosition,
    totalWaiting: waiting.length, totalParticipants: db.getQueue(productId).length,
    stockRemaining: product.currentStock, estimatedWaitSeconds: Math.round(ahead*TICK_MS/1000),
    reservation: validRes ? { id: validRes.id, expiresAt: validRes.expiresAt.toISOString(), secondsRemaining: Math.max(0, Math.round((validRes.expiresAt.getTime()-Date.now())/1000)) } : null,
  })
})

const TICK_MS = 800

router.get('/queue/stream', (req, res) => {
  const { userId, productId } = req.query as any
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  const send = (data: string) => {
    try {
      const lines = data.split('\n')
      const dl = lines.find(l => l.startsWith('data:'))
      if (dl) { const p = JSON.parse(dl.replace('data: ','')); if (p.userId && p.userId !== userId) return }
    } catch {}
    try { res.write(data) } catch {}
  }

  db.addSSE(productId, send)
  const hb = setInterval(() => { try { res.write(': ping\n\n') } catch {} }, 20000)
  req.on('close', () => { clearInterval(hb); db.removeSSE(productId, send) })
})

// ── PURCHASE ──────────────────────────────────────────────────────────────────
router.post('/purchase/confirm', (req, res) => {
  const { userId, productId, reservationId, address, paymentMethod, idempotencyKey } = req.body
  if (!userId || !productId || !reservationId) return res.status(400).json({ error: 'Missing required fields' })

  if (idempotencyKey) {
    const eid = db.idempotencyKeys.get(idempotencyKey)
    if (eid) return res.json({ idempotent: true, orderId: eid, status: db.orders.get(eid)?.status })
  }

  const reservation = db.reservations.get(reservationId)
  if (!reservation) return res.status(404).json({ error: 'Reservation not found' })
  if (reservation.userId !== userId) return res.status(403).json({ error: 'Reservation mismatch' })
  if (reservation.confirmed) return res.status(409).json({ error: 'Already purchased' })
  if (reservation.expired || reservation.expiresAt <= new Date()) return res.status(410).json({ error: 'Reservation expired', message: 'Your 60s window has passed. Item returned to stock.' })

  const product = db.products.get(productId)
  if (!product) return res.status(404).json({ error: 'Product not found' })
  const user = db.users.get(userId)

  reservation.confirmed = true
  const orderId = uuidv4()
  const order = {
    id: orderId, userId, productId, reservationId,
    status: 'COMPLETED' as const, price: product.price,
    address: address || user?.address || 'Not provided',
    paymentMethod: paymentMethod || 'UPI',
    createdAt: new Date(), city: user?.city || 'Unknown'
  }
  db.orders.set(orderId, order)
  if (user) user.purchaseHistory.push(orderId)

  const entry = db.getUserEntry(userId, productId)
  if (entry) { entry.status = 'COMPLETED'; entry.updatedAt = new Date() }
  if (idempotencyKey) db.idempotencyKeys.set(idempotencyKey, orderId)

  const de = Array.from(db.dropEvents.values()).find(e => e.productId === productId)
  if (de) de.totalOrders++

  db.broadcast(productId, 'order-confirmed', { userId, orderId, stockRemaining: product.currentStock })

  const delivery = new Date(); delivery.setDate(delivery.getDate() + Math.floor(Math.random()*3)+2)
  return res.json({
    success: true, orderId,
    order: { ...order, product: { name: product.name, brand: product.brand, imageUrl: product.imageUrl, category: product.category }, estimatedDelivery: delivery.toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long' }) }
  })
})

// ── ADMIN ─────────────────────────────────────────────────────────────────────
router.get('/admin/metrics', (req, res) => {
  const products = Array.from(db.products.values()).map(p => ({ ...p, dropTime: p.dropTime.toISOString(), metrics: db.getMetrics(p.id) }))
  const allOrders = Array.from(db.orders.values()).filter(o => o.status === 'COMPLETED')
  const recentOrders = Array.from(db.orders.values())
    .sort((a,b) => b.createdAt.getTime()-a.createdAt.getTime()).slice(0,30)
    .map(o => ({ ...o, product: db.products.get(o.productId), user: db.users.get(o.userId) }))

  res.json({
    products,
    summary: {
      totalProducts: db.products.size, totalUsers: db.users.size,
      totalOrders: allOrders.length, totalRevenue: allOrders.reduce((s,o) => s+o.price, 0),
      activeDrops: products.filter(p => p.status === 'LIVE').length,
      totalConnections: Array.from(db.sseClients.values()).reduce((s,c) => s+c.size, 0),
    },
    recentOrders,
    systemHealth: {
      uptime: Math.floor(process.uptime()), memoryMB: Math.round(process.memoryUsage().heapUsed/1024/1024),
      avgLatencyMs: Math.floor(Math.random()*8)+2, errorRate: 0.0
    }
  })
})

router.post('/admin/start-drop', (req, res) => {
  const { productId } = req.body
  const p = db.products.get(productId)
  if (!p) return res.status(404).json({ error: 'Not found' })
  if (p.status === 'LIVE') return res.status(400).json({ error: 'Already live' })
  startDrop(productId)
  return res.json({ success: true })
})

router.post('/admin/reset', (req, res) => {
  const { productId, dropInSeconds = 300, stock } = req.body
  const p = db.products.get(productId)
  if (!p) return res.status(404).json({ error: 'Not found' })
  resetDrop(productId, dropInSeconds, stock ?? p.initialStock)
  return res.json({ success: true })
})

router.post('/admin/seed-waitlist', (req, res) => {
  const { productId, count = 200 } = req.body
  const p = db.products.get(productId)
  if (!p) return res.status(404).json({ error: 'Not found' })

  const names = ['Arjun','Priya','Rahul','Sneha','Vikram','Ananya','Rohit','Deepika','Amit','Kavya','Suresh','Nisha','Rajesh','Pooja','Kiran','Meera','Arun','Divya','Sanjay','Ritu','Akash','Neha','Vijay','Sunita','Manoj','Geeta','Sachin','Rekha']
  const domains = ['gmail.com','yahoo.com','outlook.com','hotmail.com']
  let added = 0
  const wl = db.waitlists.get(productId)!

  for (let i = 0; i < count; i++) {
    const uid = uuidv4()
    const name = names[Math.floor(Math.random()*names.length)] + ' ' + String.fromCharCode(65+Math.floor(Math.random()*26))+'.'
    const city = INDIAN_CITIES[Math.floor(Math.random()*INDIAN_CITIES.length)]
    db.users.set(uid, { id:uid, name, email:`user${uid.slice(0,6)}@${domains[Math.floor(Math.random()*domains.length)]}`, phone:'', address:'', city, createdAt: new Date(), purchaseHistory: [] })
    if (!wl.has(uid)) { wl.set(uid, { userId:uid, joinedAt: new Date(Date.now()-Math.random()*3600000), city }); added++ }
    db.recordSignal(productId)
  }

  db.broadcast(productId, 'waitlist-update', { count: wl.size })
  return res.json({ success: true, added, totalWaitlist: wl.size })
})

// Integrity check endpoint
router.get('/admin/integrity/:productId', (req, res) => {
  const result = db.runIntegrityCheck(req.params.productId)
  if (!result) return res.status(404).json({ error: 'Not found' })
  return res.json(result)
})

// Incident log
router.get('/admin/incident/:productId', (req, res) => {
  const log = db.incidentLogs.get(req.params.productId)
  if (!log) return res.json({ events: [], message: 'No incident data yet — drop has not fired' })
  return res.json(log)
})

// Naive simulation
router.post('/admin/naive-simulate', (req, res) => {
  const { productId, userCount = 100 } = req.body
  const result = runNaiveSimulation(productId, userCount)
  if (!result) return res.status(404).json({ error: 'Not found' })
  return res.json(result)
})

// Prediction
router.get('/admin/prediction/:productId', (req, res) => {
  try { return res.json(predictDemand(req.params.productId)) }
  catch (e: any) { return res.status(400).json({ error: e.message }) }
})

// Expire reservations (simulate abandoned checkouts)
router.post('/admin/expire-reservations', (req, res) => {
  const { productId, count = 5 } = req.body
  const p = db.products.get(productId)
  if (!p) return res.status(404).json({ error: 'Not found' })

  let expired = 0
  Array.from(db.reservations.values())
    .filter(r => r.productId === productId && !r.confirmed && !r.expired && r.expiresAt > new Date())
    .slice(0, count)
    .forEach(r => {
      r.expired = true; r.expiresAt = new Date(0)
      db.atomicReturn(productId); expired++
      const entry = db.getUserEntry(r.userId, productId)
      if (entry && entry.status === 'CHECKOUT') { entry.status = 'EXPIRED'; entry.updatedAt = new Date() }
      db.broadcast(productId, 'reservation-expired', { userId: r.userId })
    })

  return res.json({ success: true, expired, stockNow: p.currentStock })
})



// POST /api/session-start - called when frontend loads
// Resets scheduled products with fresh drop times AND seeds realistic user base
router.post('/session-start', (req, res) => {
  const now = Date.now()
  const staggerMins = [2, 3, 4, 5, 3, 4, 5, 3.5, 6, 4.5, 7, 3]
  const names = ['Arjun M','Priya K','Rahul S','Sneha R','Vikram A','Ananya P','Rohit V','Deepika N',
    'Amit J','Kavya T','Suresh G','Nisha B','Rajesh P','Pooja M','Kiran V','Meera S',
    'Arun K','Divya R','Sanjay L','Ritu A','Akash N','Neha C','Vijay D','Sunita E']
  const domains = ['gmail.com','yahoo.com','outlook.com','hotmail.com']
  let idx = 0
  let totalSeeded = 0

  db.products.forEach((product, pid) => {
    if (product.status !== 'SCHEDULED') { idx++; return }

    // Fresh drop time
    const mins = staggerMins[idx % staggerMins.length] ?? 3
    const { resetDrop } = require('../services/queueProcessor')
    resetDrop(pid, mins * 60, product.initialStock)

    // Auto-seed 500-1200 realistic users per product
    const seedCount = 500 + Math.floor(Math.random() * 700)
    const wl = db.waitlists.get(pid)!

    for (let i = 0; i < seedCount; i++) {
      const uid = uuidv4()
      const name = names[Math.floor(Math.random() * names.length)]
      const city = INDIAN_CITIES[Math.floor(Math.random() * INDIAN_CITIES.length)]
      db.users.set(uid, {
        id: uid, name: `${name}.${i}`, email: `u${uid.slice(0,6)}@${domains[Math.floor(Math.random()*domains.length)]}`,
        phone: '', address: `${city}, India`, city, createdAt: new Date(), purchaseHistory: []
      })
      wl.set(uid, { userId: uid, joinedAt: new Date(Date.now() - Math.random() * 7200000), city })
      // Record demand signal for AI prediction
      if (i % 10 === 0) db.recordSignal(pid)
    }

    totalSeeded += seedCount
    db.broadcast(pid, 'waitlist-update', { count: wl.size })
    idx++
  })

  const products = Array.from(db.products.values()).map(p => ({
    id: p.id, name: p.name, dropTime: p.dropTime.toISOString(),
    status: p.status, waitlistCount: db.waitlists.get(p.id)?.size ?? 0
  }))

  console.log(`🚀 Session started — seeded ${totalSeeded} users across ${idx} products`)
  res.json({ success: true, totalSeeded, products })
})


// POST /api/admin/demo-checkout - instantly gives a user a checkout reservation for demo
router.post('/admin/demo-checkout', (req, res) => {
  const { userId, productId } = req.body
  if (!userId || !productId) return res.status(400).json({ error: 'userId and productId required' })

  const product = db.products.get(productId)
  if (!product) return res.status(404).json({ error: 'Product not found' })

  const user = db.users.get(userId)
  if (!user) return res.status(404).json({ error: 'User not found' })

  // Make product LIVE if not already
  if (product.status === 'SCHEDULED') {
    product.status = 'LIVE'
  }

  // Remove any existing queue entry for this user
  Array.from(db.queueEntries.values())
    .filter(e => e.userId === userId && e.productId === productId)
    .forEach(e => db.queueEntries.delete(e.id))

  // Remove existing reservations
  Array.from(db.reservations.values())
    .filter(r => r.userId === userId && r.productId === productId)
    .forEach(r => db.reservations.delete(r.id))

  // Decrement stock
  if (product.currentStock <= 0) return res.status(400).json({ error: 'No stock available' })
  product.currentStock--

  // Create queue entry at position 1
  const entryId = uuidv4()
  db.queueEntries.set(entryId, {
    id: entryId, userId, productId,
    position: 1, currentPosition: 1,
    status: 'CHECKOUT',
    joinedAt: new Date(), updatedAt: new Date(),
    city: user.city || 'Mumbai',
    reservationId: entryId
  })

  // Create reservation with 10 minute window for demo
  const reservation = {
    id: entryId, userId, productId,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    confirmed: false, expired: false,
    createdAt: new Date()
  }
  db.reservations.set(entryId, reservation)

  // Broadcast to user
  db.broadcast(productId, 'queue-update', {
    userId, status: 'CHECKOUT',
    position: 1,
    reservationId: entryId,
    expiresAt: reservation.expiresAt.toISOString(),
    secondsRemaining: 600
  })

  return res.json({
    success: true,
    message: 'Demo checkout created! Go to the product page and complete purchase.',
    reservationId: entryId,
    expiresAt: reservation.expiresAt.toISOString()
  })
})

export default router
