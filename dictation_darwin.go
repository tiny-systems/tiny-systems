package main

/*
#cgo LDFLAGS: -framework Speech -framework AVFoundation
void tsDictationStart(void);
void tsDictationStop(void);
*/
import "C"

import (
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Dictation is one piece of heard speech for the window: the whole text so
// far, whether it's the last of it, and why it stopped when it failed
// ("denied:mic" and "denied:speech" when macOS permission is off).
type Dictation struct {
	Text  string `json:"text"`
	Final bool   `json:"final"`
	Error string `json:"error,omitempty"`
}

var dictationApp *App

//export goDictation
func goDictation(text *C.char, final C.int, err *C.char) {
	a := dictationApp
	if a == nil || a.ctx == nil {
		return
	}
	runtime.EventsEmit(a.ctx, "dictation", Dictation{Text: C.GoString(text), Final: final != 0, Error: C.GoString(err)})
}

// StartDictation listens on the microphone and sends what it hears as
// "dictation" events. Recognition runs on this Mac when its language
// allows; nothing needs a key.
func (a *App) StartDictation() {
	dictationApp = a
	C.tsDictationStart()
}

// StopDictation stops listening; one last event with the final text follows.
func (a *App) StopDictation() { C.tsDictationStop() }

// OpenPrivacySettings opens the macOS pane where microphone or speech
// recognition access is turned back on ("mic" or "speech").
func (a *App) OpenPrivacySettings(which string) {
	pane := "Privacy_Microphone"
	if which == "speech" {
		pane = "Privacy_SpeechRecognition"
	}
	runtime.BrowserOpenURL(a.ctx, "x-apple.systempreferences:com.apple.preference.security?"+pane)
}
