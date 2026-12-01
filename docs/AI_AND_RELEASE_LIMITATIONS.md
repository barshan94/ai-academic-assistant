# AI and release limitations

## Default behavior: disabled

The legacy AI assistant route is fail-closed. It requires `AI_ENABLED` to be exactly `true` before it reads saved questions, consumes AI quota, or contacts a provider. If the variable is missing, `false`, or any other value, the route returns HTTP 503 with code `AI_DISABLED`. Provider credentials alone never enable inference.

`.env.example` sets `AI_ENABLED=false`. For strict zero-cost operation, keep it false and leave `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` empty. No provider is selected or configured by this change.

## Explicit opt-in (owner decision required)

Do not enable AI generation as part of routine setup. Only after the owner explicitly approves a provider, its data-handling terms, regional eligibility, rate limits, and a spending/quota limit:

1. Set `AI_ENABLED=true` in the intended non-production environment first.
2. Configure server-only `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` values.
3. Run authenticated generation tests and confirm the provider's actual quota behavior before considering any other environment.

A provider advertised with a free tier is not guaranteed to remain free, be available in every region, or include the selected model. Never assume a free quota and never add provider credentials without approval.

## Safety and correctness

- Saved questions must have `review_status = approved` before their text is sent to the provider.
- Pasted question text remains an explicit user action; the AI-disabled gate still applies to every task.
- Generated content is labelled unverified and is not teacher-approved.
- Syllabus classification is a suggestion; verify board, qualification, chapter and topic against the official current syllabus.
- Chapter notes and revision sets use only approved questions in the user's own library. They do not prove syllabus completeness.
- A bounded scanner checks only explicit one-step arithmetic equalities printed in the answer. It does not validate symbolic algebra, multi-step derivations, dimensional analysis, units, OCR diagrams, or marking-scheme accuracy. A passing scan is not full verification.
- Generated outputs are persisted in an owner-scoped table with arithmetic-check evidence and a teacher review state. They remain unverified until reviewed. Approval is blocked when the explicit arithmetic scanner finds a failed equality; a passing scan still does not prove correctness.

## Remaining release gates

1. Keep AI generation disabled until the owner makes a separate provider and budget decision.
2. If enabled later, verify authenticated generation, quota enforcement, provider failure handling, and data handling in a non-production environment before any production decision.
3. Implement broader deterministic mathematics/physics checks with tests and explicit unsupported-case handling; the current scanner is intentionally narrow.
4. Validate syllabus metadata against official board specifications and record syllabus versions.
5. Exercise Drive OAuth, upload, OCR, correction and disconnect using the actual owner account.
6. Complete restore/recovery, accessibility, mobile-device and production security checks before public release.

A passing CI run does not establish academic correctness, live Drive recovery, privacy/legal acceptance, or production readiness.
