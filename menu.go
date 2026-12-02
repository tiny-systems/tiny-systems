package main

import (
	"strconv"

	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/menu/keys"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// appMenu is the menu bar. Every item but Close Window only tells the page
// which shortcut to run ("shortcut" event); the page owns what each does,
// so the keys behave the same in the app and in the web demo.
func appMenu(a *App) *menu.Menu {
	emit := func(id string, arg ...string) func(*menu.CallbackData) {
		return func(*menu.CallbackData) {
			if a.ctx == nil {
				return
			}
			args := []interface{}{id}
			for _, s := range arg {
				args = append(args, s)
			}
			runtime.EventsEmit(a.ctx, "shortcut", args...)
		}
	}
	alt := func(key string) *keys.Accelerator { return keys.Combo(key, keys.CmdOrCtrlKey, keys.OptionOrAltKey) }

	m := menu.NewMenu()
	m.Append(menu.AppMenu())

	file := m.AddSubmenu("File")
	file.AddText("New Helper", keys.CmdOrCtrl("n"), emit("new"))
	file.AddText("Settings…", keys.CmdOrCtrl(","), emit("settings"))
	file.AddSeparator()
	file.AddText("Close Window", keys.CmdOrCtrl("w"), func(*menu.CallbackData) {
		// Helpers keep running; the Dock icon brings the window back.
		if a.ctx != nil {
			runtime.WindowHide(a.ctx)
		}
	})

	m.Append(menu.EditMenu())

	view := m.AddSubmenu("View")
	for i, name := range []string{"Chat", "Changes", "Files", "Assistant", "Shell", "Monitoring"} {
		n := strconv.Itoa(i + 1)
		view.AddText(name, keys.CmdOrCtrl(n), emit("tab", n))
	}
	view.AddSeparator()
	view.AddText("Find in Conversation", keys.CmdOrCtrl("f"), emit("find"))
	view.AddText("Search Helpers", keys.CmdOrCtrl("k"), emit("search"))

	gomenu := m.AddSubmenu("Go")
	gomenu.AddText("Previous Helper", alt("up"), emit("prev"))
	gomenu.AddText("Next Helper", alt("down"), emit("next"))
	gomenu.AddText("Next Helper That Needs You", keys.CmdOrCtrl("j"), emit("needs"))
	gomenu.AddSeparator()
	gomenu.AddText("Message Box", keys.CmdOrCtrl("l"), emit("message"))
	gomenu.AddText("Stop Helper", keys.CmdOrCtrl("."), emit("stop"))

	m.Append(menu.WindowMenu())

	help := m.AddSubmenu("Help")
	help.AddText("Keyboard Shortcuts", keys.CmdOrCtrl("/"), emit("keys"))
	return m
}
