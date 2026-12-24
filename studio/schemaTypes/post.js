import { defineField, defineType } from 'sanity'

export default defineType({
  name: 'post',
  title: 'Blog Post',
  type: 'document',
  fields: [
    defineField({
      name: 'hidden',
      title: 'Hide from the website',
      description: 'Tick to keep this post in the Studio but not show it on the blog, related posts or search',
      type: 'boolean',
      initialValue: false,
    }),
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      options: { source: 'title', maxLength: 96 },
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'excerpt',
      title: 'Excerpt',
      description: 'Short summary shown on the blog list page',
      type: 'text',
      rows: 3,
      validation: (Rule) => Rule.max(240),
    }),
    defineField({
      name: 'blogCategory',
      title: 'Category',
      description: 'The filter this article appears under on the blog page. Add or change categories under "Blog category".',
      type: 'reference',
      to: [{ type: 'blogCategory' }],
      // Pick from the existing list only; new categories are added under "Blog category".
      options: { disableNew: true },
    }),
    defineField({
      name: 'category',
      title: 'Old category (text)',
      description: 'Replaced by "Category" above. Shown only on articles that still have an old value; it is used until you pick a category.',
      type: 'string',
      readOnly: true,
      hidden: ({ document }) => !document?.category,
    }),
    defineField({
      name: 'author',
      title: 'Author',
      type: 'string',
    }),
    defineField({
      name: 'date',
      title: 'Published date',
      type: 'date',
    }),
    defineField({
      name: 'readTime',
      title: 'Read time',
      description: 'e.g. "5 min read"',
      type: 'string',
    }),
    defineField({
      name: 'image',
      title: 'Cover image',
      type: 'image',
      options: { hotspot: true },
    }),
    defineField({
      name: 'secondaryImage',
      title: 'In-article image (legacy)',
      description: 'Older posts use this for a single fixed mid-article image. For new posts, just insert images directly into Body wherever you want them instead.',
      type: 'image',
      options: { hotspot: true },
    }),
    defineField({
      name: 'body',
      title: 'Body',
      description: 'Use the "+" button in the toolbar to insert an image inline at any point — add as many as you like, exactly where you want them.',
      type: 'array',
      of: [
        { type: 'block' },
        {
          type: 'image',
          options: { hotspot: true },
          fields: [
            defineField({
              name: 'alt',
              title: 'Alt text',
              type: 'string',
              description: 'Important for accessibility and SEO',
            }),
          ],
        },
      ],
    }),
  ],
  preview: {
    select: {
      title: 'title',
      categoryTitle: 'blogCategory.title',
      legacyCategory: 'category',
      media: 'image',
    },
    prepare: ({ title, categoryTitle, legacyCategory, media }) => ({
      title,
      subtitle: categoryTitle || legacyCategory || '',
      media,
    }),
  },
})
