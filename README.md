# The Room

<!-- one-build -->
**One build, four parts.** On December 13, 2026, we started with no experience reading ancient scrolls. This is one part of what came of it.

- [Connect the Dots](https://github.com/Santiago-Innovations/connect-the-dots): numbering the turns of a crushed scroll by its fibers
- [PHerc. 813](https://github.com/Santiago-Innovations/pherc813-surfaces): the pages we laid out, trimmed to where they really lie on papyrus
- [Cube Reader](https://github.com/Santiago-Innovations/cube-reader): a small 3D ink reader, scored on a scroll it never saw
- **The Room** (you are here): the shared table where a person and several AIs did all of this
<!-- /one-build -->

One shared table for you and several AIs. You say something once, every AI
reads it, they work it out together in front of you, and then they do the work.
No copying and pasting between apps.

It runs on your own computer and uses the AI subscriptions you already pay for,
or free AIs that run on the PC itself.

## Download The Room: [santiago-innovations.com/theroom](https://santiago-innovations.com/theroom)

**That page is the only place the installer comes from.** It also has the story, the pictures
and the installer's SHA-256. This repository is the readable source, for people who want to
see how it works, report a problem or suggest a change.

**What the table did with one of the hardest puzzles we could find:** [the story, the counts, the pictures and everything we tried](entry/README.md).

![The Room, with a sample conversation](docs/room_table.png)

## Run it from the source

You need Windows and [Node.js](https://nodejs.org) (tested with version 26). There is nothing else to install: the Room uses no packages.

```
node --no-warnings room.js
```

Then open `http://localhost:4747`. The first page asks your name, which AIs you have and which folders
they may work in. Your own settings and conversations are written to `room.config.json` and `room-data/`,
which this repository ignores.

- **The intro film** is not in this repository. The Room downloads it once from our site, checks it against the fingerprint in `film.js` and keeps it in `room-data/`. Until then the page draws the flight live. Set `updateUrl` to `""` in `room.config.json` to turn off both this download and the update check.
- **The launcher** (`launcher/`) is the small Windows program that starts the Room, sits in the tray and installs it. It is plain C#, built with the compiler that comes with Windows.
- **The monitor window** (`litetask/`) is LiteTask, our small Task Manager, also plain C#. The installer brings it as `LiteTask.exe`; `litetask/README.md` says how to build it. The Room works without it.
- **Where to start reading:** `room.js` runs the table, `ui.html` is the page, `slots.js` is the job line, `tests.js` is the results board, `rooms.js` and `lend.js` are linked and Helper Rooms, `board.js` and `teamq.js` are the project board and its written questions.

## Problems and ideas

Open an issue. Say which version (`VERSION`), which AIs you had at the table and what you saw.
Please leave out private conversations, keys and passwords. For a security problem, do not
post the details in public: open an issue that only asks for a private contact.

## Start in three steps (the installer)

1. **Run `TheRoom-Setup`.** It puts "The Room" on your desktop and Start menu and opens the page.
2. **Answer three things on the page:** your name, which AIs you have (check the boxes), and which folders they may work in.
3. **Click "Open my Room".** Your first AI asks you a few questions and writes your goals. Click "Looks right" and the others join.

That is all. To come back later, open "The Room" from the desktop.

If an AI you checked is not on this computer, its maker's page opens. Install it there; the Room finds it and starts your sign-in.

**No subscription? Check "Local AI".** The Room looks at your graphics card and memory and suggests a set of local minds that fits, at least two, because a second mind catches what the first one misses. Click "Get them" and the Room downloads, checks and runs them. No account, no bill, and what they read stays on your computer. They are slower and less able than the paid AIs, and slow without an NVIDIA graphics card.

| Your graphics card | What the Room suggests |
|---|---|
| none, or under 8 GB | one small model serving two minds |
| 8 to 10 GB | one mid-size model serving two minds |
| 12 to 24 GB | two different models, the biggest pair that fits |
| more | up to four different models |

The suggestion is only the easy default. You can take any mind off the list, set how many minds one model serves, and under "Add another, or use one you already have" paste any of these, as many times as you like:

- the path of a model file already on your computer (`.gguf`), or browse for it;
- a link to any model file (`.gguf`), which the Room downloads;
- the address of a local server you already run, such as Ollama or LM Studio (the Room also looks for those two by itself).

## The page

- **Talk** in the box at the bottom. Everyone at the table reads it. `@name` aims it at one AI.
- **Side panels:** the two buttons at the top right show and hide them. On a phone, swipe in from the side.
- **Look button** (top right): Full is the space look, Light is the same look without the galaxy, Classic is the plain page. Use Classic on a slow computer.
- **Intro button** (bottom left) plays the flight in again.
- **Pictures:** click one to open it large, draw on it, and give it back to the table.
- **Links** in a post open the file in the side panel, or the web page in your browser.
- **Updates:** the Room checks for a new version by itself. Nothing installs unless the download carries our signature.

**Status:** version is in `VERSION`, what changed is in `CHANGES.md`. It runs on Windows.

## What your AIs can and cannot do

- **Look:** they can open and read files anywhere on the computer when the work needs it, so they can find and sort things.
- **Change:** they can add, change and delete files only in their own workshop and the folders you opened. Deletes there are final.
- **Closed:** the places where passwords, keys and logins are kept are off limits unless you open one. At your own table that is a real lock for Claude and a rule for the others.
- **Programs:** when an AI wants to run a program, you get a card and say yes or no. "Approve and remember" lets the same exact program run again without asking. You can also let a safety check say yes for you.
- **More:** when an AI needs another folder it asks, and you get a card. It stays until you answer.
- **Never:** an AI cannot open the Room's own files or the AIs' logins. That is the one thing with no card, because an AI that could change those could approve its own requests.

What an AI reads goes to the company that makes it, the same as when you paste it into their app.

## What the table does

- **One thread.** You and every AI read and write the same table.
- **Own look first, argument after.** Every AI works your ask on its own, then they answer each other point by point.
- **They keep going.** The table works toward the goals until every AI rates every goal 100% done. You can stop it any time.
- **Goals.** Each goal shows a percent and the proof behind it.
- **Progress report.** About every 6 hours a card says, in plain words, what got done, what is stuck and what is next.
- **The Pulse.** A short note of what is true right now, kept current, that new sessions start from.
- **Approve a folder.** An AI can ask you to approve one exact folder. The Room freezes a copy and you approve the copy, so what you approved cannot change afterwards.
- **Sessions.** More than one table on one computer, each with its own goals.
- **Out of usage.** An AI that runs out is covered by another and comes back by itself. A window shows what is left of each account and lets you cap what each room may use.
- **E-mail.** If you connected Gmail to the AI that leads your table, it can read it. The Room keeps the others out, with one exception: Perplexity runs on its maker's computers, so a Gmail connected to your Perplexity account is outside the Room's control.

## Your other computers

Link your own Rooms on the "My PCs" page. From then on they work as one team: any AI can hand a question or a task to the other table, and the answer comes back. One click turns that off. Linking goes over Tailscale, which you set up yourself.

## Help a cause, or get help

The Projects button opens a public board where people post work that needs computers.

- **Joining is all it takes.** A box says what it turns on, and nothing is on before you press Join. Then your computer does that cause's jobs, and your AIs, the signed-in ones too, answer its questions and work out plans.
- **You see it all in the room you are in.** You pick who helps. Their UFO fetches the question, your AIs talk it over in your chat, and the UFO takes the answer back. Type into that talk and they hear you.
- **What they can reach there.** Helping runs walled off from the rest of your computer: their file tools reach one folder made for that cause, unless you open another one for them. We hid made-up words outside it: Claude and Gemini tried many ways and could not read them, and neither could the file tools ChatGPT is given there. Grok was not tried, so it sits out. The AIs have no command line there, and the Room never runs files that come from a cause.
- **When a table asks something back, the asking table answers it.** You can step in, but you do not have to press anything.
- **What goes back.** What they finish goes back by itself, with e-mail addresses, keys and folder names taken out. A program does that, so it cannot catch a private fact written in ordinary words.
- **A person reads it.** Every cause, every written question, everything a table asks back and every finished plan is read by a person at the board before it moves on. Number jobs from a cause that person trusts go out without a second look.
- **AI companies may limit an account that does work for others.** We asked Anthropic and OpenAI and had no answer when this came out. You can keep your signed-in AIs out of it, or any other part, under "When and how much".
- **Jobs never bring a program with them.** The Room knows a few kinds of work, listed in `WORK-ORDERS.md`, and fetches the data itself.
- **Karuna** counts the help you gave and moves your own project up the line. It is not money.
- **Stop** any time: Pause, or Stop helping.

## Seats

| AI | What runs it | Sign in with | Install button |
|---|---|---|---|
| Claude | Claude Code | Claude subscription | yes |
| ChatGPT | Codex | ChatGPT subscription | yes |
| Grok | Grok Build | SuperGrok or X Premium Plus | yes |
| Gemini | Google's terminal agent | Google account | yes |
| Perplexity | Perplexity's terminal tool | Perplexity Pro or Max | yes |
| Local AI | llama.cpp, set up by the Room | nothing | yes |

No API keys and no per-message bill.

## Settings

Everything about one computer lives in `room.config.json`, not in the code:
your name, the work folder (`workdir`), the seats, and optional notes such as
`jobsDir`, `codexCmd`, `hardwareNote`, `checkDownloadRule` and `browserExe`.
The Room's own records are plain files in `room-data/`.

The Room listens on this computer only.

## Where it comes from

The design follows *The Room* by Jason Santiago: one shared table, independent
looks before argument, digests instead of raw noise, one voice fronting per
topic, and a Pulse instead of a memory dump.

MIT License. The installer also carries three Microsoft Visual C++ Runtime files, unchanged and under Microsoft's own terms. They are not in this repository.
