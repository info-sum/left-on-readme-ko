/**
 * The build replaces these names with values from package.json. A link is
 * empty when the project has none yet.
 */
declare const SITE: string
declare const REPOSITORY: string
declare const COFFEE: string
declare const VERSION: string

/** Set only to draw another day than today: 'christmas', 'new-year', or 'none'. */
declare const HOLIDAY: string | undefined
