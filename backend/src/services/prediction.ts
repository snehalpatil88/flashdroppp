import { db, ProductCategory } from '../db'

const CATEGORY_BASE: Record<ProductCategory, number> = {
  Phones: 2.9, Laptops: 2.1, TVs: 1.8, Audio: 1.6,
  Appliances: 1.4, Cameras: 1.7, Gaming: 2.5,
  Wearables: 2.0, Tablets: 1.9, Accessories: 1.2
}

function priceElasticity(disc: number): number {
  if (disc >= 50) return 3.4
  if (disc >= 40) return 2.9
  if (disc >= 30) return 2.3
  if (disc >= 20) return 1.8
  if (disc >= 10) return 1.4
  return 1.1
}

function timeDecay(msToDropTime: number): number {
  const m = msToDropTime / 60000
  if (m <= 0) return 1.6
  if (m <= 1) return 1.45
  if (m <= 5) return 1.3
  if (m <= 15) return 1.18
  if (m <= 30) return 1.1
  return 1.0
}

function growthRate(history: number[]): number {
  if (history.length < 3) return 1.0
  const recent = history.slice(-12)
  let g = 0
  for (let i = 1; i < recent.length; i++) {
    if (recent[i-1] > 0) g += (recent[i] - recent[i-1]) / recent[i-1]
  }
  return Math.max(0.5, Math.min(3.5, 1 + (g / (recent.length-1)) * 6))
}

function cityDemandFactor(pid: string): number {
  const signals = db.demandSignals.get(pid) ?? []
  const citySet = new Set(signals.map(s => s.city))
  // More diverse city coverage = higher organic demand
  return 1 + Math.min(0.4, citySet.size * 0.03)
}

export interface PredictionResult {
  predictedDemand: number
  lowerBound: number
  upperBound: number
  confidenceScore: number
  recommendedStock: number
  estimatedSelloutSeconds: number
  demandTier: 'LOW'|'MODERATE'|'HIGH'|'EXTREME'
  priceElasticity: number
  oversubscriptionRatio: number
  factors: {
    waitlistBaseline: number
    categoryMultiplier: number
    priceMultiplier: number
    timeDecayFactor: number
    growthMomentum: number
    cityDiversityFactor: number
    historicalBaseline: number
  }
  hourlyForecast: { hour: string; demand: number; confidence: number }[]
  whatIfScenarios: { stock: number; fillRate: number; rejections: number }[]
  cityForecast: { city: string; demand: number; pct: number }[]
  momentumScore: number
  velocityPerMin: number
  predictedPeakTime: string
}

export function predictDemand(productId: string): PredictionResult {
  const product = db.products.get(productId)
  if (!product) throw new Error('Product not found')

  const signals = db.demandSignals.get(productId) ?? []
  const waitlistCount = db.waitlists.get(productId)?.size ?? 0
  const pageViews = db.pageViews.get(productId) ?? 0
  const disc = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
  const msToDropTime = product.dropTime.getTime() - Date.now()

  // ── Factors ──────────────────────────────────────────────────────────────
  const waitlistBaseline = waitlistCount * 15  // 15x conversion ratio
  const pageViewContrib = pageViews * 0.35
  const baseEstimate = Math.max(waitlistBaseline, pageViewContrib, 50)

  const categoryMult = CATEGORY_BASE[product.category] ?? 1.5
  const priceMult = priceElasticity(disc)
  const timeFactor = timeDecay(msToDropTime)
  const growthMomentum = growthRate(signals.map(s => s.waitlistCount))
  const cityFactor = cityDemandFactor(productId)

  // Historical baseline from same category
  const historicalBaseline = (() => {
    const past = Array.from(db.dropEvents.values())
    const sameCat = past.filter(e => db.products.get(e.productId)?.category === product.category)
    if (!sameCat.length) return 0
    return sameCat.reduce((s,e) => s + e.totalParticipants, 0) / sameCat.length
  })()

  const combined = baseEstimate * categoryMult * priceMult * timeFactor * growthMomentum * cityFactor
  const predictedDemand = historicalBaseline > 0
    ? Math.round(combined * 0.65 + historicalBaseline * 0.35)
    : Math.round(combined)

  // Confidence & bounds
  const signalScore = Math.min(35, signals.length * 0.35)
  const wlScore = Math.min(30, waitlistCount * 0.1)
  const histScore = historicalBaseline > 0 ? 20 : 0
  const confidenceScore = Math.round(Math.min(96, 10 + signalScore + wlScore + histScore))
  const margin = 1 - confidenceScore/100
  const lowerBound = Math.round(predictedDemand * (1 - margin))
  const upperBound = Math.round(predictedDemand * (1 + margin))

  // Recommended stock (10% of predicted demand, min 10)
  const recommendedStock = Math.max(10, Math.round(predictedDemand * 0.10))

  // Sellout time estimate
  const checkoutsPerSec = 5 / 0.8
  const estimatedSelloutSeconds = Math.max(1, Math.round(product.currentStock / checkoutsPerSec))

  const demandRatio = predictedDemand / Math.max(1, product.currentStock)
  const demandTier = demandRatio > 60 ? 'EXTREME' : demandRatio > 25 ? 'HIGH' : demandRatio > 10 ? 'MODERATE' : 'LOW'

  // Hourly forecast (gaussian around drop hour)
  const dropHour = product.dropTime.getHours()
  const hourlyForecast = Array.from({ length: 24 }, (_, i) => {
    const dist = Math.abs(i - dropHour)
    const factor = Math.exp(-0.5 * Math.pow(dist / 2.5, 2))
    const demand = Math.round(predictedDemand * factor * (0.7 + Math.random() * 0.6))
    const conf = Math.round(Math.max(20, confidenceScore - dist * 5))
    return { hour: `${String(i).padStart(2,'0')}:00`, demand, confidence: conf }
  })

  // What-if scenarios
  const whatIfScenarios = [25, 50, 100, 200, 500].map(stock => ({
    stock, fillRate: Math.round(Math.min(100, (stock/predictedDemand)*100)),
    rejections: Math.max(0, predictedDemand - stock)
  }))

  // City forecast
  const citySignals = signals.slice(-50)
  const cityCounts: Record<string,number> = {}
  citySignals.forEach(s => { cityCounts[s.city] = (cityCounts[s.city]??0)+1 })
  const totalCitySignals = Object.values(cityCounts).reduce((a,b)=>a+b, 1)
  const cityForecast = Object.entries(cityCounts)
    .sort((a,b) => b[1]-a[1]).slice(0,8)
    .map(([city,count]) => ({
      city, demand: Math.round((count/totalCitySignals)*predictedDemand),
      pct: Math.round((count/totalCitySignals)*100)
    }))

  // Momentum
  const recentSignals = signals.slice(-10)
  const velocityPerMin = recentSignals.length > 1
    ? (recentSignals[recentSignals.length-1].waitlistCount - recentSignals[0].waitlistCount)
      / Math.max(1, (recentSignals[recentSignals.length-1].timestamp.getTime() - recentSignals[0].timestamp.getTime()) / 60000)
    : 0
  const momentumScore = Math.min(100, Math.round(velocityPerMin * 5 + waitlistCount * 0.05))

  const dropDate = new Date(product.dropTime)
  dropDate.setMinutes(dropDate.getMinutes() - 5)
  const predictedPeakTime = dropDate.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' })

  return {
    predictedDemand, lowerBound, upperBound, confidenceScore,
    recommendedStock, estimatedSelloutSeconds, demandTier,
    priceElasticity: priceMult, oversubscriptionRatio: Math.round(demandRatio*10)/10,
    factors: {
      waitlistBaseline: Math.round(waitlistBaseline),
      categoryMultiplier: categoryMult, priceMultiplier: priceMult,
      timeDecayFactor: timeFactor, growthMomentum: Math.round(growthMomentum*100)/100,
      cityDiversityFactor: Math.round(cityFactor*100)/100,
      historicalBaseline: Math.round(historicalBaseline),
    },
    hourlyForecast, whatIfScenarios, cityForecast,
    momentumScore, velocityPerMin: Math.round(velocityPerMin*10)/10,
    predictedPeakTime,
  }
}
