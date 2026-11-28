package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strconv"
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
	macAuth   = "mac-credential-mac-credential-mac-credential-0001"
	phoneAuth = "phone-credential-phone-credential-phone-crede-0001"
)

var testRoom = roomFor(macAuth)

func TestRelayRoutes(t *testing.T) {
	srv := httptest.NewServer((&relay{rooms: map[string]*room{}, made: map[string]int{}}).handler())
	defer srv.Close()

	if _, f := dial(t, srv, hello{Hello: "phone", Room: testRoom, Auth: phoneAuth}); f.Err != "mac-offline" {
		t.Fatalf("a phone at a room no Mac has claimed hears offline, got %+v", f)
	}
	other := "another-mac-credential-another-mac-credential-0001"
	if _, f := dial(t, srv, hello{Hello: "mac", Room: testRoom, Auth: other, Phone: hexHash(phoneAuth)}); f.Err == "" {
		t.Fatal("a Mac can only claim the room its own credential names")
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

func TestRoomsPerIP(t *testing.T) {
	r := &relay{rooms: map[string]*room{}, made: map[string]int{}, madeHour: time.Now()}
	for i := 0; i <= roomsPerIP; i++ {
		auth := strings.Repeat("a", 40) + strconv.Itoa(i)
		_, _, err := r.join(hello{Hello: "mac", Room: roomFor(auth), Auth: auth, Phone: hexHash("p")}, &conn{out: make(chan frame, 1)}, "203.0.113.9")
		if i < roomsPerIP && err != nil {
			t.Fatalf("room %d refused: %v", i, err)
		}
		if i == roomsPerIP && err == nil {
			t.Fatal("one address can't make unlimited rooms")
		}
	}
}

func TestClientIP(t *testing.T) {
	for _, tc := range []struct{ remote, header, want string }{
		{"10.4.0.7:5000", "203.0.113.9", "203.0.113.9"},      // from the ingress: believed
		{"198.51.100.2:5000", "203.0.113.9", "198.51.100.2"}, // straight from the internet: not
		{"[2001:db8:1:2:3:4:5:6]:443", "", "2001:db8:1:2::"},
	} {
		r := httptest.NewRequest("GET", "/ws", nil)
		r.RemoteAddr = tc.remote
		if tc.header != "" {
			r.Header.Set("X-Real-IP", tc.header)
		}
		if got := clientIP(r); got != tc.want {
			t.Errorf("%s with %q: %s, want %s", tc.remote, tc.header, got, tc.want)
		}
	}
}
