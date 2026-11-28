package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func dial(t *testing.T, srv *httptest.Server, h hello) (*websocket.Conn, frame) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	ws, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(h)
	if err := ws.Write(ctx, websocket.MessageText, b); err != nil {
		t.Fatal(err)
	}
	return ws, read(t, ws)
}

func read(t *testing.T, ws *websocket.Conn) frame {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, b, err := ws.Read(ctx)
	if err != nil {
		return frame{Err: err.Error()}
	}
	var f frame
	_ = json.Unmarshal(b, &f)
	return f
}

const (
	testRoom  = "room-for-tests-0001"
	macAuth   = "mac-credential-mac-credential-mac-credential-0001"
	phoneAuth = "phone-credential-phone-credential-phone-crede-0001"
)

func TestRelayRoutes(t *testing.T) {
	srv := httptest.NewServer((&relay{rooms: map[string]*room{}}).handler())
	defer srv.Close()

	if _, f := dial(t, srv, hello{Hello: "phone", Room: testRoom, Auth: phoneAuth}); f.Err == "" {
		t.Fatal("a phone can't join a room no Mac has claimed")
	}
	mac, f := dial(t, srv, hello{Hello: "mac", Room: testRoom, Auth: macAuth, Phone: hexHash(phoneAuth)})
	if !f.OK {
		t.Fatalf("mac hello: %+v", f)
	}
	if _, f := dial(t, srv, hello{Hello: "mac", Room: testRoom, Auth: strings.Repeat("x", 40), Phone: hexHash(phoneAuth)}); f.Err == "" {
		t.Fatal("someone else can't take a claimed room")
	}
	if _, f := dial(t, srv, hello{Hello: "phone", Room: testRoom, Auth: strings.Repeat("y", 40)}); f.Err == "" {
		t.Fatal("a phone with the wrong credential is refused")
	}
	phone, f := dial(t, srv, hello{Hello: "phone", Room: testRoom, Auth: phoneAuth})
	if !f.OK || f.Mac == nil || !*f.Mac {
		t.Fatalf("phone hello should say the Mac is on: %+v", f)
	}
	ctx := context.Background()
	_ = phone.Write(ctx, websocket.MessageText, []byte(`{"d":"c2VhbGVk"}`))
	got := read(t, mac)
	if got.D != "c2VhbGVk" || got.C == 0 {
		t.Fatalf("mac should get the phone's frame with its id: %+v", got)
	}
	b, _ := json.Marshal(frame{C: got.C, D: "YW5zd2Vy"})
	_ = mac.Write(ctx, websocket.MessageText, b)
	if back := read(t, phone); back.D != "YW5zd2Vy" {
		t.Fatalf("phone should get the answer: %+v", back)
	}
	_ = mac.Close(websocket.StatusNormalClosure, "")
	if off := read(t, phone); off.Mac == nil || *off.Mac {
		t.Fatalf("phone should hear the Mac left: %+v", off)
	}
}

func hexHash(s string) string {
	h := hashOf(s)
	const digits = "0123456789abcdef"
	out := make([]byte, 0, 64)
	for _, b := range h {
		out = append(out, digits[b>>4], digits[b&15])
	}
	return string(out)
}
