import { v4 as uuidv4 } from 'uuid'

export type ProductCategory = 'Phones' | 'Laptops' | 'TVs' | 'Audio' | 'Appliances' | 'Cameras' | 'Gaming' | 'Wearables' | 'Tablets' | 'Accessories'
export type DropStatus = 'SCHEDULED' | 'LIVE' | 'SOLD_OUT' | 'ENDED'
export type QueueStatus = 'WAITLIST' | 'WAITING' | 'CHECKOUT' | 'COMPLETED' | 'REJECTED' | 'EXPIRED'
export type OrderStatus = 'COMPLETED' | 'FAILED' | 'CANCELLED'

export const INDIAN_CITIES = [
  'Mumbai','Delhi','Bangalore','Chennai','Hyderabad','Pune','Kolkata',
  'Ahmedabad','Jaipur','Surat','Lucknow','Kanpur','Nagpur','Indore','Bhopal'
]

export interface Product {
  id: string; name: string; description: string; brand: string
  category: ProductCategory; price: number; originalPrice: number
  imageUrl: string; initialStock: number; currentStock: number
  dropTime: Date; status: DropStatus; createdAt: Date
  specs: Record<string,string>; highlights: string[]
}

export interface User {
  id: string; name: string; email: string; phone: string
  city: string; address: string; createdAt: Date; purchaseHistory: string[]
}

export interface QueueEntry {
  id: string; userId: string; productId: string
  position: number; currentPosition: number; status: QueueStatus
  joinedAt: Date; updatedAt: Date; reservationId?: string
  city: string
}

export interface Reservation {
  id: string; userId: string; productId: string
  expiresAt: Date; confirmed: boolean; expired: boolean; createdAt: Date
}

export interface Order {
  id: string; userId: string; productId: string; reservationId: string
  status: OrderStatus; price: number; address: string
  paymentMethod: string; createdAt: Date; city: string
}

export interface DropEvent {
  id: string; productId: string; startTime: Date; endTime?: Date
  totalParticipants: number; totalOrders: number
  soldOutInSeconds?: number; peakQueueDepth: number; rejectedCount: number
  cityBreakdown: Record<string,number>
  timeline: TimelineEvent[]
}

export interface TimelineEvent {
  offsetMs: number; event: string; detail: string; stock: number
}

export interface DemandSignal {
  timestamp: Date; waitlistCount: number; pageViews: number
  category: ProductCategory; pricePoint: number; discountPercent: number
  city: string
}

export interface IncidentLog {
  productId: string; productName: string
  events: { time: string; msg: string; type: 'info'|'success'|'warn'|'error' }[]
  integrityCheck: { orders: number; decrements: number; initial: number; violations: number }
  fairnessCheck: { shuffled: boolean; timingAdvantage: boolean }
  finalStats: { soldOut: boolean; soldOutIn: number; total: number; orders: number; rejected: number; reclaimed: number }
}

// ── Naive simulation state (for comparison) ──────────────────────────────────
export interface NaiveSimResult {
  attempted: number; confirmed: number; oversold: number
  negativeStock: number; duplicates: number; logs: string[]
}

class Database {
  products = new Map<string, Product>()
  users = new Map<string, User>()
  queueEntries = new Map<string, QueueEntry>()
  reservations = new Map<string, Reservation>()
  orders = new Map<string, Order>()
  dropEvents = new Map<string, DropEvent>()
  waitlists = new Map<string, Map<string, { userId: string; joinedAt: Date; city: string }>>()
  demandSignals = new Map<string, DemandSignal[]>()
  idempotencyKeys = new Map<string, string>()
  pageViews = new Map<string, number>()
  sseClients = new Map<string, Set<(d:string)=>void>>()
  incidentLogs = new Map<string, IncidentLog>()
  checksRun = new Map<string, number>()
  violations = new Map<string, number>()

  // ── SSE ─────────────────────────────────────────────────────────────────
  addSSE(pid: string, cb: (d:string)=>void) {
    if (!this.sseClients.has(pid)) this.sseClients.set(pid, new Set())
    this.sseClients.get(pid)!.add(cb)
    this.pageViews.set(pid, (this.pageViews.get(pid)??0)+1)
  }
  removeSSE(pid: string, cb: (d:string)=>void) { this.sseClients.get(pid)?.delete(cb) }
  broadcast(pid: string, event: string, data: unknown) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    this.sseClients.get(pid)?.forEach(cb => { try { cb(msg) } catch {} })
  }
  broadcastAll(event: string, data: unknown) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    this.sseClients.forEach(s => s.forEach(cb => { try { cb(msg) } catch {} }))
  }

  // ── ATOMIC GATE ──────────────────────────────────────────────────────────
  atomicDecrement(pid: string): boolean {
    const p = this.products.get(pid)
    if (!p || p.currentStock <= 0) return false
    p.currentStock--
    return true
  }
  atomicReturn(pid: string) {
    const p = this.products.get(pid)
    if (p && p.currentStock < p.initialStock) p.currentStock++
  }

  // ── INTEGRITY CHECK ──────────────────────────────────────────────────────
  runIntegrityCheck(pid: string) {
    const product = this.products.get(pid)
    if (!product) return null
    const confirmedOrders = Array.from(this.orders.values())
      .filter(o => o.productId === pid && o.status === 'COMPLETED').length
    const activeReservations = Array.from(this.reservations.values())
      .filter(r => r.productId === pid && !r.confirmed && !r.expired && r.expiresAt > new Date()).length
    const stockRemaining = product.currentStock
    const total = confirmedOrders + activeReservations + stockRemaining
    const violation = total !== product.initialStock

    const checks = (this.checksRun.get(pid) ?? 0) + 1
    this.checksRun.set(pid, checks)
    if (violation) this.violations.set(pid, (this.violations.get(pid)??0)+1)

    return {
      confirmedOrders, activeReservations, stockRemaining,
      initialStock: product.initialStock,
      total, consistent: !violation,
      checksRun: checks, violations: this.violations.get(pid)??0
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────
  getQueue(pid: string) {
    return Array.from(this.queueEntries.values())
      .filter(e => e.productId === pid).sort((a,b) => a.position - b.position)
  }
  getWaiting(pid: string) { return this.getQueue(pid).filter(e => e.status === 'WAITING') }
  getUserEntry(uid: string, pid: string) {
    return Array.from(this.queueEntries.values()).find(e => e.userId===uid && e.productId===pid)
  }
  getActiveReservation(uid: string, pid: string) {
    return Array.from(this.reservations.values())
      .find(r => r.userId===uid && r.productId===pid && !r.confirmed && !r.expired && r.expiresAt>new Date())
  }
  getWaitlistPos(uid: string, pid: string) {
    const wl = this.waitlists.get(pid)
    if (!wl) return -1
    const arr = Array.from(wl.values()).sort((a,b) => a.joinedAt.getTime()-b.joinedAt.getTime())
    return arr.findIndex(e => e.userId===uid)+1
  }

  getMetrics(pid: string) {
    const p = this.products.get(pid)
    const queue = this.getQueue(pid)
    const wl = this.waitlists.get(pid)
    const orders = Array.from(this.orders.values()).filter(o => o.productId===pid && o.status==='COMPLETED')
    const dropEvent = Array.from(this.dropEvents.values()).find(e => e.productId===pid)
    const counts = { WAITING:0, CHECKOUT:0, COMPLETED:0, REJECTED:0, EXPIRED:0 }
    queue.forEach(e => { if (e.status in counts) counts[e.status as keyof typeof counts]++ })
    const dropStart = dropEvent?.startTime
    const ops = dropStart && orders.length > 0
      ? orders.length / Math.max(1,(Date.now()-dropStart.getTime())/1000) : 0

    // city breakdown from queue + waitlist
    const cityMap: Record<string,number> = {}
    queue.forEach(e => { if(e.city) cityMap[e.city] = (cityMap[e.city]??0)+1 })
    // Also include waitlist city data
    const wlData = this.waitlists.get(pid)
    if (wlData) {
      wlData.forEach(entry => {
        if (entry.city) cityMap[entry.city] = (cityMap[entry.city]??0)+1
      })
    }

    return {
      stockRemaining: p?.currentStock??0, initialStock: p?.initialStock??0,
      stockSoldPct: p ? Math.round(((p.initialStock-p.currentStock)/p.initialStock)*100) : 0,
      waitlistCount: wl?.size??0, queueSize: queue.length,
      activeConnections: this.sseClients.get(pid)?.size??0,
      pageViews: this.pageViews.get(pid)??0, ...counts,
      totalOrders: orders.length, ordersPerSec: Math.round(ops*100)/100,
      dropEvent: dropEvent??null, cityBreakdown: cityMap,
      integrity: this.runIntegrityCheck(pid),
    }
  }

  recordSignal(pid: string) {
    const p = this.products.get(pid)
    if (!p) return
    const wlCount = this.waitlists.get(pid)?.size??0
    const disc = Math.round(((p.originalPrice-p.price)/p.originalPrice)*100)
    if (!this.demandSignals.has(pid)) this.demandSignals.set(pid,[])
    const sigs = this.demandSignals.get(pid)!
    const city = INDIAN_CITIES[Math.floor(Math.random()*INDIAN_CITIES.length)]
    sigs.push({ timestamp: new Date(), waitlistCount: wlCount, pageViews: this.pageViews.get(pid)??0,
      category: p.category, pricePoint: p.price, discountPercent: disc, city })
    if (sigs.length > 200) sigs.shift()
  }

  // Add timeline event to drop
  addTimeline(pid: string, event: string, detail: string) {
    const de = Array.from(this.dropEvents.values()).find(e => e.productId===pid)
    if (!de) return
    const p = this.products.get(pid)
    const offsetMs = Date.now() - de.startTime.getTime()
    de.timeline.push({ offsetMs, event, detail, stock: p?.currentStock??0 })
  }
}

export const db = new Database()

// ── SEED 12 PRODUCTS ─────────────────────────────────────────────────────────
export function seedProducts() {
  const now = Date.now()
  const products = [
    {
      name: 'iPhone 16 Pro Max 256GB', brand: 'Apple', category: 'Phones' as ProductCategory,
      price: 134900, originalPrice: 159900,
      imageUrl: 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?w=600',
      initialStock: 50, dropTime: new Date(now + 9*60*1000),
      description: 'Apple iPhone 16 Pro Max with A18 Pro chip, titanium design, 48MP camera, ProMotion display.',
      specs: { Chip:'A18 Pro', Display:'6.9" Super Retina XDR', Camera:'48MP Triple', Battery:'4685mAh', Storage:'256GB' },
      highlights: ['A18 Pro chip', '48MP camera', 'Titanium build', '5G ready']
    },
    {
      name: 'Samsung Galaxy S25 Ultra', brand: 'Samsung', category: 'Phones' as ProductCategory,
      price: 124999, originalPrice: 149999,
      imageUrl: 'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?w=600',
      initialStock: 40, dropTime: new Date(now + 6*60*1000),
      description: 'Samsung Galaxy S25 Ultra with Snapdragon 8 Elite, 200MP camera, built-in S Pen.',
      specs: { Chip:'Snapdragon 8 Elite', Display:'6.9" QHD+ AMOLED', Camera:'200MP Quad', Battery:'5000mAh', Storage:'256GB' },
      highlights: ['200MP camera', 'S Pen included', 'Snapdragon 8 Elite', 'AI features']
    },
    {
      name: 'MacBook Air M3 15"', brand: 'Apple', category: 'Laptops' as ProductCategory,
      price: 134900, originalPrice: 149900,
      imageUrl: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600',
      initialStock: 30, dropTime: new Date(now + 7*60*1000),
      description: 'Apple MacBook Air M3 with 18-hour battery, 8GB RAM, 256GB SSD. Fanless, silent, fast.',
      specs: { Chip:'Apple M3', RAM:'8GB', Storage:'256GB SSD', Display:'15.3" Liquid Retina', Battery:'18hrs' },
      highlights: ['M3 chip', '18-hour battery', 'Fanless design', 'MagSafe charging']
    },
    {
      name: 'Sony WH-1000XM5', brand: 'Sony', category: 'Audio' as ProductCategory,
      price: 19990, originalPrice: 34990,
      imageUrl: 'https://images.unsplash.com/photo-1583394838336-acd977736f90?w=600',
      initialStock: 100, dropTime: new Date(now + 9*60*1000),
      description: 'Industry-leading noise cancelling headphones with 30hr battery and crystal-clear calls.',
      specs: { Battery:'30hrs', 'NC':'Industry Leading', Connectivity:'BT 5.2', Weight:'250g', Driver:'30mm' },
      highlights: ['30hr battery', 'Best-in-class ANC', 'Multipoint connection', 'Quick charge']
    },
    {
      name: 'Samsung 65" Neo QLED 4K', brand: 'Samsung', category: 'TVs' as ProductCategory,
      price: 89990, originalPrice: 149990,
      imageUrl: 'https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?w=600',
      initialStock: 25, dropTime: new Date(now + 5.5*60*1000),
      description: 'Samsung QN90D Neo QLED 4K Smart TV with Quantum Matrix Tech, Dolby Atmos.',
      specs: { Size:'65"', Resolution:'4K UHD', Panel:'Neo QLED', HDR:'HDR10+', Audio:'Dolby Atmos 60W' },
      highlights: ['Neo QLED panel', 'Anti-reflection', 'Dolby Atmos', 'Gaming mode 144Hz']
    },
    {
      name: 'PlayStation 5 Slim', brand: 'Sony', category: 'Gaming' as ProductCategory,
      price: 54990, originalPrice: 59990,
      imageUrl: 'https://images.unsplash.com/photo-1607853202273-797f1c22a38e?w=600',
      initialStock: 60, dropTime: new Date(now + 6.5*60*1000),
      description: 'Sony PlayStation 5 Slim with DualSense controller, 1TB SSD, 4K gaming at 120fps.',
      specs: { CPU:'AMD Zen 2', GPU:'10.28 TFLOPS', Storage:'1TB SSD', Resolution:'4K/120fps', 'Ray Tracing':'Yes' },
      highlights: ['4K 120fps', 'DualSense haptics', '1TB storage', 'Backwards compatible']
    },
    {
      name: 'Dyson V15 Detect Absolute', brand: 'Dyson', category: 'Appliances' as ProductCategory,
      price: 42900, originalPrice: 54900,
      imageUrl: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=600',
      initialStock: 75, dropTime: new Date(now + 8*60*1000),
      description: 'Dyson V15 with laser dust detection, piezo sensor, LCD screen, 60min runtime.',
      specs: { 'Run Time':'60min', Suction:'230AW', 'Bin':'0.77L', Weight:'3.1kg', Filter:'HEPA' },
      highlights: ['Laser dust detection', 'LCD display', '60min runtime', 'HEPA filter']
    },
    {
      name: 'iPad Pro M4 11" 256GB', brand: 'Apple', category: 'Tablets' as ProductCategory,
      price: 99900, originalPrice: 119900,
      imageUrl: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600',
      initialStock: 45, dropTime: new Date(now + 6*60*1000),
      description: 'Apple iPad Pro with M4 chip, Ultra Retina XDR OLED display, Apple Pencil Pro support.',
      specs: { Chip:'Apple M4', Display:'11" Ultra Retina XDR', Storage:'256GB', Camera:'12MP + LiDAR', WiFi:'WiFi 6E' },
      highlights: ['M4 chip', 'OLED display', 'Apple Pencil Pro', 'Thin & light']
    },
    {
      name: 'Canon EOS R6 Mark II', brand: 'Canon', category: 'Cameras' as ProductCategory,
      price: 214995, originalPrice: 269995,
      imageUrl: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=600',
      initialStock: 20, dropTime: new Date(now + 9*60*1000),
      description: 'Canon EOS R6 Mark II full-frame mirrorless with 40fps burst, 4K 60p video.',
      specs: { Sensor:'24.2MP Full Frame', ISO:'100-102400', Burst:'40fps', Video:'4K 60p', Stabilization:'8-stop IBIS' },
      highlights: ['40fps burst', '4K 60p video', '8-stop stabilisation', 'Dual card slots']
    },
    {
      name: 'Apple Watch Ultra 2', brand: 'Apple', category: 'Wearables' as ProductCategory,
      price: 89900, originalPrice: 99900,
      imageUrl: 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=600',
      initialStock: 35, dropTime: new Date(now + 7*60*1000),
      description: 'Apple Watch Ultra 2 with titanium case, 60hr battery, dual-frequency GPS, 100m water resistance.',
      specs: { Case:'49mm Titanium', Battery:'60hrs', GPS:'Dual-frequency', Water:'100m', Display:'Always-on Retina' },
      highlights: ['60hr battery', 'Titanium case', 'Precision GPS', 'Action button']
    },
    {
      name: 'ASUS ROG Zephyrus G16', brand: 'ASUS', category: 'Laptops' as ProductCategory,
      price: 179990, originalPrice: 219990,
      imageUrl: 'https://images.unsplash.com/photo-1593642632559-0c6d3fc62b89?w=600',
      initialStock: 15, dropTime: new Date(now + 9*60*1000),
      description: 'ASUS ROG Zephyrus G16 with RTX 4090, Intel Core i9, 240Hz OLED display.',
      specs: { CPU:'Intel Core i9', GPU:'RTX 4090 16GB', RAM:'32GB DDR5', Display:'16" 240Hz OLED', Storage:'2TB SSD' },
      highlights: ['RTX 4090', '240Hz OLED', 'Core i9', 'MUX Switch']
    },
    {
      name: 'Bose QuietComfort Ultra', brand: 'Bose', category: 'Audio' as ProductCategory,
      price: 32990, originalPrice: 44990,
      imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600',
      initialStock: 80, dropTime: new Date(now + 6*60*1000),
      description: 'Bose QC Ultra with world-class ANC, Immersive Audio, 24hr battery and spatial sound.',
      specs: { Battery:'24hrs', ANC:'CustomTune', Audio:'Immersive Spatial', Weight:'240g', Mic:'4 beamforming mics' },
      highlights: ['CustomTune ANC', 'Immersive Audio', '24hr battery', 'Foldable design']
    },
  ]

  products.forEach(p => {
    const id = uuidv4()
    db.products.set(id, { ...p, id, status: 'SCHEDULED', createdAt: new Date() })
    db.waitlists.set(id, new Map())
    db.demandSignals.set(id, [])
    db.checksRun.set(id, 0)
    db.violations.set(id, 0)
  })

  console.log(`✅ Seeded ${products.length} products`)
  Array.from(db.products.values()).forEach(p => {
    const secs = Math.round((p.dropTime.getTime()-Date.now())/1000)
    console.log(`   [${p.category}] ${p.name} — ₹${p.price.toLocaleString('en-IN')} — Drop in ${secs}s`)
  })
}
