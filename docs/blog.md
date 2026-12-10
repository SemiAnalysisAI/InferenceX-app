# Blog Authoring

## Writing posts

- A future `publishDate` keeps a post or hardware page out of the listings (index, sitemap, RSS, `llms.txt`) until that date, but `/blog/<slug>` and `/hardware/<slug>` already render in production for anyone with the URL. Merge an embargoed page only when it may be read.
- A lone `$` is never math, because posts are full of prices. Write inline and display math as `$$…$$`. KaTeX runs non-strict, so a malformed expression renders in red instead of failing the build; check the rendered page.
- A Chinese post changes no number from its English post and links other posts as `/zh/blog/<slug>`. The locale guard compares code fences, math, figures, link targets and JSON-LD, not numbers in prose, and it accepts a link with or without `/zh`.
- `<Figure caption>` is a plain string: only `[label](https://…)` links render, and other Markdown shows literally.

## Hardware Results Pages

- The page renders its header (meta line, title, lede, links) from frontmatter, so the MDX body starts at the first section heading. `hardwareFrontmatterErrors` in `packages/app/src/lib/hardware/hardware.ts` defines and validates the fields.

## Not yet enforced

- Blog frontmatter has no runtime schema (`packages/app/src/lib/blog/blog.ts` only casts it): every post needs `title`, `subtitle`, quoted `date` and `publishDate`, and no field outside `BlogFrontmatter`. A post without `publishDate` is silently hidden in production.
