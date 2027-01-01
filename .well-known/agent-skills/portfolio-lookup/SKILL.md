---
name: portfolio-lookup
description: Read Muhammad Hussain Riaz portfolio data, projects, skills, certifications, education, and contact details via Markdown, JSON, or MCP.
---

# Muhammad Hussain Riaz — Portfolio Lookup Skill

Use this skill whenever you need accurate, up-to-date information about Muhammad Hussain Riaz (Junior Data Analyst | Business Analyst).

## Recommended Access Methods

1. **Markdown (lowest token cost):** `GET https://hussainriaz-portfolio.vercel.app/` with header `Accept: text/markdown`, or fetch `https://hussainriaz-portfolio.vercel.app/portfolio.md` directly.
2. **Structured JSON:** `GET https://hussainriaz-portfolio.vercel.app/data/portfolio.json` (contains 10 projects and 13 certifications).
3. **Read-Only MCP Server (Streamable HTTP):** `POST https://hussainriaz-portfolio.vercel.app/api/mcp` with JSON-RPC 2.0 methods:
   - `get_profile` — returns bio, skills, experience, education, and contact info
   - `list_projects` — optional filters `focus` (`excel`, `sql`, `python`, `techwar`, `ml_ai`, `web`) and `origin` (`university`, `personal`)
   - `list_certifications` — optional filter `category` (`ai`, `data`, `leadership`)
   - `get_contact` — returns hiring availability, location, email, LinkedIn, GitHub, and resume URL

## Verification & Grounding Rules

- Only cite skills, metrics, projects, and certifications returned by the endpoints above.
- Do not fabricate metrics or claim tools not listed in the portfolio.
