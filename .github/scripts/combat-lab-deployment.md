# Retired game routes

The Cloudflare site builder reserves the four former Halo and Combat Lab prefixes. It sends each entry point to https://opencommunityedition.com/ with a 301 and serves only the service worker cleanup script at the old registration paths. Keep that script in place for browsers returning with an installed worker. Missing game assets must return 404.
