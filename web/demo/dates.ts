export const YEAR = 2026

const SECOND = 1000
const MINUTE = 60 * SECOND
export const seconds = (value: number) => value * SECOND
export const minutes = (value: number) => value * MINUTE

export const at = (text: string) => new Date(text).getTime()
