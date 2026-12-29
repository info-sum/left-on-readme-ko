const NOTE_MS = 2000

export function startCopyButtons() {
  const timers = new WeakMap<Element, number>()

  document.addEventListener('click', async ({ target }) => {
    const button = (target as Element).closest('.command button')
    const label = button?.firstElementChild
    if (!button || !label) return

    try {
      await navigator.clipboard.writeText(button.previousElementSibling!.textContent!)
      label.textContent = 'Copied'
    } catch {
      label.textContent = 'Blocked'
    }

    clearTimeout(timers.get(button))

    const reset = () => {
      label.textContent = 'Copy'
    }

    timers.set(button, window.setTimeout(reset, NOTE_MS))
  })
}
