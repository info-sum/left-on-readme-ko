import { find } from './dom.ts'

export function startLabels() {
  const labels = [...find('labels').querySelectorAll('figure')]
  let shown = 0

  find('next-label').addEventListener('click', () => {
    labels[shown]!.classList.remove('shown')
    shown = (shown + 1) % labels.length
    labels[shown]!.classList.add('shown')
  })
}
