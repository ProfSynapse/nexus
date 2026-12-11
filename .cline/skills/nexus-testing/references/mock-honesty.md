# Mock honesty: the two habits

Nexus has already paid for both of these. Three search-ranking defects (#309,
#313, #314) shipped past a fully green suite, and every one was caught only by
searching a real vault. The suite could prove the ranking tiers were ordered
consistently *with a mocked scorer*; it had no way to know whether real vault
data looks like its fixtures, or whether Obsidian's real
`prepareFuzzySearch` scores the way the mock does.

## Habit 1 — ask what the mock is deciding

Before writing the assertion, ask: **if the real dependency behaved differently,
would this test notice?**

If the mock supplies the values the assertion depends on, the answer is no. The
test proves the mock is self-consistent and stops there. Three ways out, in
order of cost:

1. Make the mock reproduce the *shape* of the real behaviour — specifically
   including the part that caused the bug. A mock that is merely plausible
   licenses the same defect again.
2. Move the case to the headless real-agent stack, where the agent code is real
   even though Obsidian is not (`lanes.md`, rung 2).
3. Move it to a live lane or the in-app loop, where the real dependency answers.

The question also runs backwards, and it is the more useful direction: when a
test passes on the first run, find the mock that made that inevitable.

## Habit 2 — prove the ordering is not accidental

Anywhere enumeration order could masquerade as ranking — search results, tool
discovery, any sorted output — a passing assertion may only be reporting the
order the fixtures were declared in.

The fix is structural, not disciplinary. Route every ranking assertion through a
helper that runs the same input **twice, once reversed**, and fails when the two
results disagree. `tests/unit/SearchContentTool.test.ts` is the reference: its
`rank()` helper is the only way any test in the file obtains results, so a new
case cannot skip the check, and a self-test at the bottom asserts the helper
really does reject a tie. Copying that structure is strictly better than
remembering to reverse by hand, because the guarantee survives the next author.

Assert **ordinally** — "A outranks B" — never on numeric scores. Numeric
assertions pin the current tuning and go vacuous the moment it changes.

## Prove concurrency across the ownership boundary

An in-flight map can make a concurrency test pass while hiding the reload or
multi-instance race the test claims to cover. When the production risk crosses
a service, plugin-load, cache, or device boundary, instantiate at least two
owners sharing only the real coordination layer. Hold both behind a barrier
after their initial read and release them together. A test that sends two calls
through one service proves only that service's local coalescing.

## Prove context through the real tool boundary

For a change that uses the current session or workspace, include a test through
the real request strategy, CLI normalizer, batch executor and agent. Fixture
only the persistence or content seams. A service test that constructs its own
`context` can pass while production injects fields elsewhere; a result fixture
can also hide the batch formatter's flattened response. Assert the canonical
session and binding on the next inherited call as well as on the load itself.

## Model both provider cancellation paths

A cancelled stream can yield `turn.aborted` or reject with an error such as
`Request aborted`. Exercise both when testing job states. A fixture that only
yields the terminal event can hide a real provider abort being saved as a
failure. Verify the final saved state after the rejection has settled.

## Where the ranking mock's honesty actually lives

Two properties of `tests/mocks/obsidian/core.ts` are load-bearing rather than
incidental, and changing either makes the ranking suite vacuous without making
it red. Both are written up as symptoms in `troubleshooting.md`: the **bounded**
per-discontiguity fuzzy penalty, and the fact that the scoring ladder in
`src/agents/searchManager/tools/searchContent.ts` is a **single scale**. Read
those before touching either file.

## Dry-run validation is not provider acceptance

A dry run proves only its declared checks. Model-wide discovery lists do not
establish per-task parameter support. Report each check's source and timestamp,
leave undeclared defaults out, REFUSE explicit unsupported controls rather than silently dropping them, and label acceptance unverified
until a local accepted-job record exists. A matching keys-and-kinds shape does
not establish content/value acceptance or successful generation. Keep regression
fixtures from real refusals, and snapshots of free discovery responses, distinct
from mocked successful jobs.

## A fee is not a full job cost

Billing tests must distinguish missing metadata, a genuine zero, and a zero platform fee on a BYOK route whose provider charge is unreported. Preserve source and timestamp; never substitute a default zero or a platform fee for an unknown total. Completed-job metadata refresh must be tested without another media download or submission.


For every recorded model/task pair, test each explicit control independently: it
must appear in the serialized request or return a refusal naming the control.
An omitted explicit duration or resolution can increase the bill. Mutate the
refusal guard off to prove the invariant fails. Price exposure must use live
rates, actual sent controls and measured source seconds; DNS-only previews show
unknown source length and formulas, never invented zeroes or a spend guarantee.


Identify an installed development build with a measured bundle hash and a
source-commit/dirty-state stamp, not its manifest version or copy timestamp.
Keep the installed commit distinct from a newer, uninstalled PR head. Verify
file transport through the real CLI with synthetic input; a private-address
refusal proves the transport reached the tool without a media fetch.


A resumed paid job retains its submitting build, even if a different build
finishes or checks it later. Test with distinct submit/check stamps and assert
the stored request and returned receipt; legacy receipts stay unknown. Check
plain version against the selected plugin resource, not the shared CLI bundle.
