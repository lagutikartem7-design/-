# GitHub security setup — repo owner checklist

The repository files configure automation; they do **not** install Marketplace apps or enable account/repository security settings by themselves. These workflow/config files are currently being developed on `arena/142db111-repo`. Since the default branch is `main`, Dependabot's config and default-branch CodeQL scanning become fully effective after the changes are merged into `main`.

## Configured in the repository

- `.github/workflows/quality.yml`: build, built-in data/streak tests, high-severity npm audit and content-structure validation.
- `.github/workflows/codeql.yml`: scheduled and push/PR CodeQL analysis for JavaScript/TypeScript.
- `.github/dependabot.yml`: weekly npm dependency updates for `/app` and GitHub Actions updates.

These do not yet provide browser E2E tests, code coverage, visual UX review, APK builds, or secret detection. Playwright is intentionally not added until core browser scenarios and stable selectors are defined; Codecov needs meaningful coverage output first.

## After merging to `main`

1. Open **Settings → Actions → General** and verify Actions are allowed for the repository and required actions are permitted.
2. Open **Security → Code security and analysis**. Enable the dependency graph, Dependabot alerts, and Dependabot security updates where available.
3. Enable secret scanning and push protection if GitHub offers them for this repository and plan. Do not add credentials to repository files to enable scanners.
4. Confirm the first `Project quality checks` and `CodeQL security analysis` runs complete. Code scanning availability can depend on repository/plan settings.
5. Only after checks have succeeded on the default branch, consider **Settings → Branches / Rulesets**: require pull requests and the `Validate app and learning content` check; require CodeQL only after it appears as a reported check. Do not require a check name that has not run successfully yet, or merges can become blocked.

## Marketplace apps — owner approval required

SonarQube Cloud, Codecov, Renovate, Snyk, PR Agent, and GitBook are not installed by these files. An owner must review each app's requested repository permissions, plan, data handling, and overlap before installing it. Renovate duplicates much of the Dependabot update role; Snyk overlaps dependency scanning; Codecov is premature until the project emits coverage; PR Agent requires installing an external GitHub App. No third-party app was installed as part of this change.
