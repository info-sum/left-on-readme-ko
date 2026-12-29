import { HEIGHT, PATH, WIDTH } from '../drawing/logo-path.ts'

const Logo = () => (
  <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
    <path d={PATH} fill="currentColor" />
  </svg>
)

/** The name through a fisheye lens. It leads to the website when there is one. */
export function Brand({ href }: { href: string }) {
  if (!href) {
    return (
      <p class="brand" role="img" aria-label="Left on README">
        <Logo />
      </p>
    )
  }

  if (!href.startsWith('http')) {
    return (
      <a class="brand" href={href} aria-label="Left on README, website">
        <Logo />
      </a>
    )
  }

  return (
    <a
      class="brand"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label="Left on README, website (opens a new tab)"
    >
      <Logo />
    </a>
  )
}
