/**
 * Opens a GitHub form that the person can read and edit before they send
 * it. It contains no session data.
 */
export function reportUrl(
  repository: string,
  version: string,
  section: string,
  apps: string[],
): string {
  const body = `Section: ${section}\nVersion: ${version}\nApps: ${apps.join(', ')}\n\nWhat looks wrong? Do not paste private messages.\n`
  return `${repository}/issues/new?${new URLSearchParams({ title: `Looks wrong: ${section}`, body })}`
}
