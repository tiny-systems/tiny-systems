package main

import (
	"encoding/json"
	"io"
	"os"
	"strings"
)

// MacLine is one thing said in a conversation on this Mac: by you (a
// prompt you typed) or by the assistant (its text, not its tool calls).
type MacLine struct {
	Who  string `json:"who"` // you or assistant
	Text string `json:"text"`
}

const (
	recentLinesMax  = 3
	recentLineChars = 160
	recentTailBytes = 256 << 10
)

// recentLines is the last few things said in a conversation log, oldest
// first, read from its tail so a long log costs no more than a short one.
// They tell conversations apart better than folder names do.
func recentLines(path, agent string) []MacLine {
	out := []MacLine{}
	f, err := os.Open(path)
	if err != nil {
		return out
	}
	defer func() { _ = f.Close() }()
	st, err := f.Stat()
	if err != nil {
		return out
	}
	start := max(st.Size()-recentTailBytes, 0)
	data := make([]byte, st.Size()-start)
	if _, err := f.ReadAt(data, start); err != nil && err != io.EOF {
		return out
	}
	lines := strings.Split(string(data), "\n")
	if start > 0 && len(lines) > 0 {
		lines = lines[1:] // the first line is cut mid-way
	}
	for _, l := range lines {
		if m, ok := lineSaid(l, agent); ok {
			out = append(out, m)
		}
	}
	if len(out) > recentLinesMax {
		out = out[len(out)-recentLinesMax:]
	}
	return out
}

// lineSaid is the person's or assistant's words in one log line, if it
// holds any.
func lineSaid(l, agent string) (MacLine, bool) {
	if agent == agentCodex {
		var e struct {
			Type    string `json:"type"`
			Payload struct {
				Type    string `json:"type"`
				Message string `json:"message"`
			} `json:"payload"`
		}
		if json.Unmarshal([]byte(l), &e) != nil || e.Type != "event_msg" {
			return MacLine{}, false
		}
		who := map[string]string{"user_message": "you", "agent_message": "assistant"}[e.Payload.Type]
		text := oneLine(e.Payload.Message, recentLineChars)
		return MacLine{Who: who, Text: text}, who != "" && text != ""
	}
	var e struct {
		Type    string `json:"type"`
		IsMeta  bool   `json:"isMeta"`
		Message struct {
			Content json.RawMessage `json:"content"`
		} `json:"message"`
	}
	if json.Unmarshal([]byte(l), &e) != nil || e.IsMeta {
		return MacLine{}, false
	}
	switch e.Type {
	case "user":
		if t := oneLine(promptText(e.Message.Content), recentLineChars); t != "" {
			return MacLine{Who: "you", Text: t}, true
		}
	case "assistant":
		var parts []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		}
		if json.Unmarshal(e.Message.Content, &parts) != nil {
			return MacLine{}, false
		}
		var texts []string
		for _, p := range parts {
			if p.Type == "text" {
				texts = append(texts, p.Text)
			}
		}
		if t := oneLine(strings.Join(texts, " "), recentLineChars); t != "" {
			return MacLine{Who: "assistant", Text: t}, true
		}
	}
	return MacLine{}, false
}
