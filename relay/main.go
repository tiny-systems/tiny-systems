/*
Command relay is phone.tinysystems.io: it serves the phone page and passes
messages between a Mac running Tiny Systems and the phones paired with it.

It can't read or forge them. A message is AES-GCM encrypted with a key
derived from the pairing key, which lives only in the QR code (a URL
fragment, never sent) and on the two devices; each request inside is also
HMAC-signed with that key, and the Mac refuses replays. The relay sees a
room ID, sizes and timing.

Both sides connect out to it, so nothing on the Mac is reachable from the
internet. Rooms live in memory: after a restart the Mac reconnects and
claims its room again.
*/
package main

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"

	phonepage "github.com/tiny-systems/tiny-systems/frontend/phone"
)

const (
	maxFrame  = 4 << 20 // a fleet read can be large
	maxPhones = 8
	maxRooms  = 20000
	// roomIdle is how long a room outlives its Mac; phones that come by
	// later hear "offline" either way.
	roomIdle = 10 * time.Minute
	// roomsPerIP caps new rooms from one address per hour.
	roomsPerIP  = 30
	helloWithin = 10 * time.Second
	ratePerSec  = 30
)

type hello struct {
	Hello string `json:"hello"` // "mac" or "phone"
	Room  string `json:"room"`
	Auth  string `json:"auth"`
	// Phone is the hash of the phone credential, sent by the Mac when it
	// claims the room, so the relay can turn away strangers early.
	Phone string `json:"phone,omitempty"`
}

// frame is what travels: d is ciphertext, c names the phone connection on
// the Mac's side.
type frame struct {
	C   int    `json:"c,omitempty"`
	D   string `json:"d,omitempty"`
	Mac *bool  `json:"mac,omitempty"`
	Err string `json:"error,omitempty"`
	OK  bool   `json:"ok,omitempty"`
}

type conn struct {
	ws  *websocket.Conn
	out chan frame
}

func (c *conn) send(f frame) {
	select {
	case c.out <- f:
	default: // a reader this slow loses frames rather than stalling the room
	}
}

type room struct {
	macHash, phoneHash []byte
	mac                *conn
	phones             map[int]*conn
	seen               time.Time
}

type relay struct {
	mu     sync.Mutex
	rooms  map[string]*room
	nextID int
	// made counts rooms created per client address this hour.
	made     map[string]int
	madeHour time.Time
}

// roomFor is the only room a Mac credential may claim: a hash of it. So
// a room can't be taken by anyone without the pairing key, even right
// after a restart when the relay remembers nothing.
func roomFor(macAuth string) string {
	h := sha256.Sum256([]byte("tiny relay room\n" + macAuth))
	return base64.RawURLEncoding.EncodeToString(h[:18])
}

var errOffline = errors.New("mac-offline")

func hashOf(s string) []byte { h := sha256.Sum256([]byte(s)); return h[:] }

func validID(s string) bool {
	if len(s) < 16 || len(s) > 64 {
		return false
	}
	for _, r := range s {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

var errRefused = errors.New("not allowed")

// join admits a connection to its room after checking its credential.
func (r *relay) join(h hello, c *conn, ip string) (*room, int, error) {
	if !validID(h.Room) || len(h.Auth) < 32 || len(h.Auth) > 128 {
		return nil, 0, errRefused
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	rm := r.rooms[h.Room]
	switch h.Hello {
	case "mac":
		phone, err := hex.DecodeString(h.Phone)
		if err != nil || len(phone) != sha256.Size || h.Room != roomFor(h.Auth) {
			return nil, 0, errRefused
		}
		if rm == nil {
			if len(r.rooms) >= maxRooms {
				return nil, 0, errors.New("the relay is full")
			}
			if time.Since(r.madeHour) > time.Hour {
				r.made, r.madeHour = map[string]int{}, time.Now()
			}
			if r.made[ip] >= roomsPerIP {
				return nil, 0, errors.New("too many new rooms from this address")
			}
			r.made[ip]++
			rm = &room{macHash: hashOf(h.Auth), phoneHash: phone, phones: map[int]*conn{}}
			r.rooms[h.Room] = rm
		} else if subtle.ConstantTimeCompare(rm.macHash, hashOf(h.Auth)) != 1 {
			return nil, 0, errRefused
		}
		if rm.mac != nil {
			_ = rm.mac.ws.Close(websocket.StatusPolicyViolation, "replaced")
		}
		rm.mac = c
		rm.seen = time.Now()
		on := true
		for _, p := range rm.phones {
			p.send(frame{Mac: &on})
		}
		return rm, 0, nil
	case "phone":
		if rm == nil {
			return nil, 0, errOffline // no Mac here lately: nothing to reach
		}
		if subtle.ConstantTimeCompare(rm.phoneHash, hashOf(h.Auth)) != 1 {
			return nil, 0, errRefused
		}
		if len(rm.phones) >= maxPhones {
			return nil, 0, errors.New("too many phones on this Mac")
		}
		r.nextID++
		rm.phones[r.nextID] = c
		rm.seen = time.Now()
		return rm, r.nextID, nil
	}
	return nil, 0, errRefused
}

func (r *relay) leave(rm *room, id int, c *conn) {
	r.mu.Lock()
	defer r.mu.Unlock()
	rm.seen = time.Now()
	if id == 0 {
		if rm.mac == c {
			rm.mac = nil
			off := false
			for _, p := range rm.phones {
				p.send(frame{Mac: &off})
			}
		}
		return
	}
	delete(rm.phones, id)
}

// sweep drops rooms with no Mac and no phones for roomIdle.
func (r *relay) sweep() {
	r.mu.Lock()
	defer r.mu.Unlock()
	for id, rm := range r.rooms {
		if rm.mac == nil && len(rm.phones) == 0 && time.Since(rm.seen) > roomIdle {
			delete(r.rooms, id)
		}
	}
}

func (r *relay) serveWS(w http.ResponseWriter, req *http.Request) {
	ws, err := websocket.Accept(w, req, nil) // same-origin check on: only our page
	if err != nil {
		return
	}
	ws.SetReadLimit(maxFrame)
	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()

	hctx, hcancel := context.WithTimeout(ctx, helloWithin)
	var h hello
	_, b, err := ws.Read(hctx)
	hcancel()
	if err != nil || json.Unmarshal(b, &h) != nil {
		_ = ws.Close(websocket.StatusPolicyViolation, "hello first")
		return
	}
	c := &conn{ws: ws, out: make(chan frame, 64)}
	rm, id, err := r.join(h, c, clientIP(req))
	if err != nil {
		_ = writeJSON(ctx, ws, frame{Err: err.Error()})
		_ = ws.Close(websocket.StatusPolicyViolation, err.Error())
		return
	}
	defer r.leave(rm, id, c)

	go func() {
		ping := time.NewTicker(30 * time.Second)
		defer ping.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case f := <-c.out:
				if writeJSON(ctx, ws, f) != nil {
					cancel()
					return
				}
			case <-ping.C:
				pctx, pc := context.WithTimeout(ctx, 10*time.Second)
				err := ws.Ping(pctx)
				pc()
				if err != nil {
					cancel()
					return
				}
			}
		}
	}()

	r.mu.Lock()
	macOn := rm.mac != nil
	r.mu.Unlock()
	c.send(frame{OK: true, Mac: &macOn})

	tokens, last := float64(ratePerSec), time.Now()
	for {
		_, b, err := ws.Read(ctx)
		if err != nil {
			return
		}
		now := time.Now()
		tokens = min(ratePerSec, tokens+now.Sub(last).Seconds()*ratePerSec)
		last = now
		if tokens < 1 {
			continue
		}
		tokens--
		var f frame
		if json.Unmarshal(b, &f) != nil || f.D == "" {
			continue
		}
		r.mu.Lock()
		if id == 0 { // from the Mac, to one phone
			if p := rm.phones[f.C]; p != nil {
				p.send(frame{D: f.D})
			}
		} else if rm.mac != nil { // from a phone, to the Mac
			rm.mac.send(frame{C: id, D: f.D})
		} else {
			off := false
			c.send(frame{Mac: &off})
		}
		r.mu.Unlock()
	}
}

// clientIP is the caller's address, for counting new rooms. X-Real-IP
// is believed only from a private address: the cluster's ingress, which
// sets it (overwriting whatever the client sent). IPv6 counts per /64.
func clientIP(req *http.Request) string {
	host, _, err := net.SplitHostPort(req.RemoteAddr)
	if err != nil {
		host = req.RemoteAddr
	}
	ip := net.ParseIP(host)
	if ip != nil && (ip.IsPrivate() || ip.IsLoopback()) {
		if real := net.ParseIP(strings.TrimSpace(req.Header.Get("X-Real-IP"))); real != nil {
			ip = real
		}
	}
	if ip == nil {
		return host
	}
	if ip.To4() == nil {
		return ip.Mask(net.CIDRMask(64, 128)).String()
	}
	return ip.String()
}

func writeJSON(ctx context.Context, ws *websocket.Conn, f frame) error {
	b, _ := json.Marshal(f)
	wctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	return ws.Write(wctx, websocket.MessageText, b)
}

func (r *relay) handler() http.Handler {
	mux := http.NewServeMux()
	page := func(name, ctype string) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) {
			b, _ := phonepage.FS.ReadFile(name)
			w.Header().Set("Content-Type", ctype)
			w.Header().Set("Cache-Control", "no-cache")
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Strict-Transport-Security", "max-age=31536000")
			_, _ = w.Write(b)
		}
	}
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Security-Policy", phonepage.CSP)
		w.Header().Set("Referrer-Policy", "no-referrer")
		page("index.html", "text/html; charset=utf-8")(w, req)
	})
	mux.HandleFunc("GET /sw.js", page("sw.js", "text/javascript; charset=utf-8"))
	mux.HandleFunc("GET /icon.png", page("icon.png", "image/png"))
	mux.HandleFunc("GET /geist.woff2", page("geist.woff2", "font/woff2"))
	mux.HandleFunc("GET /manifest.webmanifest", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/manifest+json")
		_, _ = w.Write([]byte(phonepage.Manifest))
	})
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok")) })
	mux.HandleFunc("GET /ws", r.serveWS)
	return mux
}

func main() {
	port := 8080
	if p, err := strconv.Atoi(os.Getenv("PORT")); err == nil {
		port = p
	}
	r := &relay{rooms: map[string]*room{}, made: map[string]int{}, madeHour: time.Now()}
	go func() {
		for range time.Tick(time.Minute) {
			r.sweep()
		}
	}()
	srv := &http.Server{Addr: ":" + strconv.Itoa(port), Handler: r.handler(), ReadHeaderTimeout: 10 * time.Second}
	log.Printf("relay listening on %d", port)
	log.Fatal(srv.ListenAndServe())
}
