import { motion, AnimatePresence } from 'framer-motion'
import { useCountdown } from '../hooks/useCountdown'
import { useState, useEffect } from 'react'

interface Props {
  targetTime: string
  onDropFired?: () => void
}

function Flip({ value, label }: { value: number; label: string }) {
  const d = String(value).padStart(2, '0')
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative w-16 h-16 bg-gray-900 rounded-xl flex items-center justify-center overflow-hidden border border-gray-700">
        <AnimatePresence mode="popLayout">
          <motion.span key={d}
            initial={{ y: -32, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 32, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="font-display text-3xl font-black text-white tabular-nums absolute">
            {d}
          </motion.span>
        </AnimatePresence>
        {/* Divider line */}
        <div className="absolute inset-x-0 top-1/2 h-px bg-black/40 z-10"/>
      </div>
      <span className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">{label}</span>
    </div>
  )
}

export default function LiveCountdown({ targetTime, onDropFired }: Props) {
  const { h, m, s, total } = useCountdown(targetTime)
  const [fired, setFired] = useState(false)
  const urgent = total > 0 && total < 30000

  useEffect(() => {
    if (total === 0 && !fired) {
      setFired(true)
      onDropFired?.()
    }
  }, [total, fired])

  if (total === 0) return (
    <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
      className="flex items-center gap-2 bg-orange-500/10 border border-orange-500/30 rounded-xl px-4 py-2.5">
      <motion.span animate={{ scale: [1,1.3,1] }} transition={{ duration:0.6, repeat:Infinity }}
        className="text-xl">🔥</motion.span>
      <span className="font-bold text-orange-400 text-sm">DROP IS LIVE NOW</span>
    </motion.div>
  )

  return (
    <div className={`transition-all ${urgent ? 'animate-pulse' : ''}`}>
      <div className="flex items-start gap-2">
        {h > 0 && (
          <>
            <Flip value={h} label="HRS"/>
            <span className="font-display text-2xl text-gray-600 mt-3">:</span>
          </>
        )}
        <Flip value={m} label="MIN"/>
        <span className="font-display text-2xl text-gray-600 mt-3">:</span>
        <Flip value={s} label="SEC"/>
      </div>
      {urgent && (
        <motion.p initial={{ opacity:0 }} animate={{ opacity:1 }}
          className="text-xs font-mono text-red-400 mt-2 text-center">
          ⚡ Dropping in seconds!
        </motion.p>
      )}
    </div>
  )
}
