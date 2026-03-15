// This endpoint returns drop times relative to NOW (when client requests)
// So every browser refresh gives a fresh countdown
import { Router } from 'express'
import { db } from '../db'

const router = Router()

// GET /api/client-drops - returns all products with drop times
// relative to when this request is made
router.get('/client-drops', (req, res) => {
  const clientNow = Date.now()
  
  const products = Array.from(db.products.values()).map((p, idx) => {
    // If product is already LIVE or SOLD_OUT, return as-is
    if (p.status === 'LIVE' || p.status === 'SOLD_OUT' || p.status === 'ENDED') {
      return {
        id: p.id,
        dropTime: p.dropTime.toISOString(),
        status: p.status
      }
    }
    
    // For SCHEDULED products: give each a fresh drop time
    // Stagger them: product 0 = 2min, product 1 = 3min, product 2 = 4min, etc.
    const staggerMins = [2, 3, 4, 5, 3, 4, 5, 3.5, 6, 4.5, 7, 3]
    const mins = staggerMins[idx] ?? 5
    const freshDropTime = new Date(clientNow + mins * 60 * 1000)
    
    return {
      id: p.id,
      dropTime: freshDropTime.toISOString(),
      status: p.status
    }
  })
  
  res.json({ products, serverTime: clientNow })
})

export default router
