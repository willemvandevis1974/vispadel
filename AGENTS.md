# Project instructions

Answer the user in English unless they explicitly request another language, even when bug reports are in Dutch.

## Updating the live game

The user explicitly requested remembering this workflow on 2026-11-30.

- Workspace: `/Users/willemvandevis/Projects/Div/vispadel`. Game source and npm scripts are in `trunk/`.
- Repository: `willemvandevis1974/vispadel` on GitHub. Deployment branch: `main`.
- Live game: https://willemvandevis1974.github.io/vispadel/
- Existing deployment: `.github/workflows/pages.yml`, named **Publish game to GitHub Pages**. A push to `main` triggers syntax checks, gameplay tests, a static build, artifact upload, and GitHub Pages deployment.
- When the user asks to update the live version, publish the current local game through this existing workflow and follow it through to completion. That request authorizes publishing; do not ask for another confirmation. Do not create a separate hosting site.

### Validate and prepare

1. Read the current workflow and repository state. Run `npm run check`, `npm test`, and `npm run build` from `trunk/` as needed. Reuse a just-completed successful test run when source has not changed.
2. The workspace had no `.git` directory during the successful publication on 2026-11-30. Check the current state rather than assuming `git push` is available. Prefer connected GitHub tools when they provide the required capabilities; discover their schemas through `ALL_TOOLS`.
3. Read GitHub's `branches/main` endpoint and retain its commit SHA and tree SHA. Fetch the recursive Git tree.
4. Compare local files against remote Git blob hashes: SHA-1 of `blob <byte length>\0` followed by the original file bytes. Include the current source, tests, documentation, and deployment configuration. Exclude generated `trunk/dist/`, `.DS_Store`, `node_modules`, logs, environment files, credentials, and other private/local files.
5. Inspect unexpected differences. Preserve remote-only files rather than deleting them just because the local directory lacks them.

### Publish through the GitHub connector

1. Use `github_create_tree` with the observed base tree SHA and changed UTF-8 file entries containing `path`, `mode: "100644"`, `type: "blob"`, and `content`. Preserve original file contents and line endings. Use the blob API if binary changes are needed.
2. Fetch the resulting recursive tree and verify its file hashes match the intended local source.
3. Use `github_create_commit` with the observed `main` commit as parent and a description of the final changes and validation.
4. Use `github_update_ref` for branch `main`, with `expected_sha` equal to the observed head and `force: false`. If the head changed, inspect the new state and reconcile it; do not overwrite concurrent work.

### Confirm deployment

1. Find the Actions run for the new commit SHA, then poll its jobs with short waits and keep the user informed.
2. Confirm both `build` and `deploy` complete successfully. If a job fails, inspect its logs and address the actual failure before reporting success.
3. Deployment job logs contain the deployed commit and the exact Pages environment URL. Check the live page when accessible. Distinguish a successful GitHub deployment from a browser smoke test if the browsing tool cannot access the URL.
4. Finish with the live game link and a concise statement of deployment and validation results.

The publication verified on 2026-11-30 was commit `d4ea12ab973dddb81af714d655308561eb7dbbf4`, Actions run `46443266079`. All 138 tests and both deployment jobs passed. The web tool could not access the Pages URL, so deployment was confirmed through the successful deploy job and its logs. These identifiers are historical evidence, not the current branch head for a future update.
