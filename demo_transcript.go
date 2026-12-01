package main

import (
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/tiny-systems/tiny/pkg/fleet"
)

// demoTranscript is a believable session log for the demo helpers, fed
// through the same parser real logs go through.
func demoTranscript(session string, have int) TranscriptView {
	lines, ok := demoLogs[session]
	if !ok {
		return TranscriptView{None: true}
	}
	// Times are written as minutes ago ("T-40m"), so the demo is always
	// recent and sits right beside the demo garden's own record.
	now := time.Now().UTC()
	lines = demoAgo.ReplaceAllStringFunc(lines, func(m string) string {
		n, _ := strconv.Atoi(demoAgo.FindStringSubmatch(m)[1])
		return `"timestamp":"` + now.Add(-time.Duration(n)*time.Minute).Format(time.RFC3339) + `"`
	})
	var l fleet.TranscriptLog
	for _, ln := range strings.Split(strings.TrimSpace(lines), "\n") {
		l.Feed([]byte(ln))
	}
	if have == l.Version {
		return TranscriptView{Version: l.Version, Same: true}
	}
	return TranscriptView{Version: l.Version, Entries: l.Entries, Agent: agentClaude, Usage: l.Usage}
}

var demoAgo = regexp.MustCompile(`"timestamp":"T-(\d+)m"`)

var demoLogs = map[string]string{
	"s-fern": `
{"type":"user","uuid":"f0","timestamp":"T-41m","message":{"content":"This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\n<system-reminder>\n<tools-used-before-summary>Bash, Edit, Read</tools-used-before-summary>\n</system-reminder>\nSummary:\n1. **Primary request:** fix the flaky checkout test.\n2. **Done so far:** reproduced it locally; it passes on every day but Monday.\n3. **Next:** find where the delivery date is built."}}
{"type":"user","uuid":"f1","timestamp":"T-40m","message":{"content":"Fix the checkout test that fails on Mondays"}}
{"type":"assistant","uuid":"f2","timestamp":"T-39m","message":{"content":[{"type":"text","text":"I'll reproduce it first, then look at how the test builds its dates."},{"type":"tool_use","id":"ft1","name":"Bash","input":{"command":"npm test -- checkout.spec.ts","description":"Run the checkout test"}}]}}
{"type":"user","uuid":"f3","timestamp":"T-39m","message":{"content":[{"type":"tool_result","tool_use_id":"ft1","content":"PASS  checkout.spec.ts (14 tests)\n\nTests: 14 passed","is_error":false}]}}
{"type":"assistant","uuid":"f4","timestamp":"T-38m","message":{"content":[{"type":"text","text":"It passes today, so I'll pretend it's Monday."},{"type":"tool_use","id":"ft2","name":"Bash","input":{"command":"FAKE_DATE=2026-11-30 npm test -- checkout.spec.ts"}}]}}
{"type":"user","uuid":"f5","timestamp":"T-38m","message":{"content":[{"type":"tool_result","tool_use_id":"ft2","content":"FAIL  checkout.spec.ts\n  ● delivery date › skips the weekend\n    Expected: \"Tuesday\"\n    Received: \"Monday\"","is_error":true}]}}
{"type":"assistant","uuid":"f6","timestamp":"T-36m","message":{"content":[{"type":"tool_use","id":"ft3","name":"Read","input":{"file_path":"/workspace/repo/src/checkout/delivery.ts"}},{"type":"tool_use","id":"ft4","name":"Read","input":{"file_path":"/workspace/repo/src/checkout/delivery.spec.ts"}},{"type":"tool_use","id":"ft5","name":"Grep","input":{"pattern":"getDay\\("}}]}}
{"type":"user","uuid":"f7","timestamp":"T-36m","message":{"content":[{"type":"tool_result","tool_use_id":"ft3","content":"…"},{"type":"tool_result","tool_use_id":"ft4","content":"…"},{"type":"tool_result","tool_use_id":"ft5","content":"src/checkout/delivery.ts:14"}]}}
{"type":"assistant","uuid":"f8","timestamp":"T-33m","message":{"content":[{"type":"text","text":"Found it. The test uses the **local time zone**, so near midnight on Sunday in UTC it's already Monday where the CI runs:\n\n- ` + "`delivery.ts`" + ` calls ` + "`getDay()`" + ` on a local date\n- CI runs in UTC, laptops don't"},{"type":"tool_use","id":"ft6","name":"TodoWrite","input":{"todos":[{"content":"Reproduce the Monday failure","status":"completed"},{"content":"Find where the date is built","status":"completed"},{"content":"Decide: pin to UTC or test every zone","status":"in_progress"},{"content":"Fix and run the suite","status":"pending"}]}}]}}
{"type":"assistant","uuid":"f9","timestamp":"T-32m","message":{"content":[{"type":"tool_use","id":"ft7","name":"Edit","input":{"file_path":"/workspace/repo/src/checkout/delivery.ts","old_string":"  const day = date.getDay();","new_string":"  // Weekday in UTC, so the answer doesn't depend on where it runs.\n  const day = date.getUTCDay();"}}]}}
{"type":"user","uuid":"f10","timestamp":"T-32m","message":{"content":[{"type":"tool_result","tool_use_id":"ft7","content":"The file was updated."}]}}
{"type":"assistant","uuid":"f11","timestamp":"T-31m","message":{"id":"fm11","model":"claude-opus-5-5","usage":{"input_tokens":4,"cache_creation_input_tokens":2100,"cache_read_input_tokens":126300,"output_tokens":9800},"content":[{"type":"text","text":"Before I change the test too, one decision is yours."}]}}
`,
	"s-basil": `
{"type":"user","uuid":"b1","timestamp":"T-12m","message":{"content":"Write the welcome email for new customers. Friendly, short, and link the getting-started guide."}}
{"type":"assistant","uuid":"b2","timestamp":"T-12m","message":{"content":[{"type":"text","text":"I'll look at the brand guide and the last two emails we sent, then draft."},{"type":"tool_use","id":"bt1","name":"Read","input":{"file_path":"/workspace/repo/docs/brand-voice.md"}},{"type":"tool_use","id":"bt2","name":"Glob","input":{"pattern":"emails/*.md"}}]}}
{"type":"user","uuid":"b3","timestamp":"T-12m","message":{"content":[{"type":"tool_result","tool_use_id":"bt1","content":"…"},{"type":"tool_result","tool_use_id":"bt2","content":"emails/reset-password.md\nemails/receipt.md"}]}}
{"type":"assistant","uuid":"b4","timestamp":"T-10m","message":{"content":[{"type":"tool_use","id":"bt3","name":"Write","input":{"file_path":"/workspace/repo/emails/welcome.md","content":"# Welcome aboard\n\nHi {{first_name}},\n\nThanks for joining. Here's how to get going in five minutes:\n\n1. Open the getting-started guide\n2. Invite a teammate\n3. Reply to this email if anything's unclear"}}]}}
{"type":"user","uuid":"b5","timestamp":"T-10m","message":{"content":[{"type":"tool_result","tool_use_id":"bt3","content":"File created."}]}}
{"type":"user","uuid":"b5a","timestamp":"T-9m","message":{"content":"Answer to your question \"q-b1\" (Should it come from the team or from you personally?): From the team"}}
{"type":"assistant","uuid":"b6","timestamp":"T-8m","effort":"high","message":{"id":"bm6","model":"claude-sonnet-5-5","usage":{"input_tokens":3,"cache_creation_input_tokens":900,"cache_read_input_tokens":40100,"output_tokens":2300},"content":[{"type":"text","text":"First draft is in` + "`emails/welcome.md`" + `. I'm tightening the second paragraph to stay under 120 words."}]}}
`,
}
