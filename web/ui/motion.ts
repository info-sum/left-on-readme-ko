/** People can ask their system for less motion. Read `matches` at the moment that you need it. */
export const prefersCalm = matchMedia('(prefers-reduced-motion: reduce)')

const STEPS = 40

/** The motion of a real spring as a CSS easing. `bounce` 0 stops without going too far. */
function springEasing(bounce: number): string {
  const damping = 1 - bounce
  const speed = 9.2 / damping
  const wave = speed * Math.sqrt(1 - damping ** 2)

  const positionAt = (time: number) => {
    const swing = Math.cos(wave * time) + ((damping * speed) / wave) * Math.sin(wave * time)
    return 1 - Math.exp(-damping * speed * time) * swing
  }

  const positions = Array.from({ length: STEPS }, (_, step) =>
    Number(positionAt(step / STEPS).toFixed(4)),
  )

  return `linear(${[...positions, 1].join(', ')})`
}

const hasLinearEasing = CSS.supports('transition-timing-function', 'linear(0, 1)')
export const SPRING = hasLinearEasing ? springEasing(0.18) : 'cubic-bezier(0.23, 1, 0.32, 1)'
