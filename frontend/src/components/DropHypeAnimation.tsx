import { useEffect, useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

// Confetti particle
interface Particle {
  id: number; x: number; y: number; vx: number; vy: number
  color: string; size: number; rotation: number; vr: number; shape: 'rect'|'circle'
}

const COLORS = ['#f97316','#22c55e','#3b82f6','#a855f7','#ef4444','#eab308','#06b6d4','#ec4899']

function useConfetti(active: boolean) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particlesRef = useRef<Particle[]>([])
  const rafRef = useRef<number>(0)

  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    canvas.width = window.innerWidth
    canvas.height = window.innerHeight

    // Spawn particles
    for (let i = 0; i < 180; i++) {
      particlesRef.current.push({
        id: i,
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * 200,
        vx: (Math.random() - 0.5) * 6,
        vy: 2 + Math.random() * 5,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        size: 6 + Math.random() * 10,
        rotation: Math.random() * 360,
        vr: (Math.random() - 0.5) * 8,
        shape: Math.random() > 0.5 ? 'rect' : 'circle',
      })
    }

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      particlesRef.current = particlesRef.current.filter(p => p.y < canvas.height + 50)
      particlesRef.current.forEach(p => {
        p.x += p.vx; p.y += p.vy; p.rotation += p.vr; p.vy += 0.1
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation * Math.PI / 180)
        ctx.fillStyle = p.color
        ctx.globalAlpha = 0.9
        if (p.shape === 'rect') ctx.fillRect(-p.size/2, -p.size/4, p.size, p.size/2)
        else { ctx.beginPath(); ctx.arc(0, 0, p.size/2, 0, Math.PI*2); ctx.fill() }
        ctx.restore()
      })
      if (particlesRef.current.length > 0) rafRef.current = requestAnimationFrame(draw)
    }
    rafRef.current = requestAnimationFrame(draw)

    return () => { cancelAnimationFrame(rafRef.current); particlesRef.current = [] }
  }, [active])

  return canvasRef
}

interface Props { onDismiss: () => void; productName: string }

export default function DropHypeAnimation({ onDismiss, productName }: Props) {
  const [phase, setPhase] = useState<'explode'|'show'|'done'>('explode')
  const canvasRef = useConfetti(phase === 'explode' || phase === 'show')

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('show'), 300)
    const t2 = setTimeout(() => { setPhase('done'); onDismiss() }, 4500)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [])

  if (phase === 'done') return null

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none">
      {/* Confetti canvas */}
      <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none" style={{ zIndex: 101 }}/>

      {/* Flash overlay */}
      <AnimatePresence>
        {phase === 'explode' && (
          <motion.div key="flash"
            initial={{ opacity: 0.8 }} animate={{ opacity: 0 }} transition={{ duration: 0.5 }}
            className="fixed inset-0 bg-orange-400" style={{ zIndex: 102 }}
          />
        )}
      </AnimatePresence>

      {/* Main hype card */}
      <motion.div
        initial={{ scale: 0, rotate: -10 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.2 }}
        className="relative text-center px-10 py-8 rounded-3xl bg-gray-950 border-2 border-orange-400 shadow-2xl pointer-events-auto"
        style={{ zIndex: 103 }}
        onClick={onDismiss}
      >
        {/* Pulsing ring */}
        <motion.div
          className="absolute inset-0 rounded-3xl border-4 border-orange-400"
          animate={{ scale: [1, 1.06, 1], opacity: [0.6, 0, 0.6] }}
          transition={{ duration: 1.2, repeat: Infinity }}
        />

        {/* Fire emoji burst */}
        <motion.div
          initial={{ scale: 0 }} animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 300, delay: 0.3 }}
          className="text-6xl mb-3 leading-none"
        >
          🔥
        </motion.div>

        {/* Main text */}
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <p className="font-mono text-orange-400 text-xs font-bold uppercase tracking-[0.3em] mb-2">
            It's happening
          </p>
          <h1 className="font-display text-5xl md:text-6xl font-black text-white leading-none mb-2">
            DROP IS
          </h1>
          <h1 className="font-display text-5xl md:text-6xl font-black text-orange-400 leading-none mb-4">
            LIVE 🔥
          </h1>
          <p className="text-gray-300 text-sm font-medium max-w-xs mx-auto leading-relaxed">
            {productName}
          </p>
          <p className="text-gray-500 text-xs mt-2 font-mono">Queue is now open — join fast!</p>
        </motion.div>

        {/* Animated dots */}
        <div className="flex justify-center gap-1.5 mt-5">
          {[0,1,2,3,4].map(i => (
            <motion.div key={i} className="w-1.5 h-1.5 rounded-full bg-orange-400"
              animate={{ scale: [1, 1.8, 1], opacity: [0.5, 1, 0.5] }}
              transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.12 }}
            />
          ))}
        </div>

        <p className="text-gray-700 text-xs mt-4">tap to dismiss</p>
      </motion.div>
    </div>
  )
}
