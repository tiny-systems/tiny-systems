package main

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	webpush "github.com/SherClockHolmes/webpush-go"
)

func TestCheckEndpoint(t *testing.T) {
	for _, ok := range []string{
		"https://web.push.apple.com/QGuQyavXutnMH",
		"https://fcm.googleapis.com/fcm/send/abc",
		"https://updates.push.services.mozilla.com/wpush/v2/x",
	} {
		if err := checkEndpoint(ok); err != nil {
			t.Errorf("%s refused: %v", ok, err)
		}
	}
	for _, bad := range []string{
		"http://web.push.apple.com/x",          // not https
		"https://push.apple.com.evil.example/", // lookalike
		"https://169.254.169.254/latest/",      // cloud metadata
		"https://localhost/x",
		"https://web.push.apple.com:8443/x",
		"https://user@fcm.googleapis.com/x",
		"not a url",
	} {
		if checkEndpoint(bad) == nil {
			t.Errorf("%s should be refused", bad)
		}
	}
}

func TestNewQuestions(t *testing.T) {
	g := func(qs ...*Asking) []phoneGarden {
		var rows []Row
		for _, q := range qs {
			rows = append(rows, Row{Name: "s-" + q.Name, Title: "Fixing the tests", Question: q})
		}
		return []phoneGarden{{Target: Target{Context: "c", Namespace: "n"}, Rows: rows}}
	}
	seen := map[string]bool{}
	if got := newQuestions(g(&Asking{Name: "q1", Text: "Old question"}), seen, true); len(got) != 0 {
		t.Fatalf("the first read must only learn what's waiting, got %v", got)
	}
	got := newQuestions(g(&Asking{Name: "q1", Text: "Old question"}, &Asking{Name: "q2", Text: "Pin to UTC?"}), seen, false)
	if len(got) != 1 || got[0].Title != "Fixing the tests needs you" || got[0].Body != "Pin to UTC?" || got[0].Tag != "q2" {
		t.Fatalf("one new question, got %+v", got)
	}
	if got := newQuestions(g(&Asking{Name: "q2", Text: "Pin to UTC?"}), seen, false); len(got) != 0 {
		t.Errorf("a question already pushed must not push again, got %v", got)
	}
	// A garden that can't be read for a moment keeps its questions known.
	newQuestions([]phoneGarden{{Target: Target{Context: "c", Namespace: "n"}, Error: "timeout"}}, seen, false)
	if got := newQuestions(g(&Asking{Name: "q2", Text: "Pin to UTC?"}), seen, false); len(got) != 0 {
		t.Errorf("an unreadable garden must not make its questions new again, got %v", got)
	}
	idle := newQuestions(g(&Asking{Name: "q3", Idle: true}), seen, false)
	if len(idle) != 1 || !strings.Contains(idle[0].Body, "waiting for you") {
		t.Errorf("idle card: %+v", idle)
	}
	long := newQuestions(g(&Asking{Name: "q4", Text: strings.Repeat("x", 400)}), seen, false)
	if len(long) != 1 || len([]rune(long[0].Body)) > 160 {
		t.Errorf("long question body should be cut, got %d runes", len([]rune(long[0].Body)))
	}
}

func TestTopicOf(t *testing.T) {
	if got := topicOf("q-fern.2026/11:28 and more characters than thirty-two"); len(got) > 32 || strings.ContainsAny(got, "./: ") {
		t.Errorf("topic %q", got)
	}
}

func TestSubscribeNeedsHTTPS(t *testing.T) {
	_, h := phoneApp(t)
	b, _ := json.Marshal(webpush.Subscription{Endpoint: "https://web.push.apple.com/x", Keys: webpush.Keys{Auth: "a", P256dh: "b"}})
	code, body := do(t, h, "POST", "/api/push/subscribe", string(b))
	if code != 400 || !strings.Contains(body, "https") {
		t.Errorf("subscribing over plain http: %d %s", code, body)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/sw.js", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), "showNotification") {
		t.Errorf("service worker: %d", w.Code)
	}
}
