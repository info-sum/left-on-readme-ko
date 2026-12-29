import type { Report } from '../../src/reports/review.ts'
import { AGENT_IDS, NOT_AFFILIATED, RULE_NAMES } from '../../src/shared/agents.ts'
import { demoWithYear } from '../demo/year.ts'
import { Brand } from '../ui/brand.tsx'
import { CoffeeLink, GitHubLink } from '../ui/links.tsx'
import { NamedAgent } from '../ui/logos.tsx'
import { Command } from './actions.tsx'
import { Bill } from './bill.tsx'
import { Challenge, Hero } from './hero.tsx'
import { renderHtml } from './render-html.ts'

const HomePage = ({ bill }: Report) => (
  <>
    <header class="wide">
      <Brand href="./" />
      <nav aria-label="Main">
        <a href="demo.html">Demo</a>
        <GitHubLink />
      </nav>
    </header>
    <Hero />
    <Challenge />
    <main>
      <Demo />
      <Bill bills={bill!} />
      <Details />
    </main>
    <Footer />
  </>
)

/** `client/demo.ts` loads the app into #app. Phones get a picture that links to it. */
const Demo = () => (
  <section class="try" id="demo">
    <div class="wide">
      <h2>Try it on sample data</h2>
      <p class="lead">
        This is the real app, running on made-up chats. <a href="demo.html">Open it full screen</a>
      </p>
      <div class="app" id="app" />
      <a class="phone" href="demo.html">
        <img
          src="demo-phone-420.webp"
          srcset="demo-phone-420.webp 420w, demo-phone-600.webp 600w, demo-phone-780.webp 780w"
          sizes="min(100vw - 2.25rem, 21rem)"
          width="780"
          height="1688"
          loading="lazy"
          decoding="async"
          alt="The app on a phone. Claude Code says: You’re a sweet talker."
        />
      </a>
    </div>
  </section>
)

const Details = () => (
  <section class="details">
    <dl class="wide">
      <div>
        <dt>Works with</dt>
        <dd class="agents">
          {AGENT_IDS.map((agent) => (
            <NamedAgent agent={agent} />
          ))}
        </dd>
      </div>
      <div>
        <dt>Privacy</dt>
        <dd>
          <p>
            The report opens from your own machine, and its page can’t make network requests.
            There’s no account and no tracking.
          </p>
          <p>
            One optional command, <code>rules</code>, has your own {RULE_NAMES} read recent messages
            and suggest what to put in your rules file. It asks before it does.
          </p>
        </dd>
      </div>
      <div>
        <dt>Accuracy</dt>
        <dd>
          <p>
            Every count comes from your log files. A second program recounts everything, and on
            1,095 public sessions the two agreed on every number.{' '}
            {REPOSITORY && <a href={`${REPOSITORY}#accuracy`}>How it was tested</a>}
          </p>
          <p>Labels like Ghost are jokes, but each one has a fixed rule.</p>
        </dd>
      </div>
      <div>
        <dt>Requirements</dt>
        <dd>
          <p>macOS or Linux, and Node.js 22.15 or newer. Windows isn’t supported yet.</p>
        </dd>
      </div>
    </dl>
  </section>
)

const Footer = () => (
  <footer>
    <div class="wide">
      <Command />
      <nav aria-label="More">
        <GitHubLink />
        {REPOSITORY && <a href={`${REPOSITORY}/issues`}>Report a wrong number</a>}
        <CoffeeLink />
        <a href="privacy.html">Privacy</a>
        <a href="terms.html">Terms</a>
        <a href="third-party.txt">Licenses</a>
      </nav>
      <p class="small">{NOT_AFFILIATED}</p>
    </div>
  </footer>
)

export const homePage = () => renderHtml(<HomePage {...demoWithYear()} />)
