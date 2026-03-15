import express from 'express'
import cors from 'cors'
import { seedProducts, db, INDIAN_CITIES } from './db'
import { scheduleAll } from './services/queueProcessor'
import api from './routes/api'
import { v4 as uuidv4 } from 'uuid'

const app = express()
const PORT = process.env.PORT ?? 4000

app.use(cors({ origin: '*' }))
app.use(express.json())
app.use('/api', api)
app.get('/health', (_, res) => res.json({ status: 'ok', uptime: Math.floor(process.uptime()) }))

seedProducts()
scheduleAll()

// Auto-seed 500-1200 realistic users per product on startup
setTimeout(() => {
  const names = ['Arjun','Priya','Rahul','Sneha','Vikram','Ananya','Rohit','Deepika',
    'Amit','Kavya','Suresh','Nisha','Rajesh','Pooja','Kiran','Meera','Arun','Divya']
  const domains = ['gmail.com','yahoo.com','outlook.com','hotmail.com']

  let totalSeeded = 0
  db.products.forEach((product, pid) => {
    const seedCount = 500 + Math.floor(Math.random() * 700)
    const wl = db.waitlists.get(pid)
    if (!wl) return
    for (let i = 0; i < seedCount; i++) {
      const uid = uuidv4()
      const city = INDIAN_CITIES[Math.floor(Math.random() * INDIAN_CITIES.length)]
      const name = names[Math.floor(Math.random() * names.length)]
      db.users.set(uid, {
        id: uid, name: name + ' ' + i,
        email: 'u' + i + '@' + domains[i % domains.length],
        phone: '', address: city, city,
        createdAt: new Date(), purchaseHistory: []
      })
      wl.set(uid, { userId: uid, joinedAt: new Date(Date.now() - Math.random() * 3600000), city })
      // Record signal for every user so heatmap has full city data
      if (!db.demandSignals.has(pid)) db.demandSignals.set(pid, [])
      const signals = db.demandSignals.get(pid)!
      signals.push({
        timestamp: new Date(Date.now() - Math.random() * 3600000),
        waitlistCount: i,
        pageViews: i * 2,
        category: product.category,
        pricePoint: product.price,
        discountPercent: Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100),
        city
      })
    }
    db.broadcast(pid, 'waitlist-update', { count: wl.size })
    totalSeeded += seedCount
  })
  console.log('Auto-seeded ' + totalSeeded + ' users across all products')
}, 2000)

app.listen(PORT, () => {
  console.log('\n FlashDrop Backend  ->  http://localhost:' + PORT)
  console.log('   Products          ->  http://localhost:' + PORT + '/api/products')
  console.log('   Admin             ->  http://localhost:' + PORT + '/api/admin/metrics\n')
})
