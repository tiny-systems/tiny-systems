package main

import "testing"

// The demo garden's queue keeps messages in order until sent or taken back.
func TestDemoQueue(t *testing.T) {
	a, g := &App{}, demoTarget()
	for _, text := range []string{"first", "second", "third"} {
		if now, err := a.QueueMessage(g, "s-basil", text); err != nil || now {
			t.Fatalf("queue %s: now=%v err=%v", text, now, err)
		}
	}
	q, _ := a.Queue(g, "s-basil")
	if len(q) != 3 || q[0].Text != "first" || q[2].Text != "third" {
		t.Fatalf("queue = %+v", q)
	}
	_ = a.SendQueuedNow(g, "s-basil", q[0].ID)
	_ = a.Unqueue(g, "s-basil", q[2].ID)
	if q, _ := a.Queue(g, "s-basil"); len(q) != 1 || q[0].Text != "second" {
		t.Fatalf("after edits = %+v", q)
	}
	if q, _ := a.Queue(g, "s-fern"); len(q) != 0 {
		t.Fatalf("another helper's queue = %+v", q)
	}
}
