# ahmadreza-tahmasbi.github.io

Personal academic website of Ahmadreza Tahmasebi, Ph.D. researcher in Mechanical Engineering at Tarbiat Modares University.

Live: https://ahmadreza-tahmasbi.github.io

## Automatic publication updates

`.github/workflows/scholar.yml` runs every Monday (and on demand from the **Actions** tab). It runs `scripts/update_scholar.py`, which:

- reads the curated list in `data/scholar.json` (the source of truth for the publication list),
- fetches the Google Scholar profile and updates citation counts, total citations and h-index,
- adds any new paper, completing DOI, journal and authors from Crossref,
- re-renders the marked regions (`<!-- scholar:... -->`) of `index.html` and commits the result.

Google often blocks Scholar requests from GitHub's servers. For reliable updates, create a free SerpApi account and add its key as a repository secret named `SERPAPI_KEY` (Settings → Secrets and variables → Actions). Without Scholar access, the job uses OpenAlex only to detect new papers and leaves citation numbers unchanged.

To hide a Scholar entry (for example a preprint of a paper already listed), add its title to `hidden_titles` in `data/scholar.json`. Papers added automatically carry `"auto": true`; check them once and remove the flag.
