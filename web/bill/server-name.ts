export function serverName(name: string): string {
  const connector = /^claude_ai_(.+)$/.exec(name)?.[1]
  if (connector) return `${connector.replaceAll('_', ' ')} (claude.ai)`

  // The name of a plugin comes first, and its server can have the same name.
  const [, plugin, server] = /^plugin_([^_]+)_(.+)$/.exec(name) ?? []
  if (!plugin || !server) return name

  return plugin === server ? `${server} (plugin)` : `${server} (${plugin} plugin)`
}
