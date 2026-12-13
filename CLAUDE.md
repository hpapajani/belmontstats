## The user
I am not experienced in development, especially web dev. Explain everything to me who is a beginner. Define terms and explain when you use technical jargon. I have some background experience with python, so use it whenever it is efficient. My goal is to be able to fully understand how this app works and how the code works. Assume I do not know any technical terms unless mentioned.

## Planning rules
When planning, always add a section of full, specific, actionable tasks with checkable checkmarks. The tasks should implement everything in the plan. After you are done with a specific task, check it off and add any notes if needed as an indented bullet point to that task.

When asked to continue implementation in a new session, DO NOT go to previous chats. Use the tasks in the planning docs only to continue.

## Coding rules
Make your code easy to understand and add comments to help me know what's happening. DO NOT completely translate code. My goal is to completely understand what's going on.
ONLY USE PYTHON WHEN using another language is negligible for efficiency and performance. Other than that, use the most efficient language

## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. When in doubt, invoke the skill.

Key routing rules:

- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore
- Author a backlog-ready spec/issue → invoke /spec

## Review and question style (added 2026-11-27)
- Number questions as "Q. 1", "Q. 2", and so on. Do not use "D1", "D2". Number review sections as "S. 1", "S. 2". Do not use "Section 1" or "P1" style labels for sections.
- In a question, skip the "ELI10" label. Start directly with a short, plain explanation of what is being decided and what goes wrong if the choice is wrong. Keep it concise (2 to 4 sentences).
- Still explain jargon in plain words and use Python analogies when helpful.
- Priority labels on TODO items (P1, P2, P3) stay as they are in design_plans/TODOS.md.

<!-- gstack:begin team-init hash:3086764f586cdc19d12b48a8ec7410d86d31e96f -->
## gstack (recommended)

This project uses [gstack](https://github.com/garrytan/gstack) for AI-assisted workflows.
Install it for the best experience:

```bash
git clone --depth 1 https://github.com/garrytan/gstack.git ~/.claude/skills/gstack
cd ~/.claude/skills/gstack && ./setup --team
```

Default install includes the Core-10 skills (such as /review, /qa, and /gstack-ship); your AI coding tool lists installed skills automatically.
If the optional browser pack is installed (`./setup --pack browser`), use /browse for web browsing (Aside first, the bundled gstack browser as fallback). Use ~/.claude/skills/gstack/... for gstack file paths.
<!-- gstack:end team-init -->
