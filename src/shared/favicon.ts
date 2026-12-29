const BUBBLE =
  'M7 4.6C13 3.4 19.4 3.5 25 4.7C28.4 5.5 29.4 9 29.3 14C29.2 19.4 28.4 22.4 24.6 23.2C20.6 24 16.6 23.8 13.2 23.7C11.4 25.9 9 27.7 5.8 28.1C7.1 26.4 7.6 25 7.4 23.2C3.6 22.3 2.7 19.2 2.7 14C2.7 8.6 3.6 5.4 7 4.6Z'

const DRAWING = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><path d='${BUBBLE}' fill='#ffd84f' stroke='#2a1238' stroke-width='2.6' stroke-linejoin='round'/><g fill='#2a1238'><circle cx='11' cy='12.6' r='2.3'/><circle cx='21' cy='12.6' r='2.3'/></g><path d='M12 17.8Q16 20.6 20 17.8' fill='none' stroke='#2a1238' stroke-width='2.3' stroke-linecap='round'/></svg>`

/**
 * The character as a small icon, drawn with fewer and thicker lines so it is clear at 16 pixels. It
 * goes in the `href` of `<link rel="icon">`.
 */
export const FAVICON = `data:image/svg+xml,${DRAWING.replaceAll('#', '%23').replaceAll('<', '%3C').replaceAll('>', '%3E')}`
