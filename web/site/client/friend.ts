import { AGENTS } from '../../../src/shared/agents.ts'
import { type decode, encode } from '../../../src/shared/friend-code.ts'
import { labelOf } from '../../../src/shared/labels.ts'
import { loadFonts } from '../../drawing/canvas.ts'
import { cardAlt, drawCard } from '../../share/card.ts'
import { COMMAND } from '../../ui/project.ts'
import { find } from './dom.ts'

export type Friend = NonNullable<ReturnType<typeof decode>>

export function showFriend(friend: Friend) {
  const { agent, type } = friend
  const { name } = AGENTS[agent]

  if (type === 'Just met') find('friend-title').textContent = `Your friend just met ${name}`
  else find('friend-label').textContent = `${labelOf(type, 'friend')} with ${name}.`

  find('friend-command').firstElementChild!.textContent = `${COMMAND} vs ${encode(friend)}`

  const card = find<HTMLCanvasElement>('friend-card')
  card.setAttribute('aria-label', cardAlt(friend))
  loadFonts().then(() => drawCard(card.getContext('2d')!, friend))
}
