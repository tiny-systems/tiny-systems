package main

import (
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// appLanguages are the languages the app speaks, by code. English is the
// source; the page holds the words for the rest.
var appLanguages = []string{"en", "uk"}

// SystemLanguages lists this Mac's preferred languages, most wanted first,
// so the page can follow them when the setting is System.
func (a *App) SystemLanguages() []string { return macLanguages() }

// pickLanguage is the language to speak: the setting when it names one
// the app has, else the first of the Mac's languages the app has, else
// English. The page does the same for its words.
func pickLanguage(setting string, system []string) string {
	has := func(code string) bool {
		for _, l := range appLanguages {
			if l == code {
				return true
			}
		}
		return false
	}
	if setting != "" && setting != "system" {
		if has(setting) {
			return setting
		}
		return "en"
	}
	for _, l := range system {
		code := strings.ToLower(l)
		if len(code) > 2 {
			code = code[:2]
		}
		if has(code) {
			return code
		}
	}
	return "en"
}

// menuUK is the menu bar in Ukrainian. The standard App, Edit and Window
// menus come from macOS through Wails and stay as it gives them.
var menuUK = map[string]string{
	"File":                       "Файл",
	"New Helper":                 "Новий помічник",
	"Settings…":                  "Налаштування…",
	"Close Window":               "Закрити вікно",
	"View":                       "Вигляд",
	"Chat":                       "Чат",
	"Changes":                    "Зміни",
	"Files":                      "Файли",
	"Assistant":                  "Асистент",
	"Shell":                      "Термінал",
	"Monitoring":                 "Моніторинг",
	"Find in Conversation":       "Знайти в розмові",
	"Search Helpers":             "Пошук помічників",
	"Go":                         "Перехід",
	"Previous Helper":            "Попередній помічник",
	"Next Helper":                "Наступний помічник",
	"Next Helper That Needs You": "Наступний, що чекає на вас",
	"Message Box":                "Поле повідомлення",
	"Stop Helper":                "Зупинити помічника",
	"Help":                       "Довідка",
	"Keyboard Shortcuts":         "Клавіатурні скорочення",
}

// menuWord is a menu label in lang.
func menuWord(lang, en string) string {
	if lang == "uk" {
		if w, ok := menuUK[en]; ok {
			return w
		}
	}
	return en
}

// applyMenuLanguage redraws the menu bar after the language setting
// changes.
func (a *App) applyMenuLanguage(setting string) {
	a.menuLang = pickLanguage(setting, macLanguages())
	if a.ctx == nil {
		return
	}
	runtime.MenuSetApplicationMenu(a.ctx, appMenu(a))
	runtime.MenuUpdateApplicationMenu(a.ctx)
}
