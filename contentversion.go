package main

import agentsv1 "github.com/tiny-systems/tiny/api/v1alpha1"

// ContentVersion is the newest greenhouse content this app knows how to
// show. An item that needs more shows its plain words, with a note that a
// newer app shows it properly.
func (a *App) ContentVersion() int { return agentsv1.ContentVersion }
