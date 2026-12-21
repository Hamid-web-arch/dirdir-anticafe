import { useEffect, useRef } from 'react'

// Yeni il rejimində saytın üstündə yavaş-yavaş qar yağır.
// Kliklərə mane olmur (pointer-events-none), menyu və pəncərələrin altında qalır.
// "Hərəkəti azalt" ayarı açıq olanlarda göstərilmir; tab gizli olanda dayanır.
export default function Snowfall() {
  const canvasRef = useRef(null)

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    let w = 0
    let h = 0
    let flakes = []
    let frame = 0
    let last = performance.now()

    const makeFlake = (anywhere) => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -10,
      r: 1.2 + Math.random() * 2.8,
      speed: 22 + Math.random() * 38, // piksel / saniyə
      drift: 8 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.55 + Math.random() * 0.4,
    })

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // Telefonda az, böyük ekranda çox qar dənəsi
      const count = Math.round(Math.min(110, Math.max(35, (w * h) / 16000)))
      flakes = Array.from({ length: count }, (_, i) => flakes[i] ?? makeFlake(true))
    }

    const draw = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      ctx.clearRect(0, 0, w, h)
      for (const f of flakes) {
        f.y += f.speed * dt
        f.phase += dt
        const x = f.x + Math.sin(f.phase) * f.drift
        if (f.y - f.r > h) Object.assign(f, makeFlake(false))
        ctx.beginPath()
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${f.alpha})`
        ctx.fill()
        // Açıq fonda da görünsün deyə incə mavi-boz kənar
        ctx.lineWidth = 0.6
        ctx.strokeStyle = `rgba(120,150,180,${f.alpha * 0.45})`
        ctx.stroke()
      }
      frame = requestAnimationFrame(draw)
    }

    const onVisibility = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden) {
        last = performance.now()
        frame = requestAnimationFrame(draw)
      }
    }

    resize()
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <canvas ref={canvasRef} aria-hidden="true" className="fixed inset-0 z-[45] pointer-events-none" />
}
