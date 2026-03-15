import { motion } from 'framer-motion'

const CITY_COORDS: Record<string, { x: number; y: number }> = {
  'Delhi': { x: 52, y: 22 }, 'Mumbai': { x: 35, y: 52 }, 'Bangalore': { x: 45, y: 70 },
  'Chennai': { x: 52, y: 72 }, 'Hyderabad': { x: 48, y: 61 }, 'Kolkata': { x: 68, y: 38 },
  'Pune': { x: 37, y: 54 }, 'Ahmedabad': { x: 33, y: 38 }, 'Jaipur': { x: 45, y: 28 },
  'Surat': { x: 33, y: 44 }, 'Lucknow': { x: 57, y: 28 }, 'Kanpur': { x: 56, y: 30 },
  'Nagpur': { x: 49, y: 48 }, 'Indore': { x: 42, y: 42 }, 'Bhopal': { x: 45, y: 40 },
}

export default function IndiaHeatmap({ cityBreakdown }: { cityBreakdown: Record<string, number> }) {
  const maxVal = Math.max(...Object.values(cityBreakdown), 1)

  return (
    <div className="card p-4">
      <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-3">📍 Demand Heatmap</p>
      <div className="relative" style={{ paddingBottom: '100%' }}>
        <div className="absolute inset-0">
          {/* Simplified India SVG outline */}
          <svg viewBox="0 0 100 100" className="w-full h-full opacity-20">
            <path d="M35,15 L65,12 L75,20 L78,30 L72,38 L75,48 L68,55 L70,65 L60,75 L50,82 L45,75 L40,68 L30,60 L25,50 L20,40 L25,30 L30,20 Z" fill="#6b7280" stroke="#9ca3af" strokeWidth="1"/>
          </svg>
          {/* City dots */}
          {Object.entries(CITY_COORDS).map(([city, { x, y }]) => {
            const count = cityBreakdown[city] ?? 0
            const intensity = count / maxVal
            const size = count > 0 ? Math.max(6, intensity * 24) : 4
            return (
              <motion.div
                key={city}
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: count > 0 ? 0.85 : 0.3 }}
                transition={{ delay: Math.random() * 0.5 }}
                style={{
                  position: 'absolute',
                  left: `${x}%`, top: `${y}%`,
                  width: size, height: size,
                  transform: 'translate(-50%, -50%)',
                  borderRadius: '50%',
                  background: count > 0
                    ? `rgba(${Math.round(255 * intensity)}, ${Math.round(80 * (1-intensity))}, 0, 0.8)`
                    : '#d1d5db',
                  boxShadow: count > 0 ? `0 0 ${size}px rgba(249,115,22,0.4)` : 'none',
                }}
                title={`${city}: ${count}`}
              />
            )
          })}
          {/* City labels for top cities */}
          {Object.entries(cityBreakdown)
            .sort((a,b) => b[1]-a[1]).slice(0,3)
            .map(([city, count]) => {
              const coords = CITY_COORDS[city]
              if (!coords) return null
              return (
                <div key={city} style={{ position: 'absolute', left: `${coords.x + 3}%`, top: `${coords.y - 2}%` }}
                  className="text-[8px] font-mono text-gray-600 whitespace-nowrap">
                  {city} ({count})
                </div>
              )
            })}
        </div>
      </div>
      {Object.keys(cityBreakdown).length === 0 && (
        <p className="text-xs text-gray-400 text-center py-2">Seed waitlist to see demand distribution</p>
      )}
      <div className="flex justify-between mt-2 text-xs font-mono text-gray-400">
        <span>Low demand</span>
        <div className="flex gap-0.5">
          {[0.2,0.4,0.6,0.8,1].map(v => (
            <div key={v} className="w-4 h-2 rounded-sm" style={{ background: `rgba(${Math.round(255*v)},${Math.round(80*(1-v))},0,0.7)` }}/>
          ))}
        </div>
        <span>High demand</span>
      </div>
    </div>
  )
}
