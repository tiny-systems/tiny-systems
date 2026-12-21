package main

import "testing"

func TestPickLanguage(t *testing.T) {
	for _, c := range []struct {
		setting string
		system  []string
		want    string
	}{
		{"", []string{"en-GB", "uk-GB"}, "en"},
		{"system", []string{"uk-UA", "en-US"}, "uk"},
		{"", []string{"de-DE", "uk-UA"}, "uk"},
		{"", []string{"de-DE"}, "en"},
		{"", nil, "en"},
		{"uk", []string{"en-US"}, "uk"},
		{"en", []string{"uk-UA"}, "en"},
		{"fr", []string{"uk-UA"}, "en"},
	} {
		if got := pickLanguage(c.setting, c.system); got != c.want {
			t.Errorf("pickLanguage(%q, %v) = %q, want %q", c.setting, c.system, got, c.want)
		}
	}
}

func TestMenuWordUkrainian(t *testing.T) {
	if got := menuWord("uk", "File"); got != "Файл" {
		t.Errorf("menuWord(uk, File) = %q", got)
	}
	if got := menuWord("en", "File"); got != "File" {
		t.Errorf("menuWord(en, File) = %q", got)
	}
	if got := menuWord("uk", "Unknown"); got != "Unknown" {
		t.Errorf("an unknown word stays English, got %q", got)
	}
}
