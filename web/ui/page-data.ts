/** The program writes the numbers into the page, because the page cannot make requests. */
export const readPageData = <Data>(): Data =>
  JSON.parse(document.getElementById('review')!.textContent!)
