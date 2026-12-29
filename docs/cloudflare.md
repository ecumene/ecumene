# Website releases

GitHub Actions builds two Cloudflare Workers Static Assets sites. Only MP4 paths run the video Worker before asset delivery, so browsers can seek using HTTP byte ranges. Ordinary static traffic, including Time Machine, goes straight to Static Assets. Neither site requires a database or object storage. The Office project has an independent deployment.

| Site                                                                                                                                                              | Production Worker                                                        | Preview                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| mitchellhynes.com, including [Time Machine](../.github/scripts/time-machine-deployment.md) and [retired game routes](../.github/scripts/combat-lab-deployment.md) | [mitchellhynes](https://mitchellhynes.otherness-bugs.workers.dev/)       | [Main preview](https://mitchellhynes-preview.otherness-bugs.workers.dev/)      |
| [Jester redirects and media](jestersprivilege-cutover.md)                                                                                                         | [jestersprivilege](https://jestersprivilege.otherness-bugs.workers.dev/) | [Jester preview](https://jestersprivilege-preview.otherness-bugs.workers.dev/) |

## Release

[CI](../.github/workflows/ci.yml) tests and builds pull requests without deployment credentials. On a push to main, it deploys both previews, checks the live responses, then deploys the same files to each production Worker and repeats the checks. Releases run one at a time. Each Worker switches its whole file set together. The two Workers have separate version histories.

Use **Actions → CI → Run workflow → preview** on a trusted branch to check a release before merging. Previews are public, shared and replaced by the next release. Choosing production works only on main. The GitHub Actions secret `CLOUDFLARE_API_TOKEN` needs Workers Scripts Edit on the target account. Set the repository variable `CLOUDFLARE_ACCOUNT_ID` to that account. No secrets belong in build artifacts or in the site directories.

The stable custom hostnames are configured in Cloudflare outside the build. Keep DNS and registrar access separate from Actions. The workers.dev URLs allow testing releases independently of public DNS.

## Local build

Use Node 22.12 or newer in the Node 22 series, Corepack, and FFmpeg with libx264. Run from the repository root.

```sh
corepack enable
yarn install --immutable
npm ci --prefix projects/time-machine/web
node --test .github/scripts/*.test.mjs
bash .github/scripts/encode-reviewgpt.sh
yarn mitchellhynes.com:build
npm run build --prefix projects/time-machine/web
node .github/scripts/build-site.mjs
node .github/scripts/build-jestersprivilege-redirects.mjs dist/jester
```

The 60 fps ReviewGPT source stays in Git. Only its smaller 30 fps copy goes into the release. Use `yarn wrangler dev --config wrangler.site.jsonc --port 8787` and `yarn wrangler dev --config wrangler.jester.jsonc --port 8788` in separate terminals. Run `node .github/scripts/verify-cloudflare.mjs http://localhost:8787 http://localhost:8788` to test the exact local release.

## Recovery

If the preview fails, production stays on its previous version. For a bad production release, open each affected Worker in Cloudflare, select Deployments and roll back to its previous working version. Check the main site's `/deployment.json` against the expected Git commit, open Time Machine, and check a redirected Jester devlog plus an original image. Revert the offending change in Git before the next release.
