export type ProductCategory = 'Phones'|'Laptops'|'TVs'|'Audio'|'Appliances'|'Cameras'|'Gaming'|'Wearables'|'Tablets'|'Accessories'
export type DropStatus = 'SCHEDULED'|'LIVE'|'SOLD_OUT'|'ENDED'
export type QueuePhase = 'NOT_JOINED'|'WAITLIST'|'WAITING'|'CHECKOUT'|'COMPLETED'|'REJECTED'|'EXPIRED'

export interface DropMetrics {
  stockRemaining: number; initialStock: number; stockSoldPct: number
  waitlistCount: number; queueSize: number; activeConnections: number; pageViews: number
  WAITING: number; CHECKOUT: number; COMPLETED: number; REJECTED: number; EXPIRED: number
  totalOrders: number; ordersPerSec: number
  dropEvent: DropEvent|null
  cityBreakdown: Record<string,number>
  integrity: IntegrityResult|null
}

export interface IntegrityResult {
  confirmedOrders: number; activeReservations: number; stockRemaining: number
  initialStock: number; total: number; consistent: boolean
  checksRun: number; violations: number
}

export interface Product {
  id: string; name: string; description: string; brand: string
  category: ProductCategory; price: number; originalPrice: number
  imageUrl: string; initialStock: number; currentStock: number
  dropTime: string; status: DropStatus
  specs: Record<string,string>; highlights: string[]
  metrics: DropMetrics; prediction?: PredictionResult
}

export interface PredictionResult {
  predictedDemand: number; lowerBound: number; upperBound: number
  confidenceScore: number; recommendedStock: number
  estimatedSelloutSeconds: number
  demandTier: 'LOW'|'MODERATE'|'HIGH'|'EXTREME'
  priceElasticity: number; oversubscriptionRatio: number
  factors: {
    waitlistBaseline: number; categoryMultiplier: number; priceMultiplier: number
    timeDecayFactor: number; growthMomentum: number; cityDiversityFactor: number; historicalBaseline: number
  }
  hourlyForecast: { hour: string; demand: number; confidence: number }[]
  whatIfScenarios: { stock: number; fillRate: number; rejections: number }[]
  cityForecast: { city: string; demand: number; pct: number }[]
  momentumScore: number; velocityPerMin: number; predictedPeakTime: string
}

export interface QueueStatus {
  phase: QueuePhase; originalPosition?: number; currentPosition?: number
  totalWaiting?: number; totalParticipants?: number; stockRemaining?: number
  estimatedWaitSeconds?: number; waitlistPosition?: number; waitlistCount?: number
  dropTime?: string
  reservation?: { id: string; expiresAt: string; secondsRemaining: number }
}

export interface User {
  id: string; name: string; email: string; phone: string
  city: string; address: string; createdAt: string; purchaseHistory: string[]
}

export interface Order {
  id: string; userId: string; productId: string; status: string
  price: number; address: string; paymentMethod: string; createdAt: string; city: string
  estimatedDelivery?: string
  product?: { name: string; brand: string; imageUrl: string; category: string }
}

export interface DropEvent {
  id: string; productId: string; startTime: string; endTime?: string
  totalParticipants: number; totalOrders: number; soldOutInSeconds?: number
  peakQueueDepth: number; rejectedCount: number
  cityBreakdown: Record<string,number>
  timeline: { offsetMs: number; event: string; detail: string; stock: number }[]
}

export interface IncidentLog {
  productId: string; productName: string
  events: { time: string; msg: string; type: 'info'|'success'|'warn'|'error' }[]
  integrityCheck: { orders: number; decrements: number; initial: number; violations: number }
  fairnessCheck: { shuffled: boolean; timingAdvantage: boolean }
  finalStats: { soldOut: boolean; soldOutIn: number; total: number; orders: number; rejected: number; reclaimed: number }
}

export interface NaiveSimResult {
  attempted: number; confirmed: number; oversold: number
  negativeStock: number; duplicates: number; logs: string[]
}
