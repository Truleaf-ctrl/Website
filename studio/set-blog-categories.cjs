// One-time setup for the blog filter categories.
//   1. creates the first "Blog category" documents
//   2. points each existing article at one of them (from its old free-text category)
// Run from the studio folder:  npx sanity exec set-blog-categories.cjs --with-user-token
// Safe to run twice. It never deletes anything; the old text category is left on the article.
const { getCliClient } = require('sanity/cli')
const client = getCliClient({ apiVersion: '2024-01-01' })

// New categories, in the order they should appear. Add, rename or reorder these later in the Studio.
const CATEGORIES = [
  { id: 'blogCategory-product-resources', title: 'Product resources', order: 1 },
  { id: 'blogCategory-product-regulations', title: 'Product regulations', order: 2 },
  { id: 'blogCategory-market-news', title: 'Market news', order: 3 },
]

// Old free-text value (lower case) -> new category. This is a first guess: check it, edit it, then run.
const LEGACY_TO_NEW = {
  'market insights': 'blogCategory-market-news',
  compliance: 'blogCategory-product-regulations',
  certification: 'blogCategory-product-regulations',
  ingredients: 'blogCategory-product-resources',
  products: 'blogCategory-product-resources',
  coconut: 'blogCategory-product-resources',
  packaging: 'blogCategory-product-resources',
  'supply chain': 'blogCategory-product-resources',
}

;(async () => {
  for (const c of CATEGORIES) {
    await client.createIfNotExists({ _id: c.id, _type: 'blogCategory', title: c.title, order: c.order, showInFilter: true })
  }
  console.log(`Categories ready: ${CATEGORIES.map((c) => c.title).join(', ')}`)

  const posts = await client.fetch(`*[_type=="post" && !defined(blogCategory)]{_id, title, category}`)
  const tx = client.transaction()
  const skipped = []
  let n = 0
  for (const p of posts) {
    const target = LEGACY_TO_NEW[String(p.category || '').trim().toLowerCase()]
    if (!target) {
      skipped.push(`${p.title} (${p.category || 'no category'})`)
      continue
    }
    tx.patch(p._id, (x) => x.set({ blogCategory: { _type: 'reference', _ref: target } }))
    n += 1
  }
  if (n) await tx.commit()
  console.log(`Articles updated: ${n}`)
  if (skipped.length) console.log(`Left for you to set in the Studio:\n  - ${skipped.join('\n  - ')}`)
})().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
