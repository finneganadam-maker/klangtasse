<p align="center">
  <img src="docs/cover.png" alt="Klangtasse. Music Downloader for Pure Vibes" width="100%">
</p>

<h1 align="center">Klangtasse</h1>

<p align="center">
  <b>Music Downloader for Pure Vibes</b><br>
  A hand-drawn desktop app that brings music from a link straight into Ableton Live.<br>
  For Mac and Windows.
</p>

<p align="center">
  <img src="docs/start.png" alt="Start page with the cup, the link field and the format choice" width="80%">
</p>

## What it does

- **One link, one click.** Paste a link and choose WAV, MP3, M4A or MP4.
- **Straight into Ableton.** Drag a finished song from the list onto a track.
- **Remembers everything.** See what you downloaded and when, day by day.
- **Made for two.** Everyone has their own profile, password, folder and history.
- **Stays at home.** Songs and history are kept on your computer. No server, no cloud, no tracking.

## A closer look

| Loading | History |
| :---: | :---: |
| <img width="420" src="docs/loading.png" alt="A running download shown as a waveform, finished songs below"> | <img width="420" src="docs/recent.png" alt="Download history, grouped by day"> |
| The waveform fills up while the song loads | What was downloaded when, ready to drag |

| Profiles | Help |
| :---: | :---: |
| <img width="420" src="docs/profiles.png" alt="Page asking who you are, with two profiles and a password field"> | <img width="420" src="docs/help.png" alt="Help page with three handwritten steps"> |
| Pick yourself and enter your password | Three steps, and what to do if something fails |

The interface is in German.

## Drawn by hand

The cup, the icons and the letters were drawn on paper by hand and turned into vector graphics and a font of their own.

<img src="docs/design.png" alt="Colour palette, drawings and the handwritten alphabet" width="100%">

## Want a cup?

Klangtasse is not available for download, and it asks for an access code on the first start. If you would like to have it, [open an issue](../../issues/new) and tell me what you would use it for.

Klangtasse is made for private use. Only download music you are allowed to use.

## Develop

Needs Node.js and a Mac.

```sh
npm install
npm run tools      # downloads yt-dlp, ffmpeg and deno into vendor/
npm run set-code   # choose the access code, needed before starting or building
npm start
```

## Test

```sh
npm test
npm run build:mac && npm run test:e2e   # clicks through the real app, needs internet
```

## Build

```sh
npm run build:mac   # dist/mac-arm64/Klangtasse.app
npm run build:win   # dist/Klangtasse-Setup.exe
```

The UI font Figtree is licensed under the SIL Open Font License, see `ui/fonts/figtree-LICENSE.txt`.
