# Jester’s Privilege redirects

The canonical home for essays and development logs is [Mitchell Hynes’ blog](https://mitchellhynes.com/blog). The Jester deployment packages its existing media and a [Cloudflare Workers Static Assets redirect file](https://developers.cloudflare.com/workers/static-assets/redirects/). It leaves the retired Astro pages out of the build.

| Path on jestersprivilege.ca                                  | Permanent destination on mitchellhynes.com |
| ------------------------------------------------------------ | ------------------------------------------ |
| `/`, `/blog`, `/devlog`                                      | `/blog`                                    |
| Published `/blog/:slug` and `/devlog/:slug`                  | `/blog/:slug`                              |
| Drafts, including `/blog/using-mdx`                          | `/blog`                                    |
| `/about`, `/rss.xml`, `/sitemap-index.xml`, `/sitemap-0.xml` | Same path                                  |

Page redirects include the trailing slash and `index.html` variants. The builder reads the unified posts in `apps/mitchellhynes.com/src/content/posts` to generate exact paths. This keeps images under `/blog/` and other original media URLs accessible. Unknown paths have no fallback redirect.

The asset source is `apps/jestersprivilege.ca/public/`. It includes the four original social images downloaded from the live `/og/` URLs. The build excludes `*_original` backups and rejects symlinks and unexpected file types. Preserve existing media paths when updating this directory.

From the repository root with Node.js 22, run

```sh
node --test .github/scripts/build-jestersprivilege-redirects.test.mjs
node .github/scripts/build-jestersprivilege-redirects.mjs dist/jester
```

The build replaces only `dist/jester/`. Before switching DNS, verify a legacy devlog link returns a 301 to the matching blog post and sample both `/og/25-12-14-end-table.png` and `/skate/skate-log-1.mp4` on the deployed service.
