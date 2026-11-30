# Klows starter kit

Put these files in your project folder before you start Claude Code.

| File | What it is |
| --- | --- |
| `CLAUDE.md` | The project brief. Claude Code reads it every session. Edit it when a decision changes. |
| `docs/prompts.md` | The 8 step prompts to paste into Claude Code, one step per session. |
| `seed/klows-seed.json` | Demo data: 24 Imus vendors (12 open overnight), 125 products, 2 customers, categories. All made up. |
| `reference/prototype.html` | The earlier prototype. Open it in a browser; Claude Code copies its look. |
| `.env.example` | The environment variable names, with no values. |

## Start

1. Make an empty folder named `klows` and copy everything from this kit into it.
2. Copy `.env.example` to `.env.local` and fill in your Supabase keys and a demo password.
3. Open Claude Code in the `klows` folder.
4. Paste the Step 1 prompt from `docs/prompts.md` (in plan mode).
