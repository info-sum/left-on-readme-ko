// The build of the app writes these names into its code. The video uses the source, so it
// sets them here, before the source loads.
// The video looks the same on every day, also on a day when the character wears a hat.
Object.assign(globalThis, {
  HOLIDAY: 'none',
  SITE: '',
  REPOSITORY: '',
  COFFEE: '',
  VERSION: '',
})
