# TarkovTracker Documentation

Start here to find the right document. This folder holds technical and process documentation. The
canonical agent contract and project conventions live in the root [`AGENTS.md`](../AGENTS.md).

Docs explain behavior in plain English for humans and agents; code is the source of truth and docs
may lag — verify against code before changing behavior. One fact, one owner: link the owning file
instead of restating it.

## Which doc do I need?

| Topic                                                                                     | Owner                                                                                                                                                  |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Start using the tracker                                                                   | [README](../README.md)                                                                                                                                 |
| Support, security reports, and community conduct                                          | [Support](../SUPPORT.md), [Security](../SECURITY.md), [Code of conduct](../CODE_OF_CONDUCT.md)                                                         |
| Setup, coding standards, and pull requests                                                | [Contributing](contributing.md), [agent instructions](../AGENTS.md), [code review](code-review.md)                                                     |
| Contributing with an AI agent                                                             | [Guide for people](contributing-with-ai.md), [playbook for agents](ai-contributor-playbook.md), [Tarkov data guide](tarkov-data-guide.md)              |
| Progress, sync, and recovery terminology                                                  | [Progress vocabulary](../CONTEXT.md#language)                                                                                                          |
| UI, quest, and game-data terminology                                                      | [Glossary](glossary.md)                                                                                                                                |
| Architecture and environment variables                                                    | [Architecture](architecture.md)                                                                                                                        |
| Domain code owners and entry points                                                       | [Domain map](domain-map.md)                                                                                                                            |
| Module layout, naming, and dependency direction                                           | [Module conventions](module-conventions.md)                                                                                                            |
| Game-data fetching, caching, overlays, precompute, imports, progress, teams, and previews | [Systems](systems/README.md)                                                                                                                           |
| HTTP endpoints, public API ownership, and rate limits                                     | [API](api.md), [ownership](api-ownership.md), [rate limits](rate-limiting.md)                                                                          |
| Deployments and incidents                                                                 | [Runbook](runbook.md), [progress diagnostics](progress-diagnostics.md), [Stripe webhook recovery](stripe-webhook-recovery.md)                          |
| CI, merge queue, repository scripts, and test coverage                                    | [Workflow automation](workflow-automation.md), [merge queue](merge-queue-rollout.md), [scripts](../scripts/README.md), [coverage](testing-coverage.md) |
| Account inactivity and cleanup                                                            | [Account retention](account-retention.md)                                                                                                              |
| Proposed game-data delivery and browser verification                                      | [Release-pinned catalogs](catalog-edge-delivery.md), [Tarkov clearance rollout](tarkov-clearance-rollout.md)                                           |
| Design rules                                                                              | [Design contract](../DESIGN.md)                                                                                                                        |

## Conventions for new docs

Flat `docs/` root, `kebab-case.md` (`README.md` is the only uppercase exception). Nest only for 3+
docs or non-`.md` assets. Never restate code, config, or another doc — link to it.

## Maintainer notes

Roadmap and personal working notes live in [`roadmap.md`](./roadmap.md).
