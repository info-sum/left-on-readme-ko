import type { App } from './assets.ts'

type Page = App & {
  data: unknown

  /** More tags for the head, such as the icon. */
  head: string
  nonce?: string
}

/** The complete page as one file. It loads nothing from other addresses. */
export function page({ script, style, data, head, nonce }: Page): string {
  const allowed = nonce ? ` nonce="${nonce}"` : ''
  const json = JSON.stringify(data).replace(/</g, '\\u003c')

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Left on README · AI 코딩 결산</title>
${head}
<style${allowed}>${style}</style>
</head>
<body>
<div id="app"></div>
<script type="application/json" id="review">${json}</script>
<script type="module"${allowed}>${script}</script>
</body>
</html>`
}
