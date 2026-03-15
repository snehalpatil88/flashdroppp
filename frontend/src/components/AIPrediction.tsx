import { useState } from 'react'
import { motion } from 'framer-motion'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts'
import { PredictionResult } from '../types'

const TIER = {
  LOW: { color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200', bar: 'bg-green-400', label: 'Low Demand' },
  MODERATE: { color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', bar: 'bg-amber-400', label: 'Moderate' },
  HIGH: { color: 'text-orange-600', bg: 'bg-orange-50', border: 'border-orange-200', bar: 'bg-orange-500', label: 'High Demand' },
  EXTREME: { color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', bar: 'bg-red-500', label: '🔥 Extreme' },
}

export default function AIPredictionPanel({ prediction, waitlistCount }: { prediction: PredictionResult; waitlistCount: number }) {
  const [tab, setTab] = useState<'overview'|'forecast'|'whatif'|'cities'>('overview')
  const tier = TIER[prediction.demandTier]

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-purple-100 rounded-lg flex items-center justify-center text-sm">🤖</div>
          <span className="font-semibold text-gray-900 text-sm">AI Demand Engine</span>
        </div>
        <div className="flex items-center gap-1.5 bg-purple-50 text-purple-700 text-xs font-medium px-2.5 py-1 rounded-full border border-purple-100">
          <div className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse"/>
          {prediction.confidenceScore}% confidence
        </div>
      </div>

      {/* Confidence interval */}
      <div className={`rounded-xl p-3 border ${tier.bg} ${tier.border} mb-4`}>
        <div className="flex justify-between items-center mb-1">
          <span className={`font-semibold text-sm ${tier.color}`}>{tier.label}</span>
          <span className={`text-xs font-mono font-bold ${tier.color}`}>{prediction.oversubscriptionRatio}x oversubscribed</span>
        </div>
        <div className="text-xs text-gray-500 mb-2">
          Predicted: <span className="font-bold text-gray-900">{prediction.predictedDemand.toLocaleString()}</span> buyers&nbsp;
          <span className="font-mono text-gray-400">({prediction.lowerBound.toLocaleString()}–{prediction.upperBound.toLocaleString()})</span>
        </div>
        <div className="h-1.5 bg-white rounded-full overflow-hidden">
          <motion.div className={`h-full rounded-full ${tier.bar}`} initial={{ width: 0 }}
            animate={{ width: `${Math.min(100, prediction.oversubscriptionRatio * 2)}%` }}
            transition={{ duration: 1 }}/>
        </div>
      </div>

      {/* Key stats */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        {[
          { label: 'Predicted Buyers', value: prediction.predictedDemand.toLocaleString(), icon: '👥' },
          { label: 'Sellout In', value: `~${prediction.estimatedSelloutSeconds}s`, icon: '⏱' },
          { label: 'Recommended Stock', value: prediction.recommendedStock.toLocaleString(), icon: '📦' },
          { label: 'Momentum Score', value: `${prediction.momentumScore}/100`, icon: '🚀' },
        ].map(m => (
          <div key={m.label} className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1 mb-1"><span>{m.icon}</span><span className="text-xs text-gray-500">{m.label}</span></div>
            <span className="font-display text-xl font-bold text-gray-900">{m.value}</span>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-3 bg-gray-100 rounded-lg p-1">
        {(['overview','forecast','whatif','cities'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex-1 text-xs font-medium py-1.5 rounded-md transition-all capitalize ${tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
            {t === 'whatif' ? 'What-If' : t}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Prediction Factors</p>
          {[
            { label: 'Waitlist signal', value: prediction.factors.waitlistBaseline, max: prediction.predictedDemand, fmt: (v:number) => v.toLocaleString() },
            { label: 'Category multiplier', value: prediction.factors.categoryMultiplier, max: 3, fmt: (v:number) => `${v.toFixed(1)}x` },
            { label: 'Price elasticity', value: prediction.factors.priceMultiplier, max: 4, fmt: (v:number) => `${v.toFixed(1)}x` },
            { label: 'Time decay', value: prediction.factors.timeDecayFactor, max: 2, fmt: (v:number) => `${v.toFixed(2)}x` },
            { label: 'Growth momentum', value: prediction.factors.growthMomentum, max: 3.5, fmt: (v:number) => `${v.toFixed(2)}x` },
            { label: 'City diversity', value: prediction.factors.cityDiversityFactor, max: 1.5, fmt: (v:number) => `${v.toFixed(2)}x` },
          ].map(f => (
            <div key={f.label} className="flex items-center gap-3">
              <span className="text-xs text-gray-500 w-32 shrink-0">{f.label}</span>
              <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <motion.div className="h-full bg-purple-400 rounded-full" initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, (f.value / f.max) * 100)}%` }} transition={{ duration: 0.8 }}/>
              </div>
              <span className="text-xs font-mono text-gray-600 w-14 text-right">{f.fmt(f.value)}</span>
            </div>
          ))}
          <div className="mt-3 bg-blue-50 rounded-xl p-3 text-xs text-blue-700">
            <span className="font-semibold">Waitlist velocity:</span> {prediction.velocityPerMin} signups/min · Peak predicted: {prediction.predictedPeakTime}
          </div>
        </div>
      )}

      {tab === 'forecast' && (
        <div>
          <p className="text-xs text-gray-500 mb-2">24-hour demand forecast around drop time</p>
          <ResponsiveContainer width="100%" height={140}>
            <AreaChart data={prediction.hourlyForecast} margin={{ top: 0, right: 0, bottom: 0, left: -30 }}>
              <defs>
                <linearGradient id="demGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a855f7" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#a855f7" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <XAxis dataKey="hour" tick={{ fill: '#9ca3af', fontSize: 9 }} tickLine={false} axisLine={false} interval={5}/>
              <YAxis tick={{ fill: '#9ca3af', fontSize: 9 }} tickLine={false} axisLine={false}/>
              <Tooltip contentStyle={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 11 }}/>
              <Area type="monotone" dataKey="demand" stroke="#a855f7" strokeWidth={1.5} fill="url(#demGrad)" name="Demand"/>
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {tab === 'whatif' && (
        <div>
          <p className="text-xs text-gray-500 mb-2">How different stock levels affect outcomes</p>
          <div className="space-y-2">
            {prediction.whatIfScenarios.map(s => (
              <div key={s.stock} className="flex items-center gap-3 text-xs">
                <span className="text-gray-600 w-16 font-mono">{s.stock} units</span>
                <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-400 rounded-full" style={{ width: `${s.fillRate}%` }}/>
                </div>
                <span className="text-gray-500 w-20 text-right">{s.fillRate}% filled</span>
                <span className="text-red-500 w-24 text-right">{s.rejections.toLocaleString()} rejected</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-400 mt-2 font-mono">Current stock highlighted at actual level</p>
        </div>
      )}

      {tab === 'cities' && (
        <div>
          <p className="text-xs text-gray-500 mb-2">Demand by city</p>
          {prediction.cityForecast.length > 0 ? (
            <div className="space-y-2">
              {prediction.cityForecast.map(c => (
                <div key={c.city} className="flex items-center gap-2 text-xs">
                  <span className="text-gray-600 w-20">{c.city}</span>
                  <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-orange-400 rounded-full" style={{ width: `${c.pct}%` }}/>
                  </div>
                  <span className="text-gray-400 font-mono w-8 text-right">{c.pct}%</span>
                </div>
              ))}
            </div>
          ) : <p className="text-xs text-gray-400 text-center py-4">Seed waitlist to see city breakdown</p>}
        </div>
      )}

      <p className="text-xs text-gray-400 mt-3 font-mono">Based on {waitlistCount} demand signals</p>
    </div>
  )
}
