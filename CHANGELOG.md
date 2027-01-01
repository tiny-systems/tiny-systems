# Changelog

## Unreleased

- **Every conversation shows whole.** In **Continue from this Mac**, a long list scrolls again instead of squeezing each conversation until its last lines are cut off.

## 0.2.10

- **Renamed conversations keep their name.** New helper → **Continue from this Mac** shows a Claude Code conversation by the name you gave it with `/rename`, not only by its folder.
- **Long lines stay in their row.** In **Continue from this Mac**, a long last line ends in "…" inside its row instead of running past it and scrolling the list sideways.
- **Connecting, not unreachable.** While the app's own Tailscale is starting or reconnecting (at launch, after sleep), a greenhouse reached through it shows as connecting and keeps what it showed, instead of "Unreachable" and "asleep".

## 0.2.9

- **Content from a newer greenhouse shows plainly.** Something this app can't show yet (an image a helper shared, a new kind of card, a question or request message from a newer runtime) no longer disappears or shows wrong: its words show, with **Check for updates** to get the app that shows it properly.
- **Signing a helper in to an MCP server works.** Sign in failed at once with Claude Code's newer versions, and the browser landed on "localhost refused to connect". The sign-in page now comes back to this Mac and the app hands it to the helper. If it fails, the reason shows next to the button, not behind the dialog.
- **A Sign in bar where you need it.** When a helper tried to sign in to a server on its own and couldn't, a bar under its conversation offers **Sign in**: no hunting in **… → MCP servers…**.
- **Servers from this Mac are allowed through.** A project's or greenhouse's server taken from this Mac now adds its site to the greenhouse's allowed sites, as one typed in by address always did; before, helpers were turned away from it.
- **Continue once only when it helps.** It shows when a helper's turn was cut off, not under every reply of a helper that's simply waiting for you.
- **Drafts say what they send.** A request draft's button reads **Send “Plan + clarifying questions”**, not just the option's name.

## 0.2.8

- **Invite a person.** A greenhouse's **People** tab now invites someone: give them a name and the app saves a key file for you to send them. They add the greenhouse with **Add greenhouse → A file someone sent you**, start their own helpers, and send requests to yours; the greenhouse refuses them its settings and your helpers. **Take back…** makes the file stop working at once. Overview's **People** names who has a key.
- **Requests name people plainly.** A request from someone you invited shows their name, not their account.
- **Requests keep your place.** A refresh no longer jumps a thread back to the top, and a long name no longer scrolls the list sideways.

## 0.2.7

- **Requests scroll where you read.** A long thread scrolls on its own; the list of requests and the page heading stay put.
- **Українська.** The app speaks Ukrainian: on a Mac set to Ukrainian it starts in it, and **Settings → Language** picks System, English or Українська. Counts read naturally (2 помічники, 5 помічників), and the File, View, Go and Help menus follow. What helpers write stays as they write it.
- **Greenhouses know their owner.** Updating a greenhouse records you as its owner; nothing else changes for you. A helper that was running during the update says so in its chat, with **Restart** to finish: until then its questions can't reach you.
- **MCP servers for every helper.** Give a greenhouse MCP servers every new helper starts with (**Internet → MCP servers for every helper**), or a project its own (**MCP servers for its helpers** on its page). New helper shows them ticked; untick one to leave it out for that helper. Helpers already running keep theirs.

## 0.2.6

- **New run says what's missing once.** When playbooks can't run in a greenhouse, the steps to fix it ("Sign in to Codex", "Let Gemini reach the sites it needs") sit once above the list, each with a button to the tab that does it. Each playbook just says what it needs in a few words.
- **Rename lives on the Advanced tab only.** The greenhouse menu no longer has **Rename …**; use **Rename…** under **Name** on a greenhouse's **Advanced** tab.

## 0.2.5

- **Rename a greenhouse.** **Rename …** in the greenhouse menu, or **Name** on its **Advanced** tab, gives it a name of yours. Only this app on this Mac shows it: the greenhouse and `tiny` in the terminal keep its own name. An empty name brings that back, and one another greenhouse already shows is refused.
- **A helper's page stands apart.** It sits on a slightly lighter background than the bars around it.
- **New run reads properly.** When a playbook can't run in a greenhouse, its reasons sit under its description, one per line, instead of being squeezed into a narrow column beside the button and over each other. The dialog is wider, and its note points to **Sign-ins**.

## 0.2.4

- **Icons across the app.** **Map**, **Settings**, **Read again**, a helper's **Chat**, **Changes** and **Files** tabs, **Open pull request**, and every section heading on a greenhouse's page and on Settings now carry a small line icon in the same style as the greenhouse bar's.
- **A loading conversation shimmers.** The placeholder shown while a helper's conversation loads had a light band that was the same colour as the bars, so it looked frozen. It now visibly sweeps; the helper list's loading rows too.

## 0.2.3

- **Icons on the greenhouse bar.** **Helpers**, **Requests** and the page tabs (**Overview**, **People**, **Sign-ins**, **Internet**, **Advanced**) each have a small line icon left of the name, dim at rest and bright on the one on show, like the words.
- **A tooltip sits under its own button.** The **Requests** tooltip ("Requests, 1 waits for you") was centred on the button and, wider than it, sat under **Helpers**. Tooltips now start at the left edge of what they are about.

## 0.2.2

- **New helpers work again.** Helpers started with the greenhouse system from 0.19.49 on could not use their tools: they stopped as soon as they tried. **Update runtime** (or Check for Updates, which offers it) brings the fixed version; helpers already running keep theirs until they restart.

## 0.2.1

- **Requests with none is one note**, with no empty box beside it. The **Message several helpers** button in the top bar sits flat like **Map** and **Settings**.

## 0.2.0

- **Two bars.** The top bar keeps only what is about the whole app: the greenhouse switcher, search, **Map**, **Message several helpers**, **Settings** and **?**. Under it, a greenhouse bar holds what is about the greenhouse you picked: **Helpers**, **Requests**, its page's tabs (**Overview**, **People**, **Sign-ins**, **Internet**, **Advanced**), how long ago what is showing was read with one **Read again**, and **New**. The sliders button and the greenhouse page's own bar and **Back** are gone: a tab opens that part of the page, **Helpers** goes back to the list, and the dot that was on the sliders button is now a mark on the tab it is about. **Map** and **Settings**, where the greenhouse bar hides, now have **Back**, and choosing a greenhouse in the switcher from them goes to its helpers.

## 0.1.67

- **Run once, then finish.** New helper has a **Run once, then finish** option for Claude Code (tiny 0.19.52 on the greenhouse): the task runs as one turn of `claude -p` and the helper goes Done or Failed by itself. A task is required; nobody can message it or open its screen or shell. Its row and header carry a small *once* mark, and its chat shows what it did with a note where the message box would be. Anthropic bills `claude -p` as Agent SDK use, which a Claude plan's monthly API credit covers, while an interactive helper on such a key is refused. A greenhouse whose runtime predates it says to update its runtime.

## 0.1.66

- **New layout: a top bar with a greenhouse switcher replaces the icon strip; the helper list and a helper each fill the window.** The switcher shows the greenhouse's full name and where it runs, and its menu lists every greenhouse with **Wake** or **Try again** beside one that needs it, plus **Add greenhouse** and **All greenhouses**. Opening a helper fills the window; **‹ Helpers**, Esc or ⌘[ goes back to the list where you were. Nothing opens by itself at start.
- **A line at the bottom of the window** counts this greenhouse's helpers, those that need you and those working, names other greenhouses that need you (click to switch), and shows work under way in place of the tray that floated at the bottom right.
- **A helper stays open when its greenhouse stops answering**, with a note and **Try again**.
- **Settings is only the app's own settings.** The greenhouses list is now **All greenhouses**, from the switcher. **Back** on it, and on a greenhouse's page, returns to where you came from.
- **A greenhouse's page has one bar.** **Back**, the greenhouse's name and how it stands, its tabs (**Overview**, **People**, **Sign-ins**, **Internet**, **Advanced**) and how long ago the page was read, with **Read again**, now sit in one line across the top. **Assistants** is now **Sign-ins**. **People** says only you use the greenhouse; inviting a person comes later.
- **Overview has an About column.** On the left: what needs a look, its computer (what each helper uses is folded under it) and what is in it, with **Show them** for the helper list and **New**. On the right, **About it**: where it runs, the sandbox, the internet, the runtime, who uses it, and **Put to sleep** for a greenhouse on this Mac. **Wake** and **Delete greenhouse…** / **Remove…** sit on the banner of a greenhouse that's asleep or doesn't answer, and a page whose greenhouse stops answering turns into that banner by itself.
- **Add greenhouse is a page, not a window.** Where it lives and its details on the left; on the right, each setup step with its time, a progress bar and the whole log. A first connection asks to trust the computer right there. The app opens on this page when there's no greenhouse yet.
- **Setup can be left and found again.** Leave the page and setup carries on; the line at the bottom of the window says **Setting up …**, and clicking it brings the page back. If setup finishes, stops or needs you while you're away, that line says so until you've looked. When setup stops, the step that failed says why, and **Try again** uses what the form holds now.
- **Channels are now projects, picked from chips above the list.** The list's Channels and Direct sections are gone. A row of chips sits over the list: **All** with its count, one chip per project, **Brief** beside the chip on show (it opens the project's page), **+ Project**, and **Archived** when some are archived. Its right end has the plan rings, how long ago the list was read and **Read again**. A helper started by another helper is listed under its parent's project when it has none of its own. A project's page holds its topic and brief, **New helper here** and **Archive**. A chip whose helpers or runs need you has an amber dot and says how many; **Next that needs you** and ⌘J still reach them while another project's chip is on, and show **All** to open one. The + beside a greenhouse's name is gone: **New** in the top bar does the same.
- **The helper list is a table.** Each helper is one 32-pixel row: Name, State, Project, Assistant, Latest and When (plus Greenhouse while searching). The order is by what needs you: questions for you first, then stuck, runs, working, finished, idle and resting, newest first in each, with helpers a helper started under it.
- **Simple answers right in the row.** A short question (up to four short options) shows its options as buttons; a resting helper has **Resume** and an asleep one **Wake up**; a stuck helper whose error names a site its greenhouse turned away has **Allow** and that site. A button in a row never opens the helper, and the keyboard stays on the row while it works.
- **One click allows one site, never a whole domain.** Every one-click Allow (in a row, on a stuck helper, in the Internet tab's turned-away list, on Sign-ins) is offered only for one plain site name, and the app itself refuses anything wider. A whole domain is added by typing it, like `.example.com`; a whole top-level name like `.com` is refused. An MCP server added to a helper by its address must name one plain site too, since its site joins the greenhouse's allow-list.
- **A run is one row and one page.** A run of several assistants shows as one row in the list: the run's title, the seats' vote and how many have voted ("2 of 3"), its status, and what it is deciding. Its lead and seats no longer have rows of their own. A run takes the most urgent state of its members, so a seat that asks you something makes the run row amber. A run waiting only on a teammate's seat says "waiting on a teammate" in grey and isn't counted as needing you. Click the row for the run's page: the question, the vote, a tile per seat (click one for its chat, with **‹ back to the run**), the lead's summary and **Open the lead’s chat**. A finished run's page has **Clean up**, which deletes the seats of every finished run in the greenhouse and keeps the counts; its label says how many runs it touches. The greenhouse page's **Runs** tab is gone; **New → New run** starts one as before.
- **"Code" is a helper's code, "project" is a group.** The Files tab, the Changes tab, a request to start another helper and the help cards call a helper's repository or folder its code.
- **Plain words everywhere.** The Map's list of greenhouses you haven't added is **Also on your computers**, and each zone says where the greenhouse runs. A starting helper's details say what the greenhouse recorded, and a setup step is **Install the engine**. Technical names a support person may ask for (an internal name, an address, the Claude Console's own option names) still show, in a monospace font.

## 0.1.49

- **Helpers can talk to each other.** With tiny 0.19.42 on the greenhouse, a helper can message another helper and wait for its answer, and can start a helper running a different assistant (a Claude helper can ask for a Codex one to review its work). Starting a helper still asks you first. Run the greenhouse's upgrade (tiny init) to get it.
- **Messages between helpers show as theirs.** When one helper messages another (tiny's new `session_send`), the conversation shows it as coming from that helper, with its name, instead of as something you typed.

## 0.1.48

- **An old plan reading no longer passes for current.** The ring beside a greenhouse shows what the plan stood at when one of its helpers last heard, which can be days ago while you keep using the same account on your Mac. A reading older than 30 minutes now dims and says “at least” (≥18%), because use only adds up until a reset, and its tooltip says when it was heard and which limits have reset since.

## 0.1.47

- **Federation sets up without the command line.** Under Advanced → Set up federation, the greenhouse now shows what the Claude Console asks for, read from the greenhouse itself: its issuer URL, the subject and audience helpers' tokens carry, each with a Copy button, and **Copy keys** for its signing keys. It also says which Console option to pick: a greenhouse only reachable on your network goes in as Custom OIDC with the keys pasted, because the Console's Kubernetes option only takes issuers on the internet.

## 0.1.46

- **"Copy session ID" is now "Copy name for the command line".** It copies the same thing, and the message after says what it's for: `tiny attach <name>`.

## 0.1.45

- **A conversation on this Mac opens before you copy it.** Clicking one under On this Mac, or a This Mac search result, shows it in the pane read-only: what you said, what Claude Code or Codex answered, and the steps it took, the same conversation Copy to greenhouse would send. **Copy to greenhouse** sits under it instead of on the row. One still open on the Mac is read again every few seconds.

## 0.1.44

- **Switching helpers shows no in-between chat.** The pane waited only for tiny's short record of the helper, drew a bare version of the chat from it, then redrew when the helper's own log arrived. It now waits for both behind a chat-shaped skeleton, and a helper you looked at before shows its conversation at once and catches up underneath.
- **"Waiting" is gone.** A helper that finished its turn shows just what it last said: no state word in the list or above the chat. Every other state (Working, Needs you, Starting, Stuck, Resting, Asleep, Finished) still says so.
- **A greenhouse on your network no longer shows as asleep right after launch.** After an update macOS holds the app off the local network for a few seconds while it checks the new build; a greenhouse that hasn't answered yet keeps its loading rows and is asked again every second for the first 20 seconds. Its failures go to the app's log, once each.

## 0.1.43

- **A greenhouse still connecting shows its helpers loading.** Under its name: "Loading Home's helpers…" and placeholder rows, as many as it had last time, instead of an empty gap its helpers drop into seconds later.
- **New helper picks the model from a list.** Under the assistant: Opus, Sonnet or Haiku for Claude Code, Pro, Flash or Flash Lite for Gemini, or Other to type any name. It was a blank box under Advanced.
- **New helper has no Greenhouse field when you have one greenhouse.**
- **CPUs and memory stop at the biggest machine.** The fields say "up to 4", and asking for more says the machine is smaller and doesn't start a helper that would never get a machine.
- An assistant that's signed in offers **Switch account** instead of "Sign in again".

## 0.1.42

- **A message that hasn't reached the assistant says why.** Under it: "Not delivered yet · 1m 20s · Gemini is still starting", "…approval prompt is open. Answer it first.", "Queued · goes in after the current step", or "Stuck · Gemini's input box has text tiny couldn't clear", with a button to the Assistant tab. The time counts up. The helper reports the reason itself (tiny 0.19.41); from an older one the note says only how long it has waited, instead of claiming it's read after the current step.
- **Switching helpers is instant.** The new helper's pane shows at once, saying it's loading its conversation, instead of the previous helper's chat staying up until the new one arrived.
- **Scrolling the Assistant tab no longer types arrows into the assistant.** The wheel became ↑/↓ there, which brought an old prompt back into Gemini's input box, and a message sent next never got through. With tiny 0.19.41 a message to Gemini also clears anything left in its box first.

## 0.1.41

- **New versions download ahead.** When the app sees a greenhouse missing the helper image this version starts helpers with, it has the greenhouse fetch it in the background (a short job per machine), so the first helper after an update starts in seconds instead of waiting on a 1 GB download.
- **Downloads say how big they are and how long they've taken:** "downloading the assistant (968 MB) · 1m 20s", and on a greenhouse on this Mac how much has arrived. In the Assistant tab it's one line that keeps updating, and the same download no longer shows twice.
- The Assistant tab waits for the assistant's terminal instead of failing with "no sessions" when it opens the moment a helper starts.
- A helper started without a task no longer shows tiny's own start-up instruction as your message, and doesn't offer Continue once while it waits for its first task.

## 0.1.40

- **Notifications.** A greenhouse's notes (an update, refused sites, sign-in, disk, a stuck helper, leftover containers) sit behind a bell with an unread count, on the Greenhouses list and on the greenhouse's page. Click it for the list, each with its button; opening it reads them, and a note that changes counts again. Nothing about them is spread across the page any more, and the page's "Needs a look" box is gone into the list.
- New helper no longer says Gemini isn't signed in on a greenhouse that keeps its Gemini key in the proxy.
- The Gemini card, signed in with a key, offers just Use another key and Sign out.

## 0.1.39

- **Gemini's own approval prompt is a card.** Gemini CLI asks before some commands even with approvals off, when parts of one came from text it doesn't trust (a web page, a command's output). The helper used to sit there with only Continue once to press; now its chat shows the command and Gemini's choices, **Allow once** or **Decline**, and your pick goes into Gemini's prompt. Needs the greenhouse's tiny 0.19.39.
- **Gemini's key stays out of helpers.** On a greenhouse with "Sites you allow" on, the Gemini API key is kept in the greenhouse's proxy, which adds it to Gemini's requests; helpers hold a stand-in and need none of Google's sites. A key added earlier moves there by itself the next time a Gemini helper starts. The Gemini card says "With a Gemini API key, kept out of helpers".
- The Gemini card leads with **Use an API key**. Signing in with Google is still there, marked for Code Assist plans only: Google ended free Google-account sign-in for Gemini CLI in June 2026.

## 0.1.38

- Starting a helper whose assistant can't reach its own service (Gemini on a greenhouse set up before Gemini existed) asks once: **Allow and start** adds those sites to the greenhouse's list and starts it. Needs the greenhouse's tiny 0.19.38 (the app offers it).
- **Gemini API keys** in any format are accepted; the check no longer insists they start with AIza. Google ended free Google-account sign-in for Gemini CLI in June 2026, so a key from Google AI Studio is the way to use Gemini now.
- Disk bars say what they show: "177 of 219 GB used", not the free space beside a bar of the used space.
- The (i) on a greenhouse card no longer pushes the card's other columns to the left.

## 0.1.37

- The message box keeps a **draft** for each helper: switch away, or quit, and what you typed is still there when you come back (pasted images until you quit).
- **↑** in an empty message box brings back what you sent that helper before, as in a terminal; ↓ goes forward again.
- Pressing Enter twice quickly sends the message once, not twice.
- Japanese, Chinese and Korean input: Enter that confirms a word no longer sends a half-typed message.
- A send that failed partway through no longer uploads its pasted images again when you retry.
- **Keyboard shortcuts**, also in the new File, View and Go menus: ⌘N new helper, ⌘, Settings, ⌘K search, ⌥⌘↑/↓ previous and next helper, ⌘J next helper that needs you, ⌘1–⌘6 tabs, ⌘L message box, ⌘. stop, ⌘W close the window (helpers keep running). ⌘/ lists them all.

## 0.1.36

- Helpers fall **asleep** after waiting 30 minutes for a message: the helper's machine stops, so it uses nothing, and its project and conversation are kept. It shows as Asleep; writing to it wakes it, or … → Wake up, and it shows Waking up until it can read your message (about a minute). A helper with schedules, or with its terminal open, stays awake. Needs the greenhouse's tiny updated (the app offers it).

## 0.1.35

- Gardens are now **greenhouses**: the computers helpers live on, sealed off from everything else. Only the word changes; nothing to set up again.
- **Settings is a page**, opened from the gear on the rail like Helpers and Greenhouses, instead of a window. Each switch saves the moment you change it.
- Gardens: the notes under each garden (an update, refused sites, sign-in, disk) fold into one amber (i) beside its buttons, red when one is serious, with a count when there are several. Click it for the list, each with its button.

## 0.1.34

- Open pull request keeps saying "Sending to GitHub…" until GitHub answers; the chat redrawing every few seconds used to reset it, so it looked like nothing happened.
- Stop shows only while a helper is working, not while it waits for you.
- Helpers go by real names instead of plant names: the name Claude Code gives the conversation, or the one you set with /rename in its terminal. Rename… in the … menu, or a double-click on the name above the conversation, gives a helper your own name; leave it empty to go back. Codex and Gemini helpers, which name nothing, go by what they're doing until you rename them. A helper picks up its name at the end of its next turn.

## 0.1.33

- Several Claude accounts per garden: Garden settings → Assistants → Claude Code → Accounts. When one reaches its usage limit, helpers carry on with the next without restarting (works through the key-out-of-helpers gateway).
- A finished branch waiting in a helper's outbox shows as a card under the conversation, with Open pull request. Helpers no longer claim a pull request opens by itself; a helper made by an older release picks up the corrected house rules on its next restart.
- The chat keeps its scroll position while you type.
- Voice input: the microphone button beside Send. Speech appears in the box as you talk, through macOS speech recognition (on the Mac where your language allows). Click again, Esc or Send stops.
- Restart any helper: … → Restart…, or Restart… in Monitoring. A fresh container on the latest helper software; files and conversation stay.

## 0.1.32

- **Monitoring tab.** Everything a helper uses moved out of the header into
  its own last tab: processor and memory against its size (with Change
  size…), its model, how full the model's memory is, its effort (low to max,
  one click, from the next turn), Compact and the model switch, and the
  garden's plans. The header keeps the memory pill only when it's nearly
  full.
- **Model and effort, named and changeable**, also from the memory pill's
  menu ("Opus 5.5, high effort", then **Effort…**).
- A helper that starts working without a new message (a background task
  finishing) no longer reads "Waiting" with a stop button and Keep going
  while it works. Needs tiny v0.19.33's agent image.
- **Size with sliders.** Change size… has a slider for processor and memory,
  each stopping at the garden's biggest machine. Tick "Whatever the machine
  has free" to leave it to the garden; untick to set your own.
- Search has a **×** to clear it (Esc works too).
- **Images in Changes.** A changed PNG, JPEG, GIF, WebP, SVG, AVIF, BMP or ICO
  shows as a picture with its dimensions, instead of "a binary file" and a
  meaningless line count. Click it to open it full size.
- **Markdown and text files open.** A file a helper shows you in the chat
  has **Open** beside Save… when it's text; Markdown opens rendered, in
  Files too.
- The two buttons under a stopped helper say what they do: **Continue once**
  and **Don't stop until done**. Neither shows when it just said it's
  finished or waiting on you.
- Your answer to a helper's question reads as an answer ("Answered: the
  question", then what you picked), not as tiny's raw message with an id.
- **Folder sizes in Files.** Each folder shows its size, and the header the
  folder's total (the project's git history counted apart).

## 0.1.30

- Every conversation search finds on this Mac has **Copy to garden**, not only
  the newest dozen sessions.

## 0.1.29

- **Plan rings say what they are.** Each ring beside a garden's name now
  carries its number ("✳ 62%") in a small pill: how much of that plan
  (Claude, or ChatGPT for Codex) the garden's helpers have used, the
  fuller of the 5-hour and weekly limits. A garden shows one per plan its
  helpers use; it isn't tied to one assistant.

## 0.1.28

- Compaction summaries no longer show Claude Code's own notes to itself
  (`<system-reminder>` blocks, the list of tools used) or the "This
  session is being continued…" preamble; messages of yours drop those
  notes too.

## 0.1.27

- **Reading up no longer jumps.** While a helper worked, new entries at
  the end pushed old ones off the top and what you were reading slid away.
  The entry you're looking at now stays put.
- **Compaction summaries fold.** The summary Claude Code writes when it
  compacts a conversation showed as a huge message from you with raw
  formatting; it's now a folded note, formatted. Long messages of yours
  fold after a dozen lines with **Show all**.
- **Pull requests from a helper's work.** A helper can't push (it holds no
  git credentials); it leaves a finished branch in its outbox. Changes now
  has **Open pull request** beside it: this Mac pushes the branch with your
  own GitHub sign-in (`gh`), opens the pull request, and keeps the link on
  the helper. The pull request shows under the conversation with its
  checks; when some fail, **Send failures to …** hands the helper the
  failed checks and the end of their logs. Its next bundle updates the
  same pull request.

## 0.1.26

- **Search finds conversations on this Mac too.** Under the helpers'
  matches, the search box lists the Claude Code and Codex conversations on
  this Mac from the last 90 days that said it, with **Copy to garden**.
  The app keeps a small index of just the messages (not tool output) in
  its cache folder, so searching is instant after the first read.
- **MCP servers from this Mac.** New helper lists the MCP servers Claude
  Code uses here; ones a helper can reach are ticked when you send a
  folder. Servers that send a key from your settings, or run as a program
  on this Mac, are shown but stay here. **… → MCP servers…** adds or drops
  servers on a helper (it restarts), and **Sign in** opens a server's
  sign-in page in your browser and saves the sign-in in the helper.
- **Back to the latest.** Scroll up in a conversation and a button
  takes you back to the end in one click; it says "New messages" when
  something arrived meanwhile.
- **Message several helpers** has a megaphone.
- **A calmer helper bar.** Name, assistant and state on one plain line;
  processor, memory and how full its memory is in one quiet cluster; tabs
  are words with a line under the open one.
- **Conversations use the width.** The chat column is wider and replies
  run its full width instead of stopping short.

## 0.1.25

- **Download progress.** A helper starting in a garden on this Mac shows
  how much of its software has arrived: "downloading the assistant: 412 MB
  of 1.1 GB (37%)". Gardens on other machines still show the estimate.
- **After this turn.** While a helper works, the message box has an
  **After this turn** button (or ⌥↩): your message waits until the helper
  finishes what it's doing, instead of reaching it after the current step.
  Queued messages show under the conversation and go one per turn, oldest
  first; **Send now** sends one at once and × takes it back. The queue
  lives in the helper's garden, so it goes on with this app closed. Needs
  helpers started on tiny 0.19.29 or later.
- **Schedules.** **… → Schedule a message…** gives a helper a message on
  a clock: every day or on weekdays at a time, once a week, or every few
  hours. It arrives like a message from you once the helper finishes what
  it's doing, and it runs in the garden, with this app closed; a helper
  resting at the time gets it when it wakes. Schedules show under the
  conversation with when each goes next, and can be paused or deleted.
  Needs helpers started on tiny 0.19.30 or later.
- A message sent while a helper works now says "Sent", not "Queued".

## 0.1.24

- **How much of your plan is left.** Each garden's name in the list has a
  small ring per plan its helpers use: Claude, and ChatGPT for Codex. The
  outer arc is the 5-hour limit and the inner one the week; they turn
  amber at 75% and red at 90%. Hover for the percentages and when each
  resets. The numbers are what the helpers last heard from Claude or
  OpenAI, so a garden on an API key shows none. Needs helpers started on
  tiny 0.19.28 or later.
- **Keep working.** A helper that finished its turn has a **Keep working**
  button under its conversation: it goes back to its task without you
  writing anything.
- **Keep going on its own** (Claude Code helpers, also in **…**): each time
  it stops, it's sent back to work, even with this app closed, until it
  ends a reply with DONE. It stops by itself after 30 rounds without a word
  from you, or 3 rounds in a row that change nothing.
- **Search every conversation.** Type in the search box and, under the
  helpers whose names match, **In conversations** lists the running helpers
  that said it (or were told it), with the words around it. Click one to
  open its chat with the matches highlighted.
- **A helper stuck restarting says so.** A helper whose start kept
  failing and retrying every few minutes (a handoff from the laptop that
  never arrived, say) showed Working with an empty conversation forever.
  It now shows Stuck, with the reason it gave.
- Spinners no longer jump back every couple of seconds while you watch.

## 0.1.23

- **New helper** is a little wider, and each assistant shows its mark
  beside its name.
- **No more All / Needs you / Working tabs.** Helpers waiting on you sit at
  the top of each garden, with the helpers they started still under them.
- **A folder on its way says so.** While a folder from this Mac copies
  into a new helper, its chat and row say "sending … 820 of 1,818 files"
  instead of a bare "Working…".
- **Starting steps say "assistant"**, not "agent": "Start the assistant",
  "downloading the assistant (about 1 GB the first time)".
- **Message several helpers** has a broadcast icon; **Settings** a cog.

## 0.1.22

- **CPU and memory on each helper.** The header shows what a helper uses
  of the size it was given. Click it, or **… → Change size…**, to give it
  more or less: its pod restarts in about half a minute with the files
  and conversation kept. Sizes bigger than the garden's machine aren't
  offered.
- **Files tab.** Browse a helper's project, the files you sent it and its
  outbox; open text and images in the app or save any file to the Mac.
  Tags mark what's uncommitted, what came with a copy and what it showed
  you. Sign-ins are never listed.
- **A stopped helper has a way forward.** Its chat offers **Allow** for
  the sites its garden turned away around then, and **Start again** on a
  fresh pod with the same files and conversation (also in the **…** menu).
- **Dismiss a turned-away site** on a garden's Internet tab: it stays
  blocked and leaves the list until a helper is refused it again.
- **Sandbox switch** on a garden's Advanced tab, on or off, with what each
  means.
- **Changes keeps itself current** while it's open; **Refresh** and
  **Pull…** are gone (**… → Copy to this Mac** does what Pull did).
- **Delete garden** moved from beside New helper to the end of the
  Advanced tab.
- **Message several helpers** says who is left out and why (finished,
  stopped, command helpers).
- **Settings** has its own gear on the left rail.
- **Awake stays green** when a helper needs you; the needs-you count
  already says so.
- **Terminal is now Assistant**, with tooltips saying how it differs from
  **Shell**.
- **On this Mac** rows show **Copy to garden** on hover only.
- **Disk bars** warn below 15% free instead of 20%, closer to where
  Kubernetes actually stops starting helpers, and say so on hover.
- **Sandboxed** on a garden explains itself on hover: what gVisor adds,
  and what helpers share with the machine without it.

## 0.1.21

- **Which assistant runs each helper.** A small mark beside every
  helper's name, in the list, the header and On this Mac: Claude Code,
  Codex, Gemini CLI or a command. Hover it for the name.
- **See what a copy brought.** After a folder, or a helper, is copied
  into a garden, a card above the new helper's conversation lists it:
  files and size, the top of the project, the branch and uncommitted
  changes, whether the conversation came, and what stayed behind on
  purpose. Dismiss it once read. Copying a helper to this Mac shows the
  same in a window, with the command that carries on.
- **Copy, not move.** The originals were always kept (the Mac folder,
  the paused helper), so the buttons now say so: **Copy to garden**,
  **Copy to another garden**, **Copy to this Mac**.
- **About Tiny Systems** shows the version.

## 0.1.20

- **Move a helper to another garden.** A helper's **…** menu has **Move
  to another garden**: a helper starts there with the same assistant and
  size, gets the whole workspace (project with uncommitted changes and
  git history, conversation, outbox) straight from the old one, and
  carries on. It uses that garden's sign-ins; none travel. The original
  rests behind until you remove it.
- **Move a helper to this Mac.** **…** → **Move to this Mac** brings the
  project into a new folder and the Claude Code or Codex conversation
  into this Mac's records for it, and copies the command that carries on
  in Terminal. The helper rests.
- **Codex conversations on this Mac** are listed under **On this Mac**
  beside Claude Code's, and **Move to garden** continues them in a Codex
  helper.

## 0.1.19

- **Turning on a garden's internet allow-list no longer cuts off its
  helpers.** Helpers already in the garden move onto the new route (each
  restarts once and carries on); before, they kept failing with "Can't
  reach the API server".
- **Helpers that finished their turn say Waiting, not Working.** The
  spinner shows only while a helper is actually on a turn, including
  after you've opened its chat, and a turn that ends on an error ends
  too.
- Smaller status text in the session list and the chat header.
- The new-helper dialog no longer scrolls sideways when Advanced is open.

## 0.1.18

- **The taller seedling icon is back.**
- **Garden settings are a page now.** A garden's page has tabs:
  **Overview** (its computer and helpers), **Assistants** (a card each
  for Claude Code, Codex and Gemini, where you sign in, switch to an API
  key or sign out, without dialogs), **Internet** (what helpers may reach,
  allowed sites beside the ones turned away) and **Advanced** (keeping
  the Claude key out of helpers, federation). The settings button on a
  garden opens Assistants; Review opens Internet.
- **Click anywhere on a garden** in Gardens to open it; its buttons keep
  their own jobs.
- **Updates arrive sooner.** The app checks every 4 hours instead of once
  a day, and the update window shows release notes formatted instead of
  with raw asterisks.
- **Sign in with your account, nothing to install.** Sign in with
  Claude, ChatGPT or Google from a garden's settings (and Claude while
  adding a garden): the agent's own login runs in a short-lived pod in the
  garden, your browser opens the provider's page, and the sign-in lands
  in the garden. No Terminal, no CLI on this Mac. If the garden's allowed
  sites block the login, the app names the hosts and offers to add them.
  A login this Mac already has stays as a shortcut; API keys still work.
- **Gemini, a third assistant.** New helper offers Google's Gemini CLI
  beside Claude Code and Codex. Sign it in from a garden's settings with
  your Google account or a Gemini API key. Its
  chat, steps, to-do list and memory gauge read from Gemini's own
  conversation log; **Compact** sends `/compress`. A garden whose runtime
  predates Gemini shows as needing an upgrade.
- **Each helper holds only its own sign-in.** A Claude helper no longer
  receives the Codex or Gemini login stored in the same garden, and the
  other way round.

## 0.1.17

- **See a helper start.** In place of a spinner, a starting helper shows
  four stages (find a machine, download its software, prepare the
  workspace, start the agent) with the one it's on, and under Details the
  pod's Kubernetes events and the first lines it printed. A failed stage
  says why.
- **Fixed: a helper could read as starting forever.** With failed old
  pods left behind (evictions after a full disk), the app sometimes read
  one of those instead of the helper's running pod.
- **Pick the assistant up front.** New helper opens with Claude Code or
  Codex, remembers the last one picked on each garden, and says when the
  garden can't sign that one in yet, with a link to fix it.
- **Move a Claude Code session from this Mac into a garden.** Under the
  gardens, **On this Mac** lists the Claude Code conversations you had
  here in the last month, one per folder. **Move to garden** opens New
  helper with that folder and its conversation, so the helper carries on
  where you left off.
- **Codex sign-in in the app.** A garden's settings sign Codex in with
  this Mac's ChatGPT login (or a fresh `codex login`) or an OpenAI API
  key, replace it, or remove it. The Claude key can now be replaced or
  removed there too.

## 0.1.16

- **Delete a garden.** On a garden's page: **Delete garden** for one on
  this Mac deletes its virtual machine, its helpers and their files, after
  you type the garden's name. **Remove** for one on another computer only
  takes it out of the app (and tiny's list); nothing there is touched.

## 0.1.15

- **A new app icon.** A glass sprout on the dark tile, in place of the
  placeholder.
- **Waking a helper no longer re-downloads it.** A helper created by an
  early version kept pulling the newest development agent image (about
  820 MB) every time it woke. Waking now moves it to the image of this
  app's release, which stays on the computer after the first download.
- **Workspace size on every garden.** Where the cluster can't say how big
  a helper's workspace is (a garden on a single Linux machine), the app
  measures it in the background every few minutes instead of showing "—".
- The + beside a garden's name is centred.

## 0.1.14

- **"Finished its turn" clears when you look.** Opening a helper that's
  only waiting for you now takes it out of Needs you and drops the badge,
  as attaching does in the tiny CLI. Before, it stayed until you sent a
  reply. Real questions (options, permissions) still wait for an answer.

## 0.1.13

- **Each garden has its own page.** Click a garden's name to see how
  busy its computer is (processor, memory, disk), what needs a look
  (software that won't download, a helper that keeps crashing, no room
  to start, old containers left over from restarts with a **Clean up**
  button) and its helpers with the processor, memory and workspace each
  uses. Start a new helper there, or open its settings.
- A helper that's starting says when it's downloading its software, even
  when the garden holds an older copy.
- The list no longer freezes while an unreachable garden times out: each
  garden appears as soon as it answers, and its dot breathes while it's
  being reached. **Resume** says "Waking…" until it's done.

## 0.1.12

- **How full its memory is.** The chat header shows the helper's model
  and how much of its context window the conversation fills, green to
  amber to red. Click it for the numbers, **Compact the conversation**,
  and (Claude Code) a switch between Sonnet and Opus.
- **Search the conversation.** ⌘F, or the magnifier in the header,
  highlights every match in messages, replies and step names; a step
  whose output or change matches opens so you can see it. Enter or the
  arrows move between matches, Esc closes.

## 0.1.11

- **The whole conversation in Chat.** Chat now shows what the helper
  says and does, read from its own Claude Code or Codex session log:
  its replies (with formatting and code), each step as one line (ran a
  command, edited or wrote a file, read, searched, asked a sub-agent)
  that opens to its output or a coloured diff, its to-do list, and when
  it was stopped or compacted. Questions, permission cards and shown
  files sit among them in time. Reading the log costs a small read every
  few seconds; a resting helper keeps showing what was read last.
- **A better message box.** Paste an image to add it to your message.
  A **Stop** button ends what the helper is doing, like Esc in the CLI,
  and keeps the conversation. Type `/` for the slash commands that make
  sense from here (`/compact`, `/clear`, `/model`, `/review`, `/init`).
  Messages sent while it works say they're queued until it finishes the
  current step.
- Chat keeps your place: it no longer jumps to the bottom every few
  seconds while you scroll back, and opened steps stay open.
- The helper list is quieter: no hint lines or helper counts under each
  garden, + appears on hover (always on an empty garden), and an asleep
  garden's name opens Gardens.
- The phone page has the tinysystems.io look: a headline that says how
  many helpers need you, the site's sprout avatars for each helper's
  state, and a clearer offline message. Notifications are offered once
  your Mac answers.

## 0.1.10

- **Your phone, anywhere, nothing to install.** The phone page now opens
  at phone.tinysystems.io: scan the code and it works over mobile data
  as well as Wi-Fi. Your Mac connects out to that relay and keeps the
  connection; messages between your Mac and phone are encrypted with a
  key that exists only in the code you scanned, so the relay passes them
  along without being able to read or forge them. Answers still run with
  this Mac's own access. Tailscale and Wi-Fi remain, as options, under
  "Without the relay".
- **Notifications.** Tap Turn on in the phone page to get a notification
  when a helper needs you (on iPhone, add the page to the Home Screen
  first, iOS 16.4 or later). Each one goes through your phone's push
  service, encrypted end to end.

## 0.1.9

- **The helper list, tidied.** Every helper says its state in words and
  colour (Needs you, Working, Resting, Stuck, Finished) before what it's
  doing. Garden headers read the same way everywhere: name, how many
  helpers (or empty, asleep), and + on the right. An empty garden offers
  Start one; one that can't be reached offers Open Gardens. The tabs
  show counts, and New is a labelled button that no longer gets cut off
  by the search box.

## 0.1.8

- **Answer from your phone** (Settings): your Mac serves a small page your
  phone opens after scanning a code. Answer helpers' questions, allow or
  deny their requests (every detail Allow uses is shown, as in the
  window), read a helper's conversation and message it. Answers run with
  this Mac's own access, exactly like a click in the window. Off until you
  switch it on; reachable only over Tailscale unless you also allow
  Wi-Fi, which says plainly what that risks. Requests are signed with the
  code's key, which never crosses the network. **Unpair phones** makes a
  new code.
- The sprout in the empty helper pane and the rail shows in green again
  (it was drawn black on the dark background).

## 0.1.7

- **Garden settings** (the sliders button in Gardens): choose what a
  garden's helpers may reach on the internet: anywhere, websites only, or
  only the sites you allow. Edit that list, and see the sites helpers
  were turned away from lately, each with an Allow button. The Gardens
  view tells you when helpers were refused a site you haven't looked at.
- The same sheet says where the garden keeps its Claude key and can move
  it out of every helper into the site filter (the model gateway), or
  switch to Claude Console federation, where no key is stored at all.
- **Presets**: save New helper choices (project, assistant, model, CPUs,
  memory, sandbox) under a name and pick them next time.
- Continuing a Claude Code conversation sends only the latest one, and
  only if it was recorded in the chosen folder (two folders can share
  Claude Code's conversation folder name).

## 0.1.6

- Helpers a helper started sit indented under it, with a count you can
  click to fold them away; a child's header says who started it.
- **Message several helpers** (the envelope by the search box): tick the
  helpers, across gardens, and send them one message.
- **Send to another helper…** (the ••• menu): pass a note, and a file
  from this helper's workspace if you like, to another helper.
- New helper can start from a **folder on this Mac**, sent as it is with
  uncommitted changes, and can **continue its Claude Code conversation**
  there (tiny's handoff). The helper's startup shows the folder going up.
- **Export conversation…** saves a helper's conversation as Markdown.
- A resting helper says that messages wait in its inbox until you resume
  it, with a Resume button right there.
- The "Start a helper" line under an empty garden is gone; its + stays
  visible instead.

## 0.1.5

- **Changes** tab: what the helper changed in its project, read live from
  its workspace. Files on the left (a filled dot means committed on its
  branch), each one's diff on the right. **Pull…** copies the project,
  with its history and uncommitted work, into a new folder on this Mac.
- **Shell** tab: a plain shell on the helper's files, beside the agent.
  For a paused or finished helper it starts a short-lived pod on the same
  workspace and removes it when the shell closes.
- Send files to a helper: drop them on the conversation or press the
  paper clip. They land in `/workspace/uploads` and the helper is told.
- Permission requests say what they do ("Open port 5173") and list every
  detail Allow will use, with a warning when a helper asks for its own
  container image or user; after you allow, the result shows (a link
  opens in the browser).
- Pull never copies the helper's `.git` (git would run its hooks and
  settings on this Mac): the history is rebuilt in the new folder from a
  bundle, with uncommitted work showing as changes. Needs git on this Mac
  for the history; without it the files come alone.
- New helper → Advanced: CPUs, memory and sandbox (garden default,
  gVisor, or none).
- Saving a file a helper showed you no longer keeps a name that could run
  when opened: anything but plain images, PDFs and text gets `.download`.

## 0.1.4

- Helpers can show you files: a screenshot of what they built, a chart,
  a report. They appear in the conversation with a caption, images
  inline (click for full size); **Save…** keeps a copy. The file stays
  on the helper's computer until you look at it. Needs tiny 0.19: gardens
  on an older runtime show **Upgrade runtime**.

## 0.1.3

- A starting helper shows what it's waiting on (a machine, the first
  download of the helper image, the workspace) in its chat and terminal,
  and the terminal connects by itself once the helper runs, instead of
  failing with "does not have a host assigned".
- Each garden in the helper list has its own + (on hover), and an empty
  garden offers **Start a helper**.

## 0.1.2

- New helpers start again: the app asked for a helper image tagged with
  its own version (0.1.x), which doesn't exist, so helpers stayed in
  Starting. It now asks for the engine's version.
- Updates install themselves (Sparkle): once a day, or **Check for
  updates…** in the ? menu; Settings can let them install when the app
  quits.
- Dialogs close with a click outside them, Esc or Cancel, and ask before
  throwing away anything you typed.

## 0.1.1

- Quieter, livelier motion: buttons press in, icons grow a touch on hover,
  new helpers and messages rise in, a helper that changes state flashes
  once, working text shimmers. Off when macOS Reduce motion is on.
- Looping animations no longer restart every time the list refreshes.
- The disk image opens on a garden background with an arrow to
  Applications.
- Homebrew: `brew install --cask tiny-systems/tap/tiny-systems`.

## 0.1.0

The first public release.

- Helpers: start one with a task or none, answer its questions, send it
  messages, watch it in its terminal, let it rest, remove it.
- Gardens on this Mac (Lima comes inside the app; no folders shared into
  the VM) or on another computer over SSH, with k3s, the gVisor sandbox and
  the egress allow-list set up for you.
- Sign helpers in by pasting a Claude key, or copy the sign-in from
  another garden.
- Health with the fix beside it: start a stopped VM, upgrade the runtime,
  turn the sandbox on.
- Notifications and a Dock badge when a helper needs you; the app keeps
  running with its window closed.
- Settings: open at login, start this Mac's gardens with the app, update
  checks. Copy diagnostics for support.
- Signed and notarized, for macOS 13 or later on Apple silicon and Intel.
