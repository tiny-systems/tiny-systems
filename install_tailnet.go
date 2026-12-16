package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
)

// Setting up a greenhouse with a Tailscale auth key: the computer joins
// the user's tailnet, k3s is reached at its tailnet address, and public
// SSH is closed where that can be done safely. The key goes to the
// computer on stdin into a private file that tailscale up reads and that
// is deleted after; it is never in a command line, the log or an event.

// shell is what the tailnet steps need from a connection to the server.
type shell interface {
	out(cmd string, sudo bool) (string, error)
	stream(cmd string, sudo bool) error
	feed(cmd, stdin string) (string, error)
}

// joinTailnet installs Tailscale if needed, brings it up with key and
// returns the computer's tailnet IPv4. A computer already on a tailnet
// keeps its settings.
func joinTailnet(r shell, key string, say func(step, level, f string, args ...any)) (string, error) {
	redact := func(err error) error {
		return errors.New(strings.ReplaceAll(err.Error(), key, "[auth key]"))
	}
	if have, _ := r.out("command -v tailscale || true", false); have == "" {
		say("tailnet", "info", "installing Tailscale")
		if err := r.stream("curl -fsSL https://tailscale.com/install.sh | sh", true); err != nil {
			return "", fmt.Errorf("Tailscale install failed: %w", redact(err))
		}
	}
	if ip, err := tailnetIPv4(r); err == nil {
		say("tailnet", "ok", "already on a tailnet as %s; keeping its settings", ip)
		return ip, nil
	}
	f, err := r.feed(`umask 077; f=$(mktemp /tmp/tiny-ts.XXXXXX) && cat > "$f" && echo "$f"`, key+"\n")
	if err != nil {
		return "", fmt.Errorf("couldn't hand the auth key over: %w", redact(err))
	}
	if !strings.HasPrefix(f, "/tmp/tiny-ts.") || strings.ContainsAny(f, " \n'") {
		return "", fmt.Errorf("unexpected temporary file %q", f)
	}
	defer func() { _, _ = r.out("rm -f "+shellQuote(f), false) }()
	if _, err := r.out("tailscale up --auth-key=file:"+shellQuote(f), true); err != nil {
		return "", fmt.Errorf("tailscale up failed (is the auth key valid and unused?): %w", redact(err))
	}
	ip, err := tailnetIPv4(r)
	if err != nil {
		return "", fmt.Errorf("Tailscale is up but has no tailnet address: %w", redact(err))
	}
	return ip, nil
}

func tailnetIPv4(r shell) (string, error) {
	out, err := r.out("tailscale ip -4", false)
	if err != nil {
		return "", err
	}
	first, _, _ := strings.Cut(strings.TrimSpace(out), "\n")
	ip, err := netip.ParseAddr(strings.TrimSpace(first))
	if err != nil || !tailnetV4.Contains(ip) {
		return "", fmt.Errorf("no tailnet IPv4 (got %q)", first)
	}
	return ip.String(), nil
}

// k3sExec is the k3s server's arguments; its certificate names the
// tailnet address too when there is one.
func k3sExec(req InstallRequest, tsIP string) string {
	s := "server --write-kubeconfig-mode 600 --tls-san " + req.Host
	if tsIP != "" {
		s += " --tls-san " + tsIP
	}
	return s + " --https-listen-port " + strconv.Itoa(apiPort(req))
}

// addK3sSAN adds the tailnet address to an existing k3s's certificate
// with a drop-in config, and restarts k3s.
func addK3sSAN(r shell, ip string, say func(step, level, f string, args ...any)) error {
	if have, _ := r.out("grep -lsF "+shellQuote(ip)+" /etc/rancher/k3s/config.yaml /etc/rancher/k3s/config.yaml.d/*.yaml || true", true); have != "" {
		return nil
	}
	say("k3s", "info", "adding %s to k3s's certificate", ip)
	script := fmt.Sprintf(`set -e
mkdir -p /etc/rancher/k3s/config.yaml.d
printf 'tls-san+:\n  - "%%s"\n' %s > /etc/rancher/k3s/config.yaml.d/50-tiny-tailnet.yaml
systemctl restart k3s`, shellQuote(ip))
	if err := r.stream(script, true); err != nil {
		return fmt.Errorf("couldn't add the tailnet address to k3s: %w", err)
	}
	return nil
}

const rulesV4 = "/etc/iptables/rules.v4"

// publicSSHRules are the lines of an iptables-save file that accept port
// 22. Lines with quoting (comments) are left alone: they can't be
// replayed safely as iptables arguments.
func publicSSHRules(rules string) []string {
	var out []string
	for _, line := range strings.Split(rules, "\n") {
		line = strings.TrimSpace(line)
		f := strings.Fields(line)
		if len(f) < 4 || f[0] != "-A" || strings.ContainsAny(line, `"'\`) {
			continue
		}
		if f[len(f)-2] != "-j" || f[len(f)-1] != "ACCEPT" {
			continue
		}
		for i := 0; i+1 < len(f); i++ {
			if f[i] == "--dport" && f[i+1] == "22" {
				out = append(out, line)
				break
			}
		}
	}
	return out
}

// closePublicSSH removes the port 22 ACCEPT rules from the firewall, live
// and in rules.v4 (a backup is kept), once tailscale's own rule accepting
// tailscale0 is in place. Elsewhere it says the ports were left alone.
func closePublicSSH(r shell, say func(step, level, f string, args ...any)) error {
	rules, _ := r.out("cat "+rulesV4+" 2>/dev/null || true", true)
	if strings.TrimSpace(rules) == "" {
		say("ports", "warn", "no %s on this computer: public ports were left as they were. Close SSH (port 22) in your provider's firewall; you reach it over the tailnet now", rulesV4)
		return nil
	}
	lines := publicSSHRules(rules)
	if len(lines) == 0 {
		say("ports", "ok", "no public SSH rule in %s; ports left as they were", rulesV4)
		return nil
	}
	if _, err := r.out("iptables -C ts-input -i tailscale0 -j ACCEPT", true); err != nil {
		say("ports", "warn", "Tailscale's firewall rule for its own interface isn't there, so public SSH was left open (closing it could lock you out)")
		return nil
	}
	var b strings.Builder
	fmt.Fprintf(&b, "set -e\ncp -p %s %s.bak-tiny-%d\n", rulesV4, rulesV4, time.Now().Unix())
	grep := "grep -vxF"
	for _, line := range lines {
		f := strings.Fields(line)
		q := make([]string, 0, len(f)-1)
		for _, a := range f[1:] {
			q = append(q, shellQuote(a))
		}
		fmt.Fprintf(&b, "iptables -D %s || true\n", strings.Join(q, " "))
		grep += " -e " + shellQuote(line)
	}
	fmt.Fprintf(&b, "%s %s > %s.tiny-new || true\ncat %s.tiny-new > %s\nrm -f %s.tiny-new\n", grep, rulesV4, rulesV4, rulesV4, rulesV4, rulesV4)
	if _, err := r.out(b.String(), true); err != nil {
		say("ports", "warn", "couldn't close public SSH: %v; ports left as they were", err)
		return nil
	}
	say("ports", "ok", "public SSH closed; reach this computer over your tailnet")
	return nil
}

// waitTailnetSSH waits for this Mac to reach ip's SSH port over the
// tailnet: a new node takes a few seconds to appear to its peers.
func (a *App) waitTailnetSSH(ctx context.Context, ip string, port int) error {
	addr := net.JoinHostPort(ip, strconv.Itoa(port))
	var err error
	for i := 0; i < 12; i++ {
		dctx, cancel := context.WithTimeout(ctx, 5*time.Second)
		var c net.Conn
		c, err = dialerFor(addr, a.tailnetRoute())(dctx, "tcp", addr)
		cancel()
		if err == nil {
			_ = c.Close()
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(5 * time.Second):
		}
	}
	return err
}

// lockDown connects again at the tailnet address, recognising the server
// by the host key it showed before (and saving it in known_hosts for
// that address), and closes public SSH from there: if the tailnet path
// didn't work, the public one is left open.
func (a *App) lockDown(req InstallRequest, hostKey ssh.PublicKey, ip string, say func(step, level, f string, args ...any)) {
	say("ports", "info", "closing public SSH")
	if hostKey == nil {
		say("ports", "warn", "public ports were left as they were (no host key to recognise the computer by)")
		return
	}
	keys, err := hostKeyCallback(ssh.FingerprintSHA256(hostKey))
	if err == nil {
		tsReq := req
		tsReq.Host = ip
		addr := net.JoinHostPort(ip, strconv.Itoa(req.Port))
		var r *remote
		if r, err = dialRemoteVia(tsReq, func(line string) { say("log", "log", "%s", line) }, dialerFor(addr, a.tailnetRoute()), keys); err == nil {
			defer func() { _ = r.client.Close() }()
			if err = r.checkSudo(); err == nil {
				err = closePublicSSH(r, say)
			}
		}
	}
	if err != nil {
		say("ports", "warn", "couldn't reach the computer over the tailnet to close public SSH (%v); public ports were left as they were", err)
	}
}
