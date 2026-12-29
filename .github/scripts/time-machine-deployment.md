# St. John's Time Machine on the personal website

The time machine lives in `projects/time-machine/`. It is built on your own
computer and uploaded separately from Astro, like Combat Lab. Its production prefix is
`time-machine/`; previews use `time-machine-preview/`. The ordinary website sync
excludes both, so it cannot delete them.

1. Build it: run `npm install && npm run build` in `projects/time-machine/web/`. The
   output, `dist/`, is ready to publish. Photographs whose owners have not given
   permission are left out of it.
2. Dispatch **Prepare Combat Lab AWS upload** (`halo-aws-bootstrap.yml`) with
   `target=time-machine-preview`. Its `time-machine-preview-upload` artifact
   holds a presigned S3 POST policy that expires after one hour. Treat it as a
   credential, and delete the artifact from the run's page as soon as you have
   downloaded it.
3. Upload the build with that policy:

   ```
   node .github/scripts/upload-halo-static.mjs combat-lab-upload.json projects/time-machine/web/dist
   ```

4. Look at `https://mitchellhynes.com/time-machine-preview/`, then repeat steps 2
   and 3 with `target=time-machine`.

Files are served with `max-age=0, must-revalidate`, so a new upload shows at once
without a CloudFront invalidation. The upload never deletes anything: scripts of
older builds stay under `time-machine/assets/` until they are removed by hand.
