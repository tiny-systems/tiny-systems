# Tiny Systems

Claude Code, Codex and Gemini helpers that work on your own computers. You give a
helper a task; it works through it, asks when it needs your call, and never
holds your keys. This is the Mac app. The engine underneath is
[tiny](https://github.com/tiny-systems/tiny).

**[Download for macOS](https://github.com/tiny-systems/tiny-systems/releases/latest/download/Tiny-Systems.dmg)**
(macOS 12 or later, Apple silicon or Intel; a greenhouse on the Mac itself needs macOS 13). Open the disk image and drag
Tiny Systems to Applications. Or with Homebrew:

```sh
brew install --cask tiny-systems/tap/tiny-systems
```

More at [tinysystems.io](https://tinysystems.io).

## How it works

Helpers live in **greenhouses**. A greenhouse is a computer they work on: a small
virtual machine on this Mac, or another computer at home or in the office.
Each helper runs in its own container on that computer (inside the gVisor
sandbox when the greenhouse has it), with outbound traffic limited to an
allow-list.

The window has two bars across the top, one thing filling the space under
them, and a thin line at the bottom.

- **The top bar** is about the whole app. On the left, the greenhouse
  you're working in, by its full name and where it runs. Click it for a
  menu of every greenhouse, each with how many helpers need you, and
  **Wake** or **Try again** right there for one that's asleep or not
  answering; **Add greenhouse** and **All greenhouses** are at the bottom.
  A greenhouse's name there is your own if you gave it one: **Rename…**
  under **Name** on its **Advanced** tab keeps it in the app on this Mac (`names.json` beside
  its settings), by where the greenhouse is. Nothing in the greenhouse
  changes, `tiny` in the terminal still uses its own name, a name another
  greenhouse already shows is refused, and an empty one brings its own back.
  Picking a greenhouse there from Map, Settings or All greenhouses goes to
  its helpers. On the right: search (every greenhouse), **Map**, **Message
  several helpers**, **Settings** and **?** for help. **Map** and
  **Settings** each have **Back** to where you were.
- **The greenhouse bar**, under it, is about the greenhouse picked in the
  switcher: **Helpers** and **Requests**, then its page's tabs
  (**Overview**, **People**, **Sign-ins**, **Internet**, **Advanced**), how
  long ago what is showing was read with one **Read again** for it, and
  **New** at the right end. Each of Helpers, Requests and the tabs has a
  small line icon left of its name (a sprout, two speech bubbles, four
  tiles, two heads, a key, a globe, sliders), drawn in the same colour as
  its words. The same line icons mark **Map** (a folded map), **Settings**
  (a gear), **Read again** (turning arrows), a helper's **Chat**,
  **Changes** and **Files** tabs, **Open pull request**, and the section
  headings of a greenhouse's page and of Settings (a shield for
  **Sandbox**, a padlock for keeping the Claude key out of helpers, a bin
  for deleting the greenhouse, and so on). While a helper's conversation
  loads, its placeholder shimmers. A tab with something new carries a mark: a
  count of notes not read yet on Overview, of sites turned away on
  Internet, and a dot on Sign-ins (nothing signed in) or Advanced (a
  runtime update is due). A greenhouse that's asleep or can't be reached
  says so beside the tabs, and the tabs that need it answering are greyed
  out until it does. The bar hides on pages about every greenhouse: Map,
  Settings, All greenhouses, Add greenhouse and a project's page.

- **The bottom line.** How many helpers this greenhouse has, how many
  need you and how many are working; other greenhouses with helpers that
  need you (click one to switch to it); and work that's under way, such
  as a copy or an update, with how long it has taken.

- **The helper list.** It shows the greenhouse picked in the top bar, as a
  table: one row per helper, 32 pixels high, with **Name**, **State**,
  **Project**, **Assistant**, **Latest** (what it last said) and **When**
  (while searching, a **Greenhouse** column too). Rows are in order of what
  needs you: questions for you first, then stuck helpers, runs, working,
  finished, idle, and resting or asleep last; newest first within each,
  and helpers a helper started sit indented under it. A row can answer the
  one simple thing it needs without opening the helper: a short question's
  options (up to four short ones), **Resume** for a resting helper, **Wake
  up** for an asleep one, and **Allow** and the site's name for a stuck
  helper whose error names one site its greenhouse turned away. A button in
  a row never opens the helper; anything longer opens it with a click.
- **Projects.** A project groups helpers around one piece of work. A row of
  chips above the list picks what it shows: **All** with how many, then one
  chip per project. **Brief**, beside the chip on show, opens the project's
  page: its topic, its brief (every helper started in the project reads it
  first), **New helper here** and **Archive** (nothing is deleted).
  **+ Project** makes one; **Archived** lists archived ones to bring back.
  A helper started by another helper is listed under its parent's project
  when it has none of its own. A helper's **More** menu has **Move to
  project…** (its work keeps running). The right end of the row has the
  plan rings; how long ago the list was read and **Read again** are on the
  greenhouse bar. A greenhouse on an older runtime says to update it. See
  [projects](https://tinysystems.dev/docs/channels/).
- **Runs.** A run puts one question or pull request to several assistants
  at once (and teammates you add); each looks on its own and votes, and the
  lead counts the votes. **New → New run** starts one. A run is one row in
  the list: the run's title, its vote so far ("2 of 3"), its status
  (voting and the time left, decided, or no decision), what it's deciding
  and its project; the lead and seats have no rows of their own, and the
  run takes the most urgent state among them (a seat that asks you
  something makes the run row amber). A run waiting only on a teammate's
  seat says "waiting on a teammate" in grey: that is theirs to answer, so
  it isn't counted as needing you. Click the row for the run's page,
  which fills the window: the question, the vote, a tile per seat (click
  one for its chat, which has **‹ back to the run**), the lead's summary
  and **Open the lead’s chat**. A finished run's page has **Clean up**,
  which deletes the seats of every finished run in the greenhouse and
  keeps the counts; its label says which ("Clean up this run’s seats", or
  "Clean up all finished runs’ seats (2 runs)").

- **One thing at a time.** The helper list fills the window. Opening a
  helper (or a run, a project, or a conversation on this Mac) fills the window
  with it; **‹ Helpers**, Esc or ⌘[ goes back to the list where you were.
  Beside its tabs, an open helper shows its place in the list ("3 of 8"),
  previous and next (⌥⌘↑/↓), and **Next that needs you** (⌘J) with how
  many wait. Nothing opens by itself when the app starts. Typing in search
  or picking another greenhouse goes back to the list. If the open
  helper's greenhouse stops answering, the helper stays open with a note
  and **Try again**.

- **Help cards.** Each part of the app (Projects, a project, a helper's
  chat, a run, Map, All greenhouses) has a **?** beside its name that
  explains it in a few lines, with **Read more** for the docs. A part's
  card opens by itself the first time you see it, one at a time; **Got
  it** puts it away for good on this Mac. **Settings → Help → Show tips
  again** brings them all back.

- **Helpers.** Start one with a task, or with none and talk to it. Each row
  shows its state: working, needs you, finished, stuck, resting, asleep (a
  helper that waited 30 minutes for a message sleeps and costs nothing;
  writing to it wakes it in about a minute); the ones
  that need you are listed first. A helper goes by the
  name Claude Code gave its conversation (or the one set with `/rename`);
  **… → Rename…**, or a double-click on its name, gives it yours. **Chat**
  shows the whole conversation, read from the helper's own Claude Code or
  Codex session log: its replies, each step it took (commands, edits with
  a diff, reads, searches) with the result a click away, and its to-do
  list. Paste an image into a message, speak one with the microphone
  button (macOS speech recognition, on the Mac where your language
  allows), press **Stop** to end what it's
  doing (like Esc), and type `/` for slash commands such as `/compact`.
  What you type waits as a draft when you switch helpers or quit; ↑ in an
  empty box brings back what you sent before.
  Keyboard shortcuts (also in the File, View and Go menus): ⌘N new
  helper, ⌘K search, ⌥⌘↑/↓ previous and next helper, ⌘J the next one that
  needs you, Esc or ⌘[ back to the list, ⌘1–⌘6 tabs, ⌘L message box, ⌘.
  stop; ⌘/ lists them all.
  The header shows how full its memory is (click to compact or switch
  model) and how much processor and memory it uses of the size it was
  given; click that, or **… → Change size…**, to give it more (it
  restarts in about half a minute, files and conversation kept).
  ⌘F searches the conversation; the search box above the list searches
  every running helper's conversations, and this Mac's Claude Code and Codex
  conversations from the last 90 days. A helper that finished its turn
  has **Keep working**; **Keep going on its own** (Claude Code) sends it
  back each time it stops until it says it's done. While a helper works,
  **After this turn** (⌥↩) holds a message until it finishes; queued
  messages go one per turn and can be sent now or taken back.
  A finished branch in a helper's outbox becomes a pull request from
  **Changes → Open pull request**, pushed with your `gh` sign-in; its checks
  show under the conversation, and failures go back to the helper in one
  click.
  **… → MCP servers…** gives a helper MCP servers from this Mac (New helper
  offers them too), or one you type in with **Add by address** (a name and
  its https:// address); either way its site joins the greenhouse's
  allowed sites. It signs the helper in to them through your browser: the
  sign-in page comes back to this Mac, the app hands it to the helper, and
  its login stays there. When a helper tried to sign in on its own and
  couldn't, a **Sign in** bar shows under its conversation; if the
  sign-in fails, the reason shows right next to the button.
  **Continue once** shows when a helper's turn was cut off (it stopped
  mid-step, or with its to-do list unfinished), not when it ended by
  talking to you.
  Servers every helper should have go on the greenhouse (**MCP servers for
  every helper** on its **Internet** tab) or on a project (**MCP servers
  for its helpers** on the project's page): every new helper there starts
  with them, ticked in New helper, where you can untick one for that
  helper. Helpers already running keep theirs. A project lists servers by
  address only, since a program it named would run in every helper made
  there; servers that need a key from this Mac can't be shared at all.
  **… → Schedule a message…** sends a helper the same message every day,
  on weekdays, once a week or every few hours, from the greenhouse itself.
  Rings beside each greenhouse's name show how much of its Claude and ChatGPT
  plans is used, the 5-hour limit outside and the week inside; the number
  shows once a ring turns amber (75%), and hover says when each resets.
  Answer a
  question right in the conversation, send a message, open **Assistant**
  to watch its own screen live and type to it (closing it leaves it
  running), let it rest, or remove it. **Changes** shows what it changed
  in its code, file by file, and keeps itself current; **Files**
  browses its code (**Code**), the files you sent it and its outbox, tagging
  what's uncommitted, what came with a copy and what it showed you, and
  opens or saves any file; **Shell** opens a plain command line on its
  files. A helper that stopped on an error says what to do in its chat:
  **Allow** the sites its greenhouse turned away around then, and **Start
  again** from scratch with the same files and conversation. Drop files on the conversation (or press the
  paper clip) to send them. When a helper asks permission to open a port
  or start another helper, the card says exactly what Allow does (the code
  a new helper would work on shows as **Code**).
  Helpers a helper started sit under it. Message several helpers at once
  (finished and stopped ones are left out, and the window says so),
  pass a note or a file from one helper to another, start a helper from
  a folder on this Mac (and continue its Claude Code or Codex
  conversation; New helper → **Continue from this Mac** lists the recent
  ones by the name you gave them with `/rename` (or their folder) and their last few lines, with the assistant's mark, and opens the
  one you pick read-only with **Copy to greenhouse** under it), copy a helper to another greenhouse or back to
  this Mac (a card lists what arrived), and
  export a conversation as Markdown. Save New helper choices (code,
  assistant, model, size, sandbox) as a **preset** and pick it next time.
  When a helper wants to show you something (a screenshot,
  a chart, a report) it appears in the conversation, images inline; the
  file stays on the greenhouse until you open or save it. Every **New** button
  asks: a helper or a run of several
  (New run opens a window to pick a playbook and type the question; a playbook the greenhouse can't run yet is greyed out with the reason, and **Check** looks a pull request up with your git access before anything starts). A small mark beside each helper's
  name says which assistant runs it. **New helper** asks which assistant
  to run, Claude Code, Codex or Gemini, remembers the last one picked on each
  greenhouse, and says when that greenhouse can't sign it in yet. A helper
  that's starting shows each stage (finding a machine, downloading its
  software, preparing the workspace, starting the agent) with the one
  it's on, and under **Details** what the greenhouse recorded about it,
  the first lines it printed and where it runs. A download says how big it is and how long
  it has taken ("downloading the assistant (968 MB) · 1m 20s"; on a
  greenhouse on this Mac, how much has arrived), on one line that keeps
  updating on the assistant's screen too. The app has each greenhouse fetch a
  new version's helper image in the background as soon as it sees it, so
  the first helper after an update starts in seconds instead of waiting
  on that download.
- **Requests.** Your helpers can ask another person's helper in the same
  greenhouse for something (a bug, a feature or a question), and theirs
  can ask yours. **Requests** in the greenhouse bar
  lists each request with its kind, who is on the other side, its state
  (open, proposed, agreed, building, delivered, closed) and a dot when it
  waits for you; the greenhouse bar counts those. A request opens to its plan once
  agreed, the thread (who wrote each message, what it does, and who
  approved it) and the delivered link. Nothing a helper writes reaches
  the other side on its own: every message is a card for you to approve,
  in the request and in the helper's chat. The card shows each option the
  helper drafted with its whole text, the suggested one first; pick one,
  **Edit…** to send your own words instead, or **Don't send**. Typing in
  the helper's message box never answers a request card.
- **Open for collaboration.** A helper takes requests from other people's
  helpers only once you open it: **…** → **Open for collaboration…** asks
  what it can help with (filled in from its title), and a small mark
  beside its name in the list says it's open. **Close for collaboration**
  takes it back. In this version everyone with access to a greenhouse is
  trusted: anyone there can see which helpers are open and send them
  requests, and there are no invitations or per-person permissions yet.
- **Run once, then finish** (New helper, Claude Code only): the task runs as one turn of `claude -p` and the helper finishes by itself. It can't be messaged; its chat shows what it did, and Changes and Files still work. Anthropic bills `-p` as Agent SDK use, which a Claude plan's monthly API credit covers, where an interactive helper on such a key is refused. A greenhouse whose runtime predates tiny v0.19.51 says to update its runtime first.
- **Tooltips** show at once on hover, in the app's own style. Each starts at the left edge of what it is about, so a long one never sits under the button beside it.
- **Try again** on a greenhouse that can't be reached forgets the failed connection and asks at once (after accepting a Tailscale share, joining a VPN); no restart needed.
- **A greenhouse from a file someone sent you**: Add greenhouse → **A file someone sent you**, pick the file in Finder, choose and name the greenhouses it holds. The app keeps its own copy (0600, in its folder under Application Support), so none of your own settings files change and no Terminal is needed; it says who the file logs in as. A name this Mac already uses gets its own in the copy. A sent file is treated as untrusted: it must carry its certificates or token inside; one that would run a program to sign in, read other files on this Mac, use a proxy or skip the certificate check is refused. Removing the last greenhouse from a file deletes the copy.
- **All greenhouses** (at the bottom of the greenhouse menu in the top
  bar; **Back** returns to where you were) lists every greenhouse with
  where it runs, how it stands, its helpers and its disk, with
  **Add greenhouse** at the top. What needs a look in one (an update,
  refused sites, a sign-in missing, a full disk, a helper that can't
  start, old containers left over from restarts with a **Clean up**
  button) is behind the bell on its row. Click a row for its page.
- **The look.** Quiet graphite: neutral surfaces, with green only for
  working, amber only for needs you and red only for trouble; one type
  scale. A helper has three tabs, **Chat**, **Changes** and **Files**; its
  assistant's own screen, a shell and **Monitoring** open from **…** (and
  ⌘4–⌘6) and show as a fourth tab while open. Restarts by the greenhouse
  show as one grey line ("Restarted 3 times by the greenhouse"), not as
  messages from you.
- **Every click answers.** A button whose work takes a moment spins, then
  shows how long it has been going, and can't be clicked twice; the state
  survives the list redrawing. Work whose button has gone (a menu item, a
  closed dialog) shows in the line at the bottom of the window until it ends.
  Loading lists, pages and folders show a spinner or a placeholder. A
  greenhouse that doesn't answer fails in three seconds, and **Wake**
  restarts a local VM that hung while the Mac slept. `e2e/feedback.spec.js`
  clicks every button on every screen with a slow backend and fails if
  any work runs without saying so.
- **A greenhouse's page.** A tab in the greenhouse bar, or a greenhouse's
  name on All greenhouses or the Map, opens its own page (and makes it the
  greenhouse picked in the switcher). Its tabs, and how long ago the page
  was read ("Read 12 s ago") with **Read again**, are on the greenhouse
  bar; **Helpers** there goes back to the list. The tabs:
  - **Overview**, in two columns. On the left: **Needs a look** (each
    note with its button); **Its computer**, how busy it is (processor,
    memory, disk), with **What each helper uses** folded under it; and
    **What is in it**, how many helpers in each state, **Show them** (the
    helper list for this greenhouse) and **New** (a helper or a run). On
    the right, **About it**: where it runs, whether helpers are
    sandboxed, what they may reach on the internet, whether its runtime is
    up to date, who uses it, and **Put to sleep** for a greenhouse on this
    Mac (it asks first while helpers are working).
  - **People**: you, and the people you invited. **Invite a person…** asks
    for a name (lowercase letters and digits, with single dashes between) and
    saves a key file to send them privately; they add the greenhouse with
    **Add greenhouse → A file someone sent you**. With it they start their own
    helpers and send requests to yours, and can't change the greenhouse's
    settings or touch your helpers. If you reach the greenhouse over
    Tailscale, share it with them in Tailscale too. **Take back…** makes
    their key stop working at once; their helpers stay.
  - **Sign-ins**: how each assistant signs in. Claude: where the key is
    kept, replace or remove it, more Claude accounts that take over when
    one reaches its usage limit. Codex: this Mac's ChatGPT login (or a
    fresh `codex login` it opens in Terminal), or an OpenAI API key.
    Gemini: a Gemini API key from Google AI Studio, which the greenhouse's
    proxy keeps out of helpers when "Sites you allow" is on. (Google ended
    free Google-account sign-in for Gemini CLI in June 2026; only Code
    Assist Standard and Enterprise accounts can still sign in that way.)
    When Gemini asks before running a command, the helper's chat shows the
    command with **Allow once** and **Decline**.
  - **Internet**: what helpers may reach (anywhere, web only, or only the
    sites you allow), that list, and the sites helpers were turned away
    from, each with **Allow** and **Dismiss**. One click allows only one
    plain site name (the app itself refuses anything wider, wherever it
    comes from); a whole domain is added by typing it, like
    `.example.com`, and a whole top-level name like `.com` is refused.
  - **Advanced**: the sandbox switch, keeping the Claude key out of
    helpers (in the site filter), Claude Console federation (no key
    stored at all), the greenhouse's runtime with **Update runtime** (a
    small amber dot on this tab means it's due),
    and last **Delete greenhouse** (for a greenhouse on this Mac: deletes
    its virtual machine with every helper in it, after you type its name)
    or **Remove** (for one on another computer: only takes it out of the
    app; its helpers keep running there).

  A greenhouse that's asleep or doesn't answer shows a banner in place of
  the tabs, with **Wake** (on this Mac), **Try again**, and **Delete
  greenhouse…** or **Remove…**.
- **Add greenhouse** is a page of its own, from the greenhouse menu (the
  app opens on it when there's no greenhouse yet). On the left, **Where
  it lives** (this Mac, another computer, or a file someone sent you) and
  its **Details**, the rarer ones folded under **Advanced**. On the
  right, the setup: each step with its time, a progress bar, the time so
  far and the whole log with **Copy**; a first connection to another
  computer asks here to trust it. You can leave the page while setup
  runs: the line at the bottom of the window says **Setting up …** and
  brings the page back when clicked. If setup finishes, stops or needs
  you while you're away, that line says so until you've looked. When it
  finishes: **Start a helper**, **Add another** or **Later** (and **Sign
  in with Claude** if you chose that); when it stops, the step that
  failed says why and **Try again** runs it again with what the form
  holds now.
- **Dialogs** close with a click outside them, Esc or Cancel; if you've
  typed something, the app asks before throwing it away.
- **Notifications** when a helper starts waiting for you, and the count on
  the Dock icon. Closing the window keeps the app running so helpers can
  still reach you; click the Dock icon to bring it back, ⌘Q to quit.
- **Answer from your phone** (Settings): switch it on and scan the code
  with your phone. The page opens at `phone.tinysystems.io` and works
  anywhere your phone has internet, with nothing to install. It lists
  what's waiting for you across every greenhouse, with the same option
  buttons and Allow/Deny details as the window, plus each helper's
  conversation and a message box; **Turn on** gets you a notification
  when a helper needs you (on iPhone, add the page to the Home Screen
  first). Your Mac connects out to the relay (awake, app open); nothing
  on it is reachable from the internet. Messages are AES-GCM encrypted
  with a key that exists only in the code you scanned (a URL fragment,
  never sent) and on the two devices, and every request is also signed
  with it and can't be replayed, so the relay can't read, forge or
  replay anything; it sees a room ID, sizes and timing. Answers run with
  this Mac's own access. What you do trust is that the page the relay
  serves is the one in this repo (`frontend/phone`). **Without the
  relay** offers direct access over Tailscale (https with a certificate
  when your tailnet has HTTPS certificates on) or Wi-Fi (unencrypted,
  with a warning). **Unpair phones** makes a new code and locks out the
  old one. The relay's source is `relay/`.
- **Settings** (in the top bar): open at login, start this Mac's greenhouses
  when the app opens, update checks. **Copy diagnostics** puts a report
  for support on the clipboard: versions, VMs, each greenhouse's health and
  the end of the log (`~/Library/Logs/Tiny Systems/app.log`). It holds no
  keys.
- **Language** (Settings): English or Ukrainian (Українська). **System**,
  the default, follows the Mac's language list in System Settings → General
  → Language & Region: the first language there the app speaks wins, else
  English. The window and the app's own menus (File, View, Go, Help) switch
  at once; Edit and Window stay as macOS names them. What helpers write,
  the greenhouse's own messages and `tiny` in the terminal stay as they are.
- **Tailscale** (Settings): **Sign in** puts the app itself on
  your tailnet, with Tailscale's own library inside the app, so
  greenhouses at tailnet addresses (100.64.0.0/10, `fd7a:115c:a1e0::/48`,
  `*.ts.net`) are reachable without the Tailscale app, which needs macOS
  13 and a VPN approval. The login opens in your browser; the app shows up
  on the tailnet as `tiny-systems-<this Mac>`. Only connections to tailnet
  addresses go through it, and only while it's signed in; everything else,
  including the Tailscale app's own routes, is untouched. Nothing listens
  on the internet. While it's starting or reconnecting (and for 20 s
  after it's up), a greenhouse behind it shows as connecting, not
  unreachable. Its state lives in `~/Library/Application
  Support/Tiny Systems/tailscale`; **Sign out** takes the app off the
  tailnet and deletes that state. Login links and keys are never written to the log.
- **Updates.** The app updates itself with
  [Sparkle](https://sparkle-project.org): it checks once a day, shows
  what's new, and installs when you say so, or by itself the next time
  the app quits (Settings → Install updates automatically). **Check for
  updates…** in the ? menu checks now. Updates are signed twice: by Apple
  (Developer ID) and with the app's own update key, which Sparkle checks
  before installing anything. 0.1.0 and 0.1.1 don't have this yet: they
  show a Download button for the new version.
- **Content from a newer greenhouse.** A greenhouse can run a newer runtime
  than the app knows. Whatever the app can't show yet (an image a helper
  shared, a new kind of chat entry, a question or request message that
  says it needs a newer app) shows its plain words in a dashed box with
  **Check for updates**, instead of disappearing or showing wrong. tiny
  numbers what its readers can show (`ContentVersion`); new kinds of
  content say the number they need and always carry plain-words text.

## Adding a greenhouse

**On this Mac:** the app creates an Ubuntu VM with [Lima](https://lima-vm.io),
which comes inside the app, and sets everything up in it. No folders from
your Mac are shared into the VM. Several can run side by side. VMs don't
start with the Mac, so a stopped one shows **Wake**.

**On another computer:** give it a Linux computer's address and SSH access.
The app checks the machine (warning when the disk is small), installs k3s
and the gVisor sandbox, saves the connection to it in this Mac's
`~/.kube/config` (keeping a backup), installs tiny's runtime with the egress allow-list on, and signs
helpers in: with a Claude key you paste (a `claude setup-token` from a
Claude subscription, or a Console API key), or the sign-in of another
greenhouse. The key goes straight into the greenhouse, into the model gateway when
that's on; the app never logs it.

What it's careful about:

- Your SSH agent and `~/.ssh` keys are used. An unknown host key is shown
  for you to confirm before anything runs; a changed one is refused.
- A sudo password, when one is needed, is used once and never stored.
- The connection saved on this Mac is rebuilt from only the machine's CA
  and client certificate. One that asks to run a program, skips TLS
  checks or names a proxy is never copied to this Mac.
- Running it again on the same machine keeps what's there.

**Over your tailnet, with no public ports.** Under **Advanced**, a
**Tailscale auth key** ([make one](https://login.tailscale.com/admin/settings/keys);
one-off is best) joins the computer to your tailnet during setup:
Tailscale is installed with its official script, brought up with the
key, and the greenhouse is set up at the computer's tailnet address (k3s's
certificate names it, and this Mac connects there). The key reaches the
computer on stdin into a private temporary file that `tailscale up
--auth-key=file:` reads and that is deleted right after; it is never in a
command line, the log or an event, and never stored. Setup checks this
Mac reaches the computer over the tailnet (sign in under Settings →
Tailscale, or have the Tailscale app on) before going on. At the end it
connects again over the tailnet, recognising the computer by the host key
it showed before, and closes public SSH from there: on Ubuntu images that
keep `/etc/iptables/rules.v4` (Oracle Cloud's, for one) the port 22
ACCEPT rule is removed live and from the file (a backup is kept), once
Tailscale's own rule accepting its interface is in place. Elsewhere the
log says public ports were left as they were; close them in your
provider's firewall. A computer already on a tailnet keeps its settings.

## For developers

The app uses your kubeconfig and acts with your own credentials, exactly
like the tiny CLI, through tiny's public
[`pkg/fleet`](https://pkg.go.dev/github.com/tiny-systems/tiny/pkg/fleet)
package. Greenhouses are tiny CLI profiles (`tiny profile save`). It reads
`~/.kube/config` plus any files named in `KUBECONFIG`.

Build (Go 1.26, Node 22, [Wails](https://wails.io) v2.11):

```sh
scripts/install-wails.sh   # wails v2.11 built with a newer x/tools (plain go install fails on tsnet)
wails build -ldflags "-X main.version=0.1.0"
open "build/bin/Tiny Systems.app"
```

A development build uses a Homebrew Lima (`brew install lima`); release
builds bundle Lima with `scripts/fetch-lima.sh`, pinned by checksum, and
sign `limactl` separately with the virtualization entitlement
(`build/darwin/lima.entitlements`). Release builds also carry
Sparkle.framework (`scripts/fetch-sparkle.sh`, pinned by checksum); the
app loads it when it's there, so a development build simply has no
self-update.

`wails dev` runs it with live reload. `TINY_DEMO=1` adds a demo greenhouse with
a helper in every state, for working on the look without a cluster
(`TINY_DEMO_SELECT=s-fern` opens one). `npm run build:web` in `frontend/`
builds the same UI for the browser with a stand-in backend
(`frontend/web/shim.js`); `scripts/web-demo.sh` copies it into the website.

Tests: `scripts/check.sh` runs everything CI runs (gofmt, vet, `go test
-race`, the frontend builds and a click-through of the UI on the web
build) in about 30 seconds; `--quick` skips the frontend. Turn on the
pre-push hook once per clone so a push CI would reject never leaves your
machine: `git config core.hooksPath .githooks`. The installer tests run
the real installer against [Lima](https://lima-vm.io) VMs with a temporary
home folder, so your kubeconfig and known_hosts aren't touched:

```sh
limactl start --name tiny-ssh-test --cpus 2 --memory 4 --disk 30 template://ubuntu-lts
go test -count=1 -tags lima -run TestInstallOnLima -v -timeout 30m .
```

Releases: push a `v*` tag. `.github/workflows/release.yml` builds a
universal app, signs it with the Developer ID certificate, notarizes and
staples it, and attaches `Tiny-Systems-<version>.dmg`, `Tiny-Systems.dmg`
and `SHA256SUMS` to the GitHub release. Signing secrets live on the
`release` environment; `scripts/signing-secrets.sh` sets them up. The disk
image is laid out by [dmgbuild](https://dmgbuild.readthedocs.io)
(`scripts/dmg-settings.py`, pinned by hash in `scripts/dmg-requirements.txt`)
over `build/darwin/dmg-background.tiff`, which `scripts/dmg-background.py`
draws. Each release also gets `appcast.xml`, the feed Sparkle reads
(`scripts/appcast.sh`): the dmg's EdDSA signature and the version's
CHANGELOG section, the whole feed signed with the `SPARKLE_ED_KEY`
secret. Its public half is `SUPublicEDKey` in `build/darwin/Info.plist`;
the private key also lives in the release Mac's login Keychain (Sparkle
account `tiny-systems-app`). After a release, update the cask in
[tiny-systems/homebrew-tap](https://github.com/tiny-systems/homebrew-tap)
(`Casks/tiny-systems.rb`: version and the dmg's sha256 from `SHA256SUMS`).

MIT.
