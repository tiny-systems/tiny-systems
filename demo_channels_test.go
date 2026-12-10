package main

import "testing"

// Every demo helper's channel is one of the demo channels, and the counts
// shown beside each channel match the rows.
func TestDemoChannelsMatchRows(t *testing.T) {
	a := &App{}
	res, err := a.Channels(demoTarget())
	if err != nil {
		t.Fatal(err)
	}
	count := map[string]int{}
	for _, r := range demoFleet().Rows {
		if r.Channel != "" {
			count[r.Channel]++
		}
	}
	if len(res.Channels) < 2 || len(count) == 0 {
		t.Fatalf("channels %+v, rows in channels %v", res.Channels, count)
	}
	for _, c := range res.Channels {
		if count[c.Name] != c.Helpers {
			t.Errorf("#%s says %d helpers, rows have %d", c.Name, c.Helpers, count[c.Name])
		}
		delete(count, c.Name)
	}
	if len(count) != 0 {
		t.Errorf("rows name channels that don't exist: %v", count)
	}
}
