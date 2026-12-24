import { defineField, defineType } from 'sanity'

// The filter options on the blog page ("Product resources", "Market news", ...).
// Posts pick one of these; the blog page shows each category that has at least one article.
export default defineType({
  name: 'blogCategory',
  title: 'Blog category',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'Name',
      description: 'Shown as a filter on the blog page and on each article.',
      type: 'string',
      validation: (Rule) => Rule.required().max(40),
    }),
    defineField({
      name: 'order',
      title: 'Display order',
      description: 'Lower numbers show first. The first five appear as buttons; any others go into a "More" menu.',
      type: 'number',
    }),
    defineField({
      name: 'showInFilter',
      title: 'Show in the blog filter',
      description: 'Turn off to hide this category from the filter without deleting it. Its articles stay on the blog.',
      type: 'boolean',
      initialValue: true,
    }),
  ],
  orderings: [{ title: 'Display order', name: 'orderAsc', by: [{ field: 'order', direction: 'asc' }] }],
  preview: {
    select: { title: 'title', visible: 'showInFilter' },
    prepare: ({ title, visible }) => ({ title, subtitle: visible === false ? 'Hidden from filter' : '' }),
  },
})
