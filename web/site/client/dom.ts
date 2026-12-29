export const find = <Found extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as Found
