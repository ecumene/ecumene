# St. John’s Time Machine

The public source lives under `projects/time-machine/web/`. After checking the changes for unpublished research and personal information, push the public copy to a branch and run **CI** with the preview target. Check [the preview](https://mitchellhynes-preview.otherness-bugs.workers.dev/time-machine/) before merging to main. Never upload research folders, local credentials, or an unfiltered copy of `public/`.

The [site pipeline](../../docs/cloudflare.md) runs `npm ci` and `npm run build` in the web directory. Vite removes withheld photos and compresses models. The final bundle includes the Vite output at `/time-machine/` in the same deployment as the Astro site. Only fingerprinted assets are immutable. The deployment check verifies the entry script, world data, and compressed model bytes.

For a local build, use Node 22 and run the following from the repository root.

```sh
npm ci --prefix projects/time-machine/web
npm run build --prefix projects/time-machine/web
```
