import type { Children } from './blocks.tsx'

/** Opens a new tab. Without an address there is no link. */
const OutsideLink = ({ href, children }: Children & { href: string }) =>
  href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : null

export const GitHubLink = () => <OutsideLink href={REPOSITORY}>GitHub</OutsideLink>
export const CoffeeLink = () => <OutsideLink href={COFFEE}>Buy me a coffee</OutsideLink>

export const TermsLink = () => (
  <OutsideLink href={SITE && `${SITE.replace(/\/$/, '')}/terms.html`}>Terms</OutsideLink>
)
