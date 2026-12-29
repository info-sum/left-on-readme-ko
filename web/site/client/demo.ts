import { find } from './dom.ts'

/** Waits until the demo is in view, so nobody misses its first messages. */
export function startDemo() {
  if (!matchMedia('(min-width: 56rem)').matches) return

  const app = find('app')

  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return

      observer.disconnect()

      const frame = document.createElement('iframe')
      frame.src = 'demo.html'
      frame.title = 'Demo of the app'
      app.append(frame)
    },
    { threshold: 0.3 },
  )

  observer.observe(app)
}
