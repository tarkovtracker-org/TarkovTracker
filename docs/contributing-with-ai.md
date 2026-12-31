# Contributing with an AI agent

You can build a TarkovTracker feature with Claude Code, Codex or another coding agent, even if you
don't write code yourself. You bring the idea and check that it works in the game. Your agent
follows [our playbook](ai-contributor-playbook.md) and prepares the pull request (PR).

## What you need

- A **coding agent** that can edit files and run commands on your computer or in a cloud workspace.
  A normal chat window can't do this.
- A free [GitHub account](https://docs.github.com/en/account-and-profile/how-tos/account-management/creating-an-account-on-github).
- About as much time testing the feature as describing it. Your game knowledge is the part the
  agent can't replace.

Your agent can help you install everything else. You don't need any TarkovTracker passwords or keys.

## Start here

Fill in the two lines, then paste this into your agent. If you already built something, open the
agent in that folder first.

```text
I want to contribute to TarkovTracker: https://github.com/tarkovtracker-org/TarkovTracker

What I want: <describe it in your own words>
What I already have: <a folder, link or screenshots, or "nothing yet">

Fork and clone the repository if I don't have it yet. Then read
docs/ai-contributor-playbook.md in it and follow it from start to finish.

I may not be a developer. Explain choices in plain language and handle the code and Git
yourself. Use what I already have as a reference for the idea, not as code to paste in.
Let me try the working feature, and ask me before you post anything or open a pull request.
The goal is one focused pull request that the maintainer can review and preview.
```

## Your part

1. **Agree on the first version.** The agent checks whether someone is already working on the idea,
   then suggests a small version to build first.
2. **Try it.** The agent runs the site on your computer. Use it like you would before a raid, on a
   phone-sized window too, and say what feels wrong.
3. **Approve the PR.** Read the summary before it goes public. It should match what you saw.

## After the PR is open

A maintainer starts the checks on your first PR and can publish a preview link for testing. When
you get feedback, paste this into the same agent session:

```text
Read the new feedback and check results on my TarkovTracker pull request. Follow
docs/ai-contributor-playbook.md, fix what is valid on the same branch, and show me the result
before you push.
```

Not every PR is merged as it stands. The maintainer may ask for a smaller version or a different
design, so agree on large ideas in an issue or on [Discord](https://discord.gg/M8nBgA2sT6) first.

## Good first contributions

Improvements to an existing page, clearer wording, small bugs and new ways to view data the site
already has all work well. Accounts, payments, the database and saved progress need a maintainer's
agreement before you start.

If you only want to share an idea, [open a feature request](https://github.com/tarkovtracker-org/TarkovTracker/issues/new/choose).
