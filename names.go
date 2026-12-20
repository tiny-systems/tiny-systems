package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

// Greenhouse names are a person's own names for their greenhouses, kept by
// the app on this Mac. The greenhouse itself is never touched: its machine,
// its settings, its helpers and the name tiny knows it by stay as they were.
// They are stored by where the greenhouse is (context/namespace), which
// doesn't change when a name does.

const maxGardenName = 40

func namesPath() string { return filepath.Join(appDir(), "names.json") }

func loadNames() map[string]string {
	m := map[string]string{}
	if b, err := os.ReadFile(namesPath()); err == nil {
		_ = json.Unmarshal(b, &m)
	}
	return m
}

func saveNames(m map[string]string) error {
	if err := os.MkdirAll(appDir(), 0o700); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(m, "", "  ")
	return os.WriteFile(namesPath(), append(b, '\n'), 0o600)
}

func nameKey(t Target) string { return t.Context + "/" + t.Namespace }

// ownName is the name a greenhouse shows without one of yours: its tiny
// name, first letter capitalised, as the window shows it.
func ownName(t Target) string {
	if t.Name == "" {
		return ""
	}
	r, n := utf8.DecodeRuneInString(t.Name)
	return strings.ToUpper(string(r)) + t.Name[n:]
}

// GardenNames returns your names for greenhouses, by context/namespace.
func (a *App) GardenNames() map[string]string {
	a.mu.Lock()
	defer a.mu.Unlock()
	return loadNames()
}

// SetGardenName gives a greenhouse your own name. An empty name, or its
// own name, takes yours away. A name another greenhouse already shows is
// refused, so two never look alike.
func (a *App) SetGardenName(t Target, name string) error {
	targets := a.Targets()
	a.mu.Lock()
	defer a.mu.Unlock()
	m := loadNames()
	if err := setName(m, targets, t, name); err != nil {
		return err
	}
	return saveNames(m)
}

// setName records name for t in m, or takes it away, checking it against
// what every other target shows.
func setName(m map[string]string, targets []Target, t Target, name string) error {
	name = strings.Join(strings.Fields(name), " ")
	if utf8.RuneCountInString(name) > maxGardenName {
		return fmt.Errorf("a name can be up to %d characters", maxGardenName)
	}
	key := nameKey(t)
	if name == "" || name == ownName(t) {
		delete(m, key)
		return nil
	}
	for _, o := range targets {
		k := nameKey(o)
		if k == key {
			continue
		}
		shown := m[k]
		if shown == "" {
			shown = ownName(o)
		}
		if strings.EqualFold(shown, name) {
			return fmt.Errorf("another greenhouse is already called %s", shown)
		}
	}
	m[key] = name
	return nil
}
