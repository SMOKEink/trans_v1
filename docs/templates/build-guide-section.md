## <ID> — <Feature name>

**Owner:** <student> · **Module(s):** <module + points> · **Priority:** <P0–P3> · **Depends on:** <IDs>

### What it does
<2–4 sentences, user point of view.>

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| … | A / B / C | B | … |

### How to build it (rebuild order)
1. Schema / migration (if any)
2. `shared/` schemas and codes
3. Service (business rules)
4. Routes
5. Tests (normal, garbage, 401, 403/404, concurrency)
6. Frontend pages / components
7. Translations (en / fr / ar)

### How to push it (team repo)
- Branch: `feat/<id>-<name>`
- Suggested commits (each small and meaningful):
  1. `feat(<area>): …`
  2. `test(<area>): …`
  3. `feat(<area>-ui): …`
- PR → CI green → **Rebase and merge**.

### How to test it
- Commands: `make test`, …
- What you should see: …

### Defense notes
- Demo in under a minute: …
- Likely questions: see `docs/defense/<part>.md#<id>`
