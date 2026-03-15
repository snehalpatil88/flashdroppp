import { useState, useEffect } from 'react'

export function useCountdown(target: string | null) {
  const calc = (t: string | null) => {
    if (!t) return { h: 0, m: 0, s: 0, total: 0 }
    const diff = Math.max(0, new Date(t).getTime() - Date.now())
    return {
      h: Math.floor(diff / 3600000),
      m: Math.floor((diff % 3600000) / 60000),
      s: Math.floor((diff % 60000) / 1000),
      total: diff,
    }
  }

  const [t, setT] = useState(() => calc(target))

  useEffect(() => {
    setT(calc(target))
    if (!target) return
    const id = setInterval(() => setT(calc(target)), 1000)
    return () => clearInterval(id)
  }, [target])

  return t
}
