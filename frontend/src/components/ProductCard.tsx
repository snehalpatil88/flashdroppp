import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Product } from '../types'
import { StockBar } from './ui'
import LiveCountdown from './LiveCountdown'

const STATUS_CFG = {
  SCHEDULED: { label: 'Upcoming', dot: 'bg-amber-400', bg: 'bg-amber-50', text: 'text-amber-700' },
  LIVE: { label: 'LIVE NOW', dot: 'bg-green-500', bg: 'bg-green-50', text: 'text-green-700' },
  SOLD_OUT: { label: 'Sold Out', dot: 'bg-gray-400', bg: 'bg-gray-100', text: 'text-gray-500' },
  ENDED: { label: 'Ended', dot: 'bg-gray-400', bg: 'bg-gray-100', text: 'text-gray-500' },
}

const CAT_ICONS: Record<string, string> = {
  Phones: '📱', Laptops: '💻', TVs: '📺', Audio: '🎧',
  Appliances: '🏠', Cameras: '📷', Gaming: '🎮', Wearables: '⌚', Tablets: '📲', Accessories: '🔌'
}

export default function ProductCard({ product, index = 0 }: { product: Product; index?: number }) {
  const cfg = STATUS_CFG[product.status]
  const disc = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
  const isLive = product.status === 'LIVE'
  const isDone = product.status === 'SOLD_OUT' || product.status === 'ENDED'

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
      <Link to={`/product/${product.id}`} className="block group">
        <div className={`card overflow-hidden hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 ${isLive ? 'ring-2 ring-brand-400 ring-offset-1' : ''}`}>
          <div className="relative bg-gray-100 aspect-[4/3] overflow-hidden">
            <img src={product.imageUrl} alt={product.name}
              className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 ${isDone ? 'grayscale opacity-60' : ''}`}
              onError={e => { (e.target as HTMLImageElement).src = `https://placehold.co/400x300?text=${encodeURIComponent(product.brand)}` }}
            />
            {disc > 0 && <div className="absolute top-3 left-3 bg-red-500 text-white text-xs font-bold px-2 py-1 rounded-lg">{disc}% OFF</div>}
            <div className={`absolute top-3 right-3 badge ${cfg.bg} ${cfg.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} ${isLive ? 'live-dot' : ''}`}/>
              {cfg.label}
            </div>
            <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-sm text-xs font-medium text-gray-700 px-2 py-1 rounded-lg flex items-center gap-1">
              <span>{CAT_ICONS[product.category] ?? '🛒'}</span>{product.category}
            </div>
            {isDone && product.metrics.dropEvent && (
              <div className="absolute inset-0 flex items-end justify-center pb-6">
                <div className="bg-black/70 text-white text-xs font-mono px-3 py-1.5 rounded-lg">
                  Sold {product.metrics.initialStock} units in {product.metrics.dropEvent.soldOutInSeconds?.toFixed(1)}s
                </div>
              </div>
            )}
          </div>

          <div className="p-4">
            <p className="text-xs text-gray-500 font-medium mb-0.5">{product.brand}</p>
            <h3 className="font-semibold text-gray-900 text-sm leading-tight mb-3 line-clamp-2">{product.name}</h3>
            <div className="flex items-baseline gap-2 mb-3">
              <span className="font-display text-xl font-bold text-gray-900">₹{product.price.toLocaleString('en-IN')}</span>
              {product.originalPrice > product.price && <span className="text-sm text-gray-400 line-through">₹{product.originalPrice.toLocaleString('en-IN')}</span>}
            </div>

            {isLive && (
              <div className="mb-3">
                <StockBar current={product.metrics.stockRemaining} initial={product.metrics.initialStock} height="h-1.5" showNumbers={false}/>
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-red-500 font-semibold">{product.metrics.stockRemaining} left</span>
                  <span className="text-xs text-gray-400 font-mono">{product.metrics.WAITING} in queue</span>
                </div>
              </div>
            )}

            {product.status === 'SCHEDULED' && (
              <div className="mb-3">
                <LiveCountdown targetTime={product.dropTime}/>
              </div>
            )}

            {product.status === 'SCHEDULED' && product.metrics.waitlistCount > 0 && (
              <div className="flex items-center gap-1 mt-2">
                <div className="flex -space-x-1">
                  {[...Array(Math.min(3, product.metrics.waitlistCount))].map((_, i) => (
                    <div key={i} className="w-5 h-5 rounded-full bg-brand-100 border-2 border-white flex items-center justify-center">
                      <span className="text-[8px] text-brand-600 font-bold">{String.fromCharCode(65+i)}</span>
                    </div>
                  ))}
                </div>
                <span className="text-xs text-gray-500">{product.metrics.waitlistCount.toLocaleString()} registered</span>
              </div>
            )}

            {product.prediction && product.status === 'SCHEDULED' && (
              <div className={`mt-2 text-xs px-2 py-1 rounded-lg font-medium ${
                product.prediction.demandTier === 'EXTREME' ? 'bg-red-50 text-red-600' :
                product.prediction.demandTier === 'HIGH' ? 'bg-orange-50 text-orange-600' :
                product.prediction.demandTier === 'MODERATE' ? 'bg-amber-50 text-amber-600' : 'bg-green-50 text-green-600'
              }`}>
                AI: {product.prediction.demandTier} demand · {product.prediction.oversubscriptionRatio}x oversubscribed
              </div>
            )}
          </div>
        </div>
      </Link>
    </motion.div>
  )
}
