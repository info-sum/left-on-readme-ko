import { build } from 'esbuild'

const JSX = { jsx: 'automatic', jsxImportSource: 'preact' }

/** Makes one script and one style of a program for the browser. */
export async function bundleForBrowser(entry, define = {}) {
  const { outputFiles } = await build({
    ...JSX,
    entryPoints: [entry],
    bundle: true,
    minify: true,
    write: false,
    outdir: 'web',
    format: 'esm',
    loader: { '.woff2': 'dataurl' },
    target: 'es2022',
    define,
  })

  const textOf = (ending) => outputFiles.find(({ path }) => path.endsWith(ending))?.text ?? ''

  return {
    // The script goes inside a script tag, so it cannot contain the end of one.
    script: textOf('.js').replaceAll('</script', '<\\/script'),
    style: textOf('.css'),
  }
}

/** Not minified, so people can read what a program that opens their chats does. */
export const bundleForNode = (entry, outfile, define) =>
  build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile,
    define,
  })

/** Loads a file with components into this program, so the build can turn it into HTML. */
export async function loadComponent(entry, define) {
  const { outputFiles } = await build({
    ...JSX,
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    // A page that we build on a holiday must not keep the hat until the next build.
    define: { ...define, HOLIDAY: '"none"' },
  })

  const code = Buffer.from(outputFiles[0].text).toString('base64')

  return import(`data:text/javascript;base64,${code}`)
}
