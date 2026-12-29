import '../styles/home.css'
import { decode } from '../../../src/shared/friend-code.ts'
import { startCopyButtons } from './copy.ts'
import { startDemo } from './demo.ts'
import { showFriend } from './friend.ts'
import { startLabels } from './labels.ts'

// The script in the head adds `friend` before the first paint. It can't check
// the code, so this can take it back.
const friend = decode(location.hash)

document.documentElement.classList.toggle('friend', !!friend)

if (friend) showFriend(friend)

startCopyButtons()
startLabels()
startDemo()

addEventListener('hashchange', () => {
  if (friend || decode(location.hash)) location.reload()
})
