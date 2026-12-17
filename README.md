# ArchShift

Developed by **Ribhu S**.

[![Verification](https://github.com/granzer69/ArchShift/actions/workflows/verify.yml/badge.svg)](https://github.com/granzer69/ArchShift/actions/workflows/verify.yml)

ArchShift is a local MERN architecture change intelligence studio. Model components and typed dependencies, branch feature proposals, inspect semantic changes and potential effects, and review a proposal before merging an immutable architecture version.

![Architecture studio](docs/images/studio.png)

## Features

- Interactive graph editor with component metadata, directed relationship types and optional or sensitive dependencies.
- Persistent projects, proposal isolation and revision-aware review, approval and merge.
- Deterministic impact paths and architecture contracts with server-enforced blocking findings.
- Registered user journeys, regression recommendations and an implementation blueprint.
- Immutable version history and conflict recovery.

## Technology stack

- MongoDB and Mongoose for persistent, bounded project aggregates.
- Express and Node.js for validated REST commands.
- React, Vite, React Flow and TypeScript for the studio.
- Zod, Vitest, Supertest and Playwright for validation and testing.

## Run locally

Prerequisites: Node.js 22.12 or later, npm and MongoDB 7.0. Install and build from this directory.

```sh
npm ci
npm run build
```

Start with an existing private MongoDB instance using the following PowerShell commands. Generate a random owner token and keep it private.

```powershell
$env:ARCHSHIFT_OWNER_TOKEN = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/archshift'
npm start
```

For Bash or a compatible shell, use:

```sh
export ARCHSHIFT_OWNER_TOKEN="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
export MONGODB_URI="mongodb://127.0.0.1:27017/archshift"
npm start
```

Alternatively use `npm run local` after setting the owner token. The helper downloads the official MongoDB binary on first run and persists data under `.local/data`. Allow time and disk space for the download.

Open http://127.0.0.1:3000 and enter the owner token. This app is intended for a trusted local machine.

## Demonstration

Create a project, load the example architecture, and save it. Register a Checkout journey, Checkout smoke regression test mapped to it, and a blocking cycle prohibition. Branch a feature proposal, change the order service API tag, and add a reverse dependency to Storefront. Save and analyze to see the cycle blocker. Submit for review and observe the disabled approval. Remove the reverse dependency and reanalyze. Trace the affected Checkout journey, recommended tests and blueprint. Submit, approve and merge, then inspect both versions. [Complete demonstration script](docs/DEMO_SCRIPT.md).

![Blocking contract](docs/images/blocked.png)

![Proposal analysis](docs/images/review.png)

![Immutable history](docs/images/history.png)

## Architecture

```mermaid
flowchart LR
  A[React + React Flow] -->|REST + ETag| B[Express commands]
  B --> C[Shared Zod schemas]
  B --> D[TypeScript graph engine]
  B --> E[Mongoose repository]
  E --> F[(MongoDB)]
```


React/Vite and React Flow provide the editor. Express validates requests through Zod. Mongoose persists a bounded project aggregate in MongoDB. The pure TypeScript engine calculates semantic differences, reverse dependency impact, policy findings and registered coverage. Every merge is protected by a revision-matched atomic replacement.

- [Architecture and algorithms](docs/ARCHITECTURE.md)
- [Data model](docs/DATA_MODEL.md)
- [REST API](docs/API_CONTRACTS.md)
- [Limitations](docs/LIMITATIONS.md)
- [Competitive research](docs/COMPETITIVE_RESEARCH.md)
- [Implementation walkthrough](docs/IMPLEMENTATION_WALKTHROUGH.md)
- [Interview preparation](docs/INTERVIEW_PREPARATION.md)
- [Requirements traceability](docs/REQUIREMENTS_TRACEABILITY.md)
- [Final audit](docs/FINAL_AUDIT.md)
- [Third-party notices](docs/THIRD_PARTY_NOTICES.md)
- [Code0 evidence](docs/CODE0_EXPERIENCE.md)

## Code0 development experience

Three genuine activities were performed in the Frigga Code0 VS Code extension (OpenRouter free provider). Each final response was independently evaluated.

| Activity | Outcome |
|---|---|
| Unicode schema verification | Added control-character, ASCII-length and astral code-point fixtures. Rejected advice based on UTF-16 code-unit counting. |
| Semantic impact verification | Added required-path precedence and deterministic equal-length path fixtures. Corrected an incorrect optional-versus-required tie-break recommendation. |
| Delayed proposal report verification | Strengthened the browser sibling-switch regression and return navigation. Rejected keeping obsolete report evidence visible while loading. |

[Actual prompts, responses, decisions and independent test evidence](docs/CODE0_EXPERIENCE.md).

## Test

```sh
npm test
npx playwright install chromium
npm run verify
```

Local and [hosted CI verification](https://github.com/granzer69/ArchShift/actions/runs/50109526236) passed the strict build, 45 automated tests, and two browser workflows. Tests use a temporary real MongoDB instance. The browser check requires loopback access and port 3017, separate from the local app on port 3000. The supplied GitHub Actions workflow runs the verification commands.

Findings depend on model accuracy. Optional paths represent possible exposure. Recommendations identify tests to run. No runtime failure probabilities are calculated. See release status in [STATE](docs/STATE.md).
